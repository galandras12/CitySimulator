'use strict';
/* Élő város: napszak, építkezés, beköltözés, lakók napirendje, parkolás, forgalom (autó, teherautó,
   gyalogos, kerékpár), szállítás és látogatók. A taxi és a busz a transit.js-ben van.
   Az időzítések "szimulációs másodpercben" értendők (szünet és gyorsítás is hat rájuk). */
const Sim = (() => {
  const { CELL, ROADS, state, idx, inside, hash, DIRS } = City;
  const MINUTES_PER_SECOND = 6;   // egy teljes nap 4 perc (1×)
  const MAX_VEHICLES = 300, MAX_PEOPLE = 150, MAX_TRUCKS = 40, MAX_VISITORS = 40;
  const TRIPS_PER_STEP = 3;       // útvonaltervezési keret, hogy nagy városban se akadjon
  const SPEED = { street: 2.2, side: 2.8, big: 3.4, main: 4, multilane: 4.8, highway: 7 }; // mező/s
  const LANES = { street: [2], side: [2.6], big: [3.6], main: [4], multilane: [3.4, 7.6], highway: [5.4, 9.4] };
  const BUS_LANE = { big: 8.4, main: 9, multilane: 7.9 };   // a buszsáv közepe
  const FOOT_SPEED = { walk: 1.1, bike: 2.1 };
  const WALK_LIMIT = 14, BIKE_LIMIT = 40; // mező
  const COLORS = ['#e53935', '#1e88e5', '#eceff1', '#37474f', '#90a4ae', '#43a047', '#8e24aa', '#6d4c41', '#00897b', '#fb8c00'];
  const BODIES = ['sedan', 'hatch', 'wagon', 'suv', 'pickup'];

  let now = 0, minutes = 390, day = 0;
  const buildings = new Map();    // mező -> épület (telek vagy közlekedési épület)
  let movers = [];                // minden mozgó: jármű, gyalogos, kerékpáros
  let visitors = [];
  let graph = new Map(), routes = new Map(), liveRoutes = new Map(), access = new Map(), gateways = [];
  let lightAxis = new Map(), traffic = new Map();
  let seenVersion = -1, instantNext = true, nextVisitor = 10;
  const DRIVING = ['car', 'truck', 'taxi', 'bus', 'garbage', 'post', 'service', 'tram'];
  const LENGTHS = { sedan: 9.4, hatch: 7.8, wagon: 10, suv: 9.4, pickup: 10.4, taxi: 9.4, van: 11, post: 11, truck: 15, semi: 22, bus: 20, garbage: 14, ambulance: 11, police: 9.4, firetruck: 17, hearse: 11, plow: 14, repair: 11, tram: 30 };
  const RING = 10.5, RING_GATE = 14, FOOT_RING = 17.5;   // körforgalom: a körsáv, a behajtás és a gyalogosok sugara (világ-képpont)
  const PARKING = new Set(['parkSmall', 'parkMedium', 'parkLarge', 'garage', 'underground']);
  const PARKING_REACH = 14;       // ennyi mezőn belül keres nyilvános parkolót
  const extensions = [];          // transit.js: { sync, update, reset }

  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = list => list[Math.random() * list.length | 0];
  const seeded = (i, salt, a, b) => a + hash(i, salt) * (b - a);
  const center = i => [(i % City.W + .5) * CELL, ((i / City.W | 0) + .5) * CELL];

  /* --- napszak --- */
  const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  // 0 = nappal, 1 = éjszaka (hajnal 5–7, szürkület 18–20 óra)
  // a napkelte és napnyugta az évszakkal változik (seasons.js)
  const darkness = () => {
    const [rise, set] = Seasons.sun();
    return minutes < 720 ? 1 - smooth((minutes - rise + 60) / 120) : smooth((minutes - set + 60) / 120);
  };
  function setTime(m) { minutes = ((m % 1440) + 1440) % 1440; }

  /* --- épületek --- */
  function makeResidents(i) {
    const list = [];
    const count = hash(i, 20) < .45 ? 2 : 1;
    for (let k = 0; k < count; k++) {
      const s = 30 + k * 10;
      const wake = seeded(i, s, 300, 430);
      const stays = hash(i, s + 1) < .12;
      const night = !stays && hash(i, s + 11) < .14;    // éjszakai műszakban dolgozik
      list.push({
        home: i, wake, night, salt: s,
        out: night ? seeded(i, s + 2, 1260, 1340) : wake + seeded(i, s + 2, 20, 150),
        back: night ? seeded(i, s + 3, 330, 420) : seeded(i, s + 3, 900, 1170),
        bed: seeded(i, s + 4, 1270, 1530),            // 21:10 – 01:30
        stays,
        errand: stays ? seeded(i, s + 5, 570, 780) : !night && hash(i, s + 6) < .3 ? seeded(i, s + 5, 1180, 1250) : null,
        // a lakosok kb. negyedének nincs autója: gyalog, biciklivel, busszal vagy taxival jár
        car: hash(i, s + 7) < .73 ? { body: BODIES[hash(i, s + 8) * BODIES.length | 0], color: COLORS[hash(i, s + 9) * COLORS.length | 0] } : null,
        bikes: hash(i, s + 10) < .5,
        at: 'home', place: i, job: null, busy: false, wait: null, carAt: null, slot: null,
      });
    }
    // a házak egy részében tanuló is lakik: iskolaidőben a kijelölt iskolájába jár
    if (hash(i, 41) < .45) {
      list.push({
        home: i, wake: 400, night: false, salt: 50, out: seeded(i, 43, 435, 480), back: seeded(i, 44, 800, 930), bed: seeded(i, 45, 1230, 1300),
        stays: true, errand: null, car: null, bikes: hash(i, 46) < .4, student: true,   // hogy melyik iskolába, azt a ház lakóinak életkora adja
        at: 'home', place: i, job: null, busy: false, wait: null, carAt: null, slot: null,
      });
    }
    return list;
  }

  function makeWindows(i, lot, plan) {
    return plan.windows
      .map((w, n) => { const [x, y] = Lots.toWorld(lot, w.u, w.v); return { x, y, n }; })
      .filter(w => w.n % 5 === 0 || hash(i, 60 + w.n) < .4)
      .map(w => Object.assign(w, { dusk: seeded(i, 80 + w.n, .25, .8), on: false, glow: 0, timer: null }));
  }

  // Telek vagy közlekedési épület közös adatai: parkolóhelyek, kapu, utcai csatlakozás.
  function makeBuilding(lot, type, plan, instant) {
    const world = s => {
      const [x, y] = Lots.toWorld(lot, s.u, s.v);
      return { x, y, angle: (s.a || 0) + Lots.ANGLE[lot.dir], hidden: !!s.hidden, car: null };
    };
    const isRes = type === 'res';
    return {
      type, lot, plan,
      cells: lot.w * lot.h,
      slots: plan.slots.map(world),
      dock: plan.dock ? world(plan.dock) : null,
      truck: null,                                   // a rakodónál álló teherautó
      gate: Lots.toWorld(lot, plan.drive.u, plan.drive.v),
      mouth: Lots.toWorld(lot, plan.drive.u, plan.D / 2),
      start: instant ? -100 : now + rnd(.3, 7),
      duration: instant ? 1 : isRes ? rnd(6, 9) : rnd(8, 12),
      done: instant,
      occupied: instant, movingIn: false, retry: 0,
      nextDelivery: now + rnd(15, 60), nextShipment: now + rnd(10, 40),
    };
  }

  const sameLot = (a, b) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h && a.dir === b.dir;

  /* Az átlós út két mező közös sarkán halad át: ahol épület sarka esik oda, a telekből levágódik az út széle.
     corners: rácspontonként a levágott befogó hossza képpontban. */
  let corners = null;
  function diagonals() {
    const W1 = City.W + 1, out = new Float32Array(W1 * (City.H + 1));
    const mark = (key, width) => {
      const d = key & 3;
      if (d !== 1 && d !== 3) return;
      const i = key >> 2, p = ((i / City.W | 0) + 1) * W1 + i % City.W + (d === 1 ? 1 : 0);
      out[p] = Math.max(out[p], (width / 2 + 3) * Math.SQRT2);
    };
    for (const key of state.roads.keys()) mark(key, City.widthOf(key));
    // derékszögű ív belső oldalán a széles út a telek sarkába érne; az ív a sarokponttól 8,5 képpontra halad
    for (const [n, sx, sy, key] of Curves.corners()) {
      const leg = (City.widthOf(key) / 2 + 3 - 8.5) * Math.SQRT2, p = ((n / City.W | 0) + (sy > 0 ? 1 : 0)) * W1 + n % City.W + (sx > 0 ? 1 : 0);
      if (leg > 0) out[p] = Math.max(out[p], leg);
    }
    for (const key of state.rails) mark(key, 15);
    for (const key of state.paths) mark(key, 6);
    return out;
  }
  function cutCorners(b) {
    const { x, y, w, h } = b.lot, W1 = City.W + 1;
    let cuts = null, sum = 0;
    for (let n = 0; n < 4; n++) {
      const px = x + (n & 1 ? w : 0), py = y + (n & 2 ? h : 0), leg = corners[py * W1 + px];
      if (!leg) continue;
      (cuts ||= []).push({ sx: n & 1 ? 1 : -1, sy: n & 2 ? 1 : -1, x: px * CELL, y: py * CELL, leg });
      sum += leg * (n * 97 + 1);
    }
    if (sum === (b.cutSum || 0)) return;
    b.cutSum = sum;
    b.cuts = cuts;
    b.solids = null;
    // a parkolóhelyek és a rakodó beljebb kerülnek; ami így egymásra esne, az a garázsba
    const vertical = b.lot.dir < 2, shifted = [];
    for (const s of b.dock ? [...b.slots, b.dock] : b.slots) {
      s.home ||= { x: s.x, y: s.y, hidden: s.hidden };
      Object.assign(s, s.home);
      for (const c of cuts || []) {
        const need = c.leg + 7 + (c.x - s.x) * c.sx * -1 + (c.y - s.y) * c.sy * -1;
        if (need <= 0) continue;
        if (vertical) s.y -= c.sy * need; else s.x -= c.sx * need;
        if (s !== b.dock && shifted.some(o => Math.abs(o.x - s.x) + Math.abs(o.y - s.y) < 9)) s.hidden = true;
        shifted.push(s);
      }
    }
  }

  function syncBuildings(instant) {
    City.derived(); // frissíti a telkeket
    for (const [i, b] of buildings) {
      const l = b.structure ? state.structures.get(i) : state.lots.get(i);
      const same = l && sameLot(l, b.lot) && (b.structure ? l.kind === b.type : l.type === b.type);
      if (!same) {
        if (!b.structure) { state.levels.delete(i); state.people.delete(i); }
        b.residents?.forEach(unpark);    // a lebontott ház lakóinak autója felszabadítja a helyet
        buildings.delete(i);
      }
    }
    for (const [i, lot] of state.lots) {
      if (buildings.has(i)) continue;
      const b = makeBuilding(lot, lot.type, Lots.plan(lot, i), instant);
      if (lot.type === 'res') {
        b.residents = makeResidents(i);
        b.windows = makeWindows(i, lot, b.plan);
        if (instant && state.vacant?.has(i)) b.occupied = false;
        if (instant && b.occupied) b.residents.forEach(p => parkAt(p, b));
      }
      buildings.set(i, b);
    }
    for (const [i, s] of state.structures) {
      if (buildings.has(i)) continue;
      const b = makeBuilding(s, s.kind, Lots.structurePlan(s), true);
      b.structure = true;
      buildings.set(i, b);
    }
    corners = diagonals();
    for (const b of buildings.values()) cutCorners(b);
  }

  const progress = b => b.done ? 1 : Math.max(0, Math.min(1, (now - b.start) / b.duration));

  /* --- parkolás --- */
  const freeSlot = b => b.slots.find(s => !s.car) || null;
  // A lakó autója az adott épület szabad helyére kerül; false, ha nincs hely.
  function parkAt(person, b, slot = freeSlot(b)) {
    if (!person.car) return true;
    if (!slot) return false;
    slot.car = person.car;
    person.slot = slot;
    person.carAt = person.place = b.lot.y * City.W + b.lot.x;
    return true;
  }
  function unpark(person) {
    if (person.slot) person.slot.car = null;
    person.slot = null;
  }
  // A cél saját parkolója, ha tele van, a legközelebbi nyilvános parkoló.
  function findParking(dest) {
    const b = buildings.get(dest), own = b && freeSlot(b);
    if (own) return { key: dest, slot: own };
    const node = accessNode(dest);
    if (node === null) return null;
    let best = null, bestD = PARKING_REACH;
    for (const [key, s] of state.structures) {
      if (!PARKING.has(s.kind)) continue;
      const lot = buildings.get(key), n = accessNode(key), slot = lot && freeSlot(lot);
      if (!slot || n === null) continue;
      const d = Math.hypot(n % City.W - node % City.W, (n / City.W | 0) - (node / City.W | 0));
      if (d <= bestD) { best = { key, slot }; bestD = d; }
    }
    return best;
  }

  // Díjköteles parkolás: üzletek és nyilvános parkolók; a gyárak saját telepe ingyenes.
  const paidLot = b => PARKING.has(b.type) || b.type === 'com' || !!City.COMPANIES[b.type]?.shop;
  const paidAt = key => { const b = buildings.get(key); return !!b && paidLot(b); };
  function paidParked() {
    let n = 0;
    for (const b of buildings.values()) if (b.done && paidLot(b)) for (const s of b.slots) if (s.car && s.car !== 'reserved') n++;
    return n;
  }

  function parkingUsage() {
    let used = 0, total = 0;
    for (const b of buildings.values()) {
      if (!b.done || b.type === 'res' || (b.structure && !PARKING.has(b.type))) continue;
      total += b.slots.length;
      for (const s of b.slots) if (s.car) used++;
    }
    return { used, total };
  }

  /* --- úthálózat és útvonalkeresés --- */
  /* A felüljárón a felső út a mezőtől különböző, saját csomópontot kap (a mezők száma fölötti sorszámmal),
     így a két szint között nem lehet átkanyarodni. */
  let upperNode = new Map(), upperCell = [];
  const cellOf = node => node < City.W * City.H ? node : upperCell[node - City.W * City.H];
  const levelNode = (cell, d) => state.overpasses.get(cell) === d ? upperNode.get(cell) : cell;
  function rebuildGraph() {
    graph = new Map();
    upperCell = [...state.overpasses.keys()];
    upperNode = new Map(upperCell.map((cell, n) => [cell, City.W * City.H + n]));
    routes = new Map();
    liveRoutes = new Map();
    access = new Map();
    const W = City.W, H = City.H, edgeNodes = new Set();
    // foot: egyirányú úton szemben csak gyalog és kerékpárral lehet haladni
    const add = (a, b, type, len, foot, bike) => {
      if (!graph.has(a)) graph.set(a, []);
      graph.get(a).push({ to: b, type, len, foot, bike });
    };
    for (const [key, type] of state.roads) {
      const d = key & 3, [dx, dy] = DIRS[d], len = Math.hypot(dx, dy), i = key >> 2, j = i + dx + dy * W;
      const a = levelNode(i, d), b = levelNode(j, d);
      const bike = state.bikeways.has(key);
      add(a, b, type, len, !City.allows(key, i), bike);
      add(b, a, type, len, !City.allows(key, j), bike);
      if (type === 'highway')
        for (const n of [i, j]) {
          const x = n % W, y = n / W | 0;
          if (x === 0 || y === 0 || x === W - 1 || y === H - 1) edgeNodes.add(n);
        }
    }
    // csomópontban a rámpák kötik össze a két szintet
    for (const n of state.interchanges) { add(n, upperNode.get(n), 'main', 1.5, false, false); add(upperNode.get(n), n, 'main', 1.5, false, false); }
    indexGraph();
    gateways = [...edgeNodes];     // a térkép szélére futó autópályák: ide érkeznek kívülről
    lightAxis = new Map();
    for (const n of state.lights) {
      const e = (graph.get(n) || [])[0];
      if (e) lightAxis.set(n, Math.atan2((e.to / W | 0) - (n / W | 0), e.to % W - n % W));
    }
  }

  // Melyik irány kap zöldet: 0 vagy 1; -1 = mindkettő piros (átváltás).
  function greenGroup(node) {
    const t = (now + hash(node, 90) * 14) % 14;
    return t < 6 ? 0 : t < 7 ? -1 : t < 13 ? 1 : -1;
  }
  const groupOf = (node, angle) => Math.abs(Math.cos(angle - lightAxis.get(node))) > .72 ? 0 : 1;

  // Az a közúti csomópont, amelyre az épület kapuja nyílik.
  function accessNode(i) {
    if (access.has(i)) return access.get(i);
    const b = buildings.get(i);
    let node = null;
    if (b) {
      const [fx, fy] = Lots.FRONT[b.lot.dir], door = b.door || b.mouth;
      const x = Math.floor((door[0] + fx * 2) / CELL), y = Math.floor((door[1] + fy * 2) / CELL);
      if (inside(x, y) && graph.has(idx(x, y))) { node = idx(x, y); b.mouth = door; }
      else if (b.structure) {
        // más ponton éri az utca: a kapuhoz legközelebbi érintkezésnél lehet be- és kihajtani
        const l = b.lot, away = ([p, q]) => Math.hypot((p + .5) * CELL - door[0], (q + .5) * CELL - door[1]);
        const [cell] = City.roadCellsAt(l).filter(([p, q]) => graph.has(idx(p, q))).sort((a, c) => away(a) - away(c));
        if (cell) {
          node = idx(...cell);
          b.door = door;
          b.mouth = [Math.max(l.x * CELL, Math.min((l.x + l.w) * CELL, (cell[0] + .5) * CELL)), Math.max(l.y * CELL, Math.min((l.y + l.h) * CELL, (cell[1] + .5) * CELL))];
        }
      }
    }
    access.set(i, node);
    return node;
  }

  /* Tömbökbe rendezett úthálózat az útkereséshez: head[csomópont]..head[csomópont+1] az induló élek tartománya.
     footOnly: egyirányú út a menetiránnyal szemben.
     zone: melyik összefüggő hálózathoz tartozik a csomópont (0 = kocsival, 1 = gyalog, autópálya nélkül). */
  const TYPES = Object.keys(SPEED), HIGHWAY = TYPES.indexOf('highway');
  let head = new Int32Array(1), edgeTo = new Int32Array(0), edgeType = new Uint8Array(0), edgeLen = new Float64Array(0), footOnly = new Uint8Array(0), edgeBike = new Uint8Array(0), edgeSide = new Int32Array(0), rough = new Float32Array(0), jam = new Float32Array(0), zone = [], topSpeed = 1;
  function indexGraph() {
    const n = City.W * City.H + upperCell.length;
    let edges = 0;
    head = new Int32Array(n + 1);
    for (const [node, list] of graph) { head[node + 1] = list.length; edges += list.length; }
    for (let i = 0; i < n; i++) head[i + 1] += head[i];
    edgeTo = new Int32Array(edges); edgeType = new Uint8Array(edges); edgeLen = new Float64Array(edges); footOnly = new Uint8Array(edges); edgeBike = new Uint8Array(edges); edgeSide = new Int32Array(edges);
    rough = new Float32Array(edges).fill(1); jam = new Float32Array(edges).fill(1);
    topSpeed = SPEED.street;
    for (const [node, list] of graph) {
      let k = head[node];
      const a = cellOf(node);
      for (const e of list) {
        const b = cellOf(e.to), key = City.edgeBetween(a % City.W, a / City.W | 0, b % City.W, b / City.W | 0);
        edgeSide[k] = a === b ? -1 : key * 2 + (key >> 2 === a ? 0 : 1);   // útszakasz és menetirány
        footOnly[k] = e.foot ? 1 : 0; edgeBike[k] = e.bike ? 1 : 0; edgeTo[k] = e.to; edgeType[k] = TYPES.indexOf(e.type); edgeLen[k++] = e.len;
        if (SPEED[e.type] > topSpeed) topSpeed = SPEED[e.type];
      }
    }
    zone = [false, true].map(foot => {
      if (!foot && state.oneway.size) return loops(n);
      const out = new Int32Array(n), stack = [];
      let id = 0;
      for (const start of graph.keys()) {
        if (out[start]) continue;
        out[start] = ++id;
        stack.push(start);
        while (stack.length) {
          const node = stack.pop();
          for (let k = head[node]; k < head[node + 1]; k++) {
            if ((foot && edgeType[k] === HIGHWAY) || out[edgeTo[k]]) continue;
            out[edgeTo[k]] = id;
            stack.push(edgeTo[k]);
          }
        }
      }
      return out;
    });
  }
  /* Egyirányú utakkal: két hely akkor tartozik össze, ha oda és vissza is el lehet jutni közöttük
     (erősen összefüggő komponensek, Tarjan-algoritmus saját veremmel). Így senki sem ragad zsákutcában. */
  function loops(n) {
    const out = new Int32Array(n), order = new Int32Array(n), low = new Int32Array(n), next = new Int32Array(n), open = [], stack = [];
    let time = 0, id = 0;
    for (const start of graph.keys()) {
      if (order[start]) continue;
      stack.push(start);
      while (stack.length) {
        const node = stack[stack.length - 1];
        if (!order[node]) { order[node] = low[node] = ++time; next[node] = head[node]; open.push(node); }
        let deeper = false;
        while (next[node] < head[node + 1]) {
          const k = next[node], to = edgeTo[k];
          if (!footOnly[k]) {
            if (!order[to]) { stack.push(to); deeper = true; break; }
            if (!out[to] && low[to] < low[node]) low[node] = low[to];
          }
          next[node]++;
        }
        if (deeper) continue;
        stack.pop();
        if (low[node] !== order[node]) continue;
        id++;
        for (let m; m !== node;) { m = open.pop(); out[m] = id; }
      }
    }
    return out;
  }
  // Hány épület esik ki az egyirányú utak miatt az autós forgalomból? (oda vagy vissza nem lehet eljutni)
  function cutOff() {
    if (!state.oneway.size) return 0;
    const sizes = new Map(), nodes = [];
    for (const key of buildings.keys()) {
      const node = accessNode(key);
      if (node === null) continue;
      nodes.push(node);
      sizes.set(zone[0][node], (sizes.get(zone[0][node]) || 0) + 1);
    }
    // gyalog összefüggő városrészenként a legnagyobb autós hálózat számít elérhetőnek
    const best = new Map();
    for (const node of nodes) {
      const part = zone[1][node], id = zone[0][node];
      if (!best.has(part) || sizes.get(id) > sizes.get(best.get(part))) best.set(part, id);
    }
    return nodes.filter(node => zone[0][node] !== best.get(zone[1][node])).length;
  }
  // Van-e egyáltalán út a két csomópont között? (útkeresés nélkül eldönthető)
  const reachable = (from, to, foot = false) => from === to || (zone[+foot][from] > 0 && zone[+foot][from] === zone[+foot][to]);

  /* --- az utak pillanatnyi állapota --- */
  // rough: hó, jég, kátyú, emelkedő, elöntés; jam: torlódás. Mindkettő szorzó (1 = akadálytalan), menetirányonként.
  const SCAN = 6, FLOODED = 8;
  let queues = new Map(), jams = new Map(), scanTime = 0;
  // Az előtte haladó miatt lassuló jármű a szakaszának torlódását növeli.
  function noteQueue(m, dt) {
    const edge = m.pts[m.seg + 1]?.edge;
    if (edge === undefined || edge === null) return;
    const [dx, dy] = DIRS[edge & 3], side = edge * 2 + (Math.cos(m.angle) * dx + Math.sin(m.angle) * dy > 0 ? 0 : 1);
    queues.set(side, (queues.get(side) || 0) + dt * (1 - m.flow));
  }
  function scanRoads(dt) {
    if ((scanTime += dt) < SCAN) return;
    const next = new Map();
    for (const side of new Set([...jams.keys(), ...queues.keys()])) {
      const v = ((jams.get(side) || 0) + (queues.get(side) || 0) / scanTime) / 2;
      if (v > .05) next.set(side, v);
    }
    jams = next;
    queues = new Map();
    scanTime = 0;
    let changed = false;
    const factor = new Map();
    for (let k = 0; k < edgeSide.length; k++) {
      const side = edgeSide[k], key = side >> 1;
      if (side < 0) continue;            // rámpa
      let r = factor.get(key);
      if (r === undefined) { r = Math.round((Disasters.wetRoad(key) ? FLOODED : 1 / Seasons.roadFactor(key)) * 10) / 10; factor.set(key, r); }
      const queue = jams.get(side) || 0, j = queue < .15 ? 1 : 1 + Math.min(5, Math.round(queue * 5) / 2);
      if (rough[k] !== Math.fround(r) || jam[k] !== j) { rough[k] = r; jam[k] = j; changed = true; }
    }
    if (changed) liveRoutes = new Map();
  }

  /* A forgalmi réteg adatai. pace: 0 szabad, 1 lassú, 2 torlódás, 3 dugó; key: útszakasz, way: 0 az él irányába, 1 vissza. */
  const paceOf = q => q < .15 ? 0 : q < .6 ? 1 : q < 1.5 ? 2 : 3;
  const pace = (key, way) => paceOf(jams.get(key * 2 + way) || 0);
  // A leglassabb utcák: utcánként a legrosszabb szakasz.
  function jammed(limit = 3) {
    const worst = new Map();
    for (const [side, q] of jams) {
      const key = side >> 1, name = paceOf(q) && state.roads.has(key) ? Streets.nameOf(key) : null;
      if (name && !(worst.get(name)?.q >= q)) worst.set(name, { name, key, q, pace: paceOf(q) });
    }
    return [...worst.values()].sort((a, b) => b.q - a.q).slice(0, limit);
  }
  // Az úton lévő járművek közül hány százalék halad akadálytalanul?
  function fluency() {
    let free = 0, n = 0;
    for (const m of movers) if (DRIVING.includes(m.kind) && onRoad(m)) { n++; if (m.flow >= .8) free++; }
    return { n, share: n ? Math.round(free / n * 100) : 100 };
  }

  // A* keresés menetidőre: a forgalom a gyorsabb utakra terelődik.
  // foot: gyalogos/kerékpáros útvonal, autópálya nélkül.
  // A munkatömbök újrahasznosulnak; a "stamp" jelzi, melyik érték tartozik a mostani kereséshez.
  let cost = new Float64Array(0), mark = new Uint32Array(0), closed = new Uint32Array(0), cameNode = new Int32Array(0), cameEdge = new Int32Array(0), stamp = 0;
  const heapKey = [], heapNode = [];
  function heapPush(key, node) {
    let i = heapKey.length;
    heapKey.push(key); heapNode.push(node);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapKey[p] <= key) break;
      heapKey[i] = heapKey[p]; heapNode[i] = heapNode[p]; i = p;
    }
    heapKey[i] = key; heapNode[i] = node;
  }
  function heapPop() {
    const top = heapNode[0], key = heapKey.pop(), node = heapNode.pop(), n = heapKey.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && heapKey[c + 1] < heapKey[c]) c++;
        if (heapKey[c] >= key) break;
        heapKey[i] = heapKey[c]; heapNode[i] = heapNode[c]; i = c;
      }
      heapKey[i] = key; heapNode[i] = node;
    }
    return top;
  }
  // bike: a kerékpáros szívesen kerül egy kicsit a kerékpárútért.
  const BIKE_PULL = .7;
  // live: 0 = csak az út hossza és típusa (buszjáratok), 1 = az utak állapotával és a dugókkal, 2 = dugó nélkül (szirénázó jármű)
  function findRoute(from, to, foot = false, bike = false, live = 0) {
    if (from === to) return [];
    if (!reachable(from, to, foot)) return null;
    const W = City.W, n = W * City.H + upperCell.length, cacheKey = (from * n + to) * 3 + (bike || live === 2 ? 2 : foot || live ? 1 : 0), cache = live ? liveRoutes : routes;
    const known = cache.get(cacheKey);
    if (known) return known;
    if (cost.length !== n) {
      cost = new Float64Array(n); mark = new Uint32Array(n); closed = new Uint32Array(n);
      cameNode = new Int32Array(n); cameEdge = new Int32Array(n);
      stamp = 0;
    }
    stamp++;
    const tx = cellOf(to) % W, ty = cellOf(to) / W | 0, scale = bike ? BIKE_PULL : 1 / (foot ? 1 : topSpeed), pace = TYPES.map(t => foot ? 1 : 1 / SPEED[t]);
    heapKey.length = heapNode.length = 0;
    cost[from] = 0;
    mark[from] = stamp;
    heapPush(0, from);
    while (heapKey.length) {
      const node = heapPop();
      if (closed[node] === stamp) continue;
      if (node === to) break;
      closed[node] = stamp;
      for (let k = head[node], end = head[node + 1]; k < end; k++) {
        const type = edgeType[k], next = edgeTo[k];
        if ((foot ? type === HIGHWAY : footOnly[k]) || closed[next] === stamp) continue;
        const d = cost[node] + edgeLen[k] * pace[type] * (bike && edgeBike[k] ? BIKE_PULL : 1) * (live ? rough[k] * (live === 1 ? jam[k] : 1) : 1);
        if (mark[next] === stamp && d >= cost[next]) continue;
        mark[next] = stamp;
        cost[next] = d;
        cameNode[next] = node;
        cameEdge[next] = k;
        const cell = cellOf(next), dx = cell % W - tx, dy = (cell / W | 0) - ty;
        heapPush(d + Math.sqrt(dx * dx + dy * dy) * scale, next);
      }
    }
    const route = [];
    for (let k = to; k !== from; k = cameNode[k]) route.push({ node: cellOf(k), type: TYPES[edgeType[cameEdge[k]]], len: edgeLen[cameEdge[k]], bike: !!edgeBike[cameEdge[k]] });
    route.reverse();
    // a két szint közötti rámpa nem külön lépés: a következő szakasz iránya elárulja a kanyart
    for (let k = route.length - 1; k >= 0; k--) if (route[k].node === (k ? route[k - 1].node : cellOf(from))) route.splice(k, 1);
    if (cache.size > 6000) cache.clear();   // a memória ne nőjön korlátlanul
    cache.set(cacheKey, route);
    return route;
  }
  const routeLength = route => route.reduce((sum, s) => sum + s.len, 0);

  /* --- mozgók --- */
  // Körív a körforgalomban: a járművek az óramutató járásával ellentétesen, a gyalogosok a rövidebb oldalon.
  function arc(node, from, to, foot, v, edge) {
    const [cx, cy] = center(node), r = foot ? FOOT_RING : RING;
    const a = Math.atan2(from.y - cy, from.x - cx), b = Math.atan2(to.y - cy, to.x - cx);
    let turn = ((a - b) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
    if (foot && turn > Math.PI) turn -= 2 * Math.PI;
    const n = Math.max(1, Math.round(Math.abs(turn) / .4)), out = [];
    for (let k = foot ? 1 : .5; k < n; k++) {
      const q = a - turn * k / n;
      out.push({ x: cx + Math.cos(q) * r, y: cy + Math.sin(q) * r, v: foot ? v : Math.min(v, 1.9), edge, ring: node });
    }
    return out;
  }
  // A sávközépen (gyalogosnál az út szélén) haladó töröttvonal; a levágott szakaszvégek lekerekítik a kanyart.
  // fast: a buszsávot használó jármű (busz, taxi, megkülönböztető jelzés)
  function path(startPos, fromNode, route, endPos, kind, lane, fast) {
    const foot = kind === 'walk' || kind === 'bike';
    const pts = [{ x: startPos[0], y: startPos[1], v: foot ? FOOT_SPEED[kind] : 1.4 }];
    const edgeTo = (a, b) => City.edgeBetween(a % City.W, a / City.W | 0, b % City.W, b / City.W | 0);
    let node = fromNode, ring = false, before = null;
    const turns = [];
    route.forEach((step, n) => {
      // egyirányú úton az autók a teljes szélességet használják (villamospálya mellett maradnak a jobb oldalon)
      const edge = edgeTo(node, step.node), len = (edge & 1 ? Math.SQRT2 : 1) * CELL, bus = state.busLanes.has(edge), bikeway = state.bikeways.has(edge);
      const wide = (kind === 'car' || kind === 'truck') && state.oneway.has(edge) && !state.trams.has(edge);
      // buszsáv mellett az autóknak csak a belső sáv marad
      const own = bus ? LANES[step.type].slice(0, 1) : LANES[step.type], offs = wide ? own.flatMap(o => [o, -o]) : own;
      const half = edge === null || !state.roads.has(edge) ? ROADS[step.type].width / 2 : City.widthOf(edge) / 2;
      const off = foot ? half + (kind === 'walk' ? 1.8 : bikeway ? -1.2 : -.5) : kind === 'tram' ? offs[0] : bus && fast ? BUS_LANE[step.type] : offs[lane % offs.length];
      const v = foot ? FOOT_SPEED[kind] * (bikeway && kind === 'bike' ? 1.25 : 1) : SPEED[step.type] * (bus && fast ? 1.2 : 1), trim = Math.min(7, len / 3);
      // körforgalom a szakasz végén: hamarabb ér véget, és körív köti össze a következővel (a villamos átvág a szigeten)
      const gate = Math.min(foot ? FOOT_RING : RING_GATE, len * .6);
      const next = kind !== 'tram' && n < route.length - 1 && state.roundabouts.has(step.node);
      const first = pts.length, after = n < route.length - 1 ? edgeTo(step.node, route[n + 1].node) : null;
      // az íven megszakítás nélkül megy tovább, a kereszteződésben a levágott végek kerekítik le a kanyart
      const glide = before !== null && Curves.through(node, before, edge);
      const line = Curves.lane(edge, node, off, ring ? gate : glide ? 0 : trim, next ? gate : after !== null && Curves.through(step.node, edge, after) ? 0 : trim);
      const [[px, py], [qx, qy]] = line.slice(-2);
      line.forEach(([x, y], k) => { if (k || !glide || Math.hypot(x - pts[first - 1].x, y - pts[first - 1].y) > .5) pts.push({ x, y, v, edge }); });
      if (!foot) Object.assign(pts[pts.length - 1], { node: step.node, heading: Math.atan2(qy - py, qx - px) });  // megállási vonal
      if (ring) pts.splice(first, 0, ...arc(node, pts[first - 1], pts[first], foot, v, edge));
      if (!foot && after !== null && (after & 3) !== (edge & 3) && state.interchanges.has(step.node)) turns.push([step.node, node, route[n + 1].node, edge, after]);
      ring = next;
      node = step.node;
      before = edge;
    });
    pts.push({ x: endPos[0], y: endPos[1], v: foot ? FOOT_SPEED[kind] : 1.4 });
    for (const turn of turns) takeRamp(pts, turn);
    return pts;
  }

  // Autópálya-csomópontban a derékszögű kanyar helyére a rámpa íve kerül.
  function takeRamp(pts, [node, from, to, edge, after]) {
    const [cx, cy] = center(node), W = City.W, dir = (a, b) => [Math.sign(b % W - a % W), Math.sign((b / W | 0) - (a / W | 0))];
    const [hx, hy] = dir(from, node), [ox, oy] = dir(node, to), k = pts.findIndex(p => p.node === node);
    if (k < 1) return;
    const near = p => Math.abs(p.x - cx) < 44 && Math.abs(p.y - cy) < 44, a = pts[k], b = pts[k + 1];
    let lo = k, hi = k + 1;
    while (lo > 1 && near(pts[lo - 1])) lo--;
    while (hi < pts.length - 2 && near(pts[hi + 1])) hi++;
    // ha a közelben indul vagy érkezik, a rámpa is rövidebb
    const span = v => Math.max(16, Math.min(Curves.RAMP, v)), last = pts[lo - 1], next = pts[hi + 1];
    const start = span(-(last.x - cx) * hx - (last.y - cy) * hy), end = span((next.x - cx) * ox + (next.y - cy) * oy);
    const left = -hy * ox + hx * oy < 0, shape = Curves.ramp([hx, hy], left, -(a.x - cx) * hy + (a.y - cy) * hx, -(b.x - cx) * oy + (b.y - cy) * ox, start, end);
    pts.splice(lo, hi - lo + 1, ...shape.pts.map(([x, y], n) => {
      const straight = left && (n < 2 || n >= shape.pts.length - 1);
      return { x: cx + x, y: cy + y, v: straight ? (n < 2 ? a.v : b.v) : Math.min(shape.turn, a.v), edge: n < 2 || (!left && n < 6) ? edge : after };
    }));
  }

  // Új mozgó indítása; null, ha nincs útvonal.
  function launch({ kind, from, to, startPos, endPos, route: given, ...rest }) {
    if (from === null || to === null) return null;
    const foot = kind === 'walk' || kind === 'bike';
    const route = given || findRoute(from, to, foot, kind === 'bike', foot || kind === 'bus' || kind === 'tram' ? 0 : rest.siren ? 2 : 1);
    if (!route) return null;
    const lane = Math.random() * 4 | 0;
    const mover = {
      kind, ...rest, route, start: from, end: to, lane,
      pts: path(startPos || Curves.at(from), from, route, endPos || Curves.at(to), kind, lane, kind === 'bus' || kind === 'taxi' || !!rest.siren),
      seg: 0, t: 0, factor: rnd(.85, 1.15), flow: 1, stuck: 0, ignoreUntil: 0, done: false, angle: 0,
    };
    [mover.x, mover.y] = [mover.pts[0].x, mover.pts[0].y];
    movers.push(mover);
    return mover;
  }

  function finish(mover) {
    if (mover.done) return;
    mover.done = true;
    mover.onArrive?.(mover);
  }

  function move(mover, dt) {
    let left = dt;
    while (left > 0 && !mover.done) {
      const a = mover.pts[mover.seg], b = mover.pts[mover.seg + 1];
      if (!b) { finish(mover); return; }
      const len = Math.hypot(b.x - a.x, b.y - a.y) || .001;
      const speed = b.v * CELL * mover.factor * mover.flow * (mover.kind === 'walk' || mover.kind === 'bike' ? 1 : Seasons.roadFactor(a.edge));
      // piros lámpánál a megállási vonalnál vár (aki már túljutott rajta, továbbmegy)
      let limit = len;
      // lezárt sorompónál mindenki megáll
      if (b.node !== undefined && typeof Rail !== 'undefined' && Rail.closed.has(b.node)) {
        const line = Math.max(0, len - (LENGTHS[mover.body] || 9) / 2 - 5);
        if (mover.t <= line + .5) limit = line;
      }
      if (limit === len && !mover.siren && b.node !== undefined && lightAxis.has(b.node) && greenGroup(b.node) !== groupOf(b.node, b.heading)) {
        const line = Math.max(0, len - (LENGTHS[mover.body] || 9) / 2);
        if (mover.t <= line + .5) limit = line;
      }
      if (limit === len && b.node !== undefined && !b.ring && state.roundabouts.has(b.node) && !mayEnter(mover, b, len - mover.t, left)) limit = Math.min(len, Math.max(mover.t, len - 1));
      if (speed <= 0) left = 0;
      else if (limit === len && (len - mover.t) / speed <= left) { left -= (len - mover.t) / speed; mover.seg++; mover.t = 0; }
      else { mover.t = Math.max(mover.t, Math.min(limit, mover.t + speed * left)); left = 0; }
      const p = mover.pts[mover.seg], q = mover.pts[mover.seg + 1];
      if (!q) { mover.x = p.x; mover.y = p.y; continue; }
      const k = mover.t / (Math.hypot(q.x - p.x, q.y - p.y) || .001);
      mover.x = p.x + (q.x - p.x) * k;
      mover.y = p.y + (q.y - p.y) * k;
      if (q.x !== p.x || q.y !== p.y) mover.angle = Math.atan2(q.y - p.y, q.x - p.x);
    }
  }

  /* --- elsőbbség a körforgalomban --- */
  let rings = new Map();           // csomópont -> a körben haladók
  function mayEnter(m, gate, rest, dt) {
    if (m.siren || m.kind === 'tram' || rest > 16 || m.pts[m.seg + 2]?.ring !== gate.node) return true;
    if (now < (m.pushUntil || 0)) return true;
    const [cx, cy] = center(gate.node), own = Math.atan2(gate.y - cy, gate.x - cx);
    for (const o of rings.get(gate.node) || []) {
      if (o === m || o.done) continue;
      const free = ((Math.atan2(o.y - cy, o.x - cx) - own) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
      // balról (a körben szemből) érkezik, vagy épp a behajtó előtt van
      if (o.kind === 'tram' || free < 1.25 || free > 2 * Math.PI - .35) {
        m.yielding = (m.yielding || 0) + dt;
        if (m.yielding > 10) { m.yielding = 0; m.pushUntil = now + 2; }   // beragadás ellen
        return false;
      }
    }
    m.yielding = 0;
    return true;
  }

  /* --- követési távolság --- */
  const onRoad = m => m.seg > 0 && m.seg < m.pts.length - 2;
  function indexTraffic() {
    traffic = new Map();
    rings = new Map();
    // megállóban álló villamosok: az úton maradnak, mögöttük feltorlódik a forgalom
    const parked = extensions.flatMap(e => e.standing?.() || []);
    for (const m of parked.concat(movers)) {
      const still = m.kind === undefined;
      if (!still && (!DRIVING.includes(m.kind) || !onRoad(m))) continue;
      if (!still && state.roundabouts.size) {
        let node = m.pts[m.seg + 1]?.ring ?? m.pts[m.seg]?.ring;
        if (m.kind === 'tram') for (const p of [m.pts[m.seg], m.pts[m.seg + 1]]) {
          if (p?.node === undefined || !state.roundabouts.has(p.node)) continue;
          const [cx, cy] = center(p.node);
          if (Math.hypot(m.x - cx, m.y - cy) < 34) node = p.node;
        }
        if (node !== undefined) { if (!rings.has(node)) rings.set(node, []); rings.get(node).push(m); }
      }
      const key = (m.x / 32 | 0) * 4096 + (m.y / 32 | 0);
      if (!traffic.has(key)) traffic.set(key, []);
      traffic.get(key).push(m);
    }
  }
  // 1 = szabad út, 0 = megállt az előtte haladó mögött. Csak az azonos sávban, azonos irányba haladók számítanak.
  function headway(m, dt) {
    if (m.siren || !DRIVING.includes(m.kind) || !onRoad(m) || now < m.ignoreUntil) return 1;
    const hx = Math.cos(m.angle), hy = Math.sin(m.angle), own = (LENGTHS[m.body] || 9) / 2;
    const cx = m.x / 32 | 0, cy = m.y / 32 | 0;
    let flow = 1;
    for (let ix = cx - 1; ix <= cx + 1; ix++)
      for (let iy = cy - 1; iy <= cy + 1; iy++)
        for (const o of traffic.get(ix * 4096 + iy) || []) {
          if (o === m) continue;
          const dx = o.x - m.x, dy = o.y - m.y, ahead = dx * hx + dy * hy;
          if (ahead <= .5 || Math.abs(dy * hx - dx * hy) > 3.6 || Math.cos(o.angle - m.angle) < .6) continue;
          const gap = ahead - own - (LENGTHS[o.body] || 9) / 2;
          flow = Math.min(flow, Math.max(0, (gap - 2) / 12));
        }
    // beragadás ellen: hosszú állás után átengedjük
    m.stuck = flow === 0 ? m.stuck + dt : 0;
    if (m.stuck > 20) { m.stuck = 0; m.ignoreUntil = now + 2; }
    return flow;
  }

  const count = kinds => movers.reduce((n, m) => n + (kinds.includes(m.kind) ? 1 : 0), 0);
  const vehiclesFull = () => count(DRIVING) >= MAX_VEHICLES;
  const peopleFull = () => count(['walk', 'bike']) >= MAX_PEOPLE;

  /* --- lakók közlekedése --- */
  function settle(person, place, type) {
    person.busy = false;
    person.place = place;
    person.at = type;
  }

  // Az útvonal épületkapuk között (kocsival vagy gyalog/biciklivel).
  function trip(person, dest, type, kind, extra = {}) {
    const src = buildings.get(person.place), dst = buildings.get(dest);
    if (!src || !dst) return null;
    return launch({
      kind, person, dest, toType: type, fromType: person.at,
      from: accessNode(person.place), to: accessNode(dest),
      startPos: src.mouth, endPos: dst.mouth, color: person.car?.color || COLORS[person.home % COLORS.length],
      label: ['from' + person.at, type === 'home' ? 'tohome' : type === 'school' ? 'toschool' : dst.type === 'ind' ? 'tofactory' : type === 'shop' ? 'toshopping' : type === 'leisure' ? 'toleisure' : 'tostore'],
      ...extra,
    });
  }

  // Gyalog a parkolótól a célig, illetve a nyilvános parkolóban hagyott autóhoz.
  function walk(person, from, to, label, done) {
    const src = buildings.get(from), dst = buildings.get(to);
    const mover = src && dst && launch({
      kind: 'walk', person, color: person.car?.color || '#5f6368', label,
      from: accessNode(from), to: accessNode(to), startPos: src.mouth, endPos: dst.mouth,
    });
    if (mover) mover.onArrive = done; else done();
  }

  // Autós út: a célnál (vagy egy közeli parkolóban) előre lefoglal egy helyet.
  function drive(person, dest, type) {
    if (!person.car || vehiclesFull()) return false;
    if (person.carAt !== person.place) {
      // az autó egy közeli parkolóban áll: előbb odasétál
      const key = person.carAt, at = person.at;
      if (!buildings.has(key) || !PARKING.has(buildings.get(key).type) || peopleFull()) return false;
      person.busy = true;
      walk(person, person.place, key, ['from' + at, 'toCar'], () => {
        settle(person, buildings.has(key) ? key : person.home, at);
      });
      return true;
    }
    const src = buildings.get(person.place), spot = findParking(dest);
    if (!src || !spot) return false;          // minden parkoló tele van
    const lot = buildings.get(spot.key), slot = spot.slot;
    const mover = trip(person, spot.key, type, 'car', { body: person.car.body, label: ['from' + person.at, type === 'home' ? 'tohome' : buildings.get(dest)?.type === 'ind' ? 'tofactory' : type === 'shop' ? 'toshopping' : type === 'leisure' ? 'toleisure' : 'tostore'] });
    if (!mover) return false;
    const from = person.slot;
    if (from) mover.pts.unshift({ x: from.x, y: from.y, v: 1.2 });
    [mover.x, mover.y] = [mover.pts[0].x, mover.pts[0].y];
    mover.pts.push({ x: slot.x, y: slot.y, v: 1.2 });
    unpark(person);
    slot.car = 'reserved';
    person.busy = true;
    person.carAt = null;
    mover.slot = slot;
    mover.onArrive = () => {
      if (buildings.get(spot.key) !== lot) { settle(person, person.home, 'home'); return; }
      if (!buildings.has(person.home)) { slot.car = null; return; }  // közben lebontották az otthonát
      slot.car = person.car;
      person.slot = slot;
      person.carAt = spot.key;
      const arrive = () => settle(person, buildings.has(dest) ? dest : person.home, buildings.has(dest) ? type : 'home');
      if (spot.key === dest) arrive();
      else walk(person, spot.key, dest, ['fromParking', 'toGoal'], arrive);
    };
    return true;
  }

  function onFoot(person, dest, type, kind) {
    if (peopleFull()) return false;
    const mover = trip(person, dest, type, kind);
    if (!mover) return false;
    person.busy = true;
    mover.onArrive = () => settle(person, buildings.has(dest) ? dest : person.home, buildings.has(dest) ? type : 'home');
    return true;
  }

  // Jó kerékpárúton a biciklisek szívesebben tekernek, és messzebbre is.
  function pedals(person, a, b, distance) {
    if (!state.bikeways.size || !person.bikes || distance < 4 || distance > BIKE_LIMIT * 1.5 || !Seasons.bikeFriendly()) return false;
    const route = findRoute(a, b, true, true);
    if (!route) return false;
    const share = route.reduce((s, q) => s + (q.bike ? q.len : 0), 0) / Math.max(1, routeLength(route));
    return share > .4 && Math.random() < share * .6;
  }

  // Közlekedési mód választása; false, ha most nem tud elindulni.
  function travel(person, dest, type) {
    const a = accessNode(person.place), b = accessNode(dest);
    if (a === null || b === null) return false;
    const dx = a % City.W - b % City.W, dy = (a / City.W | 0) - (b / City.W | 0);
    const distance = Math.hypot(dx, dy);
    const parked = person.car && person.carAt !== null && PARKING.has(buildings.get(person.carAt)?.type);
    if (parked && person.carAt !== person.place) return drive(person, dest, type);
    // drágább jegyért kevesebben szállnak fel; aki ma soknak találja, egész nap másképp megy
    const mood = hash(person.home * 13 + (person.salt || 0), 131 + day % 50), pays = (mode, base = 1) => mood < base * Council.appeal(mode);
    const lines = base => ['ferry', 'metro', 'train', 'tram'].some(s => pays(s, base) && extensions.some(e => e[s]?.(person, dest, type)));
    if (person.car && person.carAt === person.place) {
      // jó kötöttpályás kapcsolat mellett az autósok egy része is otthon hagyja a kocsit
      if (person.at === 'home' && distance >= 18 && lines(.3)) return true;
      if (person.at === 'home' && distance < 18 && pays('ferry', .35) && extensions.some(e => e.ferry?.(person, dest, type))) return true;
      // a parkolási díj miatt az autósok egy része másképp megy, ha van mivel
      if (person.at === 'home' && Council.parking && paidAt(dest) && hash(person.home * 17 + (person.salt || 0), 133 + day % 50) < Council.parkShift) {
        if (distance <= WALK_LIMIT && onFoot(person, dest, type, 'walk')) return true;
        if (lines() || (pays('bus') && extensions.some(e => e.bus?.(person, dest, type)))) return true;
        if (person.bikes && distance <= BIKE_LIMIT && Seasons.bikeFriendly() && onFoot(person, dest, type, 'bike')) return true;
      }
      // csak otthonról indulva hagyja ott a kocsit, különben az örökre a bolt parkolójában maradna
      if (person.at === 'home' && pedals(person, a, b, distance)) return onFoot(person, dest, type, 'bike');
      if (person.at === 'home' && distance < 8 && Math.random() < .35) return onFoot(person, dest, type, person.bikes && Seasons.bikeFriendly() ? 'bike' : 'walk');
      return drive(person, dest, type);
    }
    if (pedals(person, a, b, distance)) return onFoot(person, dest, type, 'bike');
    // autó nélkül: közel gyalog, messzebb taxi vagy busz, végül bicikli
    if (distance <= WALK_LIMIT && Math.random() < .7) return onFoot(person, dest, type, 'walk');
    if (lines()) return true;
    for (const service of [...Math.random() < .5 ? ['taxi', 'bus'] : ['bus', 'taxi']])
      if ((service === 'taxi' || pays('bus')) && extensions.some(e => e[service]?.(person, dest, type))) return true;
    if (person.bikes && distance <= BIKE_LIMIT * (state.bikeways.size ? 1.5 : 1) && Seasons.bikeFriendly()) return onFoot(person, dest, type, 'bike');
    // akinek az autója otthon áll (villamossal, metróval jött), végső esetben gyalog megy haza
    const stranded = person.car && person.carAt === person.home && dest === person.home;
    return (stranded || distance <= WALK_LIMIT * 2) && onFoot(person, dest, type, 'walk');
  }

  /* --- beköltözés: a háztartás autóval érkezik a térkép széléről --- */
  function moveIn(key, b) {
    if (!gateways.length) {             // régi mentés autópálya nélkül
      b.occupied = true;
      People.settle(key);
      b.residents.forEach(p => parkAt(p, b));
      return;
    }
    if (now < b.retry || vehiclesFull()) return;
    b.retry = now + rnd(4, 9);
    const slot = b.slots.find(s => !s.hidden && !s.car), owner = b.residents.find(p => p.car) || b.residents[0];
    const car = owner.car || { body: 'wagon', color: pick(COLORS) };
    const mover = launch({
      kind: 'car', body: car.body, color: car.color, from: pick(gateways), to: accessNode(key), endPos: b.mouth,
      label: ['fromOutside', 'toNewHome'], dest: key,
    });
    if (!mover) return;
    b.movingIn = true;
    if (slot) { mover.pts.push({ x: slot.x, y: slot.y, v: 1.2 }); slot.car = 'reserved'; }
    mover.onArrive = () => {
      if (slot) slot.car = null;
      if (buildings.get(key) !== b) return;
      b.movingIn = false;
      b.occupied = true;
      People.settle(key);
      for (const p of b.residents) { p.place = key; parkAt(p, b); }
    };
  }

  // Elégedetlen lakók elköltöznek; csak akkor, ha épp mindenki otthon van.
  function moveOut(key) {
    const b = buildings.get(key);
    if (!b?.residents || !b.occupied || b.residents.some(p => p.busy || p.at !== 'home')) return false;
    for (const p of b.residents) { unpark(p); Object.assign(p, { at: 'home', place: key, job: null, carAt: null, slot: null, wait: null }); }
    b.occupied = false;
    state.people.delete(key);
    b.retry = now + 240;
    return true;
  }

  /* --- napirend --- */
  const isNight = () => minutes >= 1320 || minutes < 360;
  // Néha valaki késő este vagy hajnalban indul el a non-stop boltba; az időpont naponta más.
  function nightOut(p) {
    const late = minutes < 720, clock = late ? minutes + 1440 : minutes, today = late ? day - 1 : day;
    const key = p.home * 31 + today * 7 + p.salt;
    if (p.night || hash(key, 98) >= .22 || Council.on('quiet', p.home)) return false;
    const start = 1300 + hash(key, 99) * 320;             // 21:40 – 03:00
    return clock >= start && clock < start + 80;
  }
  function desired(p) {
    if (p.student) return Education.attends(p) ? 'school' : wantsFun(p) ? 'leisure' : 'home';
    if (!People.works(p.home, (p.salt - 30) / 10)) {      // nyugdíjas: napközben legfeljebb vásárolni megy
      const at = 540 + hash(p.home, p.salt + 12) * 300;
      return minutes >= at && minutes < at + 75 ? 'shop' : wantsFun(p) ? 'leisure' : 'home';
    }
    if (p.night) return minutes >= p.out || minutes < p.back ? 'work' : 'home';
    if (nightOut(p)) return 'shop';
    if (wantsFun(p)) return 'leisure';
    if (p.errand !== null && minutes >= p.errand && minutes < p.errand + 75) return 'shop';
    if (!p.stays && minutes >= p.out && minutes < p.back) return 'work';
    return 'home';
  }
  // Szabadidő: néhány naponta délután vagy este, a dolgozók munka után; szép időben többen.
  function wantsFun(p) {
    if (p.night || !Leisure.any) return false;
    const key = p.home * 37 + day * 11 + p.salt;
    if (hash(key, 141) >= (Seasons.season() === 'summer' ? .4 : Seasons.season() === 'winter' ? .16 : .28)) return false;
    const free = p.student || p.stays ? 600 + hash(key, 142) * 420 : Math.max(p.back + 20, 960) + hash(key, 142) * 60;
    const start = p.student && !p.stays ? Math.max(free, p.back + 15) : free;
    return minutes >= start && minutes < start + 130;
  }
  const awake = p => p.night ? minutes >= 840 && minutes < p.out
    : (minutes >= p.wake && minutes < p.bed) || minutes + 1440 < p.bed;
  const usable = i => { const b = buildings.get(i); return b && b.done && (b.type === 'com' || b.type === 'ind'); };

  function chooseDestination(person, want, workplaces, shops) {
    if (want === 'home') return person.home;
    if (want === 'school') return Education.schoolOf(person);
    if (want === 'leisure') {
      const to = Leisure.choose(person), a = accessNode(person.place), b = to === null ? null : accessNode(to);
      return a !== null && b !== null && reachable(a, b) ? to : null;
    }
    const clubs = want === 'shop' && isNight() ? Leisure.clubs() : [];
    if (clubs.length && Math.random() < .5) shops = clubs.map(v => v.key);        // esti kimozdulás: gyakran szórakozóhely
    if (want === 'work' && person.job !== null && usable(person.job)) return person.job;
    const open = i => buildings.get(i).type === 'ind' || buildings.get(i).allNight;
    const list = want === 'shop' ? (isNight() ? shops.filter(open) : shops) : person.night ? workplaces.filter(open) : workplaces;
    const from = accessNode(person.place);
    for (let n = 0; n < 6 && list.length && from !== null; n++) {
      const i = pick(list), to = accessNode(i);
      if (want === 'shop' && buildings.get(i).type === 'nightclub' && !Leisure.openAt(i)) continue;
      if (to !== null && reachable(from, to)) {
        if (want === 'work') person.job = i;
        return i;
      }
    }
    return null;
  }

  // Nagy városban lépésenként csak az épületek egy szelete frissül.
  const sliceCount = max => Math.max(1, Math.min(max, Math.ceil(buildings.size / 1500)));
  let residentSlice = 0, windowSlice = 0, freightSlice = 0;
  function updateResidents(workplaces, shops) {
    let budget = TRIPS_PER_STEP, moves = TRIPS_PER_STEP;
    const slices = sliceCount(14), list = lists.homes;
    residentSlice = (residentSlice + 1) % slices;
    for (let n = residentSlice; n < list.length; n += slices) {
      const [key, b] = list[n];
      if (!b.occupied) {
        if (!b.movingIn && moves > 0 && now >= b.retry && (Economy.creative || Develop.welcomes(key, b))) { moves--; moveIn(key, b); }
        continue;
      }
      for (const p of b.residents) {
        if (p.busy) continue;
        if (p.at !== 'home' && !buildings.has(p.place)) settle(p, p.home, 'home');
        if (p.car && p.carAt !== null && !buildings.has(p.carAt)) {   // lebontották, ahol az autó állt
          p.slot = null;
          p.carAt = null;
          parkAt(p, b);
        }
        const want = desired(p);
        if (want === p.at) { p.wait = null; continue; }
        if (p.wait === null) { p.wait = now + rnd(0, 6); continue; }
        if (now < p.wait || budget <= 0) continue;
        budget--;
        const dest = chooseDestination(p, want, workplaces, shops);
        if (dest === null || !travel(p, dest, want)) {
          p.wait = now + rnd(5, 12);                  // most nem megy, később újrapróbálja
          if (want === 'work') p.job = null;          // talán tele a parkoló: máshol próbálkozik
        } else p.wait = null;
      }
    }
  }

  /* --- áruszállítás --- */
  const TRUCKS = ['van', 'truck', 'semi'];
  // source / target: épület mezője, vagy null = a térkép szélén túl
  function ship(source, target) {
    if (count(['truck']) >= MAX_TRUCKS || vehiclesFull()) return false;
    const src = source === null ? null : buildings.get(source), dst = target === null ? null : buildings.get(target);
    if (dst && (dst.truck || !dst.dock)) return false;
    const from = source === null ? (gateways.length ? pick(gateways) : null) : accessNode(source);
    const to = target === null ? (gateways.length ? pick(gateways) : null) : accessNode(target);
    const body = dst && dst.type === 'com' && dst.cells < 6 ? pick(['van', 'van', 'truck']) : pick(TRUCKS);
    const mover = launch({
      kind: 'truck', body, color: pick(['#eceff1', '#1565c0', '#c62828', '#2e7d32', '#f9a825']), from, to,
      startPos: src?.mouth, endPos: dst?.mouth,
      label: [source === null ? 'fromOutside' : src?.type === 'cargoPort' ? 'fromPort' : 'fromFactory', target === null ? 'toOutside' : dst.type === 'cargoPort' ? 'toPort' : dst.type === 'com' ? 'toStore' : 'toFactory'],
      dest: target,
    });
    if (!mover) return false;
    if (src?.dock) { mover.pts.unshift({ x: src.dock.x, y: src.dock.y, v: 1.2 }); [mover.x, mover.y] = [src.dock.x, src.dock.y]; }
    if (!dst) return true;
    dst.truck = 'reserved';
    mover.pts.push({ x: dst.dock.x, y: dst.dock.y, v: 1.2 });
    mover.onArrive = () => {
      if (buildings.get(target) !== dst) return;
      // lerakodás, majd vissza a feladóhoz
      dst.truck = { body, color: mover.color, until: now + rnd(5, 10), back: source };
    };
    return true;
  }

  function updateFreight(factories) {
    let budget = 2;
    const slices = sliceCount(8), list = lists.traders;
    freightSlice = (freightSlice + 1) % slices;
    for (let n = freightSlice; n < list.length; n += slices) {
      const [key, b] = list[n];
      if (b.truck && b.truck !== 'reserved' && now >= b.truck.until && budget > 0) {
        budget--;
        const truck = b.truck;
        b.truck = null;
        const back = truck.back !== null && buildings.has(truck.back) ? truck.back : null;
        const src = buildings.get(key), from = accessNode(key);
        const to = back === null ? (gateways.length ? pick(gateways) : null) : accessNode(back);
        const mover = launch({
          kind: 'truck', body: truck.body, color: truck.color, from, to, startPos: src.mouth,
          label: [b.type === 'com' ? 'fromStore' : 'fromFactory', back === null ? 'toOutside' : 'toFactory'], dest: back,
        });
        if (mover) mover.pts.unshift({ x: src.dock.x, y: src.dock.y, v: 1.2 });
      }
      if (b.structure || budget <= 0) continue;
      if (b.type === 'com' && now >= b.nextDelivery) {
        budget--;
        b.nextDelivery = now + rnd(45, 140);
        // hol gyárból, hol az autópályán, kívülről érkezik az áru
        const factory = factories.length && Math.random() < .55 ? pick(factories) : null;
        if (!ship(factory, key) && factory !== null) ship(null, key);
      }
      if (b.type === 'ind' && now >= b.nextShipment) {
        budget--;
        b.nextShipment = now + rnd(30, 90);
        if (Math.random() < .5) ship(null, key);     // alapanyag érkezik
        else if (gateways.length) ship(key, null);   // készáru indul
      }
    }
  }

  /* --- turisták, látogatók --- */
  // A látványosságok több látogatót vonzanak.
  function attraction() {
    let draw = 1;
    for (const s of City.working()) {
      const sight = City.SIGHTS[s.kind];
      if (sight && Leisure.season(s.kind) !== 0) draw += sight.draw * (sight.ticket ? Council.appeal('sights') : 1);
    }
    return Math.min(3, draw);
  }

  // Vendég autóval egy üzletbe vagy látványossághoz; gate: honnan jön (térképszél, repülőtér, kikötő), oda is tér vissza.
  function visit(gate, start = null, from = 'fromOutside', to = 'toVisit', back = 'toOutside') {
    const { shops, sights } = lists;
    const daytime = minutes > 480 && minutes < 1200;
    const targets = daytime ? shops.concat(sights).filter(i => buildings.get(i)?.type !== 'nightclub') : Math.random() < (start ? 1 : .35) ? shops.filter(i => buildings.get(i)?.allNight) : [];
    if (!targets.length || visitors.length >= MAX_VISITORS || vehiclesFull()) return false;
    const show = Leisure.event;                       // a rendezvényre messziről is jönnek
    const spot = findParking(show && Math.random() < .6 && buildings.has(show.key) ? show.key : pick(targets));
    if (!spot) return false;
    const b = buildings.get(spot.key), slot = spot.slot, car = { body: pick(BODIES), color: pick(COLORS) };
    const mover = launch({ kind: 'car', ...car, from: gate, to: accessNode(spot.key), startPos: start, endPos: b.mouth, label: [from, to], dest: spot.key });
    if (!mover) return false;
    const visitor = { car, dest: spot.key, slot, gate, start, back, leave: null, gone: false };
    visitors.push(visitor);
    slot.car = 'reserved';
    mover.pts.push({ x: slot.x, y: slot.y, v: 1.2 });
    mover.onArrive = () => {
      if (buildings.get(spot.key) !== b) { visitor.gone = true; return; }
      slot.car = car;
      visitor.leave = now + rnd(10, 30);
    };
    return true;
  }

  function updateVisitors(shops) {
    visitors = visitors.filter(v => !v.gone);
    if (now >= nextVisitor) {
      nextVisitor = now + rnd(3, 9) / Math.max(1, Math.sqrt(shops.length) / 2) / Seasons.visitors() / attraction();
      if (gateways.length) visit(pick(gateways));
    }
    for (const v of visitors) {
      const b = buildings.get(v.dest);
      if (!b) { v.gone = true; continue; }
      if (v.leave === null || now < v.leave) continue;
      v.gone = true;
      v.slot.car = null;
      const mover = launch({ kind: 'car', ...v.car, from: accessNode(v.dest), to: v.gate, startPos: b.mouth, endPos: v.start, label: ['fromVisit', v.back] });
      if (mover) mover.pts.unshift({ x: v.slot.x, y: v.slot.y, v: 1.2 });
    }
  }

  // Minden ablak saját késleltetéssel kapcsol, ezért nem egyszerre gyulladnak ki a fények.
  function updateWindows(dt) {
    const dark = darkness(), slices = sliceCount(8), list = lists.homes;
    windowSlice = (windowSlice + 1) % slices;
    dt *= slices;
    for (let n = windowSlice; n < list.length; n += slices) {
      const [i, b] = list[n];
      if (dark < .2 && !b.lit) continue;           // nappal, ha már minden ablak sötét, nincs teendő
      b.lit = false;
      const occupied = b.occupied && b.power !== false && b.residents.some(p => !p.busy && p.at === 'home' && awake(p));
      for (const w of b.windows) {
        const wanted = occupied && dark > w.dusk && (w.n === 0 || hash(i * 31 + w.n, day) < .7);
        if (wanted === w.on) w.timer = null;
        else if (w.timer === null) w.timer = now + rnd(.3, 7);
        else if (now >= w.timer) { w.on = wanted; w.timer = null; }
        w.glow = Math.max(0, Math.min(1, w.glow + (w.on ? dt : -dt) * 2));
        if (w.on || w.glow > 0) b.lit = true;
      }
    }
  }

  /* --- fő ciklus --- */
  // Megszűnt-e a mozgó útvonalának valamelyik szakasza?
  function intact(mover) {
    const foot = mover.kind === 'walk' || mover.kind === 'bike' || mover.kind === 'tram', W = City.W;
    let node = mover.start, before = null;
    return mover.route.every(step => {
      const key = City.edgeBetween(node % W, node / W | 0, step.node % W, step.node / W | 0);
      // felüljárón nem lehet egyik szintről a másikra fordulni
      const ok = state.roads.get(key) === step.type && (foot || City.allows(key, node)) && !(before !== null && state.overpasses.has(node) && !state.interchanges.has(node) && (before & 3) !== (key & 3));
      node = step.node;
      before = key;
      return ok;
    });
  }

  function sync() {
    if (seenVersion === state.version) return;
    seenVersion = state.version;
    rebuildGraph();
    syncBuildings(instantNext);
    lists.until = 0;
    instantNext = false;
    // akinek az útja megszűnt, az azonnal megérkezik
    for (const m of movers) if (!intact(m) || (m.dest !== undefined && m.dest !== null && !buildings.has(m.dest))) finish(m);
    movers = movers.filter(m => !m.done);
    for (const e of extensions) e.sync?.();
  }

  // A boltok kb. negyede éjjel-nappal nyitva van, de legalább egy mindig.
  function markNonStop(shops) {
    let first = null;
    for (const i of shops) {
      buildings.get(i).allNight = buildings.get(i).type === 'nightclub' || hash(i, 97) < .25;
      if (first === null || hash(i, 97) < hash(first, 97)) first = i;
    }
    if (first !== null) buildings.get(first).allNight = true;
  }

  function update(dt) {
    sync();
    now += dt;
    const next = minutes + dt * MINUTES_PER_SECOND;
    if (next >= 1440) day++;
    setTime(next);
    if (now >= lists.until) survey();
    const { workplaces, shops, factories } = lists;
    updateResidents(workplaces, shops);
    updateFreight(factories);
    updateVisitors(shops);
    for (const e of extensions) e.update?.(dt);
    indexTraffic();
    for (const m of movers) { m.flow = headway(m, dt); if (m.flow < .8) noteQueue(m, dt); move(m, dt); }
    scanRoads(dt);
    movers = movers.filter(m => !m.done);
    updateWindows(dt);
  }

  // Az épületek számbavétele: építkezés indítása és befejezése, listák a napirendhez. Fél másodpercenként elég.
  let lists = { until: 0, homes: [], traders: [], workplaces: [], shops: [], factories: [], sights: [] };
  function survey() {
    const homes = [], traders = [], workplaces = [], shops = [], factories = [], sights = [];
    for (const entry of buildings) {
      const [i, b] = entry;
      // építkezés csak kereslet esetén kezdődik el
      if (!b.done && !b.begun && now >= b.start) {
        if (b.structure || Economy.allows(b.type, i)) { b.begun = true; b.start = now; Economy.started(); }
        else b.start = now + rnd(2, 5);
      }
      if (!b.done && b.begun && now >= b.start + b.duration) b.done = true;
      if (!b.done) continue;
      if (b.type === 'res') { homes.push(entry); continue; }
      if (!b.structure || b.dock) traders.push(entry);
      if (b.structure) {
        const company = City.COMPANIES[b.type];
        if (company) { workplaces.push(i); if (company.shop) shops.push(i); }
        else if (City.SIGHTS[b.type] && !Leisure.closedAt(b)) sights.push(i);
        continue;
      }
      workplaces.push(i);
      (b.type === 'com' ? shops : factories).push(i);
    }
    markNonStop(shops);
    lists = { until: now + (buildings.size > 3000 ? .5 : .15), homes, traders, workplaces, shops, factories, sights };
  }

  // Új játék vagy betöltés után: a meglévő épületek készen állnak, a lakók otthon vannak.
  function reset() {
    buildings.clear();
    movers = [];
    visitors = [];
    instantNext = true;
    seenVersion = -1;
    nextVisitor = now + 5;
    queues = new Map();
    jams = new Map();
    scanTime = 0;
    for (const e of extensions) e.reset?.();
    setTime(state.time);
    sync();
  }

  // A már elkészült épületek alapján.
  function stats() {
    let population = 0, jobs = 0, waiting = 0;
    for (const [i, b] of buildings) {
      if (!b.done || b.structure) continue;
      if (b.type === 'res') {
        if (b.occupied) population += City.residentsOf(i);
        else waiting++;
      } else jobs += City.jobsOf(b);
    }
    return {
      population, jobs, waiting, meters: City.derived().meters,
      cars: count(DRIVING), walkers: count(['walk', 'bike']), visitors: visitors.length,
    };
  }

  return {
    ship, visit, LANES, cutOff, crowded: vehiclesFull,
    buildings, moveOut, progress, update, reset, sync, stats, darkness, setTime, parkingUsage, paidParked, pace, jammed, fluency,
    // a közlekedési szolgáltatások (transit.js) számára
    extensions, greenGroup, groupOf, launch, accessNode, findRoute, reachable, routeLength, center, settle, rnd, pick,
    remove: mover => { mover.done = true; movers = movers.filter(m => m !== mover); },
    get minutes() { return minutes; },
    get movers() { return movers; },
    get homes() { return lists.homes; },
    get guests() { return visitors; },
    get now() { return now; },
    get gateways() { return gateways; },
    get lightNodes() { return lightAxis; },
  };
})();
