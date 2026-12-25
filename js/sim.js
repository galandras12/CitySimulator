'use strict';
/* Élő város: napszak, fokozatos építkezés, lakók napirendje, autós forgalom, ablakfények.
   Az időzítések "szimulációs másodpercben" értendők (szünet és gyorsítás is hat rájuk). */
const Sim = (() => {
  const { W, CELL, ROADS, state, idx, inside, hash, DIRS } = City;
  const MINUTES_PER_SECOND = 6;   // egy teljes nap 4 perc (1×)
  const MAX_CARS = 350;
  const SPEED = { street: 2.2, side: 2.8, big: 3.4, main: 4, multilane: 4.8, highway: 7 }; // mező/s
  const LANES = { street: [2], side: [2.6], big: [3.6], main: [4], multilane: [3.4, 7.6], highway: [5.4, 9.4] };
  const CAR_COLORS = ['#e53935', '#1e88e5', '#ffffff', '#37474f', '#fbc02d', '#43a047', '#8e24aa', '#90a4ae'];

  let now = 0;                    // szimulációs másodperc
  let minutes = 390;              // 06:30
  let day = 0;
  const buildings = new Map();    // mező -> { type, start, duration, done, residents, windows }
  let cars = [];
  let graph = new Map(), routes = new Map(), access = new Map();
  let seenVersion = -1, instantNext = true;

  const rnd = (a, b) => a + Math.random() * (b - a);
  const seeded = (i, salt, a, b) => a + hash(i, salt) * (b - a);
  const center = i => [(i % W + .5) * CELL, ((i / W | 0) + .5) * CELL];

  /* --- napszak --- */
  const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  // 0 = nappal, 1 = éjszaka (hajnal 5–7, szürkület 18–20 óra)
  const darkness = () => minutes < 720 ? 1 - smooth((minutes - 300) / 120) : smooth((minutes - 1080) / 120);
  function setTime(m) { minutes = ((m % 1440) + 1440) % 1440; }

  /* --- épületek és lakók --- */
  // Épületrészek a mező bal felső sarkához képest: [x, y, szélesség, magasság]
  function footprint(i, type) {
    const r = hash(i, 1);
    if (type === 'com') return [[2, 3, CELL - 4, CELL - 6]];
    if (type === 'ind') return [[1.5, 2, CELL - 3, CELL - 5]];
    if (r < .5) return [[4, 5, CELL - 9, CELL - 11]];
    if (r < .8) return [[3, 3, 8, CELL - 6], [13, 6, 8, 11]];
    return [[4, 4, 14, 8], [4, 12, 8, 8]];
  }

  function makeResidents(i) {
    const list = [];
    const count = hash(i, 20) < .45 ? 2 : 1;
    for (let k = 0; k < count; k++) {
      const s = 30 + k * 10;
      const wake = seeded(i, s, 300, 430);
      const stays = hash(i, s + 1) < .12;
      list.push({
        home: i, wake,
        out: wake + seeded(i, s + 2, 20, 150),
        back: seeded(i, s + 3, 900, 1170),
        bed: seeded(i, s + 4, 1270, 1530),            // 21:10 – 01:30
        stays,
        errand: stays ? seeded(i, s + 5, 570, 780) : hash(i, s + 6) < .3 ? seeded(i, s + 5, 1180, 1250) : null,
        at: 'home', place: i, job: null, car: null, wait: null,
      });
    }
    return list;
  }

  // Ablakok a házrészek oldalain.
  function makeWindows(i) {
    const spots = [];
    for (const [x, y, w, h] of footprint(i, 'res')) {
      spots.push([x + w * .3, y + h - .6], [x + w * .72, y + h - .6], [x + .6, y + h * .4], [x + w - .6, y + h * .55], [x + w * .5, y + .6]);
    }
    const [cx, cy] = [(i % W) * CELL, (i / W | 0) * CELL];
    return spots
      .map((p, n) => ({ x: cx + p[0], y: cy + p[1], n }))
      .filter(wn => wn.n % 5 === 0 || hash(i, 60 + wn.n) < .4)
      .map(wn => Object.assign(wn, { dusk: seeded(i, 80 + wn.n, .25, .8), on: false, glow: 0, timer: null }));
  }

  function syncBuildings(instant) {
    const { developed } = City.derived();
    for (const [i, b] of buildings)
      if (!developed.has(i) || state.zones.get(i) !== b.type) buildings.delete(i);
    for (const i of developed) {
      if (buildings.has(i)) continue;
      const type = state.zones.get(i);
      buildings.set(i, {
        type,
        start: instant ? -100 : now + rnd(.3, 7),
        duration: instant ? 1 : type === 'res' ? rnd(6, 9) : rnd(8, 12),
        done: instant,
        residents: type === 'res' ? makeResidents(i) : null,
        windows: type === 'res' ? makeWindows(i) : null,
      });
    }
  }

  const progress = b => b.done ? 1 : Math.max(0, Math.min(1, (now - b.start) / b.duration));

  /* --- úthálózat és útvonalkeresés --- */
  function rebuildGraph() {
    graph = new Map();
    routes = new Map();
    access = new Map();
    const add = (a, b, type, len) => {
      if (!graph.has(a)) graph.set(a, []);
      graph.get(a).push({ to: b, type, cost: len / SPEED[type] });
    };
    for (const [key, type] of state.roads) {
      const a = key >> 2, [dx, dy] = DIRS[key & 3], b = a + dx + dy * W, len = Math.hypot(dx, dy);
      add(a, b, type, len);
      add(b, a, type, len);
    }
  }

  // Az épülethez legközelebbi (nem autópálya) útcsomópont, legfeljebb 2 mezőre.
  function accessNode(i) {
    if (access.has(i)) return access.get(i);
    const x = i % W, y = i / W | 0;
    let best = null, bestD = Infinity;
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        if (!inside(x + dx, y + dy)) continue;
        const n = idx(x + dx, y + dy), d = Math.hypot(dx, dy);
        if (d < bestD && graph.has(n) && graph.get(n).some(e => e.type !== 'highway')) { best = n; bestD = d; }
      }
    access.set(i, best);
    return best;
  }

  // Dijkstra, menetidőre optimalizálva: a forgalom a gyorsabb utakra terelődik.
  function findRoute(from, to) {
    const cacheKey = from * 100000 + to;
    if (routes.has(cacheKey)) return routes.get(cacheKey);
    const dist = new Map([[from, 0]]), prev = new Map(), heap = [[0, from]];
    const push = item => {
      let n = heap.push(item) - 1;
      while (n > 0) {
        const p = (n - 1) >> 1;
        if (heap[p][0] <= item[0]) break;
        heap[n] = heap[p]; n = p;
      }
      heap[n] = item;
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        let n = 0;
        for (;;) {
          let c = 2 * n + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
          if (heap[c][0] >= last[0]) break;
          heap[n] = heap[c]; n = c;
        }
        heap[n] = last;
      }
      return top;
    };
    let found = from === to;
    while (heap.length && !found) {
      const [d, node] = pop();
      if (d > dist.get(node)) continue;
      if (node === to) { found = true; break; }
      for (const e of graph.get(node) || []) {
        const nd = d + e.cost;
        if (nd < (dist.has(e.to) ? dist.get(e.to) : Infinity)) {
          dist.set(e.to, nd);
          prev.set(e.to, { node, type: e.type });
          push([nd, e.to]);
        }
      }
    }
    let route = null;
    if (found) {
      route = [];
      for (let n = to; n !== from; n = prev.get(n).node) route.push({ node: n, type: prev.get(n).type });
      route.reverse();
    }
    routes.set(cacheKey, route);
    return route;
  }

  /* --- autók --- */
  // A sávközépen haladó töröttvonal; a szakaszvégek levágása lekerekíti a kanyarokat.
  function drivePoints(startPos, fromNode, route, endPos, lane) {
    const pts = [{ x: startPos[0], y: startPos[1], v: 1.6 }];
    let node = fromNode;
    for (const step of route) {
      const [ax, ay] = center(node), [bx, by] = center(step.node);
      const len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len;
      const offs = LANES[step.type], off = offs[lane % offs.length], trim = Math.min(7, len / 3);
      for (const [px, py, s] of [[ax, ay, trim], [bx, by, -trim]])
        pts.push({ x: px + ux * s - uy * off, y: py + uy * s + ux * off, v: SPEED[step.type] });
      node = step.node;
    }
    pts.push({ x: endPos[0], y: endPos[1], v: 1.6 });
    return pts;
  }

  function startTrip(person, dest, placeType) {
    if (cars.length >= MAX_CARS) return false;
    const a = accessNode(person.place), b = accessNode(dest);
    if (a === null || b === null) return false;
    const route = findRoute(a, b);
    if (!route) return false;
    const lane = Math.random() * 2 | 0;
    const car = {
      person, from: person.place, dest, toType: placeType, fromType: person.at, lane, route,
      pts: drivePoints(center(person.place), a, route, center(dest), lane),
      seg: 0, t: 0, factor: rnd(.85, 1.15),
      color: CAR_COLORS[Math.floor(hash(person.home, 99) * CAR_COLORS.length)],
      x: 0, y: 0, angle: 0, done: false,
    };
    [car.x, car.y] = center(person.place);
    person.car = car;
    cars.push(car);
    return true;
  }

  function arrive(car) {
    car.done = true;
    car.person.car = null;
    car.person.at = car.toType;
    car.person.place = car.dest;
  }

  function moveCar(car, dt) {
    let left = dt;
    while (left > 0) {
      const a = car.pts[car.seg], b = car.pts[car.seg + 1];
      if (!b) { arrive(car); return; }
      const len = Math.hypot(b.x - a.x, b.y - a.y) || .001;
      const speed = b.v * CELL * car.factor, need = (len - car.t) / speed;
      if (need <= left) { left -= need; car.seg++; car.t = 0; }
      else { car.t += speed * left; left = 0; }
      const k = car.t / len;
      const p = car.pts[car.seg], q = car.pts[car.seg + 1];
      if (!q) { car.x = p.x; car.y = p.y; }
      else {
        car.x = p.x + (q.x - p.x) * k;
        car.y = p.y + (q.y - p.y) * k;
        if (q.x !== p.x || q.y !== p.y) car.angle = Math.atan2(q.y - p.y, q.x - p.x);
      }
    }
  }

  // Útbontás/építés után minden autó az aktuális helyétől újratervez.
  function replanCars() {
    for (const car of cars) {
      const nearest = idx(Math.floor(car.x / CELL), Math.floor(car.y / CELL));
      const from = graph.has(nearest) ? nearest : accessNode(nearest);
      const to = accessNode(car.dest);
      const route = from !== null && to !== null ? findRoute(from, to) : null;
      if (!route) { arrive(car); continue; }
      car.route = route;
      car.pts = drivePoints([car.x, car.y], from, route, center(car.dest), car.lane);
      car.seg = 0; car.t = 0;
    }
  }

  /* --- napirend --- */
  function desired(p) {
    if (p.errand !== null && minutes >= p.errand && minutes < p.errand + 75) return 'shop';
    if (!p.stays && minutes >= p.out && minutes < p.back) return 'work';
    return 'home';
  }
  const awake = p => (minutes >= p.wake && minutes < p.bed) || minutes + 1440 < p.bed;

  const exists = (i, type) => { const b = buildings.get(i); return b && b.done && (type ? b.type === type : true); };

  function pickDestination(person, want, workplaces, shops) {
    if (want === 'home') return person.home;
    if (want === 'work' && person.job !== null && exists(person.job) && buildings.get(person.job).type !== 'res') return person.job;
    const list = want === 'shop' ? shops : workplaces;
    const from = accessNode(person.place);
    for (let n = 0; n < 6 && list.length && from !== null; n++) {
      const i = list[Math.random() * list.length | 0], to = accessNode(i);
      if (to !== null && findRoute(from, to)) {
        if (want === 'work') person.job = i;
        return i;
      }
    }
    return null;
  }

  function updateResidents() {
    const workplaces = [], shops = [];
    for (const [i, b] of buildings) {
      if (!b.done || b.type === 'res') continue;
      workplaces.push(i);
      if (b.type === 'com') shops.push(i);
    }
    for (const b of buildings.values()) {
      if (!b.done || !b.residents) continue;
      for (const p of b.residents) {
        if (p.car) continue;
        if (p.at !== 'home' && !exists(p.place)) { p.at = 'home'; p.place = p.home; }
        const want = desired(p);
        if (want === p.at) { p.wait = null; continue; }
        if (p.wait === null) { p.wait = now + rnd(0, 6); continue; }
        if (now < p.wait) continue;
        const dest = pickDestination(p, want, workplaces, shops);
        if (dest === null || !startTrip(p, dest, want)) p.wait = now + rnd(5, 12); // most nem megy, később újrapróbálja
        else p.wait = null;
      }
    }
  }

  // Minden ablak saját késleltetéssel kapcsol, ezért nem egyszerre gyulladnak ki a fények.
  function updateWindows(dt) {
    const dark = darkness();
    for (const [i, b] of buildings) {
      if (!b.windows || !b.done) continue;
      const occupied = b.residents.some(p => !p.car && p.at === 'home' && awake(p));
      for (const w of b.windows) {
        const wanted = occupied && dark > w.dusk && (w.n === 0 || hash(i * 31 + w.n, day) < .7);
        if (wanted === w.on) w.timer = null;
        else if (w.timer === null) w.timer = now + rnd(.3, 7);
        else if (now >= w.timer) { w.on = wanted; w.timer = null; }
        w.glow = Math.max(0, Math.min(1, w.glow + (w.on ? dt : -dt) * 2));
      }
    }
  }

  /* --- fő ciklus --- */
  function sync() {
    if (seenVersion === state.version) return;
    seenVersion = state.version;
    rebuildGraph();
    syncBuildings(instantNext);
    instantNext = false;
    cars = cars.filter(c => {
      const ok = buildings.has(c.person.home) && buildings.has(c.dest);
      if (!ok) { c.done = true; c.person.car = null; c.person.at = 'home'; c.person.place = c.person.home; }
      return ok;
    });
    replanCars();
    cars = cars.filter(c => !c.done);
  }

  function update(dt) {
    sync();
    now += dt;
    const next = minutes + dt * MINUTES_PER_SECOND;
    if (next >= 1440) day++;
    setTime(next);
    for (const b of buildings.values()) if (!b.done && now >= b.start + b.duration) b.done = true;
    updateResidents();
    for (const car of cars) moveCar(car, dt);
    cars = cars.filter(c => !c.done);
    updateWindows(dt);
  }

  // Új játék vagy betöltés után: a meglévő épületek készen állnak.
  function reset() {
    buildings.clear();
    cars = [];
    instantNext = true;
    seenVersion = -1;
    setTime(state.time);
    sync();
  }

  // A kijelzőn látható, már elkészült épületek alapján.
  function stats() {
    let population = 0, jobs = 0;
    for (const [i, b] of buildings) {
      if (!b.done) continue;
      if (b.type === 'res') population += 3 + Math.floor(hash(i, 7) * 8);
      else jobs += b.type === 'com' ? 6 : 10;
    }
    return { population, jobs, cars: cars.length, meters: City.derived().meters };
  }

  return {
    buildings, footprint, progress, update, reset, sync, stats, darkness, setTime,
    get minutes() { return minutes; },
    get cars() { return cars; },
    get now() { return now; },
  };
})();
