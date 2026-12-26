'use strict';
/* Közművek: áram, víz, szemétszállítás. Az áram és a víz az egész városra közös hálózat:
   a termelést sorban kapják az épületek, amire nem jut, az panaszbuborékot mutat. */
const Utility = (() => {
  const { state, hash } = City;
  const POWER = { solar: 150, wind: 300, gas: 2000, coal: 3500, hydro: 1500, nuclear: 20000 };  // kW
  const PUMPS = { pumpGround: 60, pumpRiver: 200 };                                             // m³/h
  const TOWER = 250, TREATMENT = 300, TREATMENT_RIVER = 600;                                                           // m³/h
  const TRUCKS_PER_DEPOT = 3, TRUCK_LOAD = 8, TRASH_PERIOD = 240;                               // 1 = egy napi szemét

  const trucks = new Map();     // telephely mezője -> [foglalt kocsik]
  let timer = 0, queue = [], stale = true;       // queue: az épületek állandó kiszolgálási sorrendben
  let totals = empty();

  function empty() {
    return { power: { supply: 0, demand: 0, sources: {} }, water: { supply: 0, demand: 0, pumps: 0, towers: 0, treatment: 0 }, problems: { power: 0, water: 0, trash: 0 } };
  }

  // A szél időben változó erősségű (0,1–1).
  const windFactor = () => Math.max(.1, Math.min(1, .55 + .3 * Math.sin(Sim.now / 41) + .25 * Math.sin(Sim.now / 13 + 2)));
  const output = kind => !(kind in POWER) ? 0 : Math.round(POWER[kind] *
    Seasons.powerFactor(kind) * (kind === 'solar' ? Math.max(0, 1 - Sim.darkness()) : kind === 'wind' ? windFactor() : 1));

  // Egy épület pillanatnyi igénye: { power: kW, water: m³/h }
  // now: a körre közös értékek (esti többlet, hőmérséklet); q: az épület állandó jellemzői
  function need(key, b, now, q) {
    if (b.structure) return { power: b.type in POWER ? 0 : LARGE[b.type] || 3, water: 0 };
    const evening = now.evening, s = Seasons.demand(key, b, now.temperature, q.electric);
    const size = SIZE[Develop.levelOf(key) - 1] * City.DENSITY.size[City.densityOf(key)];   // a magasabb szint többet fogyaszt
    s.power *= size; s.water *= size; s.extra *= size;
    if (b.type === 'res') return { power: 5 * evening * s.power + s.extra, water: s.water };
    if (b.type === 'com') return { power: 4 * b.cells * evening * s.power, water: .4 * b.cells * s.water };
    // néhány gyár vízigényes
    return { power: 8 * b.cells * s.power, water: .5 * b.cells * (q.thirsty ? 4 : 1) * s.water };
  }

  const SIZE = [1, 1.6, 2.4];
  const LARGE = { garage: 15, underground: 15, airportSmall: 40, airport: 180, port: 30, cargoPort: 70,
    farm: 10, forestry: 10, mine: 90, foodPlant: 60, sawmill: 60, steelworks: 220, furnitureFactory: 45, machineFactory: 120, warehouse: 15 };   // kW
  const needsService = b => b.done && !b.structure && (b.type !== 'res' || b.occupied);
  const depots = () => [...state.structures].filter(([k, s]) => s.kind === 'wasteDepot' && Sim.accessNode(k) !== null);
  const dumps = () => [...state.structures].filter(([k, s]) => (s.kind === 'landfill' || s.kind === 'recycling') && Sim.accessNode(k) !== null);

  /* --- elosztás --- */
  // A sorrendből kikerülnek a lebontott épületek, és a helyükre fésülődnek az újak.
  function arrange() {
    const old = queue.filter(q => Sim.buildings.get(q.key) === q.b), known = new Set(old.map(q => q.b)), fresh = [];
    for (const [key, b] of Sim.buildings) if (!known.has(b)) fresh.push({ key, b, rank: hash(key, 96), electric: Seasons.electricHeating(key), thirsty: hash(key, 95) < .3 });
    fresh.sort((a, b) => a.rank - b.rank);
    queue = [];
    for (let i = 0, k = 0; i < old.length || k < fresh.length;)
      queue.push(k >= fresh.length || (i < old.length && old[i].rank <= fresh[k].rank) ? old[i++] : fresh[k++]);
    stale = false;
  }
  function balance() {
    const t = empty();
    const waterSum = { pumps: 0, towers: 0, treatment: 0 };
    for (const [key, s] of state.structures) {
      if (Disasters.flooded(key) || !City.linked(key)) continue;
      const kw = output(s.kind) * (s.kind === 'wind' ? 1 + .08 * state.height[key] : 1);   // a magaslaton erősebb a szél
      if (s.kind in POWER) {
        t.power.supply += kw;
        t.power.sources[s.kind] = (t.power.sources[s.kind] || 0) + kw;
      }
      if (s.kind in PUMPS) waterSum.pumps += PUMPS[s.kind];
      if (s.kind === 'tower') waterSum.towers += TOWER;
      if (s.kind === 'treatment') waterSum.treatment += TREATMENT;
      if (s.kind === 'treatmentRiver') waterSum.treatment += TREATMENT_RIVER;
    }
    Object.assign(t.water, waterSum);
    // a vízhez szivattyú, víztorony és víztisztító is kell: a leggyengébb láncszem a határ
    t.water.supply = Math.min(waterSum.pumps, waterSum.towers, waterSum.treatment);

    // állandó sorrend, hogy ne villogjon, ki marad szolgáltatás nélkül
    if (Disasters.blackout) t.power.supply = Disasters.backup();     // csak a tárolók adnak áramot
    if (stale) arrange();
    let power = t.power.supply, water = t.water.supply;
    const collectable = depots().length > 0 && dumps().length > 0;
    const now = { evening: 1 + .4 * Sim.darkness(), temperature: Seasons.temperature() };
    for (const q of queue) {
      const { key, b } = q;
      if (!b.done || !(b.structure || b.type !== 'res' || b.occupied)) continue;
      const want = need(key, b, now, q);
      if (Council.on('saver', key)) { want.power *= .88; want.water *= .88; }
      t.power.demand += want.power;
      t.water.demand += want.water;
      const wet = Disasters.flooded(key);
      b.power = !wet && want.power <= power && !Disasters.dark(b);
      if (b.power) power -= want.power;
      b.water = want.water <= water;
      if (b.water) water -= want.water;
      b.problems = null;
      if (!needsService(b)) continue;
      const list = [];
      if (!b.power) { list.push('power'); t.problems.power++; }
      if (!b.water) { list.push('water'); t.problems.water++; }
      if ((b.trash || 0) > (collectable ? 1.5 : .4)) { list.push('trash'); t.problems.trash++; }
      if (wet) list.push('flood');
      if (list.length) b.problems = list;
    }
    totals = t;
  }

  /* --- szemétszállítás --- */
  const distance = (a, b) => Math.hypot(a % City.W - b % City.W, (a / City.W | 0) - (b / City.W | 0));

  function launch(from, to, startKey, endKey, label) {
    const src = Sim.buildings.get(startKey), dst = Sim.buildings.get(endKey);
    if (!src || !dst) return null;
    return Sim.launch({ kind: 'garbage', body: 'garbage', color: '#2e7d32', from, to, startPos: src.mouth, endPos: dst.mouth, label });
  }

  const waitingTrash = level => [...Sim.buildings].filter(([k, b]) => needsService(b) && !b.claimed && (b.trash || 0) >= level && Sim.accessNode(k) !== null);

  // Egy kocsi köre: házról házra, majd a lerakóba vagy az újrahasznosítóba, végül haza.
  function tour(depot, slot) {
    const home = Sim.accessNode(depot);
    const release = () => { slot.busy = false; };

    const goHome = (from, fromKey) => {
      const mover = launch(from, home, fromKey, depot, ['fromDump', 'toStand']);
      if (mover) mover.onArrive = release; else release();
    };
    const unload = (from, fromKey) => {
      const list = dumps().sort(([a], [b]) => distance(from, Sim.accessNode(a)) - distance(from, Sim.accessNode(b)));
      for (const [key] of list) {
        const to = Sim.accessNode(key);
        const mover = launch(from, to, fromKey, key, ['fromRound', 'toDump']);
        if (!mover) continue;
        mover.onArrive = () => goHome(to, key);
        return;
      }
      goHome(from, fromKey);
    };
    const visit = (from, fromKey, [key, b], load) => {
      const to = Sim.accessNode(key);
      const mover = to === null ? null : launch(from, to, fromKey, key, ['fromRound', 'toBin']);
      if (!mover) return false;
      b.claimed = true;
      mover.onArrive = () => {
        b.claimed = false;
        if (Sim.buildings.get(key) !== b) { unload(to, depot); return; }
        b.trash = 0;
        const rest = load + 1 < TRUCK_LOAD ? waitingTrash(.25) : [];
        rest.sort(([a], [c]) => distance(to, Sim.accessNode(a)) - distance(to, Sim.accessNode(c)));
        if (!rest.length || !visit(to, key, rest[0], load + 1)) unload(to, key);
      };
      return true;
    };

    const targets = waitingTrash(.35).sort(([, a], [, b]) => b.trash - a.trash);
    for (const target of targets.slice(0, 4))
      if (visit(home, depot, target, 0)) { slot.busy = true; return true; }
    return false;
  }

  function dispatch() {
    if (!dumps().length) return;
    let budget = 2;
    for (const [key] of depots()) {
      if (!trucks.has(key)) trucks.set(key, Array.from({ length: TRUCKS_PER_DEPOT }, () => ({ busy: false })));
      for (const slot of trucks.get(key)) {
        if (slot.busy || budget <= 0) continue;
        budget--;
        tour(key, slot);
      }
    }
  }

  function update(dt) {
    if ((timer += dt) < 1) return;
    const grown = timer / TRASH_PERIOD * (Seasons.month() === 11 ? 1.3 : 1);   // decemberben több a szemét
    for (const [key, b] of Sim.buildings) if (needsService(b)) b.trash = Math.min(3, (b.trash || 0) + grown * (Council.on('recycle', key) ? .7 : 1));
    timer = 0;
    balance();
    dispatch();
  }
  function sync() {
    for (const key of trucks.keys()) if (!Sim.buildings.has(key)) trucks.delete(key);
    stale = true;
    balance();
  }
  function reset() {
    trucks.clear();
    queue = [];
    stale = true;
    totals = empty();
    timer = 0;
  }

  Sim.extensions.push({ sync, update, reset });

  return {
    POWER, output, balance,
    get totals() { return totals; },
    truckStats: () => {
      const all = [...trucks.values()].flat();
      return { total: depots().length * TRUCKS_PER_DEPOT, busy: all.filter(t => t.busy).length, dumps: dumps().length };
    },
  };
})();
