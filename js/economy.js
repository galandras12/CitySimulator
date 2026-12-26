'use strict';
/* Gazdaság: árak, adók, fenntartás, hitel, elégedettség és kereslet; kreatív mód.
   Az összegek „havi” értékek (egy hónap = egy játéknap), folyamatosan könyvelve. */
const Economy = (() => {
  const { state, ROAD_KEYS } = City;
  const MONTH = 240;                       // szimulációs másodperc
  const START = 200000, LOAN_STEP = 50000, LOAN_MAX = 200000, INTEREST = .01;
  // útfajta -> [építés, havi fenntartás] mezőnként (20 m)
  const ROAD = { street: [100, 1.5], side: [150, 2], big: [300, 4], main: [500, 6], multilane: [800, 9], highway: [1500, 15], walk: [40, .3] };
  // épület -> [építés, havi fenntartás]
  const BUILD = {
    taxi: [3000, 120], station: [12000, 250], depot: [15000, 300],
    parkSmall: [2000, 20], parkMedium: [5000, 45], parkLarge: [12000, 100], garage: [25000, 180], underground: [35000, 200],
    solar: [6000, 60], wind: [8000, 80], gas: [20000, 500], coal: [30000, 800], hydro: [60000, 400], nuclear: [150000, 2500],
    pumpGround: [4000, 80], pumpRiver: [9000, 150], tower: [5000, 60], treatment: [10000, 180], treatmentRiver: [18000, 300],
    wasteDepot: [8000, 300], landfill: [10000, 150], recycling: [18000, 250],
    clinic: [6000, 200], hospitalSmall: [25000, 600], hospitalBig: [70000, 1500], policeSmall: [10000, 300], policeBig: [28000, 800],
    fireSmall: [10000, 300], fireBig: [28000, 800], crematorium: [9000, 150], cemetery: [15000, 200], roadDepot: [14000, 350],
  };
  const ZONE = 50, STOP = 300, LIGHT = 1500, BUS = 60;
  const DEFAULT_TAX = 9;

  const fresh = () => ({ creative: false, money: START, loan: 0, tax: { res: DEFAULT_TAX, com: DEFAULT_TAX, ind: DEFAULT_TAX } });
  const eco = () => state.economy || (state.economy = fresh());
  const creative = () => eco().creative;

  // Mentésből visszaolvasás; a régebbi (gazdaság nélküli) mentés kezdőtőkét kap.
  function restore(data) {
    const out = fresh();
    if (data && typeof data === 'object') {
      const num = (v, min, max, fallback) => Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
      out.creative = data.creative === true;
      out.money = num(data.money, -1e9, 1e12, START);
      out.loan = num(data.loan, 0, LOAN_MAX, 0);
      for (const type of ['res', 'com', 'ind']) out.tax[type] = num(data.tax?.[type], 0, 20, DEFAULT_TAX);
    }
    return out;
  }

  /* --- építési költség --- */
  // Mennyibe került, ami a korábbi állapot (before) óta épült?
  function price(before) {
    let cost = 0;
    for (const [key, type] of state.roads) {
      const old = before.roads.get(key);
      if (old !== type) cost += Math.max(0, ROAD[type][0] - (old ? ROAD[old][0] : 0));
    }
    for (const key of state.paths) if (!before.paths.has(key)) cost += ROAD.walk[0];
    for (const [i, type] of state.zones) if (before.zones.get(i) !== type) cost += ZONE;
    for (const [i, s] of state.structures) if (before.structures.get(i) !== s) cost += BUILD[s.kind][0];
    for (const i of state.stops) if (!before.stops.has(i)) cost += STOP;
    for (const i of state.lights) if (!before.lights.has(i)) cost += LIGHT;
    return cost;
  }
  // előnézethez
  function roadPrice(points, type) {
    let cost = 0;
    for (let n = 1; n < points.length; n++) {
      const key = City.edgeBetween(...points[n - 1], ...points[n]);
      if (type === 'walk') cost += state.paths.has(key) ? 0 : ROAD.walk[0];
      else {
        const old = state.roads.get(key);
        if (old !== type) cost += Math.max(0, ROAD[type][0] - (old ? ROAD[old][0] : 0));
      }
    }
    return cost;
  }
  const zonePrice = cells => cells * ZONE;
  const itemPrice = id => BUILD[id]?.[0] ?? (id === 'busStop' ? STOP : LIGHT);

  const afford = cost => creative() || cost <= 0 || eco().money >= cost;
  // false, ha nincs rá pénz; egyébként levonja.
  function charge(cost) {
    if (!afford(cost)) return false;
    if (!creative()) eco().money -= cost;
    return true;
  }
  const refund = cost => { if (!creative()) eco().money += cost; };

  /* --- havi mérleg, elégedettség, kereslet --- */
  let report = null, tick = 0, warned = false, listener = null;

  function figures() {
    const e = eco();
    let population = 0, houses = 0, comJobs = 0, indJobs = 0, serviced = 0, troubled = 0;
    for (const [key, b] of Sim.buildings) {
      if (b.structure || (!b.done && b.start > Sim.now)) continue;
      // a kereslethez az épülő házak is számítanak, az adóhoz csak a készek
      if (b.type === 'res') houses++;
      else if (b.type === 'com') comJobs += City.jobsOf(b);
      else indJobs += City.jobsOf(b);
      if (!b.done || (b.type === 'res' && !b.occupied)) continue;
      if (b.type === 'res') population += City.residentsOf(key);
      serviced++;
      if (b.problems?.length) troubled += b.problems.length / 3;
    }
    const jobs = comJobs + indJobs, workforce = Math.round(population * .55);
    const has = (...kinds) => [...state.structures.values()].some(s => kinds.includes(s.kind));
    const tax = (e.tax.res + e.tax.com + e.tax.ind) / 3;
    const unemployment = workforce > 0 ? Math.max(0, workforce - jobs) / workforce : 0;
    let happiness = 60 - (serviced ? 35 * troubled / serviced : 0) - 3 * (tax - DEFAULT_TAX) - 30 * unemployment;
    if (has('policeSmall', 'policeBig')) happiness += 8;
    if (has('fireSmall', 'fireBig')) happiness += 8;
    if (has('clinic', 'hospitalSmall', 'hospitalBig')) happiness += 8;
    happiness -= Math.min(10, state.potholes.size);
    happiness = Math.round(Math.max(0, Math.min(100, happiness)));

    const clamp = v => Math.round(Math.max(-100, Math.min(100, v)));
    const gap = (wanted, have) => 100 * (wanted - have) / (wanted + 10);
    const demand = {
      // lakás akkor kell, ha van betöltetlen állás és jó itt élni
      res: clamp(gap(jobs + 40, workforce) + (happiness - 55) * .8 - (e.tax.res - DEFAULT_TAX) * 4),
      com: clamp(gap(population * .4 + 25, comJobs) - (e.tax.com - DEFAULT_TAX) * 5),
      ind: clamp(gap(population * .45 + 30, indJobs) - (e.tax.ind - DEFAULT_TAX) * 5),
    };

    const filled = jobs ? Math.min(1, workforce / jobs) : 0;
    const income = {
      res: population * 16 * e.tax.res / DEFAULT_TAX,
      com: comJobs * filled * 14 * e.tax.com / DEFAULT_TAX,
      ind: indJobs * filled * 12 * e.tax.ind / DEFAULT_TAX,
    };
    let roads = 0, buildings = 0;
    for (const [key, type] of state.roads) if (!state.fixed.has(key)) roads += ROAD[type][1];
    roads += state.paths.size * ROAD.walk[1] + state.lights.size * 20 + state.stops.size * 10;
    for (const s of state.structures.values()) buildings += BUILD[s.kind][1];
    const expense = { roads, buildings, buses: state.lines.reduce((n, l) => n + l.buses, 0) * BUS, interest: e.loan * INTEREST };
    const sum = o => Object.values(o).reduce((a, v) => a + v, 0);
    return { population, jobs, workforce, happiness, demand, income, expense, net: sum(income) - sum(expense) };
  }
  const current = () => report || (report = figures());

  // Építkezés és beköltözés csak akkor indul, ha van rá kereslet (kreatív módban mindig).
  function allows(type) {
    if (creative()) return true;
    return current().demand[type] > 0;
  }
  // a frissen indult építkezés azonnal csökkentse a keresletet
  const started = () => { report = null; };

  function borrow() {
    const e = eco();
    if (e.loan + LOAN_STEP > LOAN_MAX) return false;
    e.loan += LOAN_STEP;
    e.money += LOAN_STEP;
    report = null;
    return true;
  }
  function repay() {
    const e = eco(), amount = Math.min(LOAN_STEP, e.loan);
    if (!amount || e.money < amount) return false;
    e.loan -= amount;
    e.money -= amount;
    report = null;
    return true;
  }
  function setTax(type, value) {
    eco().tax[type] = Math.max(0, Math.min(20, value | 0));
    report = null;
  }
  function enableCreative() {
    eco().creative = true;
    report = null;
  }

  function update(dt) {
    if ((tick += dt) >= 1) { tick = 0; report = null; }
    if (creative()) return;
    const e = eco();
    e.money += current().net * dt / MONTH;
    if (e.money < 0 && !warned) { warned = true; listener?.(); }
    else if (e.money > 1000) warned = false;
  }

  Sim.extensions.push({ update, reset: () => { report = null; warned = false; } });

  return {
    START, LOAN_STEP, LOAN_MAX, fresh, restore, price, roadPrice, zonePrice, itemPrice, afford, charge, refund,
    allows, started, borrow, repay, setTax, enableCreative,
    get creative() { return creative(); },
    get money() { return eco().money; },
    get loan() { return eco().loan; },
    get tax() { return eco().tax; },
    get report() { return current(); },
    refresh: () => { report = null; return current(); },
    set onBroke(fn) { listener = fn; },
  };
})();
