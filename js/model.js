'use strict';
/* Térképadat: rácsalapú modell. Az utak és járdák szomszédos mezőközéppontok közti élek
   (8 irány), a zónák és a terep mezőnként tárolódnak. */
const City = (() => {
  const CELL = 24, METERS_PER_CELL = 20;
  const SIZES = { small: [96, 72], medium: [160, 120], large: [256, 192], huge: [400, 300] };
  let [W, H] = SIZES.medium;
  const DIRS = [[1, 0], [1, 1], [0, 1], [-1, 1]]; // K, DK, D, DNy

  // A sorrend a rajzolási rang: a későbbi típus kerül felülre.
  const ROADS = {
    street:    { name: 'Kis utca',       width: 8,  fill: '#ffffff', casing: '#cfd4da' },
    side:      { name: 'Mellékút',       width: 11, fill: '#ffffff', casing: '#bdc3ca' },
    big:       { name: 'Nagy út',        width: 15, fill: '#ffffff', casing: '#a9b0b9' },
    main:      { name: 'Főút',           width: 16, fill: '#feefc3', casing: '#f2b63c' },
    multilane: { name: 'Többsávos út',   width: 21, fill: '#fde293', casing: '#e8a317' },
    highway:   { name: 'Autópálya',      width: 24, fill: '#f8a85c', casing: '#d9731f' },
  };
  const ROAD_KEYS = Object.keys(ROADS);
  const ZONES = {
    res: { name: 'Lakózóna',   tint: '#dcefd9', edge: '#81b978' },
    com: { name: 'Üzleti zóna', tint: '#fdf0d5', edge: '#e3b04b' },
    ind: { name: 'Gyárzóna',   tint: '#e6e1ee', edge: '#9d8cbc' },
  };
  const ZONE_KEYS = Object.keys(ZONES);
  const TERRAIN = { LAND: 0, WATER: 1, PARK: 2 };
  // Közlekedési épületek: szélesség az utca mentén × mélység
  // A sorrend a mentésfájlban is számít: új fajta csak a végére kerülhet.
  const STRUCTURES = {
    taxi: [2, 2], station: [4, 3], depot: [4, 3],
    parkSmall: [2, 2], parkMedium: [3, 3], parkLarge: [5, 4], garage: [3, 3], underground: [2, 2],
    solar: [2, 2], wind: [2, 2], gas: [3, 3], coal: [4, 3], hydro: [4, 3], nuclear: [6, 5],
    pumpGround: [2, 2], pumpRiver: [2, 2], tower: [2, 2], treatment: [3, 3],
    wasteDepot: [3, 3], landfill: [5, 4], recycling: [3, 3],
    clinic: [2, 2], hospitalSmall: [4, 4], hospitalBig: [6, 5], policeSmall: [3, 2], policeBig: [4, 3],
    fireSmall: [3, 2], fireBig: [5, 3], crematorium: [3, 3], cemetery: [6, 5],
    roadDepot: [4, 3], treatmentRiver: [3, 3], garden: [3, 3], school: [4, 3], university: [6, 4],
    trainStation: [5, 2], cargoTerminal: [5, 3],
    bakery: [2, 2], cafe: [2, 2], market: [4, 3], fuel: [3, 2], hotel: [3, 3], office: [3, 3],
    playground: [2, 2], fountain: [2, 2], museum: [4, 3], church: [3, 4], stadium: [6, 5], zoo: [6, 5],
    tramDepot: [4, 3], metro: [2, 2], kindergarten: [2, 2], highSchool: [4, 3], library: [2, 2],
    airportSmall: [8, 4], airport: [12, 7], port: [5, 3], cargoPort: [6, 4],
    creche: [2, 2], dayClub: [2, 2], elderHome: [4, 3], socialCentre: [3, 2],
    townHall: [4, 3],
    farm: [6, 5], forestry: [4, 4], mine: [4, 4], foodPlant: [4, 3], sawmill: [4, 3], steelworks: [5, 4], furnitureFactory: [4, 3], machineFactory: [5, 4], warehouse: [4, 3],
    stormCentre: [4, 3], floodPump: [3, 2], battery: [3, 2], ferry: [3, 2],
    postOffice: [3, 2], parcelHub: [5, 4], parcelLocker: [1, 1],
    // sport és szórakozás
    tennis: [3, 3], gridiron: [7, 5], soccer: [6, 5], baseball: [6, 6], athletics: [9, 6], runTrack: [5, 4], pool: [3, 3], lido: [6, 5], riverBeach: [5, 3], funfair: [7, 6], rollerPark: [3, 3],
    bmx: [4, 4], motocross: [8, 6], grove: [10, 8], ridingCamp: [6, 5], camping: [6, 5], concertPark: [6, 6], opera: [5, 4], restaurant: [2, 2], boatPark: [6, 5], fishingPier: [2, 3], nightclub: [2, 2],
  };
  // Saját céges épületek: munkahely, havi bevétel (teli állománynál), üzlet-e
  const COMPANIES = {
    bakery: { jobs: 6, income: 520, shop: true }, cafe: { jobs: 5, income: 430, shop: true }, market: { jobs: 22, income: 1900, shop: true },
    fuel: { jobs: 6, income: 700, shop: true }, hotel: { jobs: 18, income: 1600 }, office: { jobs: 45, income: 3000 },
    restaurant: { jobs: 10, income: 900, shop: true }, nightclub: { jobs: 12, income: 1300, shop: true },
    // termelő üzemek: a bevételük az eladott áruból jön (goods.js)
    farm: { jobs: 10, income: 0 }, forestry: { jobs: 8, income: 0 }, mine: { jobs: 16, income: 0 }, foodPlant: { jobs: 18, income: 0 }, sawmill: { jobs: 14, income: 0 },
    steelworks: { jobs: 30, income: 0 }, furnitureFactory: { jobs: 24, income: 0 }, machineFactory: { jobs: 40, income: 0 }, warehouse: { jobs: 6, income: 0 },
  };
  // Látványosságok: mennyivel több látogatót vonzanak, és mennyi a havi jegybevétel
  const SIGHTS = {
    playground: { draw: .03, ticket: 0 }, fountain: { draw: .05, ticket: 0 }, museum: { draw: .18, ticket: 900 },
    church: { draw: .08, ticket: 0 }, stadium: { draw: .35, ticket: 3500 }, zoo: { draw: .3, ticket: 2800 },
    tennis: { draw: .03, ticket: 350 }, gridiron: { draw: .15, ticket: 1500 }, soccer: { draw: .16, ticket: 1500 }, baseball: { draw: .14, ticket: 1400 }, athletics: { draw: .15, ticket: 1300 },
    runTrack: { draw: .02, ticket: 0 }, pool: { draw: .04, ticket: 900 }, lido: { draw: .25, ticket: 4200 }, riverBeach: { draw: .2, ticket: 1500 }, funfair: { draw: .4, ticket: 5200 },
    rollerPark: { draw: .04, ticket: 350 }, bmx: { draw: .05, ticket: 250 }, motocross: { draw: .15, ticket: 1700 }, grove: { draw: .12, ticket: 0 }, ridingCamp: { draw: .1, ticket: 1400 },
    camping: { draw: .2, ticket: 1600 }, concertPark: { draw: .25, ticket: 2300 }, opera: { draw: .25, ticket: 2600 }, boatPark: { draw: .12, ticket: 1200 }, fishingPier: { draw: .04, ticket: 150 },
  };
  const PLACEMENT = { hydro: 'river', pumpRiver: 'bank', treatmentRiver: 'bank', trainStation: 'rail', cargoTerminal: 'rail', tramDepot: 'tram', port: 'shore', cargoPort: 'shore', ferry: 'shore', riverBeach: 'shore', fishingPier: 'shore', farm: 'soil', forestry: 'forest', mine: 'ore' };
  const NATURAL = { soil: 'needSoil', forest: 'needForest', ore: 'needOre' };   // természeti kincsre települő épületek
  // Zónák sűrűsége: 1 kertvárosi, 2 normál, 3 sűrű
  const DENSITY = { size: [0, .7, 1, 1.8], cap: [0, 2, 3, 3] };
  const STRUCTURE_KEYS = Object.keys(STRUCTURES);

  const state = {
    name: '',
    streetLang: 'hu',   // az utcanevek nyelve: az új játék indításakor rögzül
    lots: new Map(),    // bal felső mező -> telek
    fixed: new Set(),   // élkulcs: a bevezető autópálya, nem bontható
    structures: new Map(), // bal felső mező -> { kind, x, y, w, h, dir } (taxiállomás, depó, buszállomás)
    stops: new Set(),   // útmező: kis buszmegálló
    lights: new Set(),  // útmező: közlekedési lámpa (csak kereszteződésben)
    lines: [],          // buszjáratok: { stops: [mező], buses }
    time: 390,          // napszak percben (mentéshez)
    month: 3,           // eltelt hónapok 2026 januárja óta (3 = április)
    snow: 0,            // hóréteg 0..1
    potholes: new Set(), // élkulcs: hibás útszakasz
    losses: new Map(),  // csak 1.5.2-es mentésből: lakótelek -> hány lakó hiányzik
    people: new Map(),  // lakott ház -> háztartás (people.js)
    vital: null,        // népmozgalmi napló
    vacant: null,       // betöltéskor üresen álló házak
    council: null,      // rendeletek, kerületek, jegyárak (council.js)
    wards: new Uint8Array(W * H), // mező -> kerület azonosítója, 0: egyik sem
    terrain: new Uint8Array(W * H),
    zones: new Map(),   // mezőindex -> zónatípus
    density: new Map(), // zónamező -> sűrűség (1 vagy 3); ami hiányzik, az normál
    height: new Uint8Array(W * H), // mező -> magassági szint 0..MAX_HEIGHT
    heightRev: 0,       // a domborzat változásait számolja (a rajzolás gyorsítótárához)
    levees: new Set(),  // mező: árvízvédelmi gát
    extreme: null,      // extrém mód állása (disasters.js)
    seed: 0,            // a természeti kincsek térképének magja
    goods: null,        // termelési láncok (goods.js)
    post: null,         // posta: készletek és bevétel (post.js)
    roads: new Map(),   // élkulcs -> úttípus
    paths: new Set(),   // élkulcs (járda)
    rails: new Set(),   // élkulcs (vasúti sín)
    trams: new Set(),   // élkulcs: villamospálya, mindig meglévő úton fut
    tramStops: new Set(), // útmező: villamosmegálló
    tunnels: new Set(), // élkulcs: metróalagút, a felszínt nem érinti
    roundabouts: new Set(), // útmező: körforgalom (csak kereszteződésben)
    oneway: new Map(),  // élkulcs -> 0: az él kezdőmezejétől DIRS irányába járható, 1: visszafelé
    busLanes: new Set(), // élkulcs: buszsáv (nagy úton, főúton, többsávos úton)
    bikeways: new Set(), // élkulcs: kerékpárút az út két szélén
    overpasses: new Map(), // útmező -> a felül futó út tengelye (DIRS sorszám: 0 vízszintes, 2 függőleges)
    interchanges: new Set(), // felüljáró mezője: autópálya-csomópont, rámpákkal a két szint között
    education: new Map(), // lakóház mezője -> iskolázottság 0..100
    version: 0,         // minden módosításnál nő (gyorsítótárak érvénytelenítése)
  };

  const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
  const idx = (x, y) => y * W + x;
  const edgeKey = (x, y, d) => (idx(x, y) << 2) | d;

  // Két szomszédos mező közti él kanonikus kulcsa.
  function edgeBetween(ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    let d = DIRS.findIndex(v => v[0] === dx && v[1] === dy);
    if (d >= 0) return edgeKey(ax, ay, d);
    d = DIRS.findIndex(v => v[0] === -dx && v[1] === -dy);
    return d >= 0 ? edgeKey(bx, by, d) : null;
  }

  // Az a mezőhalmaz, amelyhez legalább egy él csatlakozik.
  function nodesOf(keys, filter) {
    const out = new Set();
    for (const key of keys) {
      if (filter && !filter(key)) continue;
      const i = key >> 2, [dx, dy] = DIRS[key & 3];
      out.add(i);
      out.add(i + dx + dy * W);
    }
    return out;
  }

  /* --- visszavonás --- */
  const undoStack = [], redoStack = [];
  let pending = null;

  const copyLines = lines => lines.map(l => ({ stops: [...l.stops], buses: l.buses }));
  const snapshot = () => ({ structures: new Map(state.structures), stops: new Set(state.stops), lights: new Set(state.lights), lines: copyLines(state.lines), wards: state.wards.slice(), districts: [...Council.districts], terrain: state.terrain.slice(), height: state.height.slice(), levees: new Set(state.levees), lots: new Map(state.lots), zones: new Map(state.zones), density: new Map(state.density), roads: new Map(state.roads), paths: new Set(state.paths), rails: new Set(state.rails), trams: new Set(state.trams), tramStops: new Set(state.tramStops), tunnels: new Set(state.tunnels), roundabouts: new Set(state.roundabouts), busLanes: new Set(state.busLanes), bikeways: new Set(state.bikeways), oneway: new Map(state.oneway), overpasses: new Map(state.overpasses), interchanges: new Set(state.interchanges) });
  function restore(s) {
    state.terrain = s.terrain.slice();
    if (state.height.length !== s.height.length || state.height.some((v, i) => v !== s.height[i])) { state.height = s.height.slice(); state.heightRev++; }
    state.levees = new Set(s.levees);
    state.zones = new Map(s.zones);
    state.density = new Map(s.density);
    state.lots = new Map(s.lots);
    state.roads = new Map(s.roads);
    state.paths = new Set(s.paths);
    state.rails = new Set(s.rails);
    for (const k of ['trams', 'tramStops', 'tunnels', 'roundabouts', 'busLanes', 'bikeways', 'interchanges']) state[k] = new Set(s[k]);
    for (const k of ['oneway', 'overpasses']) state[k] = new Map(s[k]);
    state.structures = new Map(s.structures);
    state.stops = new Set(s.stops);
    state.lights = new Set(s.lights);
    state.lines = copyLines(s.lines);
    state.wards = s.wards.slice();
    Council.revive(s.districts);
    state.version++;
  }
  function begin() { pending = { snap: snapshot(), version: state.version }; }
  // a magasabb szintű épületben többen laknak és dolgoznak
  const densityOf = i => state.density.get(i) || 2;
  const levelCap = i => DENSITY.cap[densityOf(i)];
  const levelOf = i => Math.min(state.levels.get(i) || 1, levelCap(i));     // kertvárosban legfeljebb 2. szint
  const capacityOf = i => Math.round((3 + Math.floor(hash(i, 7) * 8)) * [1, 1.8, 3][levelOf(i) - 1] * DENSITY.size[densityOf(i)]);
  const residentsOf = i => state.people.get(i)?.ages.length ?? Math.max(1, capacityOf(i) - (state.losses.get(i) || 0));
  const jobsOf = b => { const i = idx(b.lot.x, b.lot.y); return Math.ceil(b.cells * (b.type === 'com' ? 1 : 1.2) * [1, 1.6, 2.5][levelOf(i) - 1] * DENSITY.size[densityOf(i)]); };

  // Lezárja a műveletet és levonja az árát. { ok: false, cost } esetén nincs rá pénz, visszaállít.
  function commit() {
    let result = { ok: true, cost: 0 };
    if (pending && pending.version !== state.version) {
      const cost = Economy.price(pending.snap);
      if (Economy.charge(cost)) {
        undoStack.push({ snap: pending.snap, cost });
        if (undoStack.length > 60) undoStack.shift();
        redoStack.length = 0;
        result.cost = cost;
        faceRoads();
      } else {
        restore(pending.snap);
        result = { ok: false, cost };
      }
    }
    pending = null;
    return result;
  }
  function cancel() {
    if (pending && pending.version !== state.version) restore(pending.snap);
    pending = null;
  }
  // a visszavonás visszaadja az árat, az újbóli végrehajtás ismét levonja
  function undo() {
    const step = undoStack.pop();
    if (!step) return;
    redoStack.push({ snap: snapshot(), cost: step.cost });
    restore(step.snap);
    Economy.unbuild(step.cost);
  }
  function redo() {
    const step = redoStack[redoStack.length - 1];
    if (!step || !Economy.charge(step.cost)) return;
    redoStack.pop();
    undoStack.push({ snap: snapshot(), cost: step.cost });
    restore(step.snap);
  }

  /* --- szerkesztés --- */
  // Útvonal két mező között: előbb 45°-os, majd egyenes szakasz.
  function line(a, b) {
    const pts = [[a.x, a.y]];
    let { x, y } = a;
    while (x !== b.x || y !== b.y) {
      x += Math.sign(b.x - x);
      y += Math.sign(b.y - y);
      pts.push([x, y]);
    }
    return pts;
  }

  // Víz fölötti szakasz (híd).
  function wet(key) {
    const i = key >> 2, [dx, dy] = DIRS[key & 3];
    return state.terrain[i] === TERRAIN.WATER || state.terrain[i + dx + dy * W] === TERRAIN.WATER;
  }

  /* --- domborzat --- */
  const MAX_HEIGHT = 8;
  // Szintkülönbség egy él két vége között: a meredek út drágább és lassabb.
  const climb = key => { const i = key >> 2, [dx, dy] = DIRS[key & 3]; return Math.abs(state.height[i] - state.height[i + dx + dy * W]); };
  // Meredek mező: valamelyik szomszédja legalább két szinttel más; ide nem épülhet ház.
  function steepAt(i) {
    const h = state.height, x = i % W, y = i / W | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++)
      if (inside(x + dx, y + dy) && Math.abs(h[idx(x + dx, y + dy)] - h[i]) > 1) return true;
    return false;
  }
  let steepCache = null, steepRev = -1;
  function steep() {
    if (steepRev === state.heightRev && steepCache.length === W * H) return steepCache;
    steepCache = new Uint8Array(W * H);
    if (state.height.some(v => v > 1)) for (let i = 0; i < W * H; i++) if (steepAt(i)) steepCache[i] = 1;
    steepRev = state.heightRev;
    return steepCache;
  }
  // Egy ecsetvonás: minden érintett mező egyszer változik. A beépített mezők érintetlenek maradnak.
  let stroke = null;
  function sculptStart(mode, x, y) {
    const blocked = occupiedCells();
    for (const i of state.zones.keys()) blocked.add(i);
    stroke = { mode, blocked, seen: new Set(), target: state.height[idx(x, y)] };
  }
  function sculpt(cx, cy) {
    if (!stroke) return;
    const { mode, blocked, seen, target } = stroke, r = mode === 'dig' || mode === 'fill' ? 1 : 2;
    let changed = false;
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
      if (!inside(x, y) || Math.hypot(x - cx, y - cy) > r + .3) continue;
      const i = idx(x, y), water = state.terrain[i] === TERRAIN.WATER;
      if (seen.has(i) || blocked.has(i)) continue;
      seen.add(i);
      const old = state.height[i];
      if (mode === 'dig') { if (water) continue; state.terrain[i] = TERRAIN.WATER; state.height[i] = 0; }
      else if (mode === 'fill') { if (!water) continue; state.terrain[i] = TERRAIN.LAND; }
      else {
        if (water) continue;
        const h = mode === 'raise' ? Math.min(MAX_HEIGHT, old + 1) : mode === 'lower' ? Math.max(0, old - 1) : target;
        if (h === old) continue;
        state.height[i] = h;
      }
      changed = true;
    }
    if (changed) { state.version++; state.heightRev++; }
  }
  // Gát mezősora; utcán is átvezethető (kapu), épületen és vízen nem.
  function addLevee(points) {
    const ramps = rampCells();
    for (const [x, y] of points) {
      const i = idx(x, y);
      if (ramps.has(i)) continue;
      if (state.levees.has(i) || state.terrain[i] === TERRAIN.WATER || structureAt(x, y) !== null) continue;
      state.levees.add(i);
      state.zones.delete(i);
      state.version++;
    }
  }

  function addPath(points, type) {
    if (type === 'levee') { addLevee(points); return; }
    for (let i = 1; i < points.length; i++) {
      const [ax, ay] = points[i - 1], [bx, by] = points[i];
      const key = edgeBetween(ax, ay, bx, by);
      if (key === null) continue;
      if (type === 'tunnel') {               // a felszín alatt bármi alatt elfér
        if (!state.tunnels.has(key)) { state.tunnels.add(key); state.version++; }
        continue;
      }
      if (state.fixed.has(key) || structureAt(ax, ay) !== null || structureAt(bx, by) !== null) continue;
      if (type === 'tram') {
        if (state.trams.has(key) || !state.roads.has(key) || state.roads.get(key) === 'highway') continue;
        // a felüljárón csak az egyik szinten futhat pálya, különben ott kellene kanyarodnia
        if ([idx(ax, ay), idx(bx, by)].some(n => state.overpasses.has(n) && armsAt(n).some(a => a.d !== (key & 3) && state.trams.has(a.key)))) continue;
        state.trams.add(key);
      } else if (type === 'walk') {
        if (state.paths.has(key)) continue;
        state.paths.add(key);
      } else if (type === 'rail') {
        // sín és út nem futhat ugyanazon a szakaszon, csak keresztezheti egymást
        if (state.rails.has(key) || state.roads.has(key)) continue;
        state.rails.add(key);
        state.roundabouts.delete(idx(ax, ay));   // sorompós átjáróban nem lehet körforgalom
        state.roundabouts.delete(idx(bx, by));
      } else {
        if (state.roads.get(key) === type || state.rails.has(key)) continue;
        state.roads.set(key, type);
        if (type === 'highway' && state.trams.delete(key)) pruneTrams();
      }
      state.zones.delete(idx(ax, ay));
      state.zones.delete(idx(bx, by));
      state.version++;
    }
    if (type === 'highway') pruneLights();   // tisztán autópályás csomópontban nem maradhat lámpa vagy körforgalom
    pruneTraffic();
  }

  /* --- buszsáv, kerékpárút, útátépítés --- */
  const BUS_ROADS = ['big', 'main', 'multilane'];
  // a szélső sávok többletszélessége; a többsávos úton a külső sáv lesz buszsáv, ott nem kell szélesíteni
  const BUS_EXTRA = 6, BIKE_EXTRA = 4;
  const takes = { busLanes: type => BUS_ROADS.includes(type), bikeways: type => !!type && type !== 'highway' };
  // Az út teljes szélessége a buszsávval és a kerékpárúttal együtt.
  const widthOf = key => {
    const type = state.roads.get(key);
    return ROADS[type].width + (state.busLanes.has(key) && type !== 'multilane' ? BUS_EXTRA : 0) + (state.bikeways.has(key) ? BIKE_EXTRA : 0);
  };
  const edgesOf = points => points.slice(1).map((p, n) => edgeBetween(...points[n], ...p)).filter(k => k !== null);
  // Sáv felfestése az útvonal arra alkalmas szakaszaira; ha már mindenhol megvan, eltűnik.
  function setLane(points, kind) {
    const keys = edgesOf(points).filter(k => takes[kind](state.roads.get(k)) && !state.fixed.has(k));
    if (!keys.length) return null;
    const off = keys.every(k => state[kind].has(k));
    for (const k of keys) if (off) state[kind].delete(k); else state[kind].add(k);
    state.version++;
    return off ? 'removed' : 'set';
  }
  // Meglévő utca átépítése más úttípusra; az irány, a sín, a megálló és az alkalmas sávok megmaradnak.
  const rebuildable = (key, type) => { const old = state.roads.get(key); return !!old && old !== 'highway' && old !== type && !state.fixed.has(key); };
  function rebuild(points, type) {
    const keys = edgesOf(points).filter(k => rebuildable(k, type));
    for (const k of keys) state.roads.set(k, type);
    if (keys.length) { state.version++; pruneTraffic(); }
    return keys.length;
  }

  /* --- egyirányú utak és felüljárók --- */
  // Szabad-e a "from" mezőből ráhajtani az élre?
  const allows = (key, from) => { const way = state.oneway.get(key); return way === undefined || (way === 0) === (from === key >> 2); };
  // A mezőbe futó út- és sínszakaszok.
  function armsAt(n) {
    const x = n % W, y = n / W | 0, out = [];
    for (let d = 0; d < 4; d++) {
      const [dx, dy] = DIRS[d];
      for (const [ox, oy] of [[x, y], [x - dx, y - dy]]) {
        if (!inside(ox, oy) || !inside(ox + dx, oy + dy)) continue;
        const key = edgeKey(ox, oy, d), type = state.roads.get(key);
        if (type || state.rails.has(key)) out.push({ key, d, type: type || 'rail' });
      }
    }
    return out;
  }
  /* Lehet-e a mezőben felüljáró: egy vízszintes és egy függőleges, egyenesen átmenő út, vagy út és sín keresztezi egymást.
     A felső tengely alapesetben a keskenyebb út; a sín mindig alul marad. */
  function crossingAt(n) {
    const arms = armsAt(n), [h, v] = [0, 2].map(d => arms.filter(a => a.d === d));
    if (arms.length !== 4 || h.length !== 2 || v.length !== 2) return null;
    const rail = [h, v].map(list => list.filter(a => a.type === 'rail').length);
    if (rail.includes(1) || (rail[0] && rail[1])) return null;
    if (rail[0] || rail[1]) return { axis: rail[0] ? 2 : 0, rail: true };
    const wide = list => Math.max(...list.map(a => ROADS[a.type].width));
    return { axis: wide(h) > wide(v) ? 2 : 0, rail: false };
  }
  // A megszűnt vagy átalakult szakaszok egyirányúsítása és a geometriájukat vesztett felüljárók eltűnnek.
  function pruneTraffic() {
    for (const kind of ['busLanes', 'bikeways']) for (const key of state[kind]) if (!takes[kind](state.roads.get(key))) state[kind].delete(key);
    for (const key of state.oneway.keys()) if ((state.roads.get(key) || 'highway') === 'highway') state.oneway.delete(key);
    for (const [n, axis] of state.overpasses) {
      const c = crossingAt(n);
      if (!c || (c.rail && c.axis !== axis)) state.overpasses.delete(n);
    }
    for (const n of state.interchanges) if (!state.overpasses.has(n) || cloverAt(n)) state.interchanges.delete(n);
  }
  // Az útvonal menti utak egyirányúak lesznek a húzás irányába; ha már mind azok, újra kétirányúak.
  function setOneway(points) {
    const steps = [];
    for (let i = 1; i < points.length; i++) {
      const [ax, ay] = points[i - 1], key = edgeBetween(ax, ay, ...points[i]);
      if (key !== null && (state.roads.get(key) || 'highway') !== 'highway') steps.push([key, idx(ax, ay) === key >> 2 ? 0 : 1]);
    }
    if (!steps.length) return null;
    const off = steps.every(([key, way]) => state.oneway.get(key) === way);
    for (const [key, way] of steps) if (off) state.oneway.delete(key); else state.oneway.set(key, way);
    state.version++;
    return off ? 'removed' : 'set';
  }
  // A kattintáshoz legközelebbi hely, ahol felüljáró lehet (vagy már van): { node, step: 'build' | 'flip' | 'remove' } vagy { reason }.
  function overpassSpot(cell) {
    let reason = 'needCrossing';
    for (const [dx, dy] of AROUND) {
      if (!inside(cell.x + dx, cell.y + dy)) continue;
      const i = idx(cell.x + dx, cell.y + dy), c = crossingAt(i);
      if (!c) continue;
      if (state.overpasses.has(i)) return { node: i, axis: c.axis, step: c.rail || state.overpasses.get(i) !== c.axis ? 'remove' : 'flip' };
      if (state.stops.has(i) || state.tramStops.has(i)) { reason = 'overStop'; continue; }
      if (new Set(armsAt(i).filter(a => state.trams.has(a.key)).map(a => a.d)).size > 1) { reason = 'overTram'; continue; }
      if (AROUND.some(([ax, ay]) => (ax || ay) && inside(cell.x + dx + ax, cell.y + dy + ay) && state.roundabouts.has(i + ax + ay * W))) { reason = 'overRound'; continue; }
      return { node: i, axis: c.axis, step: 'build' };
    }
    return { reason };
  }
  // Építés, majd újabb kattintásra a két szint cseréje, végül bontás.
  function toggleOverpass(cell) {
    const { node, axis, step } = overpassSpot(cell);
    if (node === undefined) return false;
    if (step === 'remove') { state.overpasses.delete(node); state.interchanges.delete(node); }
    else {
      state.overpasses.set(node, step === 'flip' ? 2 - axis : axis);
      state.lights.delete(node);
      state.roundabouts.delete(node);
    }
    state.version++;
    return true;
  }

  /* --- autópálya-csomópont --- */
  // A négy átlós mező, amelyen a rámpák futnak.
  const corners = n => [n - W - 1, n - W + 1, n + W - 1, n + W + 1];
  const rampCells = () => new Set([...state.interchanges].flatMap(corners));
  // Miért nem fér el itt lóhere alakú csomópont? null = elfér.
  function cloverAt(n) {
    const x = n % W, y = n / W | 0, c = x > 1 && y > 1 && x < W - 2 && y < H - 2 && crossingAt(n);
    if (!c || c.rail || !armsAt(n).some(a => a.type === 'highway')) return 'needMotorway';
    // a rámpák két mezőn át simulnak az utakhoz, ezért ott nem lehet elágazás vagy kanyar
    for (const [d, step] of [[0, 1], [0, -1], [2, W], [2, -W]]) {
      const arms = armsAt(n + step);
      if (arms.length !== 2 || arms.some(a => a.d !== d || a.type === 'rail')) return 'cloverArms';
    }
    for (const i of corners(n)) {
      const path = DIRS.some(([dx, dy], d) => state.paths.has((i << 2) | d) || (inside(i % W - dx, (i / W | 0) - dy) && state.paths.has(((i - dx - dy * W) << 2) | d)));
      if (path || armsAt(i).length || state.levees.has(i) || state.terrain[i] === TERRAIN.WATER || structureAt(i % W, i / W | 0) !== null) return 'cloverRoom';
    }
    return null;
  }
  // { node, step: 'build' | 'remove', homes: ennyi épület kerülne bontásra } vagy { reason }
  function interchangeSpot(cell) {
    let reason = 'needMotorway';
    for (const [dx, dy] of AROUND) {
      if (!inside(cell.x + dx, cell.y + dy)) continue;
      const i = idx(cell.x + dx, cell.y + dy);
      if (state.interchanges.has(i)) return { node: i, step: 'remove' };
      if (!crossingAt(i)) continue;
      const why = cloverAt(i) || (state.overpasses.has(i) ? null : overpassSpot({ x: i % W, y: i / W | 0 }).reason);
      if (why) { if (reason === 'needMotorway') reason = why; continue; }
      if (corners(i).some(c => rampCells().has(c))) { reason = 'cloverRoom'; continue; }
      return { node: i, step: 'build', homes: lotsOn(new Set(corners(i))).length };
    }
    return { reason };
  }
  // Bontáskor a felüljáró is eltűnik; kész felüljáróból a rámpák hozzáépítésével lesz csomópont.
  function toggleInterchange(cell) {
    const { node, step } = interchangeSpot(cell);
    if (node === undefined) return false;
    if (step === 'remove') { state.interchanges.delete(node); state.overpasses.delete(node); }
    else {
      if (!state.overpasses.has(node)) state.overpasses.set(node, crossingAt(node).axis);
      state.interchanges.add(node);
      state.lights.delete(node);
      state.roundabouts.delete(node);
      for (const i of corners(node)) state.zones.delete(i);
    }
    state.version++;
    return true;
  }

  /* --- foglalt hely: mit bontana le egy művelet? --- */
  // Azok a telkek (épületek), amelyek érintik a mezőhalmazt; a keepType típusúak nem számítanak.
  function lotsOn(cells, keepType) {
    derived();
    return [...state.lots.values()].filter(l => l.type !== keepType && Lots.cellsOf(l, W).some(i => cells.has(i)));
  }
  function areaCells(a, b) {
    const cells = new Set();
    for (let y = Math.min(a.y, b.y); y <= Math.max(a.y, b.y); y++)
      for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x++) cells.add(idx(x, y));
    return cells;
  }
  const pathCells = points => new Set(points.map(([x, y]) => idx(x, y)));
  // Zóna előnézete: hány mező használható, és van-e a közelükben utca.
  function zoneInfo(a, b) {
    const used = occupiedCells(), cliff = steep();
    const roadCells = nodesOf(state.roads.keys(), k => state.roads.get(k) !== 'highway');
    let usable = 0, nearRoad = false, rocky = 0;
    for (const i of areaCells(a, b)) {
      if (used.has(i) || state.terrain[i] === TERRAIN.WATER) continue;
      if (cliff[i]) { rocky++; continue; }
      usable++;
      const x = i % W, y = (i / W) | 0;
      for (const [dx, dy] of Lots.FRONT)
        for (let n = 1; n <= 2 && !nearRoad; n++)
          if (inside(x + dx * n, y + dy * n) && roadCells.has(idx(x + dx * n, y + dy * n))) nearRoad = true;
    }
    return { usable, nearRoad, rocky };
  }

  function occupiedCells() {
    const used = nodesOf(state.roads.keys());
    for (const i of nodesOf(state.paths)) used.add(i); for (const i of nodesOf(state.rails)) used.add(i);
    for (const s of state.structures.values()) for (const i of Lots.cellsOf(s, W)) used.add(i);
    for (const i of state.levees) used.add(i);
    for (const i of rampCells()) used.add(i);
    return used;
  }
  // Mi változna a zóna kijelölésekor? Új mezők száma, átsorolt sűrűségű mezők száma és az ár.
  function zoneChange(a, b, type, density = 2) {
    const used = occupiedCells(), cliff = steep(), out = { fresh: 0, moved: 0, cost: 0 };
    for (const i of areaCells(a, b)) {
      if (used.has(i) || state.terrain[i] === TERRAIN.WATER) continue;
      if (cliff[i] && !state.zones.has(i)) continue;
      if (state.zones.get(i) !== type) out.fresh++;
      else if (densityOf(i) !== density) out.moved++;
      else continue;
      out.cost += Economy.zoneRate(state.zones.get(i), densityOf(i), type, density);
    }
    return out;
  }

  // skip: ezeket a mezőket (a meglévő épületeket) érintetlenül hagyja
  // density: az azonos típusú, már kijelölt területnek csak a sűrűségét írja át, az épületek maradnak
  function addZone(a, b, type, skip, density = 2) {
    const used = occupiedCells(), cliff = steep();
    for (let y = Math.min(a.y, b.y); y <= Math.max(a.y, b.y); y++) {
      for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x++) {
        const i = idx(x, y);
        if (skip?.has(i) || used.has(i) || (cliff[i] && !state.zones.has(i)) || state.terrain[i] === TERRAIN.WATER || (state.zones.get(i) === type && densityOf(i) === density)) continue;
        state.zones.set(i, type);
        if (density === 2) state.density.delete(i); else state.density.set(i, density);
        state.version++;
      }
    }
  }

  function erase(x, y) {
    let changed = state.zones.delete(idx(x, y));
    const structure = structureAt(x, y);
    if (structure !== null) { state.structures.delete(structure); changed = true; }
    if (state.stops.delete(idx(x, y))) changed = true;
    if (state.tramStops.delete(idx(x, y))) changed = true;
    if (state.levees.delete(idx(x, y))) changed = true;
    for (let d = 0; d < 4; d++) {
      const [dx, dy] = DIRS[d];
      for (const [ox, oy] of [[x, y], [x - dx, y - dy]]) {
        if (!inside(ox, oy)) continue;
        const key = edgeKey(ox, oy, d);
        if (state.fixed.has(key)) continue;
        const road = state.roads.delete(key), path = state.paths.delete(key), rail = state.rails.delete(key);
        state.trams.delete(key);
        changed = road || path || rail || changed;
      }
    }
    if (changed) { pruneTraffic(); pruneLines(); pruneLights(); pruneTrams(); state.version++; }
  }
  // Csak az alagutat bontja (a felszín alatti nézetben).
  function eraseTunnel(x, y) {
    let changed = false;
    for (let d = 0; d < 4; d++) {
      const [dx, dy] = DIRS[d];
      for (const [ox, oy] of [[x, y], [x - dx, y - dy]]) if (inside(ox, oy) && state.tunnels.delete(edgeKey(ox, oy, d))) changed = true;
    }
    if (changed) state.version++;
  }
  function pruneTrams() {
    const nodes = nodesOf(state.trams);
    state.tramStops = new Set([...state.tramStops].filter(n => nodes.has(n)));
  }

  /* --- közlekedési lámpák --- */
  // Kereszteződés: legalább három útág fut össze, és nem csak autópálya.
  function junctions() {
    const degree = new Map(), local = new Set();
    for (const [key, type] of state.roads) {
      const i = key >> 2, [dx, dy] = DIRS[key & 3];
      for (const n of [i, i + dx + dy * W]) {
        degree.set(n, (degree.get(n) || 0) + 1);
        if (type !== 'highway') local.add(n);
      }
    }
    return new Set([...degree].filter(([n, d]) => d >= 3 && local.has(n) && !state.overpasses.has(n)).map(([n]) => n));
  }
  function pruneLights() {
    if (!state.lights.size && !state.roundabouts.size) return;
    const ok = junctions();
    state.lights = new Set([...state.lights].filter(n => ok.has(n)));
    state.roundabouts = new Set([...state.roundabouts].filter(n => ok.has(n)));
  }
  // Lámpa le-fel a kattintott mező körüli kereszteződésben; false, ha nincs kereszteződés.
  function toggleLight(cell) {
    const ok = junctions();
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      if (!inside(cell.x + dx, cell.y + dy)) continue;
      const i = idx(cell.x + dx, cell.y + dy);
      if (!ok.has(i)) continue;
      if (!state.lights.delete(i)) { state.lights.add(i); state.roundabouts.delete(i); }
      state.version++;
      return true;
    }
    return false;
  }
  const AROUND = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
  // A kattintáshoz legközelebbi hely, ahol körforgalom lehet (vagy már van): { node } vagy { reason }.
  function roundaboutSpot(cell) {
    const ok = junctions(), rail = nodesOf(state.rails);
    let reason = 'needJunctionRound';
    for (const [dx, dy] of AROUND) {
      if (!inside(cell.x + dx, cell.y + dy)) continue;
      const i = idx(cell.x + dx, cell.y + dy);
      if (state.roundabouts.has(i)) return { node: i };
      if (!ok.has(i)) continue;
      if (rail.has(i)) { reason = 'roundRail'; continue; }
      // két szomszédos kereszteződésben nem férne el egymás mellett két körpálya
      if (AROUND.some(([ax, ay]) => (ax || ay) && inside(cell.x + dx + ax, cell.y + dy + ay) && (state.roundabouts.has(i + ax + ay * W) || state.overpasses.has(i + ax + ay * W)))) { reason = 'roundClose'; continue; }
      return { node: i };
    }
    return { reason };
  }
  function toggleRoundabout(cell) {
    const { node } = roundaboutSpot(cell);
    if (node === undefined) return false;
    if (!state.roundabouts.delete(node)) { state.roundabouts.add(node); state.lights.delete(node); }
    state.version++;
    return true;
  }
  // A körforgalmú kereszteződések aránya (0..1): ennyivel biztonságosabbak az utak.
  let calmCache = 0, calmVersion = -1;
  function calmShare() {
    if (calmVersion !== state.version) {
      calmVersion = state.version;
      calmCache = state.roundabouts.size ? state.roundabouts.size / Math.max(1, junctions().size) : 0;
    }
    return calmCache;
  }

  /* --- közlekedés --- */
  function structureAt(x, y) {
    for (const [key, s] of state.structures) if (x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h) return key;
    return null;
  }
  const isStopRef = i => state.stops.has(i) || state.structures.get(i)?.kind === 'station';
  // A megszűnt megállók kikerülnek a járatokból; a 2 megállónál rövidebb járat megszűnik.
  function pruneLines() {
    state.lines = state.lines.map(l => ({ stops: l.stops.filter(isStopRef), buses: l.buses })).filter(l => l.stops.length > 1);
  }

  const nearWater = (x, y, r) => {
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++)
        if (inside(x + dx, y + dy) && state.terrain[idx(x + dx, y + dy)] === TERRAIN.WATER) return true;
    return false;
  };
  // Mezőnkénti foglaltság bájttömbökben; csak a térkép változásakor számolódik újra.
  let maskCache = null, maskVersion = -1;
  function masks() {
    if (maskVersion === state.version && maskCache.n === W * H) return maskCache;
    const n = W * H, road = new Uint8Array(n), taken = new Uint8Array(n), rail = new Uint8Array(n), tram = new Uint8Array(n), struct = new Uint8Array(n);
    const paint = (keys, ...targets) => {
      for (const key of keys) {
        const i = key >> 2, [dx, dy] = DIRS[key & 3], j = i + dx + dy * W;
        for (const m of targets) m[i] = m[j] = 1;
      }
    };
    paint(state.roads.keys(), taken);
    paint(state.paths, taken);
    paint(state.rails, taken, rail);
    paint(state.trams, tram);
    for (const i of state.levees) taken[i] = 1;
    for (const i of rampCells()) taken[i] = 1;
    // road: az a (száraz) mező, amelyre épület nézhet; autópálya nem
    for (const [key, type] of state.roads) if (type !== 'highway') paint([key], road);
    for (let i = 0; i < n; i++) if (road[i] && state.terrain[i] === TERRAIN.WATER) road[i] = 0;
    for (const s of state.structures.values()) for (const i of Lots.cellsOf(s, W)) struct[i] = 1;
    maskVersion = state.version;
    return (maskCache = { n, road, taken, rail, tram, struct });
  }
  const hasWater = () => state.terrain.includes(TERRAIN.WATER);

  // Épület elhelyezése a kattintott mezőnél; false, ha nincs hozzá megfelelő hely.
  // shore: utca mellé, hátoldalával a vízre nézve; a hátsó része a víz fölé nyúlhat (rakpart).
  // road: utca mellé; bank: utca mellé, vízpartra (ha van víz a térképen); river: a folyó fölé.
  // Hova férne el az épület a kattintott mező körül? { spot, occupied, reason }
  // Az utcai sor száraz, a hátsó fal mögötti mezők többsége és középen a mélyebb víz is szabad.
  function fitsShore(s, wet, total) {
    if (wet > total * .6) return false;
    const [fx, fy] = Lots.FRONT[s.dir], { struct } = masks();
    const water = (x, y) => inside(x, y) && state.terrain[idx(x, y)] === TERRAIN.WATER && !struct[idx(x, y)];
    if (Lots.frontCells(s).some(([x, y]) => state.terrain[idx(x, y)] === TERRAIN.WATER)) return false;
    const deep = s.dir < 2 ? s.h : s.w, behind = Lots.frontCells(s).map(([x, y]) => [x - fx * deep, y - fy * deep]), n = behind.length;
    const mid = behind.slice((n - 1) >> 1, (n >> 1) + 1);
    return behind.filter(([x, y]) => water(x, y)).length >= Math.ceil(n * .6) && mid.every(([x, y]) => water(x, y) && water(x - fx, y - fy));
  }
  /* Útkapcsolat: elég, ha az épületet bármelyik oldalán utca éri. A vízerőműnek nem kell út. */
  function roadCellsAt(s) {
    const { road } = masks(), out = [], add = (x, y) => { if (inside(x, y) && road[idx(x, y)]) out.push([x, y]); };
    for (let x = s.x; x < s.x + s.w; x++) { add(x, s.y - 1); add(x, s.y + s.h); }
    for (let y = s.y; y < s.y + s.h; y++) { add(s.x - 1, y); add(s.x + s.w, y); }
    return out;
  }
  const roadAhead = (s, dir) => {
    const [fx, fy] = Lots.FRONT[dir], { road } = masks();
    return Lots.frontCells({ ...s, dir }).filter(([x, y]) => inside(x + fx, y + fy) && road[idx(x + fx, y + fy)]).length;
  };
  let loose = new Set(), looseVersion = -1;       // az út nélküli épületek kulcsai
  function unlinked() {
    if (looseVersion !== state.version) {
      looseVersion = state.version;
      loose = new Set();
      for (const [key, s] of state.structures) if (PLACEMENT[s.kind] !== 'river' && !roadCellsAt(s).length) loose.add(key);
    }
    return loose;
  }
  const linked = key => !unlinked().has(key);
  const working = () => [...state.structures].filter(([key]) => linked(key)).map(([, s]) => s);
  // Az utólag odavezetett út felé fordul az épület, ha az alaprajza engedi.
  function faceRoads() {
    let turned = false;
    for (const [key, s] of state.structures) {
      if (['river', 'shore', 'tram'].includes(PLACEMENT[s.kind]) || roadAhead(s, s.dir) || !roadCellsAt(s).length) continue;
      const dirs = s.w === s.h ? [0, 1, 2, 3] : [s.dir ^ 1];
      const dir = dirs.reduce((a, d) => roadAhead(s, d) > roadAhead(s, a) ? d : a, s.dir);
      if (dir !== s.dir) { state.structures.set(key, { ...s, dir }); turned = true; }
    }
    if (turned) state.version++;
  }
  // A legközelebbi utca iránya, hogy az út nélkül lerakott épület arra nézzen.
  function towardsRoad(cell) {
    const { road } = masks();
    let best = 0, near = Infinity;
    for (let y = Math.max(0, cell.y - 15); y <= Math.min(H - 1, cell.y + 15); y++)
      for (let x = Math.max(0, cell.x - 15); x <= Math.min(W - 1, cell.x + 15); x++) {
        const dx = x - cell.x, dy = y - cell.y, d = dx * dx + dy * dy;
        if (road[idx(x, y)] && d < near) { near = d; best = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 2 : 3) : dy > 0 ? 0 : 1; }
      }
    return best;
  }

  let built = new Map(), builtVersion = -1;
  // free: út nélküli helyre is tervezhet (unlinked: még nem éri utca)
  function planStructure(kind, cell, free = false) {
    const [along, deep] = STRUCTURES[kind], rule = PLACEMENT[kind] || 'road';
    const { road, taken, rail, tram, struct } = masks(), cliff = steep();
    let rocky = false;
    derived();
    if (builtVersion !== state.version) {
      builtVersion = state.version;
      built = new Map();
      for (const l of state.lots.values()) for (const i of Lots.cellsOf(l, W)) built.set(i, l);
    }
    let best = null, bestCount = Infinity, far = null, farScore = Infinity;
    const wish = free ? towardsRoad(cell) : 0;
    const single = kind === 'townHall' && [...state.structures.values()].some(s => s.kind === kind);   // városháza csak egy lehet
    for (let dir = 0; !single && dir < (rule === 'river' ? 2 : 4); dir++) {
      const [fx, fy] = Lots.FRONT[dir];
      const flip = rule === 'river' ? dir === 1 : dir >= 2;
      const w = flip ? deep : along, h = flip ? along : deep;
      // minden olyan elhelyezés, amely tartalmazza a kattintott mezőt
      for (let oy = 0; oy < h; oy++)
        for (let ox = 0; ox < w; ox++) {
          const s = { kind, x: cell.x - ox, y: cell.y - oy, w, h, dir: rule === 'river' ? (dir ? 2 : 0) : dir };
          if (s.x < 0 || s.y < 0 || s.x + w > W || s.y + h > H) continue;
          const cells = Lots.cellsOf(s, W);
          if (!cells.every(i => !taken[i] && !struct[i])) continue;
          let offRoad = false;
          const wet = cells.filter(i => state.terrain[i] === TERRAIN.WATER).length;
          if (rule === 'river') {
            if (wet < cells.length / 2) continue;
          } else {
            if (rule === 'shore' ? !fitsShore(s, wet, cells.length) : wet) continue;
            if (!Lots.frontCells(s).every(([x, y]) => inside(x + fx, y + fy) && road[idx(x + fx, y + fy)])) {
              if (!free || rule === 'tram') continue;
              offRoad = true;
            }
            if (rule === 'tram' && !Lots.frontCells(s).every(([x, y]) => tram[idx(x + fx, y + fy)])) continue;
            if (rule === 'rail' && !cells.some(i => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => inside(i % W + dx, (i / W | 0) + dy) && rail[idx(i % W + dx, (i / W | 0) + dy)]))) continue;
            if (NATURAL[rule] && !Goods.fits(kind, s)) continue;
            if (rule === 'bank' && hasWater() && !cells.some(i => nearWater(i % W, (i / W) | 0, 3))) continue;
          }
          // a szabad hely az első; különben az, amelyik a legkevesebb épületet érinti
          if (cells.some(i => cliff[i])) { rocky = true; continue; }
          const count = new Set(cells.map(i => built.get(i)).filter(Boolean)).size;
          if (offRoad) {
            if (count) continue;
            // a már utcát érő, majd a kattintáshoz középre eső, az utca felé néző hely az első
            const score = Math.hypot(ox - (w - 1) / 2, oy - (h - 1) / 2) + (dir === wish ? 0 : 3) - (roadCellsAt(s).length ? 20 : 0) - (roadAhead(s, dir) ? 5 : 0);
            if (score < farScore) { far = s; farScore = score; }
            continue;
          }
          if (count < bestCount) { best = s; bestCount = count; }
        }
    }
    const reason = single ? 'haveHall' : rocky && !best ? 'tooSteep' : NATURAL[rule] ? NATURAL[rule] : rule === 'river' ? 'needRiver' : rule === 'bank' ? 'needBank' : rule === 'rail' ? 'needRail' : rule === 'tram' ? 'needTram' : rule === 'shore' ? (hasWater() ? 'needShore' : 'needSea') : 'needRoom';
    // üres mezőre kattintva inkább út nélkül áll meg, mint hogy házat bontson
    if (far && (!best || (bestCount && !built.has(idx(cell.x, cell.y))))) return { spot: far, occupied: 0, reason: null, unlinked: !roadCellsAt(far).length };
    if (best) return { spot: best, occupied: bestCount, reason: null };
    // nem fér el: a kattintott mező köré rajzolt, piros körvonalhoz
    const x = Math.max(0, Math.min(W - along, cell.x - (along >> 1))), y = Math.max(0, Math.min(H - deep, cell.y - (deep >> 1)));
    return { spot: { kind, x, y, w: along, h: deep, dir: 0 }, occupied: 0, reason };
  }

  // Ha csak meglévő épület helyén férne el, { occupied: n } a válasz; demolish esetén lebontja.
  function placeStructure(kind, cell, demolish = false, free = false) {
    const { spot, occupied, reason } = planStructure(kind, cell, free);
    if (reason) return false;
    if (occupied && !demolish) return { occupied };
    for (const i of Lots.cellsOf(spot, W)) state.zones.delete(i);
    state.structures.set(idx(spot.x, spot.y), spot);
    state.version++;
    return true;
  }

  function addStop(cell) {
    const i = idx(cell.x, cell.y);
    if (state.terrain[i] === TERRAIN.WATER) return false;
    const onRoad = nodesOf(state.roads.keys(), k => state.roads.get(k) !== 'highway').has(i);
    if (!onRoad || state.stops.has(i) || state.overpasses.has(i)) return false;
    state.stops.add(i);
    state.version++;
    return true;
  }

  function addTramStop(cell) {
    const i = idx(cell.x, cell.y);
    if (state.tramStops.has(i) || state.overpasses.has(i) || state.terrain[i] === TERRAIN.WATER || !nodesOf(state.trams).has(i)) return false;
    state.tramStops.add(i);
    state.version++;
    return true;
  }

  function addLine(stops) {
    if (stops.length < 2) return false;
    state.lines.push({ stops: [...stops], buses: 1 });
    state.version++;
    return true;
  }
  function changeLine(n, delta) {
    const line = state.lines[n];
    if (!line) return;
    if (delta === 0) state.lines.splice(n, 1);
    else line.buses = Math.max(1, Math.min(4, line.buses + delta));
    state.version++;
  }

  // Autópálya a térkép egyik szélétől befelé, a végén rövid főút a csatlakozáshoz.
  function generateEntry() {
    const side = Math.random() * 4 | 0;                     // 0 nyugat, 1 kelet, 2 észak, 3 dél
    const horizontal = side < 2;
    const span = horizontal ? H : W, depth = horizontal ? W : H;
    const offset = Math.round(span * (.35 + Math.random() * .3));
    const length = Math.round(depth * .3), stub = 6;
    const at = n => {
      const d = side === 0 || side === 2 ? n : depth - 1 - n;
      return horizontal ? [d, offset] : [offset, d];
    };
    const points = Array.from({ length: length + stub }, (_, n) => at(n));
    addPath(points.slice(0, length), 'highway');
    addPath(points.slice(length - 1), 'main');
    for (let n = 1; n < length; n++) state.fixed.add(edgeBetween(...points[n - 1], ...points[n]));
    for (const [x, y] of points) state.terrain[idx(x, y)] = state.terrain[idx(x, y)] === TERRAIN.WATER ? TERRAIN.WATER : TERRAIN.LAND;
    return points[points.length - 1];
  }

  /* --- származtatott adatok --- */
  // Determinisztikus "véletlen" mezőnként, hogy az épületek ne változzanak.
  function hash(i, salt = 0) {
    let h = (i * 374761393 + salt * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  let cache = null, cacheVersion = -1;
  function derived() {
    if (cacheVersion === state.version) return cache;
    // Telek csak közvetlenül utcára nézve jöhet létre (autópálya nem számít).
    const { road, taken, struct } = masks(), blocked = taken.slice();
    for (let i = 0; i < blocked.length; i++) blocked[i] |= struct[i];
    Lots.update({ W, H, lots: state.lots, zones: state.zones, roadCells: road, blocked });
    let meters = 0;
    for (const key of state.roads.keys()) meters += METERS_PER_CELL * (key & 1 ? Math.SQRT2 : 1);
    cache = { meters };
    cacheVersion = state.version;
    return cache;
  }

  /* --- új játék, mentés, betöltés --- */
  function reset(name, kind, size = 'medium', streetLang = 'hu', relief = 'flat') {
    [W, H] = SIZES[size] || SIZES.medium;
    state.name = name || '';
    state.streetLang = streetLang;
    Streets.restore([]);
    state.time = 390;
    state.terrain = new Uint8Array(W * H);
    state.height = new Uint8Array(W * H);
    state.levees = new Set();
    state.extreme = null;
    state.density = new Map();
    state.seed = 1 + Math.floor(Math.random() * 1e6);
    state.goods = null;
    state.post = null;
    state.zones = new Map();
    state.lots = new Map();
    state.roads = new Map();
    state.paths = new Set();
    state.rails = new Set();
    for (const k of ['trams', 'tramStops', 'tunnels', 'roundabouts']) state[k] = new Set();
    for (const k of ['oneway', 'overpasses']) state[k] = new Map();
    for (const k of ['busLanes', 'bikeways', 'interchanges']) state[k] = new Set();
    state.education = new Map();
    state.fixed = new Set();
    state.structures = new Map();
    state.stops = new Set();
    state.lights = new Set();
    state.potholes = new Set();
    state.month = 3;
    state.snow = 0;
    state.lines = [];
    state.economy = Economy.fresh();
    state.levels = new Map();
    state.losses = new Map();
    state.people = new Map();
    state.vital = People.clean();
    state.vacant = null;
    state.wards = new Uint8Array(W * H);
    state.council = Council.restore(null);
    state.goals = new Set();
    state.entry = null;
    if (kind === 'river') generateTerrain(Math.random() * 1000);
    if (name) state.entry = generateEntry();  // a névtelen háttértérképre nem kell
    if (relief !== 'flat') generateRelief(relief, 1 + Math.random() * 1e6 | 0);
    state.heightRev++;
    undoStack.length = redoStack.length = 0;
    state.version++;
  }

  // Dombok vagy hegyek több rétegű zajból. A vízpart és a bevezető út környéke lapos marad.
  function generateRelief(kind, seed) {
    const n = W * H, height = state.height, high = kind === 'mountains';
    const smooth = t => t * t * (3 - 2 * t);
    const noise = (x, y, size, salt) => {
      const gx = Math.floor(x / size), gy = Math.floor(y / size), fx = smooth(x / size - gx), fy = smooth(y / size - gy);
      const at = (a, b) => hash((gy + b) * 4099 + gx + a, seed + salt);
      return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy;
    };
    const far = new Int16Array(n).fill(-1);
    let front = [];
    for (let i = 0; i < n; i++) if (state.terrain[i] === TERRAIN.WATER) { far[i] = 0; front.push(i); }
    for (const i of nodesOf(state.roads.keys())) if (far[i]) { far[i] = 0; front.push(i); }
    for (let d = 1; front.length; d++) {
      const next = [];
      for (const i of front) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = i % W + dx, y = (i / W | 0) + dy;
        if (inside(x, y) && far[idx(x, y)] < 0) { far[idx(x, y)] = d; next.push(idx(x, y)); }
      }
      front = next;
    }
    const values = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = i % W, y = i / W | 0;
      values[i] = .62 * noise(x, y, high ? 34 : 28, 1) + .28 * noise(x, y, 14, 2) + .1 * noise(x, y, 6, 3);
    }
    // a küszöböt a térkép saját eloszlásához igazítjuk, így mindig marad elég sík terület
    const sorted = Float32Array.from(values).sort(), low = sorted[Math.floor(n * (high ? .42 : .38))], top = sorted[Math.floor(n * .985)];
    const levels = high ? MAX_HEIGHT : 3;
    for (let i = 0; i < n; i++) {
      const v = Math.max(0, Math.min(1, (values[i] - low) / (top - low))), cap = far[i] < 0 ? levels : Math.max(0, Math.floor((far[i] - 5) / 2));
      height[i] = Math.min(cap, Math.round((high ? v ** 1.25 : v) * levels));
    }
  }

  function generateTerrain(seed) {
    const blob = (cx, cy, r, value) => {
      for (let y = Math.floor(cy - r * 1.4); y <= cy + r * 1.4; y++)
        for (let x = Math.floor(cx - r * 1.4); x <= cx + r * 1.4; x++) {
          if (!inside(x, y)) continue;
          const wobble = 1 + 0.25 * Math.sin(Math.atan2(y - cy, x - cx) * 3 + seed);
          if (Math.hypot(x - cx, y - cy) <= r * wobble) state.terrain[idx(x, y)] = value;
        }
    };
    const parks = Math.round(9 * W * H / 19200);
    for (let i = 0; i < parks; i++) blob(hash(i, seed | 0) * W, hash(i, (seed | 0) + 1) * H, 3 + hash(i, 5) * 6, TERRAIN.PARK);
    for (let y = -4; y < H + 4; y++) {
      const x = W * 0.68 + Math.sin(y / 17 + seed) * 11 + Math.sin(y / 7 + seed * 2) * 3;
      blob(x, y, 3.2, TERRAIN.WATER);
    }
    blob(W * 0.25, H * 0.28, 7, TERRAIN.WATER);
  }

  // A térkép: csak építéskor változik.
  function layout() {
    derived();
    return {
      width: W, height: H,
      terrain: rle(state.terrain),
      relief: state.height.some(v => v) ? rle(state.height) : undefined, levees: state.levees.size ? [...state.levees] : undefined,
      zones: [...state.zones].map(([i, t]) => [i, ZONE_KEYS.indexOf(t)]),
      density: [...state.density].filter(([i]) => state.zones.has(i)), seed: state.seed,
      lots: [...state.lots.values()].map(l => [l.x, l.y, l.w, l.h, l.dir]),
      roads: [...state.roads].map(([k, t]) => [k, ROAD_KEYS.indexOf(t)]),
      paths: [...state.paths],
      rails: [...state.rails],
      trams: [...state.trams], tramStops: [...state.tramStops], tunnels: [...state.tunnels], roundabouts: [...state.roundabouts],
      oneway: [...state.oneway], overpasses: [...state.overpasses],
      busLanes: [...state.busLanes], bikeways: [...state.bikeways], interchanges: state.interchanges.size ? [...state.interchanges] : undefined,
      fixed: [...state.fixed], streets: Streets.save(),
      stops: [...state.stops],
      lights: [...state.lights],
      wards: state.wards.some(v => v) ? rle(state.wards) : undefined,
    };
  }
  // A folyamatosan változó adatok.
  function progress() {
    return {
      app: 'CitySimulator', format: 1, appVersion: APP_VERSION, savedAt: new Date().toISOString(),
      name: state.name, streetLang: state.streetLang, time: Math.round(state.time),
      education: [...state.education].filter(([k]) => state.lots.has(k)).map(([k, v]) => [k, Math.round(v)]),
      structures: [...state.structures.values()].map(s => [STRUCTURE_KEYS.indexOf(s.kind), s.x, s.y, s.w, s.h, s.dir, s.graves || 0, s.name || '']),
      month: state.month, snow: Math.round(state.snow * 100) / 100, potholes: [...state.potholes],
      lines: state.lines.map(l => [l.buses, ...l.stops]),
      economy: state.economy, council: state.council || undefined,
      levels: [...state.levels].filter(([k]) => state.lots.has(k)),
      people: People.save(), vital: state.vital || undefined,
      vacant: [...Sim.buildings].filter(([, b]) => b.type === 'res' && b.done && !b.occupied).map(([k]) => k),
      goals: state.goals ? [...state.goals] : undefined, goods: Goods.save(), post: Post.save(), extreme: Disasters.save(),
    };
  }

  const serialize = () => ({ ...progress(), ...layout() });
  // A mentés szövege; a térkép részét megjegyzi, így az automatikus mentés nagy városban sem akaszt meg.
  let layoutText = '', layoutVersion = -1;
  function saveText() {
    if (layoutVersion !== state.version) { layoutText = JSON.stringify(layout()); layoutVersion = state.version; }
    return JSON.stringify(progress()).slice(0, -1) + ',' + layoutText.slice(1);
  }

  function rle(arr) {
    const out = [];
    for (let i = 0; i < arr.length;) {
      let j = i;
      while (j < arr.length && arr[j] === arr[i]) j++;
      out.push([arr[i], j - i]);
      i = j;
    }
    return out;
  }

  // A teljes fájlt ellenőrzi, mielőtt bármit felülírna. A hibaüzenet fordítási kulcs.
  function load(data) {
    const fail = code => { throw new Error(code); };
    if (!data || data.app !== 'CitySimulator') fail('errApp');
    if (data.format !== 1) fail('errFormat');
    const size = Object.values(SIZES).find(([w, h]) => data.width === w && data.height === h) || fail('errSize');
    const [w, h] = size, total = w * h;
    if (![data.terrain, data.zones, data.roads, data.paths].every(Array.isArray)) fail('errData');

    const terrain = new Uint8Array(total);
    let pos = 0;
    for (const [value, count] of data.terrain) {
      if (![0, 1, 2].includes(value) || !Number.isInteger(count) || count < 1 || pos + count > total) fail('errData');
      terrain.fill(value, pos, pos += count);
    }
    if (pos !== total) fail('errData');

    const validEdge = k => {
      if (!Number.isInteger(k) || k < 0 || k >= total * 4) fail('errData');
      const i = k >> 2, [dx, dy] = DIRS[k & 3], x = i % w + dx, y = ((i / w) | 0) + dy;
      if (x < 0 || y < 0 || x >= w || y >= h) fail('errData');
      return k;
    };
    const zones = new Map(data.zones.map(([i, t]) => {
      if (!Number.isInteger(i) || i < 0 || i >= total || !ZONE_KEYS[t]) fail('errData');
      return [i, ZONE_KEYS[t]];
    }));
    const roads = new Map(data.roads.map(([k, t]) => [validEdge(k), ROAD_KEYS[t] || fail('errData')]));
    const paths = new Set(data.paths.map(validEdge));
    const lots = new Map();
    for (const [x, y, lw, lh, dir] of Array.isArray(data.lots) ? data.lots : []) {
      const ok = [x, y, lw, lh, dir].every(Number.isInteger) && x >= 0 && y >= 0 && lw >= 1 && lh >= 1 && lw <= 12 && lh <= 12 &&
        x + lw <= w && y + lh <= h && dir >= 0 && dir <= 3;
      if (!ok) fail('errData');
      const type = zones.get(y * w + x);
      if (type) lots.set(y * w + x, { x, y, w: lw, h: lh, dir, type });
    }

    // 0.4 előtti mentésekben ezek hiányoznak
    const list = v => Array.isArray(v) ? v : [];
    const fixed = new Set(list(data.fixed).map(validEdge));
    const structures = new Map(list(data.structures).map(([k, x, y, sw, sh, dir, graves, name]) => {
      const kind = STRUCTURE_KEYS[k];
      const ok = kind && [x, y, sw, sh, dir].every(Number.isInteger) && x >= 0 && y >= 0 && sw >= 1 && sh >= 1 && sw <= 12 && sh <= 12 &&
        x + sw <= w && y + sh <= h && dir >= 0 && dir <= 3;
      if (!ok) fail('errData');
      const s = { kind, x, y, w: sw, h: sh, dir, graves: Math.max(0, Math.min(999, graves | 0)) };
      if (typeof name === 'string' && name) s.name = name.slice(0, 24);
      return [y * w + x, s];
    }));
    const cellIndex = i => Number.isInteger(i) && i >= 0 && i < total ? i : fail('errData');
    const stops = new Set(list(data.stops).map(cellIndex));
    const lights = new Set(list(data.lights).map(cellIndex));
    const potholes = new Set(list(data.potholes).map(validEdge));
    const lines = list(data.lines).map(([buses, ...refs]) => ({
      buses: Math.max(1, Math.min(4, buses | 0)), stops: refs.map(cellIndex),
    }));

    // 1.7 előtti mentésekben nincsenek kerületek
    const wards = new Uint8Array(total);
    pos = 0;
    for (const run of list(data.wards)) {
      if (!Array.isArray(run) || !Number.isInteger(run[0]) || run[0] < 0 || run[0] > 250 || !Number.isInteger(run[1]) || run[1] < 1 || pos + run[1] > total) fail('errData');
      wards.fill(run[0], pos, pos += run[1]);
    }
    // 2.0 előtti mentésekben nincs domborzat: a térkép sík
    const height = new Uint8Array(total);
    pos = 0;
    for (const run of list(data.relief)) {
      if (!Array.isArray(run) || !Number.isInteger(run[0]) || run[0] < 0 || run[0] > MAX_HEIGHT || !Number.isInteger(run[1]) || run[1] < 1 || pos + run[1] > total) fail('errData');
      height.fill(run[0], pos, pos += run[1]);
    }
    const levees = new Set(list(data.levees).map(cellIndex));
    const people = People.read(list(data.people), cellIndex), vacant = new Set(list(data.vacant).map(cellIndex));
    // 1.3 előtti mentésekben ezek hiányoznak
    const trams = new Set(list(data.trams).map(validEdge).filter(k => roads.has(k) && roads.get(k) !== 'highway'));
    const tunnels = new Set(list(data.tunnels).map(validEdge));
    const tramStops = new Set(list(data.tramStops).map(cellIndex)), roundabouts = new Set(list(data.roundabouts).map(cellIndex));
    // 1.5 előtti mentésekben ezek hiányoznak
    const pairs = (v, ok) => list(v).map(p => Array.isArray(p) && ok.includes(p[1]) ? p : fail('errData'));
    const oneway = new Map(pairs(data.oneway, [0, 1]).map(([k, way]) => [validEdge(k), way]));
    const overpasses = new Map(pairs(data.overpasses, [0, 2]).map(([k, axis]) => [cellIndex(k), axis]));
    // 1.8 előtti mentésekben ezek hiányoznak
    const busLanes = new Set(list(data.busLanes).map(validEdge)), bikeways = new Set(list(data.bikeways).map(validEdge));
    const interchanges = new Set(list(data.interchanges).map(cellIndex));   // 2.1 előtti mentésben nincs
    // 1.9 előtti mentésekben ezek hiányoznak: a kincsek helyét a térképből számoljuk, így mindig ugyanott lesznek
    const density = new Map(pairs(data.density, [1, 3]).map(([k, v]) => [cellIndex(k), v]).filter(([k]) => zones.has(k)));
    const seed = Number.isInteger(data.seed) && data.seed > 0 && data.seed < 1e9 ? data.seed : 1 + ([...fixed].reduce((n, k) => (n * 31 + k) % 999983, terrain.reduce((n, v, i) => (n + v * (i % 1013)) % 999983, w)));
    const education = new Map(list(data.education).filter(v => Array.isArray(v) && v[1] >= 0 && v[1] <= 100).map(([k, v]) => [cellIndex(k), v]));

    [W, H] = size;
    state.name = String(data.name || '').slice(0, 40);
    state.streetLang = data.streetLang === 'en' ? 'en' : 'hu'; // a 0.3 előtti mentések magyarok
    state.time = Number.isFinite(data.time) && data.time >= 0 && data.time < 1440 ? data.time : 390;
    state.terrain = terrain;
    state.height = height;
    state.heightRev++;
    state.levees = levees;
    state.extreme = Disasters.read(data.extreme);
    state.zones = zones;
    state.density = density;
    state.seed = seed;
    state.goods = Goods.read(data.goods);
    state.post = Post.read(data.post);         // 2.2 előtti mentésben nincs
    state.lots = lots;
    state.roads = roads;
    Streets.restore(data.streets);   // 1.5 előtti mentésben nincs: a régi nevekből indul, az ismétlődők újat kapnak
    state.paths = paths;
    state.rails = new Set(list(data.rails).map(validEdge));
    Object.assign(state, { trams, tunnels, tramStops, roundabouts, education, oneway, overpasses, busLanes, bikeways, interchanges });
    state.fixed = fixed;
    state.structures = structures;
    state.stops = stops;
    state.lights = lights;
    state.potholes = potholes;
    state.economy = Economy.restore(data.economy);
    // null: a mentés még nem ismerte a célokat, az eddigiek csendben teljesülnek
    state.goals = Array.isArray(data.goals) ? new Set(data.goals.filter(g => typeof g === 'string' && g.length < 20).slice(0, 100)) : null;
    state.levels = new Map(list(data.levels).filter(v => Array.isArray(v) && (v[1] === 2 || v[1] === 3)).map(([k, v]) => [cellIndex(k), v]));
    state.people = people;
    state.vacant = vacant;
    state.wards = wards;
    state.council = Council.restore(data.council);
    state.vital = People.readVital(data.vital);
    state.losses = new Map(list(data.losses).filter(v => Array.isArray(v) && Number.isInteger(v[1]) && v[1] > 0).map(([k, v]) => [cellIndex(k), v]));
    state.month = Number.isInteger(data.month) && data.month >= 0 && data.month < 12000 ? data.month : 3;
    state.snow = data.snow > 0 && data.snow <= 1 ? data.snow : 0;
    state.lines = lines;
    state.entry = null;
    pruneTraffic();
    pruneLines();
    pruneLights();
    pruneTrams();
    undoStack.length = redoStack.length = 0;
    state.version++;
  }

  return {
    get W() { return W; }, get H() { return H; }, SIZES, CELL, METERS_PER_CELL, DIRS, ROADS, ROAD_KEYS, ZONES, TERRAIN, state,
    inside, idx, edgeKey, line, addPath, addZone, zoneChange, densityOf, levelOf, levelCap, DENSITY, NATURAL, residentsOf, capacityOf, jobsOf, nearWater, lotsOn, areaCells, pathCells, zoneInfo, planStructure, structureMask: () => masks().struct, edgeBetween, erase, hash, derived,
    STRUCTURES, PLACEMENT, COMPANIES, SIGHTS, wet, structureAt, placeStructure, linked, unlinked, working, roadCellsAt, toggleLight, roundaboutSpot, toggleRoundabout, allows, armsAt, setOneway, widthOf, setLane, rebuild, rebuildable, takes, edgesOf, overpassSpot, toggleOverpass, interchangeSpot, toggleInterchange, rampCells, calmShare, eraseTunnel, addTramStop, junctions, addStop, addLine, changeLine,
    begin, commit, cancel, undo, redo, nodesOf,
    canUndo: () => undoStack.length > 0, canRedo: () => redoStack.length > 0,
    reset, serialize, saveText, load, hasWater, climb, sculptStart, sculpt, MAX_HEIGHT, steep,
  };
})();
