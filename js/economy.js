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
    trainStation: [25000, 350], cargoTerminal: [35000, 450],
    bakery: [6000, 60], cafe: [5000, 50], market: [28000, 260], fuel: [10000, 100], hotel: [26000, 240], office: [45000, 380],
    playground: [3000, 30], fountain: [4000, 45], museum: [30000, 320], church: [22000, 150], stadium: [120000, 1500], zoo: [90000, 1200],
    taxi: [3000, 120], station: [12000, 250], depot: [15000, 300],
    parkSmall: [2000, 20], parkMedium: [5000, 45], parkLarge: [12000, 100], garage: [25000, 180], underground: [35000, 200],
    solar: [6000, 60], wind: [8000, 80], gas: [20000, 500], coal: [30000, 800], hydro: [60000, 400], nuclear: [150000, 2500],
    pumpGround: [4000, 80], pumpRiver: [9000, 150], tower: [5000, 60], treatment: [10000, 180], treatmentRiver: [18000, 300],
    wasteDepot: [8000, 300], landfill: [10000, 150], recycling: [18000, 250],
    clinic: [6000, 200], hospitalSmall: [25000, 600], hospitalBig: [70000, 1500], policeSmall: [10000, 300], policeBig: [28000, 800],
    fireSmall: [10000, 300], fireBig: [28000, 800], crematorium: [9000, 150], cemetery: [15000, 200], roadDepot: [14000, 350],
    garden: [3000, 40], school: [16000, 450], university: [60000, 1500],
    kindergarten: [7000, 180], highSchool: [26000, 700], library: [9000, 160], tramDepot: [22000, 400], metro: [45000, 550],
    creche: [8000, 200], dayClub: [6000, 140], elderHome: [28000, 650], socialCentre: [14000, 300],
    townHall: [30000, 500], stormCentre: [24000, 420], floodPump: [12000, 160], battery: [15000, 140],
    farm: [14000, 140], forestry: [10000, 120], mine: [18000, 220], foodPlant: [16000, 260], sawmill: [14000, 240], steelworks: [28000, 380],
    furnitureFactory: [22000, 320], machineFactory: [45000, 600], warehouse: [9000, 120],
    airportSmall: [90000, 1900], airport: [260000, 5600], port: [60000, 1000], cargoPort: [95000, 1700], ferry: [14000, 180],
    postOffice: [9000, 160], parcelHub: [42000, 750], parcelLocker: [1200, 15],
    tennis: [6000, 90], gridiron: [38000, 480], soccer: [36000, 460], baseball: [36000, 460], athletics: [42000, 520], runTrack: [5000, 60], pool: [14000, 260], lido: [55000, 900], riverBeach: [16000, 260],
    funfair: [85000, 1500], rollerPark: [7000, 90], bmx: [8000, 80], motocross: [24000, 320], grove: [18000, 260], ridingCamp: [22000, 380], camping: [15000, 240], concertPark: [32000, 480],
    opera: [65000, 950], restaurant: [9000, 110], boatPark: [17000, 260], fishingPier: [2500, 25], nightclub: [14000, 170],
  };
  // városi alapszolgáltatások: ennyi lakosig ingyenes, fölötte fejenként ennyibe kerül havonta
  const FREE_CITIZENS = 200, PER_CITIZEN = 8;
  // ekkora városban telnek meg teljesen a látványosságok, illetve a saját cégek
  const SIGHT_CROWD = 1200, SHOP_CROWD = 500, FARE_CROWD = 800, PORT_CROWD = 1500;
  const ZONE = [0, 40, 50, 90];        // zónamező ára sűrűség szerint (kertvárosi, normál, sűrű)
  // egy mező kijelölése vagy átsorolása; ugyanazon a típuson csak a különbözetet kell fizetni
  const zoneRate = (oldType, oldDensity, type, density) => oldType === type ? Math.max(0, ZONE[density] - ZONE[oldDensity]) : ZONE[density];
  const STOP = 300, LIGHT = 1500, BUS = 60, BUS_FARES = 110, ROUNDABOUT = 5000, OVERPASS = 8000, CLOVER = 18000, ONEWAY = 20;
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
      const b = data.book;
      if (b && Number.isInteger(b.month)) out.book = { month: b.month, income: num(b.income, 0, 1e12, 0), expense: num(b.expense, 0, 1e12, 0), build: num(b.build, -1e12, 1e12, 0) };
    }
    return out;
  }

  /* --- építési költség --- */
  const RAIL = [300, 20];          // sín: építés, havi fenntartás
  const LANE = { busLanes: [120, 1.5], bikeways: [80, 1] };
  const TRAM = [250, 7], TUNNEL = [1200, 22], TRAM_STOP = 400;
  const SCULPT = 60, WATERWORK = 300, LEVEE = [250, .5];   // tereprendezés szintenként, vízfelület mezőnként, gát: építés, fenntartás
  const span = key => City.wet(key) ? 5 : 1 + .5 * City.climb(key);   // a híd ötször drágább, a kaptató szintenként másfélszeres
  // Mennyibe került, ami a korábbi állapot (before) óta épült?
  function price(before) {
    let cost = 0;
    for (let i = 0; i < state.height.length; i++) {
      if (state.terrain[i] !== before.terrain[i]) cost += WATERWORK;
      else if (state.height[i] !== before.height[i]) cost += SCULPT * Math.abs(state.height[i] - before.height[i]);
    }
    for (const i of state.levees) if (!before.levees.has(i)) cost += LEVEE[0];
    for (const [key, type] of state.roads) {
      const old = before.roads.get(key);
      if (old !== type) cost += Math.max(0, ROAD[type][0] - (old ? ROAD[old][0] : 0)) * span(key);
    }
    for (const key of state.paths) if (!before.paths.has(key)) cost += ROAD.walk[0] * span(key);
    for (const key of state.rails) if (!before.rails.has(key)) cost += RAIL[0] * span(key);
    for (const key of state.trams) if (!before.trams.has(key)) cost += TRAM[0] * span(key);
    for (const key of state.tunnels) if (!before.tunnels.has(key)) cost += TUNNEL[0];
    for (const i of state.tramStops) if (!before.tramStops.has(i)) cost += TRAM_STOP;
    for (const i of state.roundabouts) if (!before.roundabouts.has(i)) cost += ROUNDABOUT;
    for (const i of state.overpasses.keys()) if (!before.overpasses.has(i)) cost += OVERPASS;
    for (const i of state.interchanges) if (!before.interchanges.has(i)) cost += CLOVER;
    for (const kind of ['busLanes', 'bikeways']) for (const key of state[kind]) if (!before[kind].has(key)) cost += LANE[kind][0] * span(key);
    for (const [key, way] of state.oneway) if (before.oneway.get(key) !== way) cost += ONEWAY;
    for (const [i, type] of state.zones) cost += zoneRate(before.zones.get(i), before.density.get(i) || 2, type, City.densityOf(i));
    for (const [i, s] of state.structures) if (before.structures.get(i) !== s) cost += BUILD[s.kind][0];
    for (const i of state.stops) if (!before.stops.has(i)) cost += STOP;
    for (const i of state.lights) if (!before.lights.has(i)) cost += LIGHT;
    return cost;
  }
  // előnézethez
  const lanePrice = (points, kind) => {
    const keys = City.edgesOf(points).filter(k => City.takes[kind](state.roads.get(k)));
    return keys.reduce((s, k) => s + (state[kind].has(k) ? 0 : LANE[kind][0] * span(k)), 0);
  };
  function roadPrice(points, type) {
    let cost = 0;
    if (type === 'levee') return LEVEE[0] * points.filter(([x, y]) => { const i = City.idx(x, y); return !state.levees.has(i) && state.terrain[i] !== City.TERRAIN.WATER && City.structureAt(x, y) === null; }).length;
    for (let n = 1; n < points.length; n++) {
      const key = City.edgeBetween(...points[n - 1], ...points[n]);
      if (type === 'walk') cost += state.paths.has(key) ? 0 : ROAD.walk[0] * span(key);
      else if (type === 'rail') cost += state.rails.has(key) || state.roads.has(key) ? 0 : RAIL[0] * span(key);
      else if (type === 'tram') cost += state.trams.has(key) || !state.roads.has(key) || state.roads.get(key) === 'highway' ? 0 : TRAM[0] * span(key);
      else if (type === 'tunnel') cost += state.tunnels.has(key) ? 0 : TUNNEL[0];
      else {
        const old = state.roads.get(key);
        if (old !== type && !state.rails.has(key)) cost += Math.max(0, ROAD[type][0] - (old ? ROAD[old][0] : 0)) * span(key);
      }
    }
    return cost;
  }
  const upkeep = id => BUILD[id]?.[1] ?? 0;
  const itemPrice = id => BUILD[id]?.[0] ?? { stop: STOP, tramStop: TRAM_STOP, roundabout: ROUNDABOUT, overpass: OVERPASS, interchange: OVERPASS + CLOVER }[id] ?? LIGHT;

  const afford = cost => creative() || cost <= 0 || eco().money >= cost;
  // false, ha nincs rá pénz; egyébként levonja.
  function charge(cost) {
    if (!afford(cost)) return false;
    if (!creative()) { eco().money -= cost; book().build += cost; }
    return true;
  }
  // visszavont építkezés
  function unbuild(cost) {
    if (creative()) return;
    eco().money += cost;
    book().build -= cost;
  }
  // egyszeri tétel: jutalom, rendezvény bevétele, vagy negatív értékkel kár
  function refund(cost) {
    if (creative()) return;
    eco().money += cost;
    if (cost > 0) book().income += cost; else book().expense -= cost;
  }

  /* --- havi zárás: a hónapban ténylegesen befolyt és kifizetett összegek; a hitel nem számít bele --- */
  const book = () => eco().book || (eco().book = { month: state.month, income: 0, expense: 0, build: 0 });
  let monthly = null;
  function closeMonth() {
    const done = book();
    if (done.month === state.month) return;
    eco().book = null;
    if (Math.round(done.income) || Math.round(done.expense) || Math.round(done.build)) monthly?.({ ...done, creative: creative() });
  }

  /* --- havi mérleg, elégedettség, kereslet --- */
  const PARK_TURNS = 8;              // egy átlagosan foglalt hely ennyi díjat hoz havonta
  let parked = null;                 // a díjköteles helyeken álló autók mozgóátlaga (egy játéknapra)
  let report = null, tick = 0, warned = false, listener = null;

  function figures() {
    const e = eco();
    const base = { res: 0, com: 0, ind: 0 }, plain = { res: 0, com: 0, ind: 0 }, taxes = { res: 0, com: 0, ind: 0 };   // adóalap, adókulccsal súlyozva, és a tényleges bevételhez
    const total = { population: 0, lots: 0, jobs: 0 }, wards = new Map(Council.districts.map(d => [d.id, { population: 0, lots: 0, jobs: 0, homes: 0, happy: 0 }]));
    const pay = (type, key, amount, keep = 1) => { const rate = Council.tax(type, key); base[type] += amount; plain[type] += amount * rate; taxes[type] += amount * keep * rate; };
    let adults = 0, population = 0, coming = 0, comJobs = 0, indJobs = 0;
    for (const [key, b] of Sim.buildings) {
      if (b.structure || (!b.done && b.start > Sim.now)) continue;
      const ward = wards.get(Council.districtOf(key)?.id), jobs = b.type === 'res' ? 0 : City.jobsOf(b);
      for (const s of ward ? [total, ward] : [total]) { s.lots++; s.jobs += jobs; }
      // a kereslethez az épülő házak is számítanak, az adóhoz csak a készek
      if (b.type === 'com') { comJobs += jobs; pay('com', key, jobs, Council.on('quiet', key) ? .94 : 1); }
      else if (b.type === 'ind') { indJobs += jobs; pay('ind', key, jobs, Council.on('clean', key) ? .88 : 1); }
      else if (b.done && b.occupied) {
        // a gyerek nem adózik, a nyugdíjas keveset
        const h = People.of(key);
        population += h.ages.length;
        adults += h.workers;
        pay('res', key, h.workers * 1.5 + h.seniors * .6);
        if (ward) { ward.population += h.ages.length; ward.homes++; ward.happy += b.happy ?? 50; }
      }
      else if (b.done || b.begun) coming += City.residentsOf(key);
    }
    let ownJobs = 0, ownIncome = 0, tickets = 0;
    for (const s of City.working()) {
      const company = City.COMPANIES[s.kind];
      if (company) { ownJobs += company.jobs; ownIncome += company.income; }
      tickets += (City.SIGHTS[s.kind]?.ticket || 0) * (Leisure.KINDS[s.kind] ? Leisure.season(s.kind) : 1);   // a strand télen nem hoz bevételt
    }
    total.population = population;
    const jobs = comJobs + indJobs + ownJobs, workforce = Math.round(adults * .9);
    const unemployment = workforce > 0 ? Math.max(0, workforce - jobs) / workforce : 0;
    const happiness = Math.round(Math.max(0, Math.min(100, Develop.cityAverage() - 30 * unemployment)));

    const clamp = v => Math.round(Math.max(-100, Math.min(100, v)));
    const gap = (wanted, have) => 100 * (wanted - have) / (wanted + 10);
    // a keresletet az átlagos adókulcs mozgatja
    const rates = {};
    for (const type of ['res', 'com', 'ind']) rates[type] = base[type] ? plain[type] / base[type] : e.tax[type];
    const boost = Council.everywhere('business') ? 15 : 0;
    const demand = {
      // lakás akkor kell, ha van betöltetlen állás és jó itt élni
      res: clamp(gap(jobs + 40, workforce + coming * .55) + (happiness - 55) * .8 - (rates.res - DEFAULT_TAX) * 4),
      com: clamp(gap(population * .4 + 25, comJobs) - (rates.com - DEFAULT_TAX) * 5 - Council.parking * 2 + boost + Post.quality * 6),   // a jó csomagszállítás a webáruházakat segíti
     
      ind: clamp(gap(population * .45 + 30, indJobs) - (rates.ind - DEFAULT_TAX) * 5 + boost),
    };

    const filled = jobs ? Math.min(1, workforce / jobs) : 0;
    const income = {
      // a munkanélküliek alig adóznak
      res: taxes.res * 16 * (1 - .75 * unemployment) / DEFAULT_TAX,
      // a képzett munkaerő többet termel
      com: taxes.com * filled * Education.boost() * 14 / DEFAULT_TAX,
      ind: taxes.ind * filled * Education.boost() * 12 / DEFAULT_TAX,
      companies: ownIncome * filled * Math.min(1, .3 + population / SHOP_CROWD),
      sights: tickets * Council.revenue('sights') * Math.min(1, population / SIGHT_CROWD),
      rail: Rail.income(),
      fares: (Lines.income() + Ferry.income() + Transit.buses.length * BUS_FARES * Council.revenue('bus')) * Math.min(1, population / FARE_CROWD),
      parking: Council.parking * (parked || 0) * PARK_TURNS,
      ports: Ports.income() * Math.min(1, population / PORT_CROWD),
      goods: Goods.income(),
      post: Post.income(),
    };
    let roads = 0, buildings = 0;
    for (const [key, type] of state.roads) if (!state.fixed.has(key)) roads += ROAD[type][1] * span(key);
    for (const key of state.rails) roads += RAIL[1] * span(key);
    for (const key of state.trams) roads += TRAM[1] * span(key);
    for (const kind of ['busLanes', 'bikeways']) for (const key of state[kind]) roads += LANE[kind][1] * span(key);
    roads += state.tunnels.size * TUNNEL[1] + state.tramStops.size * 12 + state.roundabouts.size * 30 + state.overpasses.size * 60 + state.interchanges.size * 140;
    roads += state.levees.size * LEVEE[1] + state.paths.size * ROAD.walk[1] + state.lights.size * 20 + state.stops.size * 10;
    for (const s of state.structures.values()) buildings += BUILD[s.kind][1];
    const expense = { roads, buildings, city: Math.max(0, population - FREE_CITIZENS) * PER_CITIZEN, buses: state.lines.reduce((n, l) => n + l.buses, 0) * BUS, interest: e.loan * INTEREST, council: Council.cost(total, wards), imports: Goods.imports() };
    const sum = o => Object.values(o).reduce((a, v) => a + v, 0);
    return { population, jobs, workforce, happiness, filled, demand, rates, total, wards, income, expense, net: sum(income) - sum(expense) };
  }
  const current = () => report || (report = figures());

  // Építkezés és beköltözés csak akkor indul, ha van rá kereslet (kreatív módban mindig).
  // Az átlagosnál olcsóbb kerületben hamarabb, a drágábban később építkeznek.
  function allows(type, key) {
    if (creative()) return true;
    const r = current(), local = key === undefined ? r.rates[type] : Council.tax(type, key);
    return r.demand[type] - (local - r.rates[type]) * (type === 'res' ? 4 : 5) > 0;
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
    if ((tick += dt) >= 1) {
      if (Council.parking) { const n = Sim.paidParked(); parked = parked === null ? n : parked + (n - parked) * Math.min(1, tick / MONTH * 2); }
      else parked = null;
      tick = 0;
      report = null;
    }
    closeMonth();
    const r = current(), sum = o => Object.values(o).reduce((a, v) => a + v, 0);
    book().income += sum(r.income) * dt / MONTH;
    book().expense += sum(r.expense) * dt / MONTH;
    if (creative()) return;
    const e = eco();
    e.money += r.net * dt / MONTH;
    if (e.money < 0 && !warned) { warned = true; listener?.(); }
    else if (e.money > 1000) warned = false;
  }

  Sim.extensions.push({ update, reset: () => { report = null; parked = null; warned = false; } });

  return {
    START, LOAN_STEP, LOAN_MAX, fresh, restore, price, roadPrice, lanePrice, zoneRate, itemPrice, upkeep, afford, charge, refund, unbuild,
    allows, started, borrow, repay, setTax, enableCreative,
    get creative() { return creative(); },
    get money() { return eco().money; },
    get loan() { return eco().loan; },
    get tax() { return eco().tax; },
    get report() { return current(); },
    refresh: () => { report = null; return current(); },
    set onBroke(fn) { listener = fn; },
    set onMonth(fn) { monthly = fn; },
  };
})();
