'use strict';
/* Repülőterek és kikötők. A gépek a térképen kívülről érkeznek, leszállnak, a terminálhoz gurulnak, majd
   felszállnak; a hajók a folyón, a hidak alatt haladva kötnek ki. Utasokat és árut hoznak a városba. */
const Ports = (() => {
  const { CELL, state } = City;
  const AIR = {
    airportSmall: { runway: 14, taxi: 36, stand: 46, stands: [-32, 32], big: false, every: [40, 70], guests: 1, income: 3200 },
    airport: { runway: 20, taxi: 52, stand: 73, stands: [-84, -28, 28, 84], big: true, every: [12, 24], guests: 2, income: 10500 },
  };
  const SEA = {
    port: { every: [30, 60], cargo: false, guests: 3, income: 2600 },
    cargoPort: { every: [25, 50], cargo: true, trucks: 3, income: 4200 },
  };
  const KINDS = new Set([...Object.keys(AIR), ...Object.keys(SEA)]);
  const rnd = Sim.rnd, pick = Sim.pick;
  const COLORS = ['#1d4ed8', '#dc2626', '#0f766e', '#7c3aed', '#ea580c'];

  let planes = [], ships = [], airports = new Map(), harbours = new Map();
  // Üzemel, ha úton elérhető belőle legalább egy kész ház, üzlet vagy gyár (2 másodpercenként ellenőrizve).
  const links = new Map();
  function ready(key) {
    const known = links.get(key);
    if (known && Sim.now < known.until && Sim.now >= known.until - 2) return known.ok;
    const node = Sim.buildings.has(key) ? Sim.accessNode(key) : null;
    let ok = false;
    if (node !== null) for (const [k, b] of Sim.buildings) {
      if (b.structure || !b.done) continue;
      const to = Sim.accessNode(k);
      if (to !== null && Sim.reachable(node, to)) { ok = true; break; }
    }
    links.set(key, { ok, until: Sim.now + 2 });
    return ok;
  }

  /* --- pálya, amelyen gép vagy hajó halad: pontok sebességgel (képpont/mp) és magassággal --- */
  function track(pts) {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    return { pts, cum, s: 0, i: 1 };
  }
  // Igaz, ha a pálya végére ért.
  function advance(o, dt, turn) {
    const t = o.track, last = t.pts.length - 1, total = t.cum[last];
    const place = () => {
      while (t.i < last && t.cum[t.i] < t.s) t.i++;
      const a = t.pts[t.i - 1], b = t.pts[t.i], k = Math.max(0, Math.min(1, (t.s - t.cum[t.i - 1]) / (t.cum[t.i] - t.cum[t.i - 1] || 1)));
      return { a, b, k };
    };
    let { a, b, k } = place();
    t.s = Math.min(total, t.s + Math.max(4, a.v + (b.v - a.v) * k) * dt);
    ({ a, b, k } = place());
    o.x = a.x + (b.x - a.x) * k;
    o.y = a.y + (b.y - a.y) * k;
    o.alt = (a.alt || 0) + ((b.alt || 0) - (a.alt || 0)) * k;
    const heading = Math.atan2(b.y - a.y, b.x - a.x) + (b.back ? Math.PI : 0);
    const diff = Math.atan2(Math.sin(heading - o.angle), Math.cos(heading - o.angle));
    o.angle += Math.max(-turn * dt, Math.min(turn * dt, diff));
    return t.s >= total;
  }

  /* --- repülés --- */
  const grounded = () => Seasons.weather === 'storm' || Seasons.weather === 'fog';
  const curfew = kind => !AIR[kind].big && (Sim.minutes < 360 || Sim.minutes > 1320);

  // A repülőtér saját koordinátái: u a pálya mentén, v a hátsó kerítéstől az utca felé.
  function field(key) {
    const s = state.structures.get(key), L = (s.dir < 2 ? s.w : s.h) * CELL, D = (s.dir < 2 ? s.h : s.w) * CELL;
    return { L, at: (u, v, speed, alt = 0, back = false) => { const [x, y] = Lots.toWorld(s, u, v - D / 2); return { x, y, v: speed, alt, back }; } };
  }

  function land(key, port) {
    const { L, at } = field(key), a = AIR[port.kind], r = a.runway, h = L / 2;
    const stand = pick(a.stands.map((_, n) => n).filter(n => !port.stands[n]));
    const u = a.stands[stand];
    const start = at(-h - 2600, r, 250, 430), next = at(-h, r, 0);
    const plane = {
      key, big: a.big, color: pick(COLORS), stand, phase: 'landing', until: 0, x: start.x, y: start.y, alt: 430, angle: Math.atan2(next.y - start.y, next.x - start.x),
      track: track([start, at(-h - 260, r, 200, 60), at(-h + 24, r, 150), at(h - 46, r, 45), at(h - 22, r + 4, 34), at(h - 14, r + 14, 34), at(h - 18, a.taxi - 6, 34), at(h - 30, a.taxi, 40),
        ...(u < h - 44 ? [at(u + 12, a.taxi, 40)] : []), at(u + 2, a.taxi + 6, 24), at(u, a.taxi + 14, 20), at(u, a.stand, 6)]),
    };
    port.stands[stand] = plane;
    port.runway = plane;
    planes.push(plane);
  }
  function takeOff(plane, port) {
    const { L, at } = field(plane.key), a = AIR[port.kind], r = a.runway, h = L / 2, u = a.stands[plane.stand];
    plane.phase = 'leaving';
    port.runway = plane;
    plane.track = track([
      { x: plane.x, y: plane.y, v: 10, alt: 0 }, at(u, a.taxi + 8, 14, 0, true), at(u + 8, a.taxi, 12, 0, true),
      at(u - 4, a.taxi, 26), at(-h + 34, a.taxi, 40), at(-h + 18, a.taxi - 8, 30), at(-h + 16, r + 10, 30), at(-h + 26, r, 26),
      at(-h + 40, r, 50), at(h - 60, r, 190), at(h + 260, r, 235, 60), at(h + 2800, r, 280, 460),
    ]);
  }

  function visitors(key, n, labels) {
    const b = Sim.buildings.get(key), node = Sim.accessNode(key);
    if (b && node !== null) for (let i = 0; i < n; i++) Sim.visit(node, b.mouth, ...labels);
  }

  function updateAir(dt) {
    for (const [key, port] of airports) {
      if (Sim.now < port.next) continue;
      const a = AIR[port.kind];
      if (!ready(key) || port.runway || grounded() || curfew(port.kind) || port.stands.every(Boolean)) { port.next = Sim.now + 3; continue; }
      const night = Sim.minutes < 300 || Sim.minutes > 1380;
      port.next = Sim.now + rnd(...a.every) * (night ? 2.5 : 1);
      land(key, port);
    }
    for (const p of planes) {
      const port = airports.get(p.key);
      if (p.phase === 'parked') {
        if (Sim.now < p.until || port.runway || grounded()) continue;
        takeOff(p, port);
        if (Renderer.sees(p.x, p.y)) Sound.play('jet');
        continue;
      }
      const arrived = advance(p, dt, p.alt > 0 ? .8 : 2.2);
      if (p.phase === 'leaving') {
        // a levegőben már szabad a pálya és az állóhely
        if (p.alt > 20 && port.runway === p) { port.runway = null; port.stands[p.stand] = null; }
        if (arrived) p.gone = true;
      } else if (arrived) {
        Object.assign(p, { phase: 'parked', until: Sim.now + rnd(12, 26), alt: 0 });
        port.runway = null;
        port.served++;
        visitors(p.key, AIR[port.kind].guests, ['fromAirport', 'toVisit', 'toAirport']);
      }
    }
    planes = planes.filter(p => !p.gone);
  }

  /* --- hajózható víz: távolság a parttól, és elérhető-e onnan a térkép széle --- */
  let nav = null, navKey = null, navTerrain = null;
  function waters() {
    const W = City.W, H = City.H, n = W * H, terrain = state.terrain;
    const blocks = [...state.structures.values()].filter(s => Lots.cellsOf(s, W).some(i => terrain[i] === City.TERRAIN.WATER));
    const key = blocks.map(s => `${s.kind}${s.x},${s.y}`).join() + W;
    if (nav && navKey === key && navTerrain === terrain) return nav;
    navKey = key;
    navTerrain = terrain;
    const depth = new Uint8Array(n), exits = [], queue = [];
    const wet = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (terrain[i] === City.TERRAIN.WATER) wet[i] = 1;
    for (const s of blocks) for (const i of Lots.cellsOf(s, W)) wet[i] = 0;
    const around = (i, fn) => {
      const x = i % W, y = i / W | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if ((dx || dy) && x + dx >= 0 && y + dy >= 0 && x + dx < W && y + dy < H) fn(i + dx + dy * W, dx && dy ? Math.SQRT2 : 1);
      }
    };
    for (let i = 0; i < n; i++) if (wet[i]) { let shore = false; around(i, j => { if (!wet[j]) shore = true; }); if (shore) { depth[i] = 1; queue.push(i); } }
    for (let q = 0; q < queue.length; q++) around(queue[q], j => { if (wet[j] && !depth[j]) { depth[j] = Math.min(250, depth[queue[q]] + 1); queue.push(j); } });
    for (let i = 0; i < n; i++) if (wet[i] && !depth[i]) depth[i] = 250;      // csupa víz térkép
    const sea = new Uint8Array(n), stack = [];
    for (let i = 0; i < n; i++) {
      const x = i % W, y = i / W | 0;
      if (depth[i] && (x === 0 || y === 0 || x === W - 1 || y === H - 1)) { sea[i] = 1; stack.push(i); if (depth[i] > 1) exits.push(i); }
    }
    while (stack.length) around(stack.pop(), j => { if (depth[j] && !sea[j]) { sea[j] = 1; stack.push(j); } });
    return (nav = { depth, sea, exits, around });
  }

  // A rakpart: a hajó helye és a hozzá legközelebbi hajózható mező, ahonnan kijut a térképről.
  // inland: elég a helyi víz is, a térkép szélére nem kell kijutnia (komp)
  function quay(s, inland = false) {
    const D = (s.dir < 2 ? s.h : s.w) * CELL, berth = Lots.toWorld(s, 0, -D / 2 - 13), side = Lots.toWorld(s, 1, -D / 2 - 13), out = Lots.toWorld(s, 0, -D / 2 - 14);
    const { [inland ? 'depth' : 'sea']: sea } = waters(), [px, py] = Lots.toWorld(s, 0, -D / 2 - 36), cx = Math.floor(px / CELL), cy = Math.floor(py / CELL);
    let node = null, best = Infinity;
    for (let y = cy - 2; y <= cy + 2; y++) for (let x = cx - 2; x <= cx + 2; x++) {
      if (!City.inside(x, y) || !sea[City.idx(x, y)]) continue;
      const d = Math.hypot((x + .5) * CELL - px, (y + .5) * CELL - py);
      if (d < best) { best = d; node = City.idx(x, y); }
    }
    return { berth, along: [side[0] - berth[0], side[1] - berth[1]], out: [out[0] - berth[0], out[1] - berth[1]], node };
  }
  const reaches = s => quay(s).node !== null;

  // Legrövidebb vízi utak egy mezőből; a meder közepét részesíti előnyben.
  function explore(node) {
    const { depth, around } = waters();
    const dist = new Map([[node, 0]]), prev = new Map(), buckets = [[node]], done = new Set();
    for (let b = 0; b < buckets.length; b++) for (const i of buckets[b] || []) {
      if (done.has(i)) continue;
      done.add(i);
      around(i, (j, len) => {
        if (!depth[j] || done.has(j)) return;
        const d = dist.get(i) + len * (1 + 4 / depth[j] ** 2);
        if (d >= (dist.get(j) ?? Infinity)) return;
        dist.set(j, d);
        prev.set(j, i);
        (buckets[Math.max(b, Math.floor(d))] ||= []).push(j);
      });
    }
    const line = to => {                 // simított útvonal idáig
      const cells = [];
      for (let i = to; i !== undefined; i = prev.get(i)) cells.push(i);
      let pts = cells.reverse().map(i => Sim.center(i));
      for (let round = 0; round < 6; round++) pts = pts.map((p, i) => i && i < pts.length - 1 ? [(pts[i - 1][0] + p[0] * 2 + pts[i + 1][0]) / 4, (pts[i - 1][1] + p[1] * 2 + pts[i + 1][1]) / 4] : p);
      return pts;
    };
    return { dist, line };
  }
  // Hajóutak a rakparttól a térkép széléig, térképoldalanként a legrövidebb.
  function routesFrom(node) {
    const W = City.W, H = City.H, { depth, exits } = waters(), { dist, line } = explore(node);
    const sides = new Map();
    for (const e of exits) {
      if (!dist.has(e)) continue;
      const x = e % W, y = e / W | 0, side = y === 0 ? 'n' : y === H - 1 ? 's' : x === 0 ? 'w' : 'e';
      const score = dist.get(e) - depth[e] * 6;
      if (!sides.has(side) || score < sides.get(side).score) sides.set(side, { e, score, out: { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }[side] });
    }
    return [...sides.values()].map(({ e, out }) => {
      const pts = line(e);
      const [ex, ey] = pts[pts.length - 1];
      return pts.concat([[ex + out[0] * 90, ey + out[1] * 90], [ex + out[0] * 220, ey + out[1] * 220]]);
    });
  }

  // A rakparttól kifelé vezető út; befelé ugyanez fordítva. A hajó a menetirány szerinti jobb oldalon halad.
  function voyage(q, route, inbound) {
    const [bx, by] = q.berth, wide = 11;
    const far = route.filter(([x, y]) => Math.hypot(x - bx, y - by) > 80);
    const [fx, fy] = far[Math.min(3, far.length - 1)] || route[route.length - 1];
    const sign = (fx - bx) * q.along[0] + (fy - by) * q.along[1] >= 0 ? 1 : -1;
    const near = [[0, 0], [22, 0], [46, 7]].map(([a, o]) => [bx + q.along[0] * a * sign - q.out[0] * 0 + q.out[0] * o, by + q.along[1] * a * sign + q.out[1] * o]);
    const lane = far.map(([x, y], i) => {
      const [ax, ay] = far[Math.max(0, i - 1)], [cx, cy] = far[Math.min(far.length - 1, i + 1)], len = Math.hypot(cx - ax, cy - ay) || 1, side = inbound ? -1 : 1;
      return [x - (cy - ay) / len * wide * side, y + (cx - ax) / len * wide * side];
    });
    let pts = near.concat(lane);
    for (let round = 0; round < 2; round++) {          // a sarkok lekerekítése
      const out = [pts[0], pts[1]];
      for (let i = 1; i < pts.length - 1; i++) { const [a, b] = [pts[i], pts[i + 1]]; out.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]); }
      out.push(pts[pts.length - 1]);
      pts = out;
    }
    const list = pts.map(([x, y]) => { const d = Math.hypot(x - bx, y - by); return { x, y, v: Math.min(62, 7 + d * .3) }; });
    return track(inbound ? list.reverse() : list);
  }

  function updateSea(dt) {
    for (const [key, h] of harbours) {
      if (h.ship || Sim.now < h.next) continue;
      if (!ready(key) || !h.routes.length) { h.next = Sim.now + 3; continue; }
      const way = Math.random() * h.routes.length | 0, t = voyage(h.quay, h.routes[way], true), [a, b] = t.pts;
      h.ship = { key, way, cargo: SEA[h.kind].cargo, color: pick(COLORS), phase: 'arriving', track: t, x: a.x, y: a.y, angle: Math.atan2(b.y - a.y, b.x - a.x), until: 0, seed: Math.random() * 1000 | 0 };
      ships.push(h.ship);
    }
    for (const s of ships) {
      const h = harbours.get(s.key);
      if (s.phase === 'docked') {
        if (Sim.now < s.until) continue;
        // ha lehet, a túloldalon hagyja el a várost
        const way = h.routes.length > 1 ? (s.way + 1) % h.routes.length : s.way;
        s.track = voyage(h.quay, h.routes[way], false);
        s.phase = 'leaving';
        if (Renderer.sees(s.x, s.y)) Sound.play('horn');
        continue;
      }
      if (!advance(s, dt, 1.1)) continue;
      if (s.phase === 'leaving') { s.gone = true; h.ship = null; h.next = Sim.now + rnd(...SEA[h.kind].every); continue; }
      s.phase = 'docked';
      s.until = Sim.now + rnd(14, 24);
      h.served++;
      if (s.cargo) trade(s.key);
      else visitors(s.key, SEA[h.kind].guests, ['fromPort', 'toVisit', 'toPort']);
    }
    ships = ships.filter(s => !s.gone);
  }

  // A teherkikötőből teherautók viszik szét az árut, a gyárak pedig ide küldik az exportot.
  function trade(key) {
    const customers = [], factories = [];
    for (const [k, b] of Sim.buildings) if (b.done && b.dock && !b.structure) { customers.push(k); if (b.type === 'ind') factories.push(k); }
    for (let n = 0; n < SEA.cargoPort.trucks && customers.length; n++) Sim.ship(key, pick(customers));
    if (factories.length) Sim.ship(pick(factories), key);
  }

  /* --- közös --- */
  function sync() {
    links.clear();
    const same = (map, make) => {
      const out = new Map();
      for (const [key, s] of state.structures) {
        const old = map.get(key);
        const item = old && old.kind === s.kind && old.dir === s.dir ? old : make(s);
        if (item) out.set(key, item);
      }
      return out;
    };
    airports = same(airports, s => AIR[s.kind] ? { kind: s.kind, dir: s.dir, stands: AIR[s.kind].stands.map(() => null), runway: null, next: Sim.now + rnd(2, 6), served: 0 } : null);
    planes = planes.filter(p => airports.get(p.key)?.stands[p.stand] === p || (p.phase === 'leaving' && p.alt > 20 && airports.has(p.key)));
    harbours = same(harbours, s => SEA[s.kind] ? { kind: s.kind, dir: s.dir, ship: null, next: Sim.now + rnd(1, 4), served: 0, routes: [], nav: null } : null);
    for (const [key, h] of harbours) {
      const water = waters();
      if (h.nav === water) continue;            // a víz nem változott, a hajó mehet tovább
      h.nav = water;
      h.quay = quay(state.structures.get(key));
      h.routes = h.quay.node === null ? [] : routesFrom(h.quay.node);
      h.ship = null;
    }
    ships = ships.filter(s => harbours.get(s.key)?.ship === s);
  }
  function update(dt) {
    if (airports.size) updateAir(dt);
    if (harbours.size) updateSea(dt);
  }
  function reset() {
    planes = [];
    ships = [];
    airports = new Map();
    harbours = new Map();
    nav = null;
    links.clear();
  }

  // Miért nem működik? null = üzemel.
  function trouble(key) {
    if (!ready(key)) return 'portNoRoad';
    const port = airports.get(key), h = harbours.get(key);
    if (h) return h.routes.length ? null : 'portNoSea';
    if (!port) return null;
    return grounded() ? 'airWeather' : curfew(port.kind) ? 'airCurfew' : null;
  }
  const working = (map, blocked) => [...map.keys()].filter(k => !blocked.includes(trouble(k)));

  Sim.extensions.push({ sync, update, reset });

  return {
    KINDS, trouble, reaches, waters, quay, explore, track, advance,
    // havi bevétel teljes kihasználtsággal; az időjárás miatti szünet nem számít
    income: () => working(airports, ['portNoRoad']).reduce((n, k) => n + AIR[airports.get(k).kind].income, 0) + working(harbours, ['portNoRoad', 'portNoSea']).reduce((n, k) => n + SEA[harbours.get(k).kind].income, 0),
    served: key => (airports.get(key) || harbours.get(key))?.served || 0,
    present: key => airports.has(key) ? airports.get(key).stands.filter(p => p?.phase === 'parked').length : harbours.get(key)?.ship?.phase === 'docked' ? 1 : 0,
    get planes() { return planes; },
    get ships() { return ships; },
    get airports() { return airports; },
    get harbours() { return harbours; },
  };
})();
