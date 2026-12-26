'use strict';
/* Vasút: személy- és tehervonatok az állomások és a térkép széle között, sorompós átjárók, vonatos utazás. */
const Rail = (() => {
  const { CELL, state, DIRS } = City;
  const SPEED = 5 * CELL, CARS = 4, GAP = 23, CAPACITY = 60, REACH = 16;
  const trains = new Map();        // szolgálat azonosítója -> vonat
  let graph = new Map(), waiting = new Map(), stations = [], closed = new Set(), crossings = new Set();

  const center = i => [(i % City.W + .5) * CELL, ((i / City.W | 0) + .5) * CELL];
  const dist = (a, b) => Math.hypot(a % City.W - b % City.W, (a / City.W | 0) - (b / City.W | 0));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = list => list[Math.random() * list.length | 0];

  /* --- hálózat --- */
  function buildGraph() {
    graph = new Map();
    const W = City.W;
    const add = (a, b) => { if (!graph.has(a)) graph.set(a, []); graph.get(a).push(b); };
    for (const key of state.rails) {
      const a = key >> 2, [dx, dy] = DIRS[key & 3], b = a + dx + dy * W;
      add(a, b);
      add(b, a);
    }
    const roadNodes = new Set();
    for (const key of state.roads.keys()) {
      const a = key >> 2, [dx, dy] = DIRS[key & 3];
      roadNodes.add(a);
      roadNodes.add(a + dx + dy * W);
    }
    crossings = new Set([...graph.keys()].filter(n => roadNodes.has(n) && !state.overpasses.has(n)));
  }
  // Legrövidebb útvonal mezőről mezőre (szélességi keresés).
  function path(from, to) {
    const prev = new Map([[from, null]]), queue = [from];
    for (let q = 0; q < queue.length; q++) {
      if (queue[q] === to) {
        const out = [];
        for (let n = to; n !== null; n = prev.get(n)) out.push(n);
        return out.reverse();
      }
      for (const next of graph.get(queue[q]) || [])
        if (!prev.has(next)) { prev.set(next, queue[q]); queue.push(next); }
    }
    return null;
  }

  // Az állomás peronja: az épülettel szomszédos sínmező.
  function platform(s) {
    for (let y = s.y - 1; y <= s.y + s.h; y++)
      for (let x = s.x - 1; x <= s.x + s.w; x++) {
        const inX = x >= s.x && x < s.x + s.w, inY = y >= s.y && y < s.y + s.h;
        if (inX !== inY && graph.has(y * City.W + x) && x >= 0 && x < City.W) return y * City.W + x;
      }
    return null;
  }

  const sendHome = rider => Sim.settle(rider.person, rider.person.home, 'home');

  function sync() {
    buildGraph();
    const comp = new Map(), edges = [];
    let count = 0;
    for (const start of graph.keys()) {
      if (comp.has(start)) continue;
      const queue = [start];
      comp.set(start, count);
      for (let q = 0; q < queue.length; q++) {
        const n = queue[q], x = n % City.W, y = n / City.W | 0;
        if (graph.get(n).length === 1 && (x === 0 || y === 0 || x === City.W - 1 || y === City.H - 1)) edges.push(n);
        for (const next of graph.get(n)) if (!comp.has(next)) { comp.set(next, count); queue.push(next); }
      }
      count++;
    }
    stations = [];
    for (const [key, s] of state.structures) {
      if (s.kind !== 'trainStation' && s.kind !== 'cargoTerminal') continue;
      const node = platform(s);
      if (node !== null) stations.push({ key, node, comp: comp.get(node), cargo: s.kind === 'cargoTerminal' });
    }
    const wanted = new Map();
    for (let c = 0; c < count; c++) {
      for (const cargo of [false, true]) {
        const stops = stations.filter(s => s.comp === c && s.cargo === cargo).map(s => ({ node: s.node, key: s.key }));
        if (!stops.length) continue;
        for (const node of edges) if (comp.get(node) === c) stops.push({ node, key: null });
        if (stops.length < 2) continue;
        wanted.set(`${cargo ? 'c' : 'p'}:${stops.map(s => s.node).sort((a, b) => a - b)}`, { cargo, comp: c, stops });
      }
    }
    for (const [id, train] of trains) {
      // a megmaradó szolgálat vonata megy tovább, ha a sínje megvan
      const intact = wanted.has(id) && train.nodes.every((n, i) => !i || (graph.get(train.nodes[i - 1]) || []).includes(n));
      if (intact) { train.comp = wanted.get(id).comp; continue; }
      train.riders.forEach(sendHome);
      trains.delete(id);
    }
    for (const [id, service] of wanted) {
      if (trains.has(id)) continue;
      const first = service.stops[0];
      trains.set(id, {
        ...service, at: 0, nodes: [first.node], pts: [center(first.node)], cum: [0], s: 0,
        dwell: Sim.now + 1, hidden: false, riders: [],
      });
    }
    const served = new Set([...trains.values()].flatMap(t => t.stops.map(s => s.key)));
    for (const [key, queue] of waiting) if (!served.has(key)) { queue.forEach(sendHome); waiting.delete(key); }
    closed = new Set();
  }

  /* --- utasok és áru --- */
  // Vonattal: gyalog az állomásig, várakozás, utazás, majd gyalog a célig.
  function ride(person, dest, type) {
    const from = Sim.accessNode(person.place), to = Sim.accessNode(dest);
    if (from === null || to === null || dist(from, to) < 24) return false;
    const passenger = stations.filter(s => !s.cargo && [...trains.values()].some(t => !t.cargo && t.comp === s.comp));
    const nearest = node => passenger.reduce((best, s) => {
      const n = Sim.accessNode(s.key), d = n === null ? Infinity : dist(n, node);
      return d < best.d ? { s, d } : best;
    }, { s: null, d: Infinity });
    const a = nearest(from), b = nearest(to);
    if (!a.s || !b.s || a.s === b.s || a.s.comp !== b.s.comp || a.d > REACH || b.d > REACH) return false;
    const walker = Sim.launch({ kind: 'walk', person, color: '#5f6368', from, to: Sim.accessNode(a.s.key), startPos: Sim.buildings.get(person.place).mouth, label: ['from' + person.at, 'toTrain'] });
    if (!walker) return false;
    person.busy = true;
    const rider = { person, dest, type, alight: b.s.key };
    walker.onArrive = () => {
      if (!waiting.has(a.s.key)) waiting.set(a.s.key, []);
      waiting.get(a.s.key).push(rider);
    };
    return true;
  }

  function leave(rider, key) {
    const { person, dest, type } = rider;
    const station = Sim.buildings.get(key), drop = Sim.buildings.get(dest);
    if (!station || !drop) { sendHome(rider); return; }
    const walker = Sim.launch({ kind: 'walk', person, color: '#5f6368', from: Sim.accessNode(key), to: Sim.accessNode(dest), startPos: station.mouth, endPos: drop.mouth, label: ['fromTrain', 'toGoal'] });
    if (!walker) { Sim.settle(person, dest, type); return; }
    walker.onArrive = () => Sim.buildings.has(dest) ? Sim.settle(person, dest, type) : sendHome(rider);
  }

  // A vonattal érkező látogatók elsétálnak egy üzletbe vagy látványosságba, majd vissza.
  function tourists(key) {
    const targets = [...Sim.buildings].filter(([, b]) => b.done && (b.type === 'com' || City.SIGHTS[b.type] || City.COMPANIES[b.type]));
    const home = Sim.accessNode(key), station = Sim.buildings.get(key);
    if (!targets.length || home === null) return;
    for (let n = Math.random() * 3 | 0; n >= 0; n--) {
      const [dest, b] = pick(targets), node = Sim.accessNode(dest);
      if (node === null) continue;
      const out = Sim.launch({ kind: 'walk', color: '#8e24aa', from: home, to: node, startPos: station.mouth, endPos: b.mouth, label: ['fromTrain', 'toVisit'] });
      if (!out) continue;
      out.onArrive = () => {
        const back = Sim.launch({ kind: 'walk', color: '#8e24aa', from: node, to: home, startPos: b.mouth, endPos: station.mouth, label: ['fromVisit', 'toStop'] });
        if (back) back.factor = .9;
      };
    }
  }

  function arrive(train) {
    const stop = train.stops[train.at];
    if (stop.key === null) {           // elhagyta a térképet
      train.hidden = true;
      train.dwell = Sim.now + rnd(5, 14);
      return;
    }
    train.dwell = Sim.now + 4;
    if (train.cargo) {
      const targets = [...Sim.buildings].filter(([, b]) => b.done && (b.type === 'com' || b.type === 'ind') && b.dock);
      for (let n = 0; n < 2 && targets.length; n++) Sim.ship(stop.key, pick(targets)[0]);
      return;
    }
    train.riders = train.riders.filter(r => { if (r.alight !== stop.key) return true; leave(r, stop.key); return false; });
    waiting.set(stop.key, (waiting.get(stop.key) || []).filter(r => {
      if (train.riders.length >= CAPACITY || !train.stops.some(s => s.key === r.alight)) return true;
      train.riders.push(r);
      return false;
    }));
    tourists(stop.key);
  }

  function depart(train) {
    const from = train.stops[train.at];
    train.at = (train.at + 1) % train.stops.length;
    const nodes = path(from.node, train.stops[train.at].node);
    if (!nodes || nodes.length < 2) { train.dwell = Sim.now + 8; return; }
    train.nodes = nodes;
    train.pts = nodes.map(center);
    train.cum = [0];
    for (let i = 1; i < nodes.length; i++) train.cum.push(train.cum[i - 1] + Math.hypot(train.pts[i][0] - train.pts[i - 1][0], train.pts[i][1] - train.pts[i - 1][1]));
    train.s = 0;
    train.hidden = false;
    train.dwell = null;
  }

  function update(dt) {
    closed = new Set();
    for (const train of trains.values()) {
      if (train.dwell !== null) {
        if (Sim.now >= train.dwell) depart(train);
      } else {
        const total = train.cum[train.cum.length - 1], toStation = train.stops[train.at].key !== null;
        const ease = toStation ? Math.min(1, .2 + (total - train.s) / 130) : 1;
        train.s = Math.min(total, train.s + SPEED * ease * dt);
        if (train.s >= total) arrive(train);
      }
      if (train.hidden) continue;
      const ahead = train.dwell === null ? 80 : 12;
      train.nodes.forEach((n, i) => {
        if (crossings.has(n) && train.cum[i] > train.s - CARS * GAP - 10 && train.cum[i] < train.s + ahead) closed.add(n);
      });
    }
  }

  // A kocsik helye és iránya; az út eleje elé egyenesen visszahosszabbítva (így "gurul be" a térképre).
  function cars(train) {
    const { pts, cum } = train, out = [];
    if (pts.length < 2) return out;
    let i = 1;
    for (let car = 0; car < CARS; car++) {
      const s = train.s - car * GAP - GAP / 2;
      i = 1;
      while (i < cum.length - 1 && cum[i] < s) i++;
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], len = cum[i] - cum[i - 1] || 1, k = (s - cum[i - 1]) / len;
      out.push({ x: ax + (bx - ax) * k, y: ay + (by - ay) * k, angle: Math.atan2(by - ay, bx - ax), engine: car === 0, cargo: train.cargo });
    }
    return out;
  }

  // Havi bevétel a működő vonalak állomásai után.
  function income() {
    const served = new Set([...trains.values()].flatMap(t => t.stops.map(s => s.key)));
    return stations.filter(s => served.has(s.key)).reduce((sum, s) => sum + (s.cargo ? 1100 : 800 * Council.revenue('train')), 0);
  }

  Sim.extensions.push({ train: ride, sync, update, reset: () => { trains.clear(); waiting = new Map(); closed = new Set(); } });

  return {
    ride, cars, income,
    get trains() { return [...trains.values()]; },
    get closed() { return closed; },
    get crossings() { return crossings; },
    get running() { return trains.size > 0; },
  };
})();
