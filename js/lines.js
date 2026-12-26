'use strict';
/* Villamos és metró. A villamos az utakon futó pályán, a többi járművel együtt közlekedik;
   a metró saját alagútjaiban. A járatok maguktól szerveződnek az összekötött megállók között. */
const Lines = (() => {
  const { CELL, state, DIRS } = City;
  const center = Sim.center;
  const dist = (a, b) => Math.hypot(a % City.W - b % City.W, (a / City.W | 0) - (b / City.W | 0));
  const TRAM = { reach: 12, min: 12, capacity: 90, perDepot: 4 };
  const METRO = { reach: 15, min: 16, capacity: 240, speed: 7.5 * CELL, cars: 4, gap: 21 };
  const COLORS = ['#e11d48', '#2563eb', '#059669', '#d97706', '#7c3aed', '#0891b2'];

  /* --- hálózat --- */
  function network(keys) {
    const graph = new Map(), comp = new Map();
    const add = (a, b) => { if (!graph.has(a)) graph.set(a, []); graph.get(a).push(b); };
    for (const key of keys) {
      const a = key >> 2, [dx, dy] = DIRS[key & 3], b = a + dx + dy * City.W;
      add(a, b);
      add(b, a);
    }
    const order = [];              // összetevőnként mélységi bejárás egy végállomástól: ebből lesz a megállók sorrendje
    for (const seed of [...graph.keys()].sort((a, b) => graph.get(a).length - graph.get(b).length)) {
      if (comp.has(seed)) continue;
      const list = [], stack = [seed];
      let ends = 0;
      while (stack.length) {
        const n = stack.pop();
        if (comp.has(n)) continue;
        comp.set(n, order.length);
        list.push(n);
        if (graph.get(n).length === 1) ends++;
        for (const next of graph.get(n)) if (!comp.has(next)) stack.push(next);
      }
      order.push({ list, loop: ends === 0 });
    }
    return { graph, comp, order };
  }
  function route(graph, from, to) {
    const prev = new Map([[from, null]]), queue = [from];
    for (let q = 0; q < queue.length; q++) {
      if (queue[q] === to) {
        const out = [];
        for (let n = to; n !== null; n = prev.get(n)) out.push(n);
        return out.reverse();
      }
      for (const next of graph.get(queue[q]) || []) if (!prev.has(next)) { prev.set(next, queue[q]); queue.push(next); }
    }
    return null;
  }
  // Oda-vissza járat; zárt hurkon körbe.
  const cycle = (stops, loop) => loop || stops.length < 3 ? stops : stops.concat(stops.slice(1, -1).reverse());

  /* --- utasok: gyalog a megállóig, várakozás, utazás, majd gyalog a célig --- */
  function passengers({ reach, min, capacity }, labels, place) {
    let stops = [], waiting = new Map();
    const home = r => Sim.settle(r.person, r.person.home, 'home');
    function leave(r, ref) {
      const { person, dest, type } = r, drop = Sim.buildings.get(dest), at = place(ref);
      if (!drop || !at) { home(r); return; }
      const walker = Sim.launch({ kind: 'walk', person, color: '#5f6368', from: at.node, to: Sim.accessNode(dest), startPos: at.pos, endPos: drop.mouth, label: [labels.from, 'toGoal'] });
      if (!walker) { Sim.settle(person, dest, type); return; }
      walker.onArrive = () => Sim.buildings.has(dest) ? Sim.settle(person, dest, type) : home(r);
    }
    return {
      home, leave,
      set stops(list) {            // [{ ref, node, comp }] – csak a kiszolgált megállók
        stops = list;
        const ok = new Set(list.map(s => s.ref));
        for (const [ref, queue] of waiting) if (!ok.has(ref)) { queue.forEach(home); waiting.delete(ref); }
      },
      ride(person, dest, type) {
        const from = Sim.accessNode(person.place), to = Sim.accessNode(dest), src = Sim.buildings.get(person.place);
        if (from === null || to === null || !src || stops.length < 2 || dist(from, to) < min) return false;
        const near = (node, comp) => stops.reduce((best, s) => {
          const d = comp === undefined || s.comp === comp ? dist(s.node, node) : Infinity;
          return d < best.d ? { s, d } : best;
        }, { s: null, d: Infinity });
        const b = near(to);
        if (!b.s || b.d > reach) return false;
        const a = near(from, b.s.comp);
        if (!a.s || a.d > reach || a.s === b.s) return false;
        const at = place(a.s.ref);
        const walker = at && Sim.launch({ kind: 'walk', person, color: '#5f6368', from, to: a.s.node, startPos: src.mouth, endPos: at.pos, label: ['from' + person.at, labels.to] });
        if (!walker) return false;
        person.busy = true;
        const rider = { person, dest, type, alight: b.s.ref, since: null };
        walker.onArrive = () => {
          if (!stops.some(s => s.ref === a.s.ref)) { home(rider); return; }
          rider.since = Sim.now;
          if (!waiting.has(a.s.ref)) waiting.set(a.s.ref, []);
          waiting.get(a.s.ref).push(rider);
        };
        return true;
      },
      exchange(vehicle, ref) {     // leszállás, majd felszállás
        vehicle.riders = vehicle.riders.filter(r => { if (r.alight !== ref) return true; leave(r, ref); return false; });
        waiting.set(ref, (waiting.get(ref) || []).filter(r => {
          if (vehicle.riders.length >= capacity || !vehicle.stops.includes(r.alight)) return true;
          vehicle.riders.push(r);
          return false;
        }));
      },
      patience() {                 // aki nagyon sokáig vár, inkább gyalog megy
        for (const [ref, queue] of waiting) waiting.set(ref, queue.filter(r => { if (Sim.now - r.since < 150) return true; leave(r, ref); return false; }));
      },
      clear() { waiting = new Map(); stops = []; },
      dismiss() { for (const q of waiting.values()) q.forEach(home); waiting = new Map(); },
      waitingAt: ref => waiting.get(ref)?.length || 0,
      get count() { return stops.length; },
    };
  }

  /* --- villamos --- */
  let trams = [], tramNet = network([]), tramKey = '';
  const tramRiders = passengers(TRAM, { to: 'toTram', from: 'fromTram' }, ref => state.tramStops.has(ref) ? { node: ref, pos: center(ref) } : null);

  function syncTrams() {
    const depots = [...state.structures].filter(([, s]) => s.kind === 'tramDepot').map(([k]) => k);
    const key = `${[...state.trams]}|${[...state.tramStops]}|${depots}|${City.W}`;
    if (key === tramKey) return;
    tramKey = key;
    for (const v of trams) { if (v.mover) Sim.remove(v.mover); v.riders.forEach(tramRiders.home); }
    trams = [];
    tramNet = network(state.trams);
    const served = [];
    tramNet.order.forEach(({ list, loop }, comp) => {
      const stops = list.filter(n => state.tramStops.has(n));
      const bases = depots.filter(d => tramNet.comp.get(Sim.accessNode(d)) === comp);
      if (stops.length < 2 || !bases.length) return;
      const tour = cycle(stops, loop);
      for (const ref of stops) served.push({ ref, node: ref, comp });
      const n = Math.min(bases.length * TRAM.perDepot, Math.max(1, Math.round(tour.length / 3)), 10);
      for (let k = 0; k < n; k++) {
        const base = bases[k % bases.length], b = Sim.buildings.get(base);
        trams.push({
          comp, stops: tour, next: Math.round(k * tour.length / n) % tour.length, node: Sim.accessNode(base), at: null, riders: [], mover: null,
          dwell: Sim.now + 1 + (k / bases.length | 0) * 9, inDepot: true, x: b.mouth[0], y: b.mouth[1], angle: b.slots[0]?.angle || 0, trail: [], color: COLORS[comp % COLORS.length],
        });
      }
    });
    tramRiders.stops = served;
  }

  function driveTram(v) {
    const target = v.stops[v.next], nodes = route(tramNet.graph, v.node, target);
    if (!nodes) { v.dwell = Sim.now + 5; v.next = (v.next + 1) % v.stops.length; return; }
    const steps = [];
    for (let i = 1; i < nodes.length; i++) {
      const [ax, ay] = [nodes[i - 1] % City.W, nodes[i - 1] / City.W | 0], [bx, by] = [nodes[i] % City.W, nodes[i] / City.W | 0];
      steps.push({ node: nodes[i], type: state.roads.get(City.edgeBetween(ax, ay, bx, by)), len: Math.hypot(bx - ax, by - ay) });
    }
    // a megálló a haladási irány szerinti jobb oldali vágányon van
    let end = [v.x, v.y];
    if (steps.length) {
      const [px, py] = center(nodes[nodes.length - 2]), [cx, cy] = center(target), len = Math.hypot(cx - px, cy - py);
      const off = Sim.LANES[steps[steps.length - 1].type][0];
      end = [cx - (cy - py) / len * off, cy + (cx - px) / len * off];
    }
    const mover = Sim.launch({ kind: 'tram', body: 'tram', color: v.color, route: steps, from: v.node, to: target, startPos: [v.x, v.y], endPos: end, label: ['fromTram', 'toStop'], tram: v });
    v.mover = mover;
    mover.pts[mover.pts.length - 1].v = 2.2;
    v.inDepot = false;
    mover.onArrive = () => {
      const tail = mover.pts[mover.pts.length - 1];
      v.trail = v.trail.concat(mover.pts.slice(0, -1)).slice(-6);
      Object.assign(v, { mover: null, node: target, at: target, x: tail.x, y: tail.y, angle: mover.angle, dwell: Sim.now + 3, next: (v.next + 1) % v.stops.length });
      tramRiders.exchange(v, target);
    };
  }

  function updateTrams() {
    for (const v of trams) {
      if (!v.mover) {
        if (Sim.now >= v.dwell) driveTram(v);
        continue;
      }
      // a megállóban álló másik villamos mögött megvárja, amíg az elindul
      const m = v.mover, hx = Math.cos(m.angle), hy = Math.sin(m.angle);
      const blocked = trams.some(o => {
        if (o === v || o.mover || o.inDepot) return false;
        const dx = o.x - m.x, dy = o.y - m.y, ahead = dx * hx + dy * hy;
        return ahead > 1 && ahead < 36 && Math.abs(dy * hx - dx * hy) < 3.6 && Math.cos(o.angle - m.angle) > .6;
      });
      m.factor = blocked ? .0001 : 1;
    }
  }

  // Egy pont a jármű útvonalán, a közepétől d képpontnyira előre (+) vagy hátra (−).
  function along(v, d) {
    const m = v.mover, cur = m || v, seg = m ? m.seg : 0;
    let x = cur.x, y = cur.y, left = Math.abs(d);
    const pts = d > 0 ? (m ? m.pts.slice(seg + 1, seg + 8) : []) : v.trail.concat(m ? m.pts.slice(0, seg + 1) : []).reverse();
    for (const p of pts) {
      const len = Math.hypot(p.x - x, p.y - y);
      if (len >= left) return [x + (p.x - x) * left / len, y + (p.y - y) * left / len];
      left -= len;
      x = p.x; y = p.y;
    }
    const s = Math.sign(d);
    return [x + Math.cos(cur.angle) * left * s, y + Math.sin(cur.angle) * left * s];
  }
  // A három kocsirész helye és iránya, a pálya ívét követve.
  const tramSections = v => [10, 0, -10].map((d, n) => {
    const a = along(v, d + 4), b = along(v, d - 4);
    return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, angle: Math.atan2(a[1] - b[1], a[0] - b[0]), front: n === 0, back: n === 2 };
  });

  /* --- metró --- */
  let metros = [], metroNet = network([]), metroKey = '', stations = [];
  const metroRiders = passengers(METRO, { to: 'toMetro', from: 'fromMetro' }, ref => {
    const b = Sim.buildings.get(ref), node = b ? Sim.accessNode(ref) : null;
    return node === null ? null : { node, pos: b.mouth };
  });

  // Az állomás peronja: az első alagútmező az épület alatt vagy közvetlenül mellette.
  function platform(s) {
    let best = null, bestD = Infinity;
    for (let y = s.y - 1; y <= s.y + s.h; y++)
      for (let x = s.x - 1; x <= s.x + s.w; x++) {
        if (!City.inside(x, y) || !metroNet.graph.has(City.idx(x, y))) continue;
        const d = Math.hypot(x + .5 - s.x - s.w / 2, y + .5 - s.y - s.h / 2);
        if (d < bestD) { best = City.idx(x, y); bestD = d; }
      }
    return best;
  }

  function syncMetro() {
    const list = [...state.structures].filter(([, s]) => s.kind === 'metro');
    const key = `${[...state.tunnels]}|${list.map(([k]) => k)}|${City.W}`;
    if (key !== metroKey) {
      metroKey = key;
      for (const v of metros) v.riders.forEach(metroRiders.home);
      metros = [];
      metroNet = network(state.tunnels);
      stations = list.map(([k, s]) => ({ key: k, node: platform(s) })).map(s => ({ ...s, comp: s.node === null ? null : metroNet.comp.get(s.node) }));
      metroNet.order.forEach(({ list: nodes, loop }, comp) => {
        const place = new Map(nodes.map((n, i) => [n, i]));
        const stops = stations.filter(s => s.comp === comp).sort((a, b) => place.get(a.node) - place.get(b.node));
        if (stops.length < 2) return;
        const tour = cycle(stops, loop), n = Math.max(1, Math.min(4, Math.round(tour.length / 3)));
        for (let k = 0; k < n; k++) {
          const at = Math.floor(k * tour.length / n), [x, y] = center(tour[at].node);
          metros.push({ comp, tour, stops: tour.map(s => s.key), at, riders: [], pts: [[x, y]], cum: [0], s: 0, dwell: Sim.now + 1 + k, color: COLORS[(comp + 1) % COLORS.length] });
        }
      });
    }
    // egy állomás akkor él, ha jár rajta metró, és az utcáról is elérhető
    const live = new Set(metros.map(v => v.comp));
    metroRiders.stops = stations.filter(s => live.has(s.comp) && Sim.accessNode(s.key) !== null).map(s => ({ ref: s.key, node: Sim.accessNode(s.key), comp: s.comp }));
  }

  function updateMetro(dt) {
    for (const v of metros) {
      if (v.dwell !== null) {
        if (Sim.now < v.dwell) continue;
        const from = v.tour[v.at].node;
        v.at = (v.at + 1) % v.tour.length;
        const nodes = route(metroNet.graph, from, v.tour[v.at].node);
        if (!nodes || nodes.length < 2) { v.dwell = Sim.now + 3; continue; }
        v.pts = nodes.map(center);
        v.cum = [0];
        for (let i = 1; i < nodes.length; i++) v.cum.push(v.cum[i - 1] + Math.hypot(v.pts[i][0] - v.pts[i - 1][0], v.pts[i][1] - v.pts[i - 1][1]));
        v.s = 0;
        v.dwell = null;
      } else {
        const total = v.cum[v.cum.length - 1];
        v.s = Math.min(total, v.s + METRO.speed * Math.min(1, .25 + Math.min(v.s, total - v.s) / 90) * dt);
        if (v.s >= total) { v.dwell = Sim.now + 3; metroRiders.exchange(v, v.stops[v.at]); }
      }
    }
  }
  function metroCars(v) {
    if (v.pts.length < 2) return [{ x: v.pts[0][0], y: v.pts[0][1], angle: 0 }];
    return Array.from({ length: METRO.cars }, (_, car) => {
      // a szerelvény közepe áll a peronnál
      const s = v.s + (1.5 - car) * METRO.gap;
      let i = 1;
      while (i < v.cum.length - 1 && v.cum[i] < s) i++;
      const [ax, ay] = v.pts[i - 1], [bx, by] = v.pts[i], k = (s - v.cum[i - 1]) / (v.cum[i] - v.cum[i - 1]);
      return { x: ax + (bx - ax) * k, y: ay + (by - ay) * k, angle: Math.atan2(by - ay, bx - ax) };
    });
  }

  /* --- közös --- */
  let patience = 0;
  function update(dt) {
    updateTrams();
    updateMetro(dt);
    if ((patience += dt) > 5) { patience = 0; tramRiders.patience(); metroRiders.patience(); }
  }
  function reset() {
    trams = [];
    metros = [];
    tramKey = metroKey = '';
    tramRiders.clear();
    metroRiders.clear();
  }

  Sim.extensions.push({
    tram: tramRiders.ride, metro: metroRiders.ride, update, reset,
    sync() { syncTrams(); syncMetro(); },
    standing: () => trams.filter(v => !v.mover && !v.inDepot).map(v => ({ x: v.x, y: v.y, angle: v.angle, body: 'tram' })),
  });

  return {
    tramSections, metroCars, COLORS,
    tramNet: () => tramNet,
    income: () => tramRiders.count * 170 * Council.revenue('tram') + metroRiders.count * 950 * Council.revenue('metro'),
    waitingAt: ref => tramRiders.waitingAt(ref) + metroRiders.waitingAt(ref),
    // megmutatja, mi hiányzik még az induláshoz
    status: () => ({ trams: trams.length, tramStops: state.tramStops.size, tramDepots: [...state.structures.values()].filter(s => s.kind === 'tramDepot').length, metros: metros.length, metroStations: stations.length, linked: metroRiders.count }),
    get trams() { return trams; },
    get metros() { return metros; },
  };
})();
