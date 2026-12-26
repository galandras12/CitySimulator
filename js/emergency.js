'use strict';
/* Sürgősségi szolgálatok: egészségügy, rendőrség, tűzoltóság, halottszállítás.
   Az események (beteg, bűneset, tűz, haláleset) az épületekben keletkeznek; a szolgálatok
   járművei az utakon érkeznek, a mentőhelikopter légvonalban repül. */
const Emergency = (() => {
  const { CELL, state, idx, hash } = City;
  // állomás fajta -> [szolgálat, járművek száma]
  const BASES = {
    hospitalSmall: ['medical', 2], hospitalBig: ['medical', 5],
    policeSmall: ['police', 2], policeBig: ['police', 5],
    fireSmall: ['fire', 2], fireBig: ['fire', 4],
    crematorium: ['death', 1], cemetery: ['death', 2],
  };
  const VEHICLES = {
    medical: { body: 'ambulance', color: '#f8fafc', siren: 'redblue', stay: 4 },
    police: { body: 'police', color: '#e8eefc', siren: 'blue', stay: 6 },
    fire: { body: 'firetruck', color: '#d32f2f', siren: 'red', stay: 0 },
    death: { body: 'hearse', color: '#1f2024', siren: null, stay: 5 },
  };
  const SERVICE_OF = { patient: 'medical', crime: 'police', fire: 'fire', death: 'death' };
  const GRAVES = 140;                 // egy temető férőhelye
  const TIMEOUT = { patient: 75, mild: 35, crime: 90, death: 200 };

  const fleets = new Map();           // állomás mezője -> [egység]
  let incidents = [], helicopters = [], ruins = [], timers = null, tick = 0, heliTimer = 90;
  let enabled = true, accidentTimer = 120;

  const rnd = (a, b) => a + Math.random() * (b - a);
  const distance = (a, b) => Math.hypot(a % City.W - b % City.W, (a / City.W | 0) - (b / City.W | 0));
  const middle = l => [(l.x + l.w / 2) * CELL, (l.y + l.h / 2) * CELL];

  /* --- egységek --- */
  function fleet(key) {
    if (!fleets.has(key)) {
      const s = state.structures.get(key), [service, n] = BASES[s.kind];
      fleets.set(key, Array.from({ length: n }, (_, k) => {
        const unit = { key, service, slot: Sim.buildings.get(key).slots[k], mover: null, scene: null, job: null, patrol: false, nextPatrol: Sim.now + rnd(8, 40) };
        park(unit);
        return unit;
      }));
    }
    return fleets.get(key);
  }
  const units = () => [...fleets.values()].flat();
  function park(unit) {
    const v = VEHICLES[unit.service];
    if (unit.slot) unit.slot.car = { body: v.body, color: v.color };
    Object.assign(unit, { mover: null, scene: null, job: null, patrol: false });
  }
  const leave = unit => { if (unit.slot) unit.slot.car = null; };

  // A jármű által utoljára érintett kereszteződés: innen lehet átirányítani.
  function passed(mover) {
    for (let i = mover.seg; i > 0; i--) {
      const node = mover.pts[i].node;
      if (node !== undefined && !state.overpasses.has(node)) return node;   // felüljárón nem lehet irányt váltani
    }
    return mover.start;
  }

  function send(unit, from, to, options) {
    const v = VEHICLES[unit.service];
    const mover = Sim.launch({ kind: 'service', body: v.body, color: v.color, from, to, ...options });
    if (!mover) return null;
    mover.factor = options.siren ? 1.5 : 1;
    unit.mover = mover;
    return mover;
  }

  function goHome(unit, fromNode) {
    const key = unit.key, base = Sim.buildings.get(key), home = Sim.accessNode(key);
    const carried = unit.service === 'death' && unit.job;
    unit.scene = null;
    unit.job = null;
    const arrive = () => {
      if (Sim.buildings.get(key) !== base) return;
      const s = state.structures.get(key);
      if (carried && s?.kind === 'cemetery') s.graves = Math.min(GRAVES, (s.graves || 0) + 1);
      park(unit);
    };
    const mover = base && home !== null ? send(unit, fromNode, home, { endPos: base.mouth, label: ['fromCall', carried ? 'toCemetery' : 'toBase'] }) : null;
    if (!mover) { arrive(); return; }
    if (unit.slot) mover.pts.push({ x: unit.slot.x, y: unit.slot.y, v: 1.2 });
    mover.onArrive = arrive;
  }

  // A legközelebbi szabad (vagy járőröző) egység elindul az eseményhez.
  function dispatchUnit(inc, service = SERVICE_OF[inc.type]) {
    const b = inc.car ? null : Sim.buildings.get(inc.key), to = inc.car ? inc.node : Sim.accessNode(inc.key);
    if ((!b && !inc.car) || to === null) return false;
    const dest = inc.car ? [inc.x, inc.y] : b.mouth;
    const free = units().filter(u => u.service === service && !u.job && !u.scene && (!u.mover || u.patrol) &&
      !(service === 'death' && (state.structures.get(u.key)?.graves || 0) >= GRAVES));
    const origin = u => u.mover ? passed(u.mover) : Sim.accessNode(u.key);
    free.sort((a, c) => distance(origin(a) ?? 0, to) - distance(origin(c) ?? 0, to));
    for (const unit of free) {
      const from = origin(unit), base = Sim.buildings.get(unit.key);
      if (from === null || !base || !Sim.reachable(from, to)) continue;
      const patrolling = unit.mover;
      const at = patrolling ? [patrolling.x, patrolling.y] : null;
      if (patrolling) Sim.remove(patrolling);
      const mover = send(unit, from, to, {
        siren: VEHICLES[service].siren, startPos: at || base.mouth, endPos: dest,
        label: [patrolling ? 'fromPatrol' : 'fromStand', 'toCall'],
      });
      if (!mover) { unit.mover = null; continue; }
      if (!patrolling && unit.slot) { mover.pts.unshift({ x: unit.slot.x, y: unit.slot.y, v: 1.2 }); [mover.x, mover.y] = [unit.slot.x, unit.slot.y]; }
      leave(unit);
      unit.job = inc;
      unit.patrol = false;
      inc.units.push(unit);
      mover.onArrive = () => {
        unit.mover = null;
        unit.scene = { x: mover.x, y: mover.y, angle: mover.angle, node: to, until: Sim.now + VEHICLES[service].stay };
        // a balesethez rendőrnek és mentőnek is meg kell érkeznie
        if (inc.car) { if (servicesOf(inc.type).every(s => inc.units.some(u => u.service === s && u.scene))) resolve(inc); }
        else if (service !== 'fire') resolve(inc);
      };
      return true;
    }
    return false;
  }

  // Járőrözés: céltalan körút a város egy véletlen épületéhez, majd vissza.
  function patrol(unit) {
    const home = Sim.accessNode(unit.key), targets = [...Sim.buildings.keys()];
    unit.nextPatrol = Sim.now + rnd(25, 70);
    if (home === null || targets.length < 2) return;
    const to = Sim.accessNode(Sim.pick(targets));
    if (to === null || to === home || !Sim.reachable(home, to)) return;
    const base = Sim.buildings.get(unit.key);
    const mover = send(unit, home, to, { startPos: base.mouth, label: ['fromStand', 'onPatrol'] });
    if (!mover) return;
    leave(unit);
    unit.patrol = true;
    mover.onArrive = () => goHome(unit, to);
  }

  /* --- mentőhelikopter (csak a nagy kórházból) --- */
  const helipad = key => { const s = state.structures.get(key); return middle(s); };
  const freeHeli = () => [...state.structures].find(([k, s]) => s.kind === 'hospitalBig' && City.linked(k) && !helicopters.some(h => h.base === k));

  function flight(base, legs, done) {
    const [x, y] = legs[0];
    helicopters.push({ base, legs: legs.slice(1), x, y, angle: 0, wait: 0, done, onLeg: null });
    return helicopters[helicopters.length - 1];
  }
  // Riasztás a kórházból a helyszínre és vissza.
  function airlift(inc) {
    const pad = freeHeli(), b = Sim.buildings.get(inc.key);
    if (!pad || !b) return false;
    const home = helipad(pad[0]), target = middle(b.lot);
    const heli = flight(pad[0], [home, target, home]);
    heli.onLeg = () => { resolve(inc); heli.onLeg = null; };
    inc.air = true;
    return true;
  }
  // Más városból érkező betegszállítás a helipadra, majd a gép elrepül.
  function transfer() {
    const pad = freeHeli();
    if (!pad) return;
    const edge = [Math.random() < .5 ? 0 : City.W * CELL, Math.random() * City.H * CELL];
    flight(pad[0], [edge, helipad(pad[0]), edge]);
  }
  function fly(dt) {
    for (const h of helicopters) {
      if (h.wait > 0) { h.wait -= dt; continue; }
      const target = h.legs[0];
      if (!target) { h.gone = true; continue; }
      const dx = target[0] - h.x, dy = target[1] - h.y, left = Math.hypot(dx, dy), step = 9 * CELL * dt;
      if (left > .1) h.angle = Math.atan2(dy, dx);
      if (left <= step) {
        [h.x, h.y] = target;
        h.legs.shift();
        h.wait = 4;
        h.onLeg?.();
      } else { h.x += dx / left * step; h.y += dy / left * step; }
    }
    helicopters = helicopters.filter(h => !h.gone && state.structures.has(h.base));
  }

  /* --- események --- */
  // másodpercenként egyszer gyűjtjük össze (nagy városban drága lenne minden lépésben)
  let pool = [], poolAt = -10;
  function eligible() {
    if (Sim.now - poolAt >= 1 || Sim.now < poolAt) {
      poolAt = Sim.now;
      pool = [...Sim.buildings].filter(([, b]) => b.done && !b.structure && (b.type !== 'res' || b.occupied));
    }
    return pool.filter(([key, b]) => !b.alert && Sim.buildings.get(key) === b);
  }

  // Közúti baleset: az egyik autó megáll, rendőr és mentő kell hozzá.
  const SERVICES = { accident: ['police', 'medical'] };
  const servicesOf = type => SERVICES[type] || [SERVICE_OF[type]];
  function crash(car) {
    car = car || Sim.pick(Sim.movers.filter(m => m.kind === 'car' && !m.crashed && m.seg > 2 && m.seg < m.pts.length - 3));
    if (!car) return null;
    car.crashed = true;
    car.speedBefore = car.factor;
    car.factor = 0;
    const inc = { type: 'accident', key: -1, car, node: passed(car), x: car.x, y: car.y, born: Sim.now, units: [] };
    incidents.push(inc);
    return inc;
  }

  // Természetes halál: a halottas kocsit a városméret szerint ritkítva hívják, a többit a család intézi.
  function mourn(key, b) {
    if (!enabled || !timers || timers.death > 0 || b.alert || cached.length < 8) return;
    timers.death = Math.max(80, Math.min(500, 9000 / cached.length)) * rnd(.5, 1.5);
    raise('death', key, b, { counted: true });
  }
  // Az elhunyt hiányzik a lakosságból; ha egy munkahelyen történt, egy véletlen háztartásból.
  function bury(key, b) {
    if (b.type !== 'res' || !b.occupied) {
      const homes = [...Sim.buildings].filter(([, q]) => q.type === 'res' && q.done && q.occupied);
      if (!homes.length) return;
      [key, b] = Sim.pick(homes);
    }
    People.lose(key);
  }

  function raise(type, key, b, extra) {
    if (type === 'death' && !extra?.counted) bury(key, b);
    const inc = { type, key, b, born: Sim.now, units: [], ...extra };
    b.alert = inc;
    incidents.push(inc);
    return inc;
  }
  function resolve(inc) {
    inc.over = true;
    if (inc.b && inc.b.alert === inc) inc.b.alert = null;
    if (inc.car) { inc.car.crashed = false; inc.car.factor = inc.car.speedBefore; }
  }
  const ignite = (key, b) => raise('fire', key, b, { heat: .3, burn: 0, spread: 10 });

  // Rendelő: az enyhe beteg odasétál (vagy -megy), és hazajön.
  function visitClinic(inc) {
    const from = Sim.accessNode(inc.key);
    if (from === null) return false;
    const clinics = [...state.structures].filter(([k, s]) => (s.kind === 'clinic' || s.kind.startsWith('hospital')) && Sim.accessNode(k) !== null)
      .sort(([a], [c]) => distance(from, Sim.accessNode(a)) - distance(from, Sim.accessNode(c)));
    for (const [key] of clinics) {
      const to = Sim.accessNode(key), clinic = Sim.buildings.get(key);
      const kind = distance(from, to) > 14 ? 'car' : 'walk';
      const mover = Sim.launch({ kind, body: 'hatch', color: '#26a69a', from, to, startPos: inc.b.mouth, endPos: clinic.mouth, label: ['fromhome', 'toClinic'] });
      if (!mover) continue;
      resolve(inc);
      mover.onArrive = () => Sim.launch({ kind, body: 'hatch', color: '#26a69a', from: to, to: from, startPos: clinic.mouth, endPos: inc.b.mouth, label: ['fromClinic', 'tohome'] });
      return true;
    }
    return false;
  }

  function destroy(inc) {
    resolve(inc);
    raze(inc.key, inc.b);
  }
  // Az épület megsemmisül: rom marad a helyén, a zóna is megszűnik.
  function raze(key, b) {
    const l = b.lot;
    ruins.push({ x: l.x, y: l.y, w: l.w, h: l.h, until: Sim.now + 120 });
    for (const i of Lots.cellsOf(l, City.W)) state.zones.delete(i);
    state.lots.delete(key);
    state.version++;
    Disasters.lose();
  }

  function burn(inc, dt) {
    const fighting = inc.units.filter(u => u.scene).length;
    // víz nélkül nehezebb oltani
    inc.heat = Math.min(1, inc.heat + dt * (fighting ? .004 - fighting * (inc.b.water === false ? .035 : .08) : .012));
    inc.burn += dt * Math.max(0, inc.heat) * (fighting ? .35 : 1);
    if (inc.heat <= 0) { resolve(inc); return; }
    if (inc.burn > 48) { destroy(inc); return; }
    if ((inc.spread -= dt) > 0) return;
    inc.spread = 8;
    if (inc.heat < .6 || incidents.filter(i => i.type === 'fire' && !i.over).length >= 6 || Math.random() > .25) return;
    const a = inc.b.lot;
    const near = eligible().filter(([, b]) => {
      const c = b.lot;
      return c.x <= a.x + a.w && a.x <= c.x + c.w && c.y <= a.y + a.h && a.y <= c.y + c.h;
    });
    if (near.length) ignite(...Sim.pick(near));
  }

  let cached = [], checkedAt = -10;
  function generate(dt) {
    if (!enabled) return;
    if (Sim.now - checkedAt >= 1 || Sim.now < checkedAt) { checkedAt = Sim.now; cached = eligible(); }
    const list = cached;
    if (list.length < 8) return;
    // átlagos időköz (mp): minél nagyobb a város, annál sűrűbbek az események
    const every = (base, min, max) => Math.max(min, Math.min(max, base / list.length)) * rnd(.5, 1.5);
    timers ||= { fire: 150, patient: 45, crime: 60, death: 120 };
    // balesetek: rossz időben és rossz úton sokkal gyakoribbak
    if ((accidentTimer -= dt * Seasons.accidentRisk()) <= 0) {
      accidentTimer = rnd(120, 300);
      if (!incidents.some(i => i.type === 'accident' && !i.over)) crash();
    }
    for (const type of Object.keys(timers)) {
      if ((timers[type] -= dt * Seasons.risk(type) * (type === 'crime' ? Education.crime() * Leisure.crime() : type === 'patient' ? People.sickness() * Leisure.sickness() : 1)) > 0 || type === 'death') continue;
      const [key, b] = Sim.pick(list);
      if (b.alert) continue;
      if (type === 'fire') { timers.fire = every(9000, 60, 400); if (!Council.spares('fireCheck', key)) ignite(key, b); }
      if (type === 'crime') { timers.crime = every(4000, 30, 250); if (!Council.spares('watch', key)) raise('crime', key, b); }
      if (type === 'patient') {
        timers.patient = every(2500, 18, 180);
        if (Council.spares('checkup', key)) continue;
        const mild = b.type === 'res' && Math.random() < .5;
        const inc = raise(mild ? 'mild' : 'patient', key, b, { critical: !mild && Math.random() < .25 });
        if (mild) visitClinic(inc);
      }
    }
  }

  function manage() {
    for (const inc of incidents) {
      if (inc.over) continue;
      const age = Sim.now - inc.born;
      if (inc.type === 'accident') {
        for (const s of servicesOf(inc.type)) if (!inc.units.some(u => u.service === s)) dispatchUnit(inc, s);
        // ha nem jön segítség, egy idő után elvontatják
        if (age > 60) resolve(inc);
        continue;
      }
      if (inc.type === 'fire') {
        const wanted = inc.heat > .55 ? 3 : 2;
        if (inc.units.length < wanted) dispatchUnit(inc);
        continue;
      }
      if (inc.type === 'mild') { if (age > TIMEOUT.mild) resolve(inc); continue; }
      if (!inc.units.length && !inc.air) {
        // súlyos esetben helikopter, ha van; különben mentőautó, végső esetben mégis a helikopter
        if (inc.type === 'patient' && inc.critical && airlift(inc)) continue;
        if (!dispatchUnit(inc) && inc.type === 'patient' && age > 20) airlift(inc);
      }
      if (age > TIMEOUT[inc.type] && !inc.units.length && !inc.air) {
        resolve(inc);
        // ellátatlan súlyos beteg meghalhat
        if (inc.type === 'patient' && Math.random() < .5) raise('death', inc.key, inc.b);
      }
    }
  }

  function update(dt) {
    generate(dt);
    for (const inc of incidents) {
      if (inc.over) continue;
      if (inc.car) { if (inc.car.done) resolve(inc); }
      else if (Sim.buildings.get(inc.key) !== inc.b) resolve(inc);
      else if (inc.type === 'fire') burn(inc, dt);
    }
    for (const unit of units()) {
      if (unit.scene && Sim.now >= unit.scene.until && !(unit.job?.type === 'fire' && !unit.job.over)) goHome(unit, unit.scene.node);
      else if (unit.service === 'police' && !unit.mover && !unit.scene && Sim.now >= unit.nextPatrol) patrol(unit);
    }
    fly(dt);
    ruins = ruins.filter(r => r.until > Sim.now);
    if ((tick += dt) < 1) return;
    tick = 0;
    manage();
    incidents = incidents.filter(i => !i.over);
    if ((heliTimer -= 1) <= 0) { heliTimer = rnd(120, 300); if (enabled) transfer(); }
  }

  function sync() {
    for (const [key, list] of fleets)
      if (!state.structures.has(key) || !Sim.buildings.has(key)) {
        for (const u of list) {
          if (u.mover) Sim.remove(u.mover);
          if (u.job) u.job.units = u.job.units.filter(x => x !== u);
        }
        fleets.delete(key);
      }
    for (const [key, s] of state.structures) if (s.kind in BASES) fleet(key);
  }
  function reset() {
    fleets.clear();
    incidents = [];
    helicopters = [];
    ruins = [];
    timers = null;
    heliTimer = 90;
    accidentTimer = 120;
  }

  Sim.extensions.push({ sync, update, reset });

  return {
    BASES, GRAVES, crash, mourn, raze,
    ignite: (key, b) => { if (!b.alert) ignite(key, b); }, alarm: (key, b) => { if (!b.alert) raise('crime', key, b); },
    get helicopters() { return helicopters; },
    get ruins() { return ruins; },
    get incidents() { return incidents; },
    get enabled() { return enabled; },
    set enabled(v) {
      enabled = v;
      if (!v) for (const inc of incidents) resolve(inc);
    },
    // a helyszínen álló járművek (kirajzoláshoz)
    onScene: () => units().filter(u => u.scene).map(u => ({ ...u.scene, ...VEHICLES[u.service] })),
    stats: () => Object.fromEntries(['medical', 'police', 'fire', 'death'].map(service => {
      const list = units().filter(u => u.service === service);
      return [service, { total: list.length, free: list.filter(u => !u.job && !u.scene).length, open: incidents.filter(i => !i.over && servicesOf(i.type).includes(service)).length }];
    })),
    _raise: (type, key, extra) => { const b = Sim.buildings.get(key); return type === 'fire' ? ignite(key, b) : raise(type, key, b, extra); },
  };
})();
