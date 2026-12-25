'use strict';
/* Élő város: napszak, fokozatos építkezés, lakók napirendje, autós forgalom, ablakfények.
   Az időzítések "szimulációs másodpercben" értendők (szünet és gyorsítás is hat rájuk). */
const Sim = (() => {
  const { CELL, state, idx, inside, hash, DIRS } = City;
  const MINUTES_PER_SECOND = 6;   // egy teljes nap 4 perc (1×)
  const MAX_CARS = 350;
  const TRIPS_PER_STEP = 3;         // útvonaltervezési keret, hogy nagy városban se akadjon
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
  const center = i => [(i % City.W + .5) * CELL, ((i / City.W | 0) + .5) * CELL];

  /* --- napszak --- */
  const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  // 0 = nappal, 1 = éjszaka (hajnal 5–7, szürkület 18–20 óra)
  const darkness = () => minutes < 720 ? 1 - smooth((minutes - 300) / 120) : smooth((minutes - 1080) / 120);
  function setTime(m) { minutes = ((m % 1440) + 1440) % 1440; }

  /* --- épületek és lakók --- */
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

  // Lakóházak ablakai világkoordinátában.
  function makeWindows(i, lot, plan) {
    return plan.windows
      .map((w, n) => { const [x, y] = Lots.toWorld(lot, w.u, w.v); return { x, y, n }; })
      .filter(w => w.n % 5 === 0 || hash(i, 60 + w.n) < .4)
      .map(w => Object.assign(w, { dusk: seeded(i, 80 + w.n, .25, .8), on: false, glow: 0, timer: null }));
  }

  function syncBuildings(instant) {
    City.derived(); // frissíti a telkeket
    for (const [i, b] of buildings) {
      const l = state.lots.get(i);
      if (l !== b.lot && !(l && l.x === b.lot.x && l.y === b.lot.y && l.w === b.lot.w && l.h === b.lot.h && l.dir === b.lot.dir && l.type === b.type)) buildings.delete(i);
    }
    for (const [i, lot] of state.lots) {
      if (buildings.has(i)) continue;
      const type = lot.type, plan = Lots.plan(lot, i);
      const [hu, hv] = [plan.drive.u, plan.drive.v];
      buildings.set(i, {
        type, lot, plan,
        cells: lot.w * lot.h,
        drive: Lots.toWorld(lot, hu, hv),             // parkolóhely a telken
        mouth: Lots.toWorld(lot, hu, plan.D / 2),     // a bejáró és az utca találkozása
        start: instant ? -100 : now + rnd(.3, 7),
        duration: instant ? 1 : type === 'res' ? rnd(6, 9) : rnd(8, 12),
        done: instant,
        residents: type === 'res' ? makeResidents(i) : null,
        windows: type === 'res' ? makeWindows(i, lot, plan) : null,
      });
    }
  }

  const progress = b => b.done ? 1 : Math.max(0, Math.min(1, (now - b.start) / b.duration));

  /* --- úthálózat és útvonalkeresés --- */
  function rebuildGraph() {
    graph = new Map();
    routes = new Map();
    access = new Map();
    const W = City.W;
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

  // Az a közúti csomópont, amelyre az épület kocsibejárója nyílik.
  function accessNode(i) {
    if (access.has(i)) return access.get(i);
    const b = buildings.get(i);
    let node = null;
    if (b) {
      const [fx, fy] = Lots.FRONT[b.lot.dir];
      const x = Math.floor((b.mouth[0] + fx * 2) / CELL), y = Math.floor((b.mouth[1] + fy * 2) / CELL);
      if (inside(x, y) && graph.has(idx(x, y))) node = idx(x, y);
    }
    access.set(i, node);
    return node;
  }

  // Egy tetszőleges pont közelében lévő útcsomópont (újratervezéshez).
  function nearestNode(px, py) {
    const x = Math.floor(px / CELL), y = Math.floor(py / CELL);
    for (let r = 0; r <= 2; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++)
          if (inside(x + dx, y + dy) && graph.has(idx(x + dx, y + dy))) return idx(x + dx, y + dy);
    return null;
  }

  // Dijkstra, menetidőre optimalizálva: a forgalom a gyorsabb utakra terelődik.
  function findRoute(from, to) {
    const cacheKey = from * City.W * City.H + to;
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
    const src = buildings.get(person.place), dst = buildings.get(dest);
    const pts = drivePoints(src.mouth, a, route, dst.mouth, lane);
    pts.unshift({ x: src.drive[0], y: src.drive[1], v: 1.2 });
    pts.push({ x: dst.drive[0], y: dst.drive[1], v: 1.2 });
    const car = {
      person, from: person.place, dest, toType: placeType, fromType: person.at, lane, route, start: a,
      pts,
      seg: 0, t: 0, factor: rnd(.85, 1.15),
      color: CAR_COLORS[Math.floor(hash(person.home, 99) * CAR_COLORS.length)],
      x: 0, y: 0, angle: 0, done: false,
    };
    [car.x, car.y] = src.drive;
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
    // csak azt az autót kell áttervezni, amelynek az útja megszűnt vagy más típusú lett
    const intact = car => {
      let node = car.start;
      return car.route.every(step => {
        const ok = (graph.get(node) || []).some(e => e.to === step.node && e.type === step.type);
        node = step.node;
        return ok;
      });
    };
    for (const car of cars) {
      if (intact(car)) continue;
      const from = nearestNode(car.x, car.y), to = accessNode(car.dest);
      const route = from !== null && to !== null ? findRoute(from, to) : null;
      if (!route) { arrive(car); continue; }
      const dst = buildings.get(car.dest);
      car.route = route;
      car.start = from;
      car.pts = drivePoints([car.x, car.y], from, route, dst.mouth, car.lane);
      car.pts.push({ x: dst.drive[0], y: dst.drive[1], v: 1.2 });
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
    let budget = TRIPS_PER_STEP;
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
        if (now < p.wait || budget <= 0 || cars.length >= MAX_CARS) continue;
        budget--;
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

  // A már elkészült épületek alapján.
  function stats() {
    let population = 0, jobs = 0;
    for (const [i, b] of buildings) {
      if (!b.done) continue;
      if (b.type === 'res') population += 3 + Math.floor(hash(i, 7) * 8);
      else jobs += Math.ceil(b.cells * (b.type === 'com' ? 4.5 : 7));
    }
    return { population, jobs, cars: cars.length, meters: City.derived().meters };
  }

  return {
    buildings, progress, update, reset, sync, stats, darkness, setTime,
    get minutes() { return minutes; },
    get cars() { return cars; },
    get now() { return now; },
  };
})();
