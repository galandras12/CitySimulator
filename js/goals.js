'use strict';
/* Célok és mérföldkövek. A teljesített célok a mentésbe kerülnek; jutalmat csak gazdasági módban adnak. */
const Goals = (() => {
  const { state } = City;
  // [lakosság, azonosító, jutalom]
  const RANKS = [[0, 'rank0', 0], [100, 'rank1', 10000], [400, 'rank2', 20000], [1500, 'rank3', 40000], [5000, 'rank4', 80000], [20000, 'rank5', 150000]];
  const structures = () => [...state.structures.values()];
  const has = (...kinds) => structures().some(s => kinds.includes(s.kind));
  const lots = (test) => { let n = 0; for (const [k, b] of Sim.buildings) if (!b.structure && b.done && test(k, b)) n++; return n; };

  // [azonosító, jutalom, teljesült-e(jelentés)]
  const GOALS = [
    ['gRoad', 1000, () => [...state.roads.keys()].filter(k => !state.fixed.has(k)).length >= 10],
    ['gHomes', 2000, () => lots((k, b) => b.type === 'res' && b.occupied) >= 10],
    ['gWork', 2000, () => lots((k, b) => b.type === 'com') >= 3 && lots((k, b) => b.type === 'ind') >= 3],
    ['gPower', 3000, () => has('solar', 'wind', 'gas', 'coal', 'hydro', 'nuclear')],
    ['gWater', 3000, () => has('pumpGround', 'pumpRiver') && has('tower') && has('treatment', 'treatmentRiver')],
    ['gTrash', 3000, () => has('wasteDepot') && has('landfill', 'recycling')],
    ['gSafety', 5000, () => has('policeSmall', 'policeBig') && has('fireSmall', 'fireBig') && has('clinic', 'hospitalSmall', 'hospitalBig')],
    ['gSchool', 5000, () => has('school')],
    ['gPark', 4000, () => structures().filter(s => s.kind === 'garden').length >= 3],
    ['gBus', 4000, () => state.lines.some(l => l.stops.length >= 2)],
    ['gLevel2', 6000, () => lots(k => Develop.levelOf(k) >= 2) >= 5],
    ['gLevel3', 15000, () => lots(k => Develop.levelOf(k) >= 3) >= 5],
    ['gBridge', 4000, () => [...state.roads.keys()].some(k => !state.fixed.has(k) && City.wet(k))],
    ['gRail', 8000, () => Rail.running],
    ['gRound', 2000, () => state.roundabouts.size > 0],
    ['gOverpass', 4000, () => state.overpasses.size > 0],
    ['gInterchange', 10000, () => state.interchanges.size > 0],
    ['gFerry', 8000, () => Ferry.boats.length > 0],
    ['gPost', 4000, () => Post.delivered >= 100],
    ['gParcels', 12000, () => Post.delivered >= 2000 && has('parcelHub') && has('parcelLocker')],
    ['gBusLane', 4000, () => state.busLanes.size >= 15],
    ['gBike', 4000, () => state.bikeways.size >= 30],
    ['gTram', 6000, () => Lines.trams.length > 0],
    ['gMetro', 15000, () => Lines.metros.length > 0],
    ['gPort', 12000, () => [...Ports.harbours.values()].some(h => h.served > 0)],
    ['gAirport', 25000, () => [...Ports.airports.values()].some(a => a.served > 0)],
    ['gEducation', 12000, r => r.population >= 200 && Education.index() >= 60],
    ['gBirths', 6000, () => People.born() >= 50],
    ['gCare', 12000, () => has('creche') && has('dayClub', 'elderHome') && has('socialCentre')],
    ['gFarm', 4000, () => Goods.harvested >= 200],
    ['gChain', 8000, () => Goods.local >= 10],
    ['gExport', 12000, () => Goods.income() - Goods.imports() >= 5000],
    ['gDense', 8000, () => lots((k, b) => City.densityOf(k) === 3) >= 20],
    ['gHall', 5000, () => Council.active],
    ['gDistricts', 8000, r => [...r.wards.values()].filter(w => w.population >= 50).length >= 2],
    ['gCompany', 5000, () => structures().filter(s => City.COMPANIES[s.kind]).length >= 3],
    ['gSight', 6000, () => structures().filter(s => City.SIGHTS[s.kind]).length >= 3],
    ['gSport', 10000, () => new Set(structures().map(s => s.kind).filter(k => Leisure.SPORT.has(k))).size >= 5],
    ['gSummer', 8000, () => has('lido') && has('riverBeach', 'boatPark', 'fishingPier')],
    ['gNight', 8000, () => has('opera', 'concertPark') && has('restaurant') && has('nightclub')],
    ['gHappy', 10000, r => r.happiness >= 70 && r.population >= 200],
    ['gProfit', 5000, r => r.net >= 3000],
    ['gYear', 10000, r => state.month >= 15 && r.population >= 100],
  ];

  let tick = 0, listener = null;

  function check() {
    const report = Economy.refresh();
    // régebbi mentés: ami már teljesült, jutalom és értesítés nélkül kerül be
    const silent = !state.goals;
    if (silent) state.goals = new Set();
    const reached = [];
    const unlock = (id, reward) => {
      if (state.goals.has(id)) return;
      state.goals.add(id);
      if (silent) return;
      const paid = Economy.creative ? 0 : reward;
      Economy.refund(paid);
      reached.push({ id, reward: paid });
    };
    for (const [population, id, reward] of RANKS) if (population && report.population >= population) unlock(id, reward);
    for (const [id, reward, test] of GOALS) if (!state.goals.has(id) && test(report)) unlock(id, reward);
    if (reached.length) listener?.(reached);
  }

  function summary() {
    const population = Economy.report.population;
    let rank = 0;
    RANKS.forEach(([, id], i) => { if (state.goals?.has(id)) rank = i; });
    const next = RANKS[rank + 1];
    return {
      rank: RANKS[rank][1], population,
      next: next ? { id: next[1], population: next[0], reward: next[2], progress: Math.min(1, population / next[0]) } : null,
      goals: GOALS.map(([id, reward]) => ({ id, reward, done: !!state.goals?.has(id) })),
    };
  }

  function update(dt) {
    if ((tick += dt) < 2) return;
    tick = 0;
    if (state.name) check();
  }

  Sim.extensions.push({ update, reset: () => { tick = 0; } });

  return { check, summary, set onReach(fn) { listener = fn; } };
})();
