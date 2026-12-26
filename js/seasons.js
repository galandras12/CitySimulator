'use strict';
/* Naptár, időjárás, hó és útállapot, útkarbantartás. Egy játéknap egy hónapnak felel meg. */
const Seasons = (() => {
  const { CELL, state, hash, DIRS } = City;
  const TEMPERATURE = [0, 2, 7, 12, 17, 21, 23, 23, 18, 12, 6, 2];   // havi átlag, °C
  // napkelte és napnyugta percben, havonta
  const SUN = [[450, 975], [410, 1025], [360, 1075], [345, 1170], [300, 1215], [285, 1245],
    [300, 1235], [335, 1195], [375, 1135], [415, 1065], [415, 980], [450, 960]];
  const ICONS = { clear: '☀️', cloudy: '☁️', rain: '🌧️', snow: '🌨️', storm: '⛈️', fog: '🌫️', heat: '🥵' };
  // évszakonként: [időjárás, súly]
  const WEATHER = {
    spring: [['clear', 5], ['cloudy', 3], ['rain', 3]],
    summer: [['clear', 6], ['heat', 3], ['storm', 1], ['cloudy', 1]],
    autumn: [['cloudy', 3], ['rain', 3], ['fog', 2], ['clear', 2], ['storm', 1]],
    winter: [['snow', 5], ['cloudy', 3], ['clear', 2], ['fog', 1]],
  };
  const OFFSET = { clear: 0, cloudy: -1, rain: -3, snow: -3, storm: -2, fog: -1, heat: 8 };
  const CREW = [['plow', '#f9a825'], ['plow', '#f9a825'], ['repair', '#ef6c00'], ['repair', '#ef6c00']];

  let weather = 'clear', weatherUntil = 0, lastMinutes = null, wet = 0, damageTimer = 30;
  let cleared = new Map(), salted = new Map();   // élkulcs -> eltakarított hó / sózás lejárata
  const fleets = new Map();                      // útkarbantartó telep mezője -> [jármű]
  let listener = null;                           // évszakváltáskor hívjuk

  const month = () => state.month % 12;
  const year = () => 2026 + Math.floor(state.month / 12);
  const season = () => ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'][month()];
  const sun = () => SUN[month()];
  let tempKey = '', tempValue = 0;
  const temperature = () => {
    const key = month() * 1e5 + (Sim.minutes | 0) + (OFFSET[weather] + 50) * 1e8;
    if (key !== tempKey) { tempKey = key; tempValue = measured(); }
    return tempValue;
  };
  const measured = () => Math.round(TEMPERATURE[month()] + OFFSET[weather] + 4 * Math.cos((Sim.minutes - 900) / 1440 * Math.PI * 2));
  const ice = () => temperature() <= 0 && (state.snow > .05 || wet > 0);

  function roll() {
    const list = WEATHER[season()];
    let n = Math.random() * list.reduce((s, [, w]) => s + w, 0);
    weather = list.find(([, w]) => (n -= w) <= 0)?.[0] || list[0][0];
    weatherUntil = Sim.now + 50 + Math.random() * 80;
  }
  function setMonth(m) {
    const before = season();
    state.month = m;
    roll();
    if (season() !== before) listener?.(season());
  }
  // Ugrás a következő évszak elejére.
  function skip() {
    const now = season();
    let m = state.month;
    while (true) {
      state.month = ++m;
      if (season() !== now) break;
    }
    state.month = m - 1;
    setMonth(m);
    // a hó és a hőség rögtön látszódjon
    if (season() === 'winter') { weather = 'snow'; state.snow = Math.max(state.snow, .7); }
    else state.snow = 0;
    weatherUntil = Sim.now + 90;
  }

  /* --- útállapot --- */
  const snowOn = key => Math.max(0, state.snow - (cleared.get(key) || 0));
  const salt = key => (salted.get(key) || 0) > Sim.now;
  // A járművek sebessége az adott útszakaszon.
  function roadFactor(key) {
    let f = weather === 'fog' || weather === 'rain' || weather === 'storm' ? .9 : 1;
    if (key === undefined) return f;
    f -= .4 * snowOn(key);
    if (!salt(key) && ice()) f -= .2;
    if (state.potholes.has(key)) f -= .35;
    f -= .08 * Math.min(3, City.climb(key));
    if (Disasters.wetRoad(key)) return .25;
    return Math.max(.3, f);
  }
  const accidentRisk = () => (1 - .5 * City.calmShare()) * (1 + 2 * state.snow + (ice() ? 2.5 : 0) + (weather === 'rain' || weather === 'storm' ? .8 : 0) +
    (weather === 'fog' ? 1 : 0) + Math.min(1, state.potholes.size / 20));
  function risk(type) {
    if (type === 'fire') return weather === 'heat' ? 2 : season() === 'winter' || season() === 'summer' ? 1.3 : 1;
    if (type === 'patient') return weather === 'heat' || season() === 'winter' ? 1.5 : 1;
    return 1;
  }
  const visitors = () => (season() === 'summer' || month() === 11 ? 1.7 : month() === 0 || month() === 1 ? .6 : 1) * (weather === 'storm' || weather === 'snow' ? .6 : 1);
  const bikeFriendly = () => state.snow < .1 && temperature() > 3 && weather !== 'storm';

  /* --- fogyasztás és termelés --- */
  const electricHeating = key => hash(key, 110) < .35;
  const chimney = key => !electricHeating(key) && hash(key, 111) < .7;
  function demand(key, b, t = temperature(), electric = electricHeating(key)) {
    let power = 1, water = 1, extra = 0;
    const heating = Math.max(0, 14 - t);
    if (b.type === 'res' && electric) extra = heating * .6;        // villanyfűtés
    else power += heating * .008;                                              // keringetés, világítás
    if (t > 24 && b.type !== 'ind') power += (t - 24) * .12;                   // légkondicionálás
    if (t > 22) water += (t - 22) * .06;                                       // locsolás, hűtés
    return { power, water, extra };
  }
  function powerFactor(kind) {
    if (kind === 'solar') return ({ cloudy: .5, rain: .25, snow: .2, storm: .2, fog: .35, heat: .9 }[weather] ?? 1) * (season() === 'winter' ? .7 : 1);
    if (kind === 'wind') return weather === 'storm' ? 1.5 : weather === 'fog' || weather === 'heat' ? .6 : 1;
    if (kind === 'hydro') return { spring: 1.2, summer: .75, autumn: 1, winter: .85 }[season()];
    return 1;
  }

  /* --- útkarbantartás --- */
  const depots = () => [...state.structures].filter(([k, s]) => s.kind === 'roadDepot' && Sim.accessNode(k) !== null);
  const ends = key => { const i = key >> 2, [dx, dy] = DIRS[key & 3]; return [i, i + dx + dy * City.W]; };
  const distance = (a, b) => Math.hypot(a % City.W - b % City.W, (a / City.W | 0) - (b / City.W | 0));

  function fleet(key) {
    if (!fleets.has(key)) fleets.set(key, CREW.map(([body, color], n) => {
      const unit = { key, body, color, slot: Sim.buildings.get(key).slots[n], busy: false, scene: null };
      unit.slot.car = { body, color };
      return unit;
    }));
    return fleets.get(key);
  }
  const units = () => [...fleets.values()].flat();

  // Célszakasz: a járőr a leghavasabb (hókotró) vagy a legközelebbi hibás (javító) szakaszt keresi.
  function target(unit, from) {
    const claimed = new Set(units().map(u => u.target).filter(x => x !== undefined));
    let keys;
    if (unit.body === 'repair') keys = [...state.potholes];
    else {
      const all = [...state.roads.keys()], start = Math.random() * all.length | 0;
      keys = Array.from({ length: Math.min(60, all.length) }, (_, n) => all[(start + n * 7) % all.length]).filter(k => snowOn(k) > .12);
    }
    const score = k => distance(from, ends(k)[0]) - (unit.body === 'plow' ? snowOn(k) * 25 : 0);
    return keys.filter(k => !claimed.has(k)).sort((a, b) => score(a) - score(b)).slice(0, 4);
  }

  function goHome(unit, from) {
    const base = Sim.buildings.get(unit.key), home = Sim.accessNode(unit.key);
    const park = () => { if (Sim.buildings.get(unit.key) === base) unit.slot.car = { body: unit.body, color: unit.color }; unit.busy = false; };
    unit.target = undefined;
    const mover = base && home !== null && Sim.launch({ kind: 'service', body: unit.body, color: unit.color, beacon: 'amber', from, to: home, endPos: base.mouth, label: ['fromWork', 'toBase'], unit });
    if (!mover) { park(); return; }
    mover.pts.push({ x: unit.slot.x, y: unit.slot.y, v: 1.2 });
    mover.onArrive = park;
  }

  // Egy munkaszakasz: odamegy a hibás/havas élhez, elvégzi, majd folytatja vagy hazatér.
  function work(unit, from, legs) {
    const base = Sim.buildings.get(unit.key);
    for (const key of legs < 5 ? target(unit, from) : []) {
      const [a, b] = ends(key);
      const first = distance(from, a) <= distance(from, b) ? a : b;
      if (!Sim.reachable(from, first)) continue;
      const mover = Sim.launch({
        kind: 'service', body: unit.body, color: unit.color, beacon: 'amber', from, to: first,
        startPos: legs ? undefined : base.mouth, label: [legs ? 'fromWork' : 'fromStand', unit.body === 'plow' ? 'toPlow' : 'toRepair'], unit,
      });
      if (!mover) continue;
      mover.factor = unit.body === 'plow' ? .75 : .9;
      if (!legs) { mover.pts.unshift({ x: unit.slot.x, y: unit.slot.y, v: 1.2 }); [mover.x, mover.y] = [unit.slot.x, unit.slot.y]; unit.slot.car = null; }
      unit.busy = true;
      unit.target = key;
      mover.onArrive = () => {
        if (unit.body === 'plow') { clear(key); work(unit, first, legs + 1); return; }
        unit.scene = { x: mover.x, y: mover.y, angle: mover.angle, node: first, key, legs, until: Sim.now + 5 };
      };
      return true;
    }
    if (legs) goHome(unit, from);
    return false;
  }

  function clear(key) {
    cleared.set(key, state.snow);
    salted.set(key, Sim.now + 100);
  }

  function maintain() {
    let budget = 2;
    for (const [key] of depots()) {
      for (const unit of fleet(key)) {
        if (unit.busy || budget <= 0) continue;
        if (unit.body === 'plow' ? state.snow < .12 : !state.potholes.size) continue;
        budget--;
        work(unit, Sim.accessNode(key), 0);
      }
    }
  }

  function damage() {
    const all = [...state.roads.keys()].filter(k => !state.fixed.has(k));
    if (all.length < 10 || state.potholes.size >= Math.max(4, all.length * .04)) return;
    state.potholes.add(all[Math.random() * all.length | 0]);
  }

  let tick = 0;
  function update(dt) {
    // hónapváltás éjfélkor (az időugrás gomb is átlépheti)
    const m = Sim.minutes;
    if (lastMinutes !== null && m < lastMinutes - 720) setMonth(state.month + 1);
    lastMinutes = m;
    if (Sim.now >= weatherUntil) roll();

    const t = temperature();
    if (weather === 'snow') state.snow = Math.min(1, state.snow + dt / 45);
    else if (t > 0) state.snow = Math.max(0, state.snow - dt * (weather === 'rain' ? 3 : 1) * t / 500);
    if (state.snow <= .01) { state.snow = 0; cleared.clear(); }
    wet = weather === 'rain' || weather === 'storm' || weather === 'snow' ? 60 : Math.max(0, wet - dt);

    // kátyúk: télen és kora tavasszal a fagyás-olvadás miatt sűrűbben
    if ((damageTimer -= dt) <= 0) {
      damageTimer = (season() === 'winter' || month() === 2 ? 25 : 80) * (.5 + Math.random());
      damage();
    }
    // a hókotró menet közben takarít és sóz
    for (const mover of Sim.movers) {
      if (mover.body !== 'plow') continue;
      const edge = mover.pts[mover.seg]?.edge;
      if (edge !== undefined) clear(edge);
    }
    for (const unit of units()) {
      const s = unit.scene;
      if (!s || Sim.now < s.until) continue;
      unit.scene = null;
      state.potholes.delete(s.key);
      work(unit, s.node, s.legs + 1);
    }
    if ((tick += dt) < 1) return;
    tick = 0;
    for (const key of state.potholes) if (!state.roads.has(key)) state.potholes.delete(key);
    maintain();
  }

  function sync() {
    for (const [key, list] of fleets)
      if (!state.structures.has(key) || !Sim.buildings.has(key)) {
        for (const u of list) for (const m of [...Sim.movers]) if (m.unit === u) Sim.remove(m);
        fleets.delete(key);
      }
    for (const [key] of depots()) fleet(key);
  }
  function reset() {
    fleets.clear();
    cleared = new Map();
    salted = new Map();
    lastMinutes = null;
    wet = 0;
    damageTimer = 30;
    roll();
  }

  Sim.extensions.push({ sync, update, reset });

  return {
    ICONS, month, year, season, sun, temperature, ice, skip, snowOn, salt, roadFactor, accidentRisk, risk, visitors, bikeFriendly, demand, electricHeating, powerFactor, chimney,
    get weather() { return weather; },
    set weather(w) { weather = w; weatherUntil = Sim.now + 90; },
    set onSeason(fn) { listener = fn; },
    onScene: () => units().filter(u => u.scene).map(u => ({ ...u.scene, body: u.body, color: u.color })),
    stats: () => ({ total: units().length, busy: units().filter(u => u.busy).length, potholes: state.potholes.size }),
  };
})();
