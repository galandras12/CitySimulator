'use strict';
/* Közösségi közlekedés: taxiállomások és buszjáratok (depó, buszállomás, megállók). */
const Transit = (() => {
  const { CELL, state } = City;
  const TAXIS_PER_STAND = 3, BUSES_PER_DEPOT = 6, BUS_CAPACITY = 24;
  const STOP_REACH = 14;          // ennyi mezőn belül gyalogol valaki a megállóig
  const LINE_COLORS = ['#1a73e8', '#d93025', '#188038', '#a142f4', '#e8710a', '#00796b'];

  const taxis = new Map();        // állomás mezője -> [{ slot, busy }]
  let buses = [], waiting = new Map(); // megálló -> [utas]

  const nodeOf = ref => state.stops.has(ref) ? ref : Sim.accessNode(ref);
  const dist = (a, b) => Math.hypot(a % City.W - b % City.W, (a / City.W | 0) - (b / City.W | 0));

  /* --- taxi --- */
  function fleet(key) {
    const b = Sim.buildings.get(key);
    if (!taxis.has(key)) taxis.set(key, b.slots.slice(0, TAXIS_PER_STAND).map(slot => {
      slot.car = { body: 'taxi', color: '#ffca28' };
      return { slot, busy: false };
    }));
    return taxis.get(key);
  }

  // A legközelebbi szabad taxi érte megy az utasnak, majd elviszi a céljához.
  function taxi(person, dest, type) {
    const from = Sim.accessNode(person.place), to = Sim.accessNode(dest);
    if (from === null || to === null || !Sim.reachable(from, to)) return false;
    const stands = [...state.structures].filter(([k, s]) => s.kind === 'taxi' && Sim.accessNode(k) !== null)
      .sort(([a], [b]) => dist(Sim.accessNode(a), from) - dist(Sim.accessNode(b), from));
    for (const [key] of stands) {
      const cab = fleet(key).find(c => !c.busy);
      const home = Sim.accessNode(key);
      if (!cab || !Sim.reachable(home, from)) continue;
      const stand = Sim.buildings.get(key), pickup = Sim.buildings.get(person.place), drop = Sim.buildings.get(dest);
      const back = () => {
        const mover = Sim.launch({ kind: 'taxi', body: 'taxi', color: '#ffca28', from: to, to: home, endPos: stand.mouth, label: ['fromFare', 'toStand'] });
        const park = () => { if (Sim.buildings.get(key) === stand) cab.slot.car = { body: 'taxi', color: '#ffca28' }; cab.busy = false; };
        if (!mover) { park(); return; }
        mover.pts.push({ x: cab.slot.x, y: cab.slot.y, v: 1.2 });
        mover.onArrive = park;
      };
      const carry = () => {
        const mover = Sim.launch({ kind: 'taxi', body: 'taxi', color: '#ffca28', from, to, startPos: pickup.mouth, endPos: drop.mouth, label: ['fromFare', 'toFare'], riders: 1 });
        const done = () => { Sim.settle(person, Sim.buildings.has(dest) ? dest : person.home, Sim.buildings.has(dest) ? type : 'home'); back(); };
        if (mover) mover.onArrive = done; else done();
      };
      const mover = Sim.launch({ kind: 'taxi', body: 'taxi', color: '#ffca28', from: home, to: from, endPos: pickup.mouth, label: ['fromStand', 'toPickup'] });
      if (!mover) continue;
      mover.pts.unshift({ x: cab.slot.x, y: cab.slot.y, v: 1.2 });
      [mover.x, mover.y] = [cab.slot.x, cab.slot.y];
      mover.onArrive = carry;
      cab.busy = true;
      cab.slot.car = null;
      person.busy = true;
      return true;
    }
    return false;
  }

  /* --- busz --- */
  const nearest = (stops, node) => stops.reduce((best, ref) => {
    const n = nodeOf(ref);
    const d = n === null ? Infinity : dist(n, node);
    return d < best.d ? { ref, d } : best;
  }, { ref: null, d: Infinity });

  // Busszal: gyalog a megállóig, várakozás, utazás, majd gyalog a célig.
  function bus(person, dest, type) {
    const from = Sim.accessNode(person.place), to = Sim.accessNode(dest);
    for (let n = 0; n < state.lines.length; n++) {
      if (!buses.some(b => b.line === n)) continue;
      const a = nearest(state.lines[n].stops, from), b = nearest(state.lines[n].stops, to);
      if (a.ref === null || b.ref === null || a.ref === b.ref || a.d > STOP_REACH || b.d > STOP_REACH) continue;
      const src = Sim.buildings.get(person.place);
      const walker = Sim.launch({ kind: 'walk', person, color: '#5f6368', from, to: nodeOf(a.ref), startPos: src.mouth, label: ['from' + person.at, 'toStop'] });
      if (!walker) return false;
      const rider = { person, dest, type, line: n, alight: b.ref, since: null };
      person.busy = true;
      walker.onArrive = () => {
        rider.since = Sim.now;
        if (!waiting.has(a.ref)) waiting.set(a.ref, []);
        waiting.get(a.ref).push(rider);
      };
      return true;
    }
    return false;
  }

  function leaveBus(rider, stop) {
    const { person, dest, type } = rider;
    const home = () => Sim.settle(person, person.home, 'home');
    const drop = Sim.buildings.get(dest), from = nodeOf(stop);
    if (!drop || from === null) { home(); return; }
    const walker = Sim.launch({ kind: 'walk', person, color: '#5f6368', from, to: Sim.accessNode(dest), endPos: drop.mouth, label: ['fromStop', 'toGoal'] });
    if (!walker) { Sim.settle(person, dest, type); return; }
    walker.onArrive = () => Sim.buildings.has(dest) ? Sim.settle(person, dest, type) : home();
  }

  // Hány busz állhat egyszerre a megállóban.
  const capacity = ref => state.stops.has(ref) ? 1 : 4;
  const standing = (ref, except) => buses.filter(b => b !== except && b.dwell !== null && b.at === ref).length;

  function drive(b) {
    const line = state.lines[b.line];
    const target = line.stops[b.next];
    const node = nodeOf(target);
    const station = state.stops.has(target) ? null : Sim.buildings.get(target);
    const origin = b.atStation;
    const mover = node === null || b.node === null ? null : Sim.launch({
      kind: 'bus', body: 'bus', color: LINE_COLORS[b.line % LINE_COLORS.length], from: b.node, to: node,
      startPos: origin?.mouth, endPos: station?.mouth, label: ['lineFrom', 'lineTo'], riders: b.riders.length, lineNumber: b.line + 1, bus: b,
    });
    if (!mover) { b.retry = Sim.now + 5; b.next = (b.next + 1) % line.stops.length; return; }
    if (origin) { mover.pts.unshift({ x: b.x, y: b.y, v: 1.2 }); [mover.x, mover.y] = [b.x, b.y]; }
    if (station) {
      // a buszállomás szabad beállója
      const bay = station.slots[buses.filter(o => o !== b && o.at === target).length % station.slots.length];
      mover.pts.push({ x: bay.x, y: bay.y, v: 1.2 });
    }
    b.mover = mover;
    mover.onArrive = () => {
      b.mover = null;
      b.node = node;
      b.at = target;
      b.atStation = station;
      [b.x, b.y, b.angle] = [mover.x, mover.y, mover.angle];
      b.dwell = Sim.now + 2.5;
      // leszállás, felszállás
      b.riders = b.riders.filter(r => { if (r.alight !== target) return true; leaveBus(r, target); return false; });
      const queue = waiting.get(target) || [];
      waiting.set(target, queue.filter(r => {
        if (r.line !== b.line || b.riders.length >= BUS_CAPACITY) return true;
        b.riders.push(r);
        return false;
      }));
      b.next = (b.next + 1) % state.lines[b.line].stops.length;
    };
  }

  function update() {
    for (const b of buses) {
      if (b.mover) {
        // ha a megálló foglalt, a busz a közelében vár
        const m = b.mover, target = state.lines[b.line].stops[b.next];
        const end = m.pts[m.pts.length - 1];
        const queued = Math.hypot(end.x - m.x, end.y - m.y) < CELL && standing(target, b) >= capacity(target);
        m.factor = queued ? 0.0001 : 1;
        continue;
      }
      if (b.dwell !== null && Sim.now < b.dwell) continue;
      if (Sim.now < b.retry) continue;
      b.dwell = null;
      b.at = null;
      drive(b);
    }
    // aki sokáig vár hiába, hazamegy gyalog
    for (const [stop, queue] of waiting)
      waiting.set(stop, queue.filter(r => {
        if (Sim.now - r.since < 90) return true;
        leaveBus(r, stop);
        return false;
      }));
  }

  // A járatokhoz a depókból indulnak a buszok.
  function rebuild() {
    for (const b of buses) if (b.mover) Sim.remove(b.mover);
    for (const b of buses) for (const r of b.riders) Sim.settle(r.person, r.person.home, 'home');
    for (const queue of waiting.values()) for (const r of queue) Sim.settle(r.person, r.person.home, 'home');
    buses = [];
    waiting = new Map();
    const depots = [...state.structures].filter(([k, s]) => s.kind === 'depot' && Sim.accessNode(k) !== null);
    let available = depots.length * BUSES_PER_DEPOT;
    state.lines.forEach((line, n) => {
      for (let k = 0; k < line.buses && available > 0; k++, available--) {
        const [key] = depots[available % depots.length];
        const depot = Sim.buildings.get(key), bay = depot.slots[k % depot.slots.length];
        buses.push({
          line: n, next: (k * Math.ceil(line.stops.length / line.buses)) % line.stops.length, riders: [], mover: null,
          node: Sim.accessNode(key), atStation: depot, at: null, dwell: null, retry: Sim.now + k * 3 + n,
          x: bay.x, y: bay.y, angle: bay.angle,
        });
      }
    });
  }

  let signature = '';
  function sync() {
    for (const key of taxis.keys()) if (!Sim.buildings.has(key)) taxis.delete(key);
    for (const [key, s] of state.structures) if (s.kind === 'taxi') fleet(key);
    const next = JSON.stringify([state.lines, [...state.stops], [...state.structures.keys()]]);
    // a járatok csak akkor indulnak újra, ha maga a közlekedési hálózat változott
    if (next !== signature || buses.some(b => !b.mover && b.node === null)) { signature = next; rebuild(); }
  }
  function reset() {
    taxis.clear();
    buses = [];
    waiting = new Map();
    signature = '';
  }

  Sim.extensions.push({ taxi, bus, sync, update, reset });

  return {
    LINE_COLORS,
    get buses() { return buses; },
    waitingAt: ref => waiting.get(ref)?.length || 0,
    stats: () => ({
      taxis: [...taxis.values()].flat().length, buses: buses.length,
      wanted: state.lines.reduce((n, l) => n + l.buses, 0),
    }),
  };
})();
