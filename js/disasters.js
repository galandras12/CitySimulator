'use strict';
/* Extrém mód: árvíz, vihar, áramszünet és a hozzájuk tartozó küldetések.
   Minden katasztrófa szakaszai: riasztás -> csapás -> helyreállítás -> értékelés (0–3 csillag, jutalom). */
const Disasters = (() => {
  const { state } = City;
  const TYPES = ['flood', 'storm', 'blackout'];
  const FIRST = 240, MIN_POPULATION = 50;             // az első csapás legkorábbi ideje (mp) és a hozzá szükséges lakosság
  const LEVEE = 3, PUMP_RADIUS = 12, BATTERY = 1500;  // a gát 3 szintet tart; kW tárolónként
  const REACH = [0, 5, 8, 11];                        // árvíz kiterjedése mezőben, erősség szerint
  const STARS = [0, 1500, 6000, 12000];

  let active = null, tick = 0, listener = null;
  let depth = null, depthKey = '', reach = 0, wet = new Set(), mask = null;   // árvíz
  let outages = [];                                   // vihar: { x, y, r, until } áram nélküli körzet

  const rnd = (a, b) => a + Math.random() * (b - a);
  const has = kind => [...state.structures].some(([k, s]) => s.kind === kind && Sim.accessNode(k) !== null);
  const num = (v, min, max, fallback) => Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;

  // [azonosító, jutalom, teljesült-e, víz kell-e hozzá]
  const structures = kind => [...state.structures.values()].filter(s => s.kind === kind).length;
  const MISSIONS = [
    ['mCentre', 8000, () => structures('stormCentre') > 0],
    ['mBattery', 6000, () => structures('battery') >= 2],
    ['mLevee', 8000, () => state.levees.size >= 30, true],
    ['mPump', 5000, () => structures('floodPump') > 0, true],
    ['mHill', 6000, () => { let n = 0; for (const [k, b] of Sim.buildings) if (!b.structure && b.done && state.height[k] > 0) n++; return n >= 10; }],
    ['mFlood', 20000, () => best('flood') >= 3, true],
    ['mStorm', 20000, () => best('storm') >= 3],
    ['mBlackout', 20000, () => best('blackout') >= 3],
    ['mFive', 30000, () => mode().count >= 5],
    ['mMaster', 60000, () => mode().master],
  ];

  /* --- állapot --- */
  const fresh = on => ({ on, next: FIRST, count: 0, best: {}, master: false, done: [], log: [] });
  const mode = () => state.extreme || (state.extreme = fresh(false));
  const best = type => mode().best[type] || 0;
  // A zajló katasztrófa is a mentésbe kerül, így újratöltéssel nem lehet kikerülni.
  const pack = a => ({ ...a, t: Math.round(a.t), cost: Math.round(a.cost), hurt: [...a.hurt], soaked: [...a.soaked].map(([k, v]) => [k, Math.round(v)]),
    outages: outages.map(o => ({ x: o.x, y: o.y, r: o.r, left: Math.round(o.until - Sim.now) })) });
  const save = () => state.extreme ? { ...state.extreme, active: active ? pack(active) : undefined } : undefined;
  function unpack(v) {
    if (!v || typeof v !== 'object' || !TYPES.includes(v.type) || !['warn', 'hit', 'recover'].includes(v.phase)) return undefined;
    const list = a => Array.isArray(a) ? a : [], cell = k => Number.isInteger(k) && k >= 0;
    return {
      type: v.type, level: num(v.level, 1, 3, 1) | 0, centre: v.centre === true, phase: v.phase, t: num(v.t, 0, 200, 0), length: num(v.length, 1, 200, 60),
      beat: num(v.beat, 0, 60, 2), lost: num(v.lost, 0, 1e5, 0) | 0, bolts: num(v.bolts, 0, 9, 0) | 0, cost: num(v.cost, 0, 1e9, 0),
      hurt: new Set(list(v.hurt).filter(cell)), soaked: new Map(list(v.soaked).filter(e => Array.isArray(e) && cell(e[0]) && Number.isFinite(e[1]))),
      all: num(v.all, 0, 1e9, 0), lit: num(v.lit, 0, 1e9, 0),
      outages: list(v.outages).filter(o => o && [o.x, o.y, o.r, o.left].every(Number.isFinite)).slice(0, 60),
    };
  }
  function read(v) {
    if (!v || typeof v !== 'object') return null;
    const out = fresh(v.on === true), list = a => Array.isArray(a) ? a : [];
    out.next = num(v.next, 30, 5000, FIRST);
    out.count = num(v.count, 0, 1e6, 0) | 0;
    out.master = v.master === true;
    for (const type of TYPES) if (v.best?.[type]) out.best[type] = num(v.best[type], 0, 3, 0) | 0;
    out.active = unpack(v.active);
    out.done = MISSIONS.map(m => m[0]).filter(id => list(v.done).includes(id));
    out.log = list(v.log).filter(e => e && TYPES.includes(e.type)).slice(0, 8)
      .map(e => ({ type: e.type, level: num(e.level, 1, 3, 1) | 0, stars: num(e.stars, 0, 3, 0) | 0, lost: num(e.lost, 0, 1e5, 0) | 0, cost: num(e.cost, 0, 1e9, 0), reward: num(e.reward, 0, 1e6, 0), month: num(e.month, 0, 12000, 0) | 0 }));
    return out;
  }
  function setOn(on) {
    mode().on = on;                    // a már zajló katasztrófa kikapcsolás után is végigmegy
    if (on) mode().next = Math.max(60, mode().next);
  }

  /* --- árvíz --- */
  // Mezőnként: milyen messzire kell a víznek érnie, hogy elöntse. A magaslat és a gát megállítja,
  // a szivattyútelep körzetében háromszor lassabban terjed.
  function spread(level, bare = false) {
    const W = City.W, H = City.H, out = new Uint8Array(W * H).fill(255), limit = REACH[level];
    const pumps = bare ? [] : [...state.structures].filter(([k, s]) => s.kind === 'floodPump' && Sim.accessNode(k) !== null).map(([, s]) => [s.x + s.w / 2, s.y + s.h / 2]);
    const rows = Array.from({ length: limit + 4 }, () => []);
    for (let i = 0; i < W * H; i++) if (state.terrain[i] === City.TERRAIN.WATER) { out[i] = 0; rows[0].push(i); }
    for (let d = 0; d <= limit; d++) for (const i of rows[d]) {
      if (out[i] !== d) continue;
      const x = i % W, y = i / W | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, j = ny * W + nx;
        if (!City.inside(nx, ny) || out[j] <= d + 1) continue;
        if (state.height[j] + (!bare && state.levees.has(j) ? LEVEE : 0) >= level) continue;
        const step = d + (pumps.some(([px, py]) => Math.hypot(nx - px, ny - py) < PUMP_RADIUS) ? 3 : 1);
        if (step > limit || out[j] <= step) continue;
        out[j] = step;
        rows[step].push(j);
      }
    }
    return out;
  }
  let riskMap = null, riskKey = '';
  // A veszélytérkép a legerősebb árvízre: 0 biztonságos, 1..3 a legkisebb elöntő erősség fordítva.
  function risk(i) {
    const key = `${state.version} ${City.W}`;
    if (riskKey !== key) {
      riskKey = key;
      const by = [3, 2, 1].map(level => spread(level));
      riskMap = by[0].map((v, n) => state.terrain[n] === City.TERRAIN.WATER ? 0 : by[2][n] < 255 ? 3 : by[1][n] < 255 ? 2 : v < 255 ? 1 : 0);
    }
    return riskMap[i];
  }
  function soak(level, amount) {
    const W = City.W, H = City.H, key = `${state.version} ${level}`, now = Math.round(REACH[level] * amount);
    if (key === depthKey && now === reach) return;
    if (key !== depthKey) { depth = spread(level); depthKey = key; }
    reach = now;
    wet = new Set();
    const S = W + 2;
    mask = { mask: new Uint8Array(S * (H + 2)), S };
    if (!now) { mask = null; return; }
    for (let y = -1; y <= H; y++) for (let x = -1; x <= W; x++)
      if (depth[Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))] <= now) mask.mask[(y + 1) * S + x + 1] = 1;
    for (const [k, b] of Sim.buildings) {
      const cells = Lots.cellsOf(b.lot, W);
      // legalább a telek negyede víz alatt
      if (cells.filter(i => state.terrain[i] !== City.TERRAIN.WATER && depth[i] <= now).length * 4 >= cells.length) wet.add(k);
    }
  }
  // Van-e épület az ártérben (a védművek nélkül számítva)? Enélkül nem jön árvíz.
  function exposed(level) {
    const far = spread(level, true);
    for (const b of Sim.buildings.values()) if (Lots.cellsOf(b.lot, City.W).some(i => state.terrain[i] !== City.TERRAIN.WATER && far[i] < 255)) return true;
    return false;
  }
  function drain() { depth = null; depthKey = ''; reach = 0; wet = new Set(); mask = null; }
  const flooded = key => wet.has(key);
  function wetRoad(key) {
    if (!reach) return false;
    const i = key >> 2;
    return state.terrain[i] !== City.TERRAIN.WATER && depth[i] <= reach && !state.levees.has(i);
  }

  /* --- kár --- */
  const homes = () => [...Sim.buildings].filter(([, b]) => b.done && !b.structure);
  const shield = () => active.centre ? .5 : 1;
  function damage(key, b, perCell) {
    if (active.hurt.has(key)) return;
    active.hurt.add(key);
    const cost = perCell * b.lot.w * b.lot.h * shield();
    active.cost += cost;
    Economy.refund(-cost);
  }
  // Az Emergency jelzi, ha katasztrófa közben egy épület megsemmisült (tűz, víz, szél).
  function lose() { if (active && active.phase !== 'warn') active.lost++; }

  /* --- csapások --- */
  const RUN = {
    flood(dt) {
      const p = active.t / active.length;
      soak(active.level, p < .35 ? p / .35 : p < .75 ? 1 : (1 - p) / .25);
      // az omlások csomagokban jönnek: minden bontás újraszámoltatja a térképet
      const beat = (active.beat -= dt) <= 0;
      if (beat) active.beat = 8;
      for (const key of wet) {
        const b = Sim.buildings.get(key);
        if (!b || !b.done) continue;
        damage(key, b, 280);
        if (b.structure) continue;
        const time = (active.soaked.get(key) || 0) + dt;
        active.soaked.set(key, time);
        if (beat && time > 30 && Math.random() < .07 * active.level * shield()) Emergency.raze(key, b);
      }
    },
    storm(dt) {
      Seasons.weather = 'storm';
      if ((active.beat -= dt) > 0) return;
      const list = homes(), gusts = Math.max(1, Math.min(3, Math.sqrt(list.length / 60)));   // nagyobb városban több helyen csap le
      active.beat = rnd(6, 11) / active.level / gusts;
      const roads = [...state.roads.keys()].filter(k => !state.fixed.has(k)), dice = Math.random();
      if (!list.length) return;
      const [key, b] = Sim.pick(list);
      if (dice < .2 && active.bolts < active.level) { active.bolts++; Emergency.ignite(key, b); }                               // villámcsapás
      else if (dice < .45 && roads.length) state.potholes.add(Sim.pick(roads));   // kidőlt fa, megrongált út
      else if (dice < .65) outages.push({ x: b.lot.x, y: b.lot.y, r: 5 + active.level, until: Sim.now + 45 * shield() });
      else {
        // a szélroham egy környék tetőit bontja meg; a magaslaton erősebb
        for (const [k, q] of list) if (Math.hypot(q.lot.x - b.lot.x, q.lot.y - b.lot.y) < 3 + active.level) damage(k, q, 180 + 40 * state.height[k]);
        if (Math.random() < .2 * active.level * shield() && !b.alert) Emergency.raze(key, b);
      }
    },
    blackout(dt) {
      const list = homes().filter(([, b]) => b.type !== 'res' || b.occupied);
      active.all += list.length;
      const dark = list.filter(([, b]) => b.power === false);
      active.lit += list.length - dark.length;
      // áram nélkül leáll a munka, megromlik az áru, elfagynak a vezetékek
      const cost = dark.reduce((sum, [, b]) => sum + (b.type === 'res' ? 1 : 3), 0) * dt * active.level * shield();
      active.cost += cost;
      Economy.refund(-cost);
      if ((active.beat -= dt) > 0) return;
      active.beat = rnd(16, 26) / active.level;
      if (list.length) Emergency.alarm(...Sim.pick(list));                        // sötétben több a bűneset
    },
  };
  const LENGTH = { flood: 80, storm: 60, blackout: 60 };

  function start(type, level) {
    const e = mode();
    level = level || Math.min(3, 1 + Math.floor(e.count / 2) + (Math.random() < .25 ? 1 : 0));
    const available = City.hasWater() && exposed(level) ? TYPES : TYPES.slice(1);
    if (!available.includes(type)) type = Sim.pick(available.filter(x => x !== e.log[0]?.type));
    const centre = has('stormCentre');
    active = { type, level, centre, phase: 'warn', t: 0, length: centre ? 80 : 40, beat: 2, lost: 0, bolts: 0, cost: 0, hurt: new Set(), soaked: new Map(), all: 0, lit: 0 };
    e.next = rnd(420, 780);
    listener?.('warn', active);
  }
  function phase(name, length) { active.phase = name; active.t = 0; active.length = length; }
  function stop() { active = null; outages = []; drain(); }

  const lit = () => active.all ? active.lit / active.all : 1;
  function grade() {
    const share = active.hurt.size / Math.max(1, homes().length);
    if (active.type === 'blackout') return lit() >= .7 ? 3 : lit() >= .35 ? 2 : lit() >= .1 ? 1 : 0;
    if (active.lost >= 3 + 3 * active.level) return 0;
    return active.lost === 0 && share < (active.type === 'flood' ? .03 : .35) ? 3 : active.lost <= 2 ? 2 : 1;
  }
  function finish() {
    const e = mode(), stars = grade(), reward = Economy.creative ? 0 : Math.round(STARS[stars] * (.5 + .5 * active.level));
    const entry = { type: active.type, level: active.level, stars, lost: active.lost, cost: Math.round(Economy.creative ? 0 : active.cost), reward, month: state.month };
    Economy.refund(reward);
    e.count++;
    e.best[active.type] = Math.max(best(active.type), stars);
    if (stars === 3 && active.level === 3) e.master = true;
    e.log.unshift(entry);
    e.log.length = Math.min(8, e.log.length);
    stop();
    listener?.('done', entry);
  }

  const missions = () => MISSIONS.filter(m => !m[3] || City.hasWater()).map(([id, reward]) => ({ id, reward, done: mode().done.includes(id) }));
  function check() {
    for (const [id, reward, test, water] of MISSIONS) {
      if (mode().done.includes(id) || (water && !City.hasWater()) || !test()) continue;
      mode().done.push(id);
      const paid = Economy.creative ? 0 : reward;
      Economy.refund(paid);
      listener?.('mission', { id, reward: paid });
    }
  }

  const ready = () => Economy.report.population >= MIN_POPULATION;
  function update(dt) {
    if (!(state.extreme?.on || active) || !state.name || (tick += dt) < 1) return;
    const step = tick;
    tick = 0;
    if (mode().on) check();
    outages = outages.filter(o => o.until > Sim.now);
    if (!active) {
      if (ready() && (mode().next -= step) <= 0) start();
      return;
    }
    active.t += step;
    if (active.phase === 'warn') {
      if (active.t >= active.length) { phase('hit', active.type === 'blackout' && active.centre ? 40 : LENGTH[active.type]); listener?.('hit', active); }
      return;
    }
    if (active.phase === 'hit') {
      RUN[active.type](step);
      if (active.t >= active.length) { if (active.type === 'flood') drain(); phase('recover', 30); }
      return;
    }
    // a tüzeket még el lehet oltani: az értékelés megvárja őket
    const burning = Emergency.incidents.some(i => i.type === 'fire' && !i.over);
    if (active.t >= active.length && (!burning || active.t > 120)) finish();
  }

  // Új játék vagy betöltés: a mentett katasztrófa onnan folytatódik, ahol abbamaradt.
  function reset() {
    stop();
    tick = 0;
    const saved = state.extreme?.active;
    if (!saved) return;
    delete state.extreme.active;
    const { outages: areas, ...rest } = saved;
    active = rest;
    outages = areas.map(o => ({ x: o.x, y: o.y, r: o.r, until: Sim.now + o.left }));
  }
  Sim.extensions.push({ update, reset });

  return {
    TYPES, MIN_POPULATION, save, read, setOn, start, flooded, wetRoad, risk, lose, missions, ready,
    get on() { return !!state.extreme?.on; },
    get active() { return active; },
    get next() { return mode().next; },
    get count() { return mode().count; },
    get log() { return mode().log; },
    get mask() { return mask; },
    get blackout() { return active?.type === 'blackout' && active.phase === 'hit'; },
    get storm() { return active?.type === 'storm' && active.phase === 'hit'; },
    backup: () => BATTERY * [...state.structures.values()].filter(s => s.kind === 'battery').length,
    dark: b => outages.some(o => Math.hypot(b.lot.x - o.x, b.lot.y - o.y) < o.r),
    // a riasztás szakaszai közül mennyi van hátra (mp)
    left: () => active ? Math.max(0, Math.ceil(active.length - active.t)) : 0,
    set onChange(fn) { listener = fn; },
  };
})();
