'use strict';
/* Kezelőfelület: eszköztár, egér/érintés, menü, mentés. */
(() => {
  const { CELL, ROADS, ZONES, state } = City;
  const t = I18N.t;
  // Laponként külön automatikus mentés: két megnyitott lap nem írhatja felül egymás városát.
  const AUTOSAVE_KEYS = ['', '-2', '-3', '-4', '-5', '-6'].map(n => 'citysimulator-autosave' + n);
  const SEEN_KEY = 'citysimulator-seen-version';
  const LANG_KEY = 'citysimulator-language';
  let hasCity = false;        // amíg nincs elindított város, nem mentünk
  const $ = id => document.getElementById(id);
  const canvas = $('map'), ctx = canvas.getContext('2d'), toolbar = $('dock');

  // Vonalas ikonok a nem út típusú eszközökhöz.
  const svg = body => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  const ICONS = {
    pan: svg('<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>'),
    erase: svg('<path d="M4 17 14 7a2 2 0 0 1 3 0l3 3a2 2 0 0 1 0 3l-7 7H9zM10 11l6 6M13 20h8"/>'),
    res: svg('<path d="m3 11 9-8 9 8M5 10v10h14V10M10 20v-6h4v6"/>'),
    com: svg('<path d="M4 9h16l-1-5H5zM5 9v11h14V9M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M9 20v-6h6v6"/>'),
    ind: svg('<path d="M3 21V11l6 4v-4l6 4V4h4l2 17zM7 18h2M13 18h2"/>'),
    taxi: svg('<path d="M9 4h6l1 3M5 17v2M19 17v2M3 17v-4l2-6h14l2 6v4zM3 13h18M7 15h1M16 15h1"/>'),
    depot: svg('<path d="m2 9 10-6 10 6M4 9v12h16V9M8 21v-7h8v7M8 17h8"/>'),
    station: svg('<path d="M3 7h18M5 7v13M19 7v13M8 11h8v6H8zM9 19v1M15 19v1M8 14h8"/>'),
    stop: svg('<circle cx="8" cy="7" r="4"/><path d="M8 11v10M14 14h7M14 18h7M5 21h6"/>'),
    line: svg('<circle cx="5" cy="18" r="2.5"/><circle cx="19" cy="6" r="2.5"/><path d="M7.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7.5"/>'),
    services: svg('<path d="m3 9 9-5 9 5zM5 10v8M9 10v8M15 10v8M19 10v8M3 20h18"/>'),
    companies: svg('<path d="M5 21V4h9v17M14 9h5v12M3 21h18M8 8h3M8 12h3M8 16h3"/>'),
    sights: svg('<circle cx="12" cy="10" r="7"/><path d="M12 3v14M5 10h14M7 5l10 10M17 5 7 15M9 21l3-4 3 4"/>'),
  };

  // A közmű- és parkoló-eszközök ikonjai.
  const EMOJI = {
    rail: '🛤️', trainStation: '🚉', cargoTerminal: '📦',
    bakery: '🥐', cafe: '☕', market: '🛒', fuel: '⛽', hotel: '🏨', office: '🏢',
    tennis: '🎾', gridiron: '🏈', soccer: '⚽', baseball: '⚾', athletics: '🏃', runTrack: '👟', pool: '🏊', lido: '🏄', riverBeach: '🏖️', funfair: '🎡', rollerPark: '🛼', bmx: '🚵', motocross: '🏍️', grove: '🌳', ridingCamp: '🐎', camping: '⛺', concertPark: '🎤', opera: '🎭', restaurant: '🍽️', boatPark: '🚣', fishingPier: '🎣', nightclub: '🪩', leisure: '🎡',
    playground: '🛝', fountain: '⛲', museum: '🏛️', church: '⛪', stadium: '🏟️', zoo: '🦒',
    light: '🚦', parkSmall: '🅿️', parkMedium: '🚘', parkLarge: '🚗', garage: '🏢', underground: '⬇️',
    solar: '☀️', wind: '🌬️', gas: '🔥', coal: '⛏️', hydro: '🌊', nuclear: '☢️',
    pumpGround: '⛲', pumpRiver: '🚰', tower: '🗼', treatment: '🧪', wasteDepot: '🚛', landfill: '🗑️', recycling: '♻️',
    airportSmall: '🛩️', airport: '✈️', port: '⛴️', cargoPort: '🚢', ferry: '🛥️', postOffice: '🏣', parcelHub: '📦', parcelLocker: '🗄️', interchange: '🍀',
    curve: '↪️', rebuild: '🚧', busLanes: '🚌', bikeways: '🚲', roundabout: '🔄', oneway: '➡️', overpass: '🌉', tram: '🚋', tramStop: '🚏', tramDepot: '🏭', tunnel: '🚇', metro: 'Ⓜ️', kindergarten: '🧸', highSchool: '📐', library: '📚',
    roadDepot: '🚜', treatmentRiver: '🏞️', garden: '🌳', school: '🏫', university: '🎓',
    farm: '🌾', forestry: '🌲', mine: '⛏️', foodPlant: '🥫', sawmill: '🪚', steelworks: '🔩', furnitureFactory: '🪑', machineFactory: '⚙️', warehouse: '📦',
    raise: '⛰️', lower: '🕳️', flatten: '📐', dig: '💧', fill: '🟫', levee: '🧱', stormCentre: '📡', battery: '🔋', floodPump: '🌊',
    suburb: '🏡', normal: '🏠', dense: '🏙️',
    townHall: '⚖️', district: '🗺️', creche: '👶', dayClub: '☕', elderHome: '👵', socialCentre: '🤝',
    clinic: '🩺', hospitalSmall: '🏥', hospitalBig: '🚁', policeSmall: '🚓', policeBig: '👮', fireSmall: '🚒', fireBig: '🧯', crematorium: '⚱️', cemetery: '🪦',
  };
  const placed = (cat, group, ids) => ids.map(id => ({ id, cat, group, place: true, hint: City.PLACEMENT[id] ? City.PLACEMENT[id] + 'Hint' : 'placeHint' }));

  const TOOLS = [
    { id: 'pan', key: '0', cat: 'fixed', hint: 'panHint' },
    { id: 'erase', key: 'e', cat: 'fixed', hint: 'eraseHint' },
    ...['street', 'side', 'big', 'main', 'multilane', 'highway', 'walk'].map((id, n) => ({ id, key: String(n + 1), cat: 'roads', road: true, hint: 'roadHint' })),
    { id: 'curve', key: 'i', cat: 'roads', mode: true, hint: 'curveHint' },
    { id: 'rebuild', key: 'u', cat: 'roads', mode: true, hint: 'rebuildHint' },
    { id: 'busLanes', key: 'b', cat: 'roads', oneway: true, lane: true, hint: 'busLaneHint' },
    { id: 'bikeways', key: 'c', cat: 'roads', oneway: true, lane: true, hint: 'bikewayHint' },
    { id: 'light', key: 'l', cat: 'roads', light: true, hint: 'lightHint' },
    { id: 'roundabout', cat: 'roads', light: true, round: true, hint: 'roundaboutHint' },
    { id: 'overpass', cat: 'roads', light: true, over: true, hint: 'overpassHint' },
    { id: 'interchange', cat: 'roads', light: true, clover: true, hint: 'interchangeHint' },
    { id: 'oneway', key: 'o', cat: 'roads', oneway: true, hint: 'onewayHint' },
    { id: 'res', key: '8', cat: 'zones', zone: true, hint: 'zoneHint' },
    { id: 'com', key: '9', cat: 'zones', zone: true, hint: 'zoneHint' },
    { id: 'ind', key: 'r', cat: 'zones', zone: true, hint: 'zoneHint' },
    ...['suburb', 'normal', 'dense'].map((id, n) => ({ id, cat: 'zones', group: 'densityGroup', density: n + 1, hint: id + 'Hint' })),
    ...['raise', 'lower', 'flatten'].map(id => ({ id, cat: 'land', group: 'reliefGroup', sculpt: true, hint: id + 'Hint' })),
    ...['dig', 'fill'].map(id => ({ id, cat: 'land', group: 'waterfrontGroup', sculpt: true, hint: id + 'Hint' })),
    { id: 'levee', key: 'g', cat: 'land', group: 'defenceGroup', hint: 'leveeHint' },
    ...placed('land', 'defenceGroup', ['floodPump', 'stormCentre', 'battery']),
    { id: 'district', key: 'k', cat: 'zones', ward: true, hint: 'districtHint' },
    { id: 'taxi', key: 't', cat: 'transit', group: 'taxiGroup', place: true, hint: 'placeHint' },
    { id: 'depot', key: 'd', cat: 'transit', group: 'busGroup', place: true, hint: 'placeHint' },
    { id: 'station', key: 'a', cat: 'transit', group: 'busGroup', place: true, hint: 'placeHint' },
    { id: 'stop', key: 'm', cat: 'transit', group: 'busGroup', stop: true, hint: 'stopHint' },
    { id: 'line', key: 'j', cat: 'transit', group: 'busGroup', line: true, hint: 'lineHint' },
    { id: 'tram', cat: 'transit', group: 'tramGroup', hint: 'tramTrackHint' },
    { id: 'tramStop', cat: 'transit', group: 'tramGroup', stop: true, hint: 'tramStopHint' },
    ...placed('transit', 'tramGroup', ['tramDepot']),
    ...placed('transit', 'metroGroup', ['metro']),
    { id: 'tunnel', cat: 'transit', group: 'metroGroup', hint: 'tunnelHint' },
    { id: 'rail', key: 'v', cat: 'transit', group: 'railGroup', hint: 'railLineHint' },
    ...placed('transit', 'railGroup', ['trainStation', 'cargoTerminal']),
    ...placed('transit', 'airGroup', ['airportSmall', 'airport']),
    ...placed('transit', 'portGroup', ['port', 'cargoPort', 'ferry']),
    ...placed('own', 'companiesGroup', ['bakery', 'cafe', 'market', 'fuel', 'hotel', 'office']),
    ...placed('own', 'rawGroup', ['farm', 'forestry', 'mine']),
    ...placed('own', 'plantGroup', ['foodPlant', 'sawmill', 'steelworks', 'furnitureFactory', 'machineFactory', 'warehouse']),
    ...placed('own', 'sightsGroup', ['playground', 'fountain', 'museum', 'church', 'stadium', 'zoo']),
    ...placed('transit', 'parkingGroup', ['parkSmall', 'parkMedium', 'parkLarge', 'garage', 'underground']),
    ...placed('leisure', 'sportGroup', ['soccer', 'gridiron', 'baseball', 'tennis', 'athletics', 'runTrack', 'rollerPark', 'bmx', 'motocross']),
    ...placed('leisure', 'beachGroup', ['pool', 'lido', 'riverBeach', 'boatPark', 'fishingPier']),
    ...placed('leisure', 'natureGroup', ['grove', 'ridingCamp', 'camping']),
    ...placed('leisure', 'funGroup', ['funfair', 'concertPark', 'opera', 'restaurant', 'nightclub']),
    ...placed('services', 'powerGroup', ['solar', 'wind', 'gas', 'coal', 'hydro', 'nuclear']),
    ...placed('services', 'waterGroup', ['pumpGround', 'pumpRiver', 'tower', 'treatment', 'treatmentRiver']),
    ...placed('services', 'wasteGroup', ['wasteDepot', 'landfill', 'recycling']),
    ...placed('services', 'healthGroup', ['clinic', 'hospitalSmall', 'hospitalBig']),
    ...placed('services', 'orderGroup', ['policeSmall', 'policeBig']),
    ...placed('services', 'disasterGroup', ['fireSmall', 'fireBig']),
    ...placed('services', 'deathGroup', ['crematorium', 'cemetery']),
    ...placed('services', 'roadGroup', ['roadDepot']),
    ...placed('services', 'eduGroup', ['kindergarten', 'school', 'highSchool', 'university', 'library']),
    ...placed('services', 'socialGroup', ['creche', 'dayClub', 'elderHome', 'socialCentre']),
    ...placed('services', 'gardenGroup', ['garden']),
    ...placed('services', 'postGroup', ['postOffice', 'parcelHub', 'parcelLocker']),
    ...placed('services', 'cityGroup', ['townHall']),
  ];
  const SERVICE_GROUPS = ['cityGroup', 'powerGroup', 'waterGroup', 'wasteGroup', 'postGroup', 'healthGroup', 'orderGroup', 'disasterGroup', 'deathGroup', 'roadGroup', 'eduGroup', 'socialGroup', 'gardenGroup'];
  const CATEGORIES = ['roads', 'zones', 'transit', 'services', 'leisure', 'own', 'land'];

  const view = { x: City.W * CELL / 2, y: City.H * CELL / 2, zoom: 1.2 };
  let width = 0, height = 0, dpr = 1;
  let tool = TOOLS.find(x => x.id === 'side');
  let lineDraft = null;       // épülő buszjárat megállói
  let drag = null;            // folyamatban lévő egy-mutatós művelet
  let density = 2;            // a zónaeszköz sűrűsége: 1 kertvárosi, 2 normál, 3 sűrű
  let pending = null;         // megerősítésre váró lerakás: { a, b }
  let hover = null;           // egérrel: a kurzor alatti mező
  let pinch = null;
  let spaceDown = false;
  let paused = false, speed = 1;
  let followed = null;        // követett autó
  const pointers = new Map();

  /* --- kirajzolás és animációs ciklus --- */
  let dirty = true;
  function redraw() { dirty = true; }

  /* --- grafikai minőség ---
     Automatikus módban a tartósan lassú eszközön fokozatosan csökken a felbontás, végül az effektek is kikapcsolnak. */
  const QUALITY_KEY = 'citysimulator-quality', QUALITIES = ['auto', 'high', 'low'];
  const TIERS = [[2, true], [1.5, true], [1.5, false], [1.1, false]];   // [legnagyobb képpontsűrűség, effektek]
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let quality = 'auto', tier = 0, slowTime = 0;
  try { const q = localStorage.getItem(QUALITY_KEY); if (QUALITIES.includes(q)) quality = q; } catch (e) { /* privát mód */ }
  const limits = () => quality === 'high' ? [3, true] : quality === 'low' ? TIERS[3] : TIERS[tier];
  function applyQuality() {
    Renderer.effects = limits()[1] && !calm.matches;
    document.body.classList.toggle('lite', !limits()[1]);
    setText('qualityState', t('q_' + quality));
    resize();
  }
  calm.addEventListener?.('change', applyQuality);
  function watchSpeed(ms) {
    if (quality !== 'auto' || tier >= TIERS.length - 1 || ms > 400) return;
    slowTime = ms > 30 ? slowTime + ms : Math.max(0, slowTime - ms * 2);
    if (slowTime < 3000) return;
    slowTime = 0;
    tier++;
    Report.log('quality lowered', `tier ${tier}, ${frameAvg.toFixed(0)} ms`);
    applyQuality();
  }

  let last = null, hudTimer = 0, saveTimer = 0, frameAvg = 16, frameMax = 16;
  function frame(t) {
    requestAnimationFrame(frame);
    if (last !== null && t - last < 12) return;      // 90–120 Hz-es kijelzőn is elég a 60 képkocka
    const dt = last === null ? 0 : Math.min(.1, (t - last) / 1000);
    if (dt > 0) { frameAvg += ((t - last) - frameAvg) * .05; frameMax = Math.max(t - last, frameMax * .995); if (hasCity && !document.querySelector('dialog[open]')) watchSpeed(t - last); }
    last = t;
    if (!paused) Sim.update(dt * speed);
    state.time = Sim.minutes;
    if (arrows.size) panByKeys(dt);
    if (followed) updateFollow();
    const large = Sim.buildings.size > 6000;
    if ((hudTimer += dt) > (large ? .6 : .25)) { hudTimer = 0; updateHud(); }
    if ((saveTimer += dt) > (large ? 20 : 10)) { saveTimer = 0; autosave(); }
    if (paused && !dirty && !followed) return;
    dirty = false;
    let preview = null;
    if (drag && drag.kind === 'line' && tool.oneway) preview = { kind: 'line', points: linePoints(drag), arrows: !tool.lane, color: { busLanes: '#d9593d', bikeways: '#16a34a' }[tool.id], width: 7 };
    else if (drag && drag.kind === 'line') preview = { kind: 'line', points: linePoints(drag), color: rebuilding() ? '#f59e0b' : null, width: ROADS[tool.id]?.width ?? (tool.id === 'walk' ? 6 : 9) };
    else preview = ghostPreview();
    if (Renderer.draw(ctx, view, width, height, dpr, preview, followed, lineDraft)) dirty = true;
    updateScale();
  }

  const cellText = c => `(${c.x},${c.y})`;
  const clockText = () => {
    const m = Math.floor(Sim.minutes);
    return String(m / 60 | 0).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  };
  const setText = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };
  function updateHud() {
    Sim.sync();
    const d = Sim.stats(), fmt = n => n.toLocaleString(t('locale'));
    setText('statPop', fmt(d.population));
    setText('statJobs', fmt(d.jobs));
    updateDisaster();
    setText('statCars', fmt(d.cars));
    setText('statWalk', fmt(d.walkers));
    setText('statVisitors', fmt(d.visitors));
    const parking = Sim.parkingUsage();
    setText('statParking', `${fmt(parking.used)}/${fmt(parking.total)}`);
    const u = Utility.totals;
    setText('statPower', `${fmt(Math.round(u.power.supply))} kW`);
    setText('statWater', `${fmt(Math.round(u.water.supply))} m³/h`);
    $('powerChip').classList.toggle('bad', u.problems.power > 0);
    $('waterChip').classList.toggle('bad', u.problems.water > 0);
    const complaints = u.problems.power + u.problems.water + u.problems.trash + City.unlinked().size;
    $('problemChip').hidden = !complaints;
    setText('statProblems', fmt(complaints));
    updateUtilities();
    $('waitingChip').hidden = !d.waiting;
    setText('statWaiting', fmt(d.waiting));
    setText('statRoad', (d.meters / 1000).toLocaleString(t('locale'), { maximumFractionDigits: 1 }) + ' km');
    const m = Math.floor(Sim.minutes), night = Sim.darkness() > .5;
    setText('time', String(m / 60 | 0).padStart(2, '0') + ':' + String(m % 60 - m % 5).padStart(2, '0'));
    setText('dayNight', night ? '🌙' : '☀️');
    updateEconomy();
    const months = I18N.list('months');
    setText('date', `${Seasons.year()}. ${months[Seasons.month()]}`);
    setText('weather', `${Seasons.ICONS[Seasons.weather]} ${Seasons.temperature()}°`);
    document.body.classList.toggle('night', night);
  }

  /* --- jármű vagy gyalogos követése --- */
  const BODY_ICON = { plow: '🚜', repair: '🛠️', ambulance: '🚑', police: '🚓', firetruck: '🚒', hearse: '⚰️' };
  const KIND_ICON = { garbage: '🚛', post: '📦', car: '🚗', truck: '🚚', taxi: '🚕', bus: '🚌', tram: '🚋', walk: '🚶', bike: '🚲' };
  function describe(m) {
    const [from, to] = m.label;
    if (m.kind === 'bus') return `🚌 ${t('busLine', { n: m.lineNumber })} · ${t('riders', { n: m.bus.riders.length })}`;
    if (m.kind === 'tram') return `🚋 ${t('tram_vehicle')} · ${t('riders', { n: m.tram.riders.length })}`;
    return `${BODY_ICON[m.body] || KIND_ICON[m.kind]}${m.cargo ? ' ' + Goods.ITEMS[m.cargo].icon : ''} ${t(from)} ${t(to)}`;
  }
  function follow(m) {
    Report.log('follow', `${m.kind} ${m.label.join('→')} at ${cellText({ x: m.x / CELL | 0, y: m.y / CELL | 0 })}`);
    followed = m;
    view.zoom = Math.max(view.zoom, 2);
    $('followText').textContent = describe(m);
    $('follow').hidden = false;
    redraw();
  }
  function stopFollow() {
    followed = null;
    $('follow').hidden = true;
    redraw();
  }
  function updateFollow() {
    if (followed.done) {
      const bus = followed.bus;
      // a busz megállónként új szakaszt kezd: vele maradunk
      if (bus && Transit.buses.includes(bus)) {
        if (bus.mover && !bus.mover.done) { followed = bus.mover; setText('followText', describe(followed)); }
        return;
      }
      const tram = followed.tram;
      if (tram && Lines.trams.includes(tram)) {
        if (tram.mover && !tram.mover.done) { followed = tram.mover; setText('followText', describe(followed)); }
        return;
      }
      stopFollow();
      hint(t('arrived'));
      return;
    }
    view.x = followed.x;
    view.y = followed.y;
  }
  $('followStop').addEventListener('click', stopFollow);
  $('followCar').addEventListener('click', () => {
    const vehicles = Sim.movers.filter(m => m !== followed && m.kind !== 'walk' && m.kind !== 'bike');
    if (!vehicles.length) { hint(t('noCar'), 4000); return; }
    // a leghosszabb hátralévő úttal rendelkezők közül választ, hogy legyen mit követni
    const best = vehicles.sort((a, b) => (b.pts.length - b.seg) - (a.pts.length - a.seg)).slice(0, 6);
    follow(best[Math.random() * best.length | 0]);
  });
  function moverAt(px, py) {
    const p = toWorld(px, py), limit = Math.max(8, 16 / view.zoom);
    let found = null, best = limit;
    for (const m of Sim.movers) {
      const d = Math.hypot(m.x - p.x, m.y - p.y);
      if (d < best) { found = m; best = d; }
    }
    return found;
  }

  /* --- idő --- */
  $('pause').addEventListener('click', () => {
    paused = !paused;
    $('pause').setAttribute('aria-pressed', String(paused));
    $('pause').textContent = paused ? '▶' : '⏸';
    Report.log(paused ? 'pause' : 'resume');
    redraw();
  });
  $('speed').addEventListener('click', () => {
    speed = speed === 4 ? 1 : speed * 2;
    $('speed').textContent = speed + '×';
    Report.log('speed', speed + '×');
  });
  $('date').addEventListener('click', () => {
    if (!Economy.creative) { hint(t('skipCreative'), 3500); return; }
    Seasons.skip();
    Report.log('skip season', Seasons.season());
    updateHud();
    redraw();
  });
  $('dayNight').addEventListener('click', () => {
    const [rise, set] = Seasons.sun();
    Sim.setTime(Sim.darkness() > .5 ? rise + 30 : set + 20);
    state.time = Sim.minutes;
    Report.log('skip time', clockText());
    updateHud();
    redraw();
  });

  let scaleZoom = 0;
  function updateScale() {
    if (scaleZoom === view.zoom) return;
    scaleZoom = view.zoom;
    const perMeter = CELL * view.zoom / City.METERS_PER_CELL;
    const meters = [20, 50, 100, 200, 500, 1000].find(m => m * perMeter >= 50) || 1000;
    const span = $('scale').firstElementChild;
    span.style.width = meters * perMeter + 'px';
    span.textContent = meters >= 1000 ? meters / 1000 + ' km' : meters + ' m';
  }

  let autosaveTimer = null, autosaved = null;     // autosaved: az utolsó sikeres automatikus mentés ideje
  function changed() {
    copied = false;
    $('undo').disabled = !City.canUndo();
    $('redo').disabled = !City.canRedo();
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(autosave, 500);
    updateHud();
    redraw();
  }
  let saveKey = null, copied = false;     // copied: egy másik lapon futó város még érintetlen másolata, nem kell menteni
  function autosave() {
    if (!hasCity || copied) return;
    let error = saveKey ? null : new Error('no free key');
    if (saveKey) try { localStorage.setItem(saveKey, City.saveText()); } catch (e) { error = e; /* privát mód / betelt tár */ }
    autosaved = error ? null : new Date();
    if ($('saveWarn').hidden === !error) return;
    // csak változáskor szól; a menügomb jelzése addig marad, amíg a mentés újra nem sikerül
    $('saveWarn').hidden = !error;
    $('menuBtn').classList.toggle('alert', !!error);
    if (error) { hint(t('slotAutoFail'), 9000); Report.log('autosave failed', `${error.name}: ${error.message}`.slice(0, 200)); }
  }
  $('saveWarn').addEventListener('click', () => { closeMenu(); save(); });

  /* A lap lefoglal egy mentési kulcsot (Web Locks), és bezárásig tartja.
     Újratöltéskor a sajátját kapja vissza, különben a legfrissebb szabadot. */
  const LOCK = key => 'lock:' + key;
  const readSave = key => { try { return localStorage.getItem(key); } catch (e) { return null; } };
  const savedAt = text => Date.parse(/"savedAt":"([^"]+)"/.exec(text.slice(0, 400))?.[1]) || 0;
  const heldSaves = () => AUTOSAVE_KEYS.map(key => [key, readSave(key)]).filter(([, text]) => text).sort((a, b) => savedAt(b[1]) - savedAt(a[1]));
  // true: a miénk, false: foglalt, null: a böngésző nem tud zárolni
  function grab(key, wait = 0) {
    return new Promise(done => {
      const abort = new AbortController();
      if (wait) setTimeout(() => abort.abort(), wait);
      navigator.locks.request(LOCK(key), wait ? { signal: abort.signal } : { ifAvailable: true }, lock => {
        done(!!lock);
        return lock ? new Promise(() => {}) : undefined;
      }).catch(e => done(e?.name === 'AbortError' ? false : null));
    });
  }
  async function claimSave() {
    const saves = heldSaves(), first = { key: AUTOSAVE_KEYS[0], text: readSave(AUTOSAVE_KEYS[0]) };
    if (!navigator.locks) return first;
    let own = null;
    try { own = sessionStorage.getItem('citysimulator-tab'); } catch (e) { /* privát mód */ }
    const take = async (key, wait) => {
      const got = await grab(key, wait);
      if (got) try { sessionStorage.setItem('citysimulator-tab', key); } catch (e) { /* privát mód */ }
      return got;
    };
    // újratöltéskor az előző oldal zárja egy pillanatig még élhet
    if (AUTOSAVE_KEYS.includes(own) && readSave(own)) {
      const got = await take(own, 1000);
      if (got === null) return first;
      if (got) return { key: own, text: readSave(own) };
    }
    for (const [key] of saves) {
      const got = await take(key);
      if (got === null) return first;
      if (got) return { key, text: readSave(key) };
    }
    // minden mentett várost másik lap használ: a legfrissebb másolatával indul, saját kulcson
    const text = saves[0]?.[1] || null;
    for (const key of AUTOSAVE_KEYS) {
      if (readSave(key)) continue;
      const got = await take(key);
      if (got === null) return first;
      if (got) return { key, text, copy: !!text };
    }
    return { key: null, text, copy: !!text };
  }
  // Bezárt lapok itt maradt városai a mentési helyek közé kerülnek. Ha ott nincs hely, a kulcson maradnak.
  async function rescueSaves() {
    if (!navigator.locks) return;
    let rescued = 0;
    for (const [key] of heldSaves()) {
      if (key === saveKey) continue;
      try {
        await navigator.locks.request(LOCK(key), { ifAvailable: true }, async lock => {
          const text = lock && readSave(key);
          if (!text) return;
          const d = JSON.parse(text);
          await Slots.save({ name: String(d.name || t('unnamed')), savedAt: savedAt(text) || Date.now(), size: `${d.width}×${d.height}`, population: null, version: String(d.appVersion || '0.1').slice(0, 20), creative: !!d.economy?.creative }, text);
          localStorage.removeItem(key);
          rescued++;
        });
      } catch (e) { Report.log('autosave rescue failed', `${e?.name}: ${e?.message}`.slice(0, 200)); }
    }
    if (rescued) { hint(t('tabRescued'), 9000); Report.log('autosaves rescued', String(rescued)); }
  }

  let hintTimer = null;
  function hint(text, ms = 2500) {
    const el = $('hint');
    el.textContent = text;
    el.classList.remove('off');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => el.classList.add('off'), ms);
  }

  /* --- eszköztár: fülek + eszközök --- */
  function roadIcon(id) {
    const c = document.createElement('canvas');
    c.width = 88; c.height = 56;
    const g = c.getContext('2d');
    g.scale(2, 2);
    const seg = (w, color, dash) => {
      g.beginPath(); g.moveTo(6, 24); g.bezierCurveTo(18, 24, 24, 4, 38, 5);
      g.lineWidth = w; g.strokeStyle = color; g.lineCap = dash ? 'butt' : 'round';
      g.setLineDash(dash || []); g.stroke(); g.setLineDash([]);
    };
    if (id === 'walk') {
      seg(8, '#b6bcc4'); seg(6, '#eceef1'); seg(1.5, '#80868b', [2, 4]);
    } else {
      const r = ROADS[id], w = r.width * .68;
      seg(w + 3, r.casing); seg(w, r.fill);
      if (id === 'big') seg(1, '#c2c7cf', [5, 4]);
      if (id === 'main') seg(1.2, '#f2b63c');
      if (id === 'multilane') { seg(8, '#fff', [4, 4]); seg(6, r.fill); seg(1.5, '#d18e0b'); }
      if (id === 'highway') { seg(4, '#fff4e5'); seg(2, '#5f9e6e'); }
    }
    return c;
  }

  const el = (tag, className, props) => Object.assign(document.createElement(tag), { className }, props);
  const i18nSpan = key => { const s = document.createElement('span'); s.dataset.i18n = key; return s; };

  function toolButton(item) {
    const b = el('button', 'tool');
    b.dataset.tool = item.id;
    const art = el('span', 'art art-' + item.id);
    if (item.road) art.appendChild(roadIcon(item.id));
    else if (EMOJI[item.id]) art.textContent = EMOJI[item.id];
    else art.innerHTML = ICONS[item.id];      // rögzített, saját SVG
    b.append(art, i18nSpan(item.id));
    b.addEventListener('click', () => select(item));
    return b;
  }

  const tabs = $('tabs'), strip = $('tools'), panels = {};
  for (const cat of CATEGORIES) {
    const tab = el('button', 'tab');
    tab.dataset.tab = cat;
    tab.setAttribute('role', 'tab');
    tab.appendChild(i18nSpan(cat));
    tab.addEventListener('click', () => showCategory(cat));
    tabs.appendChild(tab);
    panels[cat] = strip.appendChild(el('div', 'panel'));
  }
  const groups = {};
  for (const item of TOOLS) {
    if (item.cat === 'fixed') { $('fixedTools').appendChild(toolButton(item)); continue; }
    let target = panels[item.cat];
    if (item.group) {
      if (!groups[item.group]) {
        const group = el('div', 'group');
        const caption = document.createElement('small');
        caption.appendChild(i18nSpan(item.group));
        groups[item.group] = el('div', 'row');
        group.append(caption, groups[item.group]);
        target.appendChild(group);
      }
      target = groups[item.group];
    }
    target.appendChild(toolButton(item));
  }
  const subtabs = $('subtabs');
  for (const id of SERVICE_GROUPS) {
    const chip = el('button', 'chip');
    chip.dataset.group = id;
    chip.appendChild(i18nSpan(id));
    chip.addEventListener('click', () => showGroup(id));
    subtabs.appendChild(chip);
  }
  function showGroup(id) {
    for (const chip of subtabs.children) chip.setAttribute('aria-selected', String(chip.dataset.group === id));
    for (const g of SERVICE_GROUPS) groups[g].parentElement.hidden = g !== id;
    for (const row of document.querySelectorAll('#utilPanel [data-for]')) row.hidden = row.dataset.for !== id;
    subtabs.querySelector(`[data-group="${id}"]`).scrollIntoView({ block: 'nearest', inline: 'nearest' });
    strip.scrollLeft = 0;
  }
  showGroup('powerGroup');

  function showCategory(cat) {
    for (const tab of tabs.children) tab.setAttribute('aria-selected', String(tab.dataset.tab === cat));
    for (const [id, panel] of Object.entries(panels)) panel.hidden = id !== cat;
    tabs.querySelector(`[data-tab="${cat}"]`).scrollIntoView({ block: 'nearest', inline: 'center' });
    strip.scrollLeft = 0;
    $('utilPanel').hidden = subtabs.hidden = cat !== 'services';
    document.body.classList.toggle('services', cat === 'services');
    updateUtilities();
  }

  /* --- közművek összesítője --- */
  function updateUtilities() {
    if ($('utilPanel').hidden) return;
    const u = Utility.totals, n = v => Math.round(v).toLocaleString(t('locale')), trucks = Utility.truckStats();
    const roads = Seasons.stats();
    setText('utilRoads', t('roadLine', { n: roads.busy, m: roads.total, p: roads.potholes }));
    setText('utilPower', `${n(u.power.demand)} / ${n(u.power.supply)} kW`);
    setText('utilSources', Object.entries(u.power.sources).map(([k, v]) => `${t(k)}: ${n(v)} kW`).join(' · ') || t('noPlant'));
    setText('utilWater', `${n(u.water.demand)} / ${n(u.water.supply)} m³/h`);
    setText('utilWaterParts', t('waterParts', { p: n(u.water.pumps), t: n(u.water.towers), c: n(u.water.treatment) }));
    setText('utilTrash', t('trashTrucks', { n: trucks.busy, m: trucks.total }));
    const mail = Post.stats();
    setText('utilPost', mail.units ? t('postUnits', { n: mail.busy, m: mail.units }) : '');
    setText('utilPostInfo', !mail.units ? t('postNone') : t('postLine', { w: n(mail.waiting), l: n(mail.late), d: n(mail.delivered), s: n(mail.sent), a: mail.wait.toLocaleString(t('locale'), { maximumFractionDigits: 1 }) }));
    setText('utilEdu', `${Education.index()}%`);
    setText('utilSeats', Education.stats().map(s => `${t(s.kind)}: ${n(s.taken)}/${n(s.seats)} (${t('pupils', { n: n(s.wanted) })})`).join(' · ') + (Education.holiday() ? ` · 🏖️ ${t('holiday')}` : ''));
    setText('utilSocial', People.care().map(c => `${t(c.kind)}: ${n(c.taken)}/${n(c.seats)} (${t('pupils', { n: n(c.wanted) })})`).join(' · '));
    setText('utilCity', !Council.active ? t('councilLocked') : t('councilLine', { r: Council.rules.length, d: Council.districts.length, c: money(Economy.report.expense.council) }));
    setText('utilTrashNote', !trucks.total ? t('needWasteDepot') : !trucks.dumps ? t('needDump') : '');
    setText('utilProblems', t('problems', { p: u.problems.power, w: u.problems.water, t: u.problems.trash, r: City.unlinked().size }));
    const s = Emergency.stats();
    for (const [id, key] of [['utilMedical', 'medical'], ['utilPolice', 'police'], ['utilFire', 'fire'], ['utilDeath', 'death']])
      setText(id, t('unitLine', { f: s[key].free, n: s[key].total, o: s[key].open }));
    $('utilPower').className = u.power.demand > u.power.supply ? 'bad' : '';
    $('utilWater').className = u.water.demand > u.water.supply ? 'bad' : '';
  }

  // Mi hiányzik még ahhoz, hogy elinduljon a villamos, illetve a metró?
  function tramStatus() {
    const s = Lines.status();
    if (s.trams) return t('tramsRun', { n: s.trams });
    return !state.trams.size ? '' : !s.tramDepots ? t('tramNeedDepot') : s.tramStops < 2 ? t('tramNeedStops') : t('tramNeedLink');
  }
  function metroStatus() {
    const s = Lines.status();
    if (s.metros) return t('metrosRun', { n: s.metros, m: s.linked });
    return !s.metroStations && !state.tunnels.size ? '' : s.metroStations < 2 ? t('metroNeedStations') : t('metroNeedTunnel');
  }

  function portStatus(key, kind) {
    const problem = Ports.trouble(key), air = kind.startsWith('airport');
    return `${problem ? '⚠️ ' + t(problem) + ' · ' : ''}${t(air ? 'airInfo' : 'seaInfo', { n: Ports.present(key), m: Ports.served(key) })}`;
  }

  function leisureStatus(key, b, company, sight) {
    const why = Leisure.closedAt(b), event = Leisure.event, k = Leisure.KINDS[b.type];
    const hour = m => `${m / 60 % 24 | 0}:${String(m % 60).padStart(2, '0')}`;
    const parts = [why ? `🔒 ${t(why)}` : `👥 ${t('leisureGuests', { n: Leisure.guests(key), m: k.cap })}`, `🕐 ${hour(k.hours[0])}–${hour(k.hours[1])}`];
    if (event?.key === key) parts.unshift(`🎉 ${t(event.name)}`);
    if (k.months) parts.push(`📅 ${k.months.map(m => I18N.list('months')[m]).join('–')}`);
    parts.push(company ? t('companyInfo', { jobs: company.jobs, income: money(company.income) }) : t('sightInfo', { draw: Math.round(sight.draw * 100), ticket: money(sight.ticket) }));
    return parts.join(' · ');
  }
  function postStatus(key) {
    const p = Post.info(key), parts = [];
    if (!p) return '';
    if (p.trouble) parts.push(`${p.trouble === 'postComing' ? '🚚' : '⚠️'} ${t(p.trouble)}`);
    parts.push(`📦 ${p.in}/${p.cap}`);
    if (p.units) parts.push(`📤 ${t('postOut', { n: p.out })}`, `🚐 ${t('postUnits', { n: p.busy, m: p.units })}`);
    return parts.join(' · ');
  }

  function ferryStatus(key) {
    const problem = Ferry.trouble(key);
    return `${problem ? '⚠️ ' + t(problem) + ' · ' : ''}${t('ferryInfo', { n: Ferry.waitingAt(key), m: Ferry.carried.toLocaleString(t('locale')) })}`;
  }

  // Útrajzolás módja: null (egyenes), 'curve' (íves) vagy 'rebuild' (meglévő út átépítése).
  let drawMode = null;
  const canRebuild = id => id !== 'walk' && id !== 'highway';
  function setMode(item) {
    drawMode = drawMode === item.id ? null : item.id;
    Report.log('draw mode', drawMode || 'straight');
    if (!tool.road || (drawMode === 'rebuild' && !canRebuild(tool.id))) select(TOOLS.find(x => x.id === (drawMode === 'rebuild' ? 'big' : 'side')));
    markTools();
    hint(t(drawMode ? item.hint : 'straightHint'), 5000);
  }
  // A sűrűség a zónaeszközhöz tartozó beállítás; ha nem zóna van kiválasztva, a lakózónára vált.
  function setDensity(item) {
    if (!tool.zone) select(TOOLS.find(x => x.id === 'res'));
    density = item.density;
    Report.log('density', item.id);
    markTools();
    if (pending) updateConfirm();
    hint(t(item.hint), 5000);
  }
  function markTools() {
    const chosen = tool.zone ? ['suburb', 'normal', 'dense'][density - 1] : null;
    for (const b of toolbar.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', String(b.dataset.tool === tool.id || b.dataset.tool === drawMode || b.dataset.tool === chosen));
    renderDockTool();
  }
  function select(item) {
    if (item.mode) { setMode(item); return; }
    if (item.density) { setDensity(item); return; }
    if (!item.zone) density = 2;
    if (!item.road || (drawMode === 'rebuild' && !canRebuild(item.id))) drawMode = null;
    Report.log('tool', item.id);
    cancelDrag();
    pending = hover = null;
    $('confirm').hidden = true;
    $('layers').hidden = true;
    inspected = null;
    $('inspector').hidden = true;
    tool = item;
    lineDraft = item.line ? [] : null;
    if (item.cat !== 'fixed') showCategory(item.cat);
    if (item.cat === 'services') showGroup(item.group);
    markTools();
    toolbar.querySelector(`[data-tool="${item.id}"]`).scrollIntoView({ block: 'nearest', inline: 'nearest' });
    canvas.style.cursor = item.id === 'pan' ? 'grab' : 'crosshair';
    Renderer.deep = item.group === 'metroGroup';
    Renderer.wards = !!item.ward;
    Renderer.aid = item.sculpt ? 'height' : item.id === 'levee' || item.id === 'floodPump' ? 'flood' : null;
    Renderer.resources = !!City.NATURAL[City.PLACEMENT[item.id]];
    renderLines();
    renderDistricts();
    const info = { tramGroup: tramStatus, metroGroup: metroStatus }[item.group]?.();
    hint(`${t(item.id)}: ${t(item.road && drawMode ? drawMode + 'Hint' : item.hint)}${info ? ' ' + info : ''}`, item.group === 'tramGroup' || item.group === 'metroGroup' ? 6000 : item.line || item.place || item.light ? 4500 : 2500);
  }
  strip.addEventListener('wheel', e => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { strip.scrollLeft += e.deltaY; e.preventDefault(); }
  }, { passive: false });

  /* --- buszjáratok --- */
  function renderLines() {
    $('linePanel').hidden = !lineDraft;
    if (!lineDraft) return;
    $('lineDraft').textContent = t('draftStops', { n: lineDraft.length });
    $('lineSave').disabled = lineDraft.length < 2;
    $('lineClear').disabled = !lineDraft.length;
    const stats = Transit.stats();
    $('lineNote').textContent = !state.lines.length ? '' :
      ![...state.structures.values()].some(s => s.kind === 'depot') ? t('needDepot') : t('busesOut', { n: stats.buses, m: stats.wanted });
    $('lineList').replaceChildren(...state.lines.map((line, n) => {
      const row = el('li', 'lineRow');
      const dot = el('i', 'dot');
      dot.style.background = Transit.LINE_COLORS[n % Transit.LINE_COLORS.length];
      const name = el('span', 'name', { textContent: `${t('busLine', { n: n + 1 })} · ${t('stopsCount', { n: line.stops.length })}` });
      const button = (label, delta, title) => {
        const b = el('button', 'mini', { textContent: label, title });
        b.setAttribute('aria-label', title);
        b.addEventListener('click', () => {
          City.begin(); City.changeLine(n, delta); City.commit();
          Report.log('bus line', `#${n + 1} ${delta === 0 ? 'removed' : 'buses ' + (delta > 0 ? '+1' : '-1')}`);
          changed(); renderLines();
        });
        return b;
      };
      row.append(dot, name, button('−', -1, t('fewerBuses')), el('b', '', { textContent: `🚌 ${line.buses}` }), button('+', 1, t('moreBuses')), button('✕', 0, t('deleteLine')));
      return row;
    }));
  }
  // A kattintott mező közelében lévő megálló vagy buszállomás.
  function stopAt(c) {
    for (let r = 0; r <= 1; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          const x = c.x + dx, y = c.y + dy;
          if (!City.inside(x, y)) continue;
          if (state.stops.has(City.idx(x, y))) return City.idx(x, y);
          const s = City.structureAt(x, y);
          if (s !== null && state.structures.get(s).kind === 'station') return s;
        }
    return null;
  }
  $('lineSave').addEventListener('click', () => {
    City.begin(); City.addLine(lineDraft); City.commit();
    Report.log('bus line', `created with ${lineDraft.length} stops`);
    lineDraft = [];
    changed(); Sim.sync(); renderLines();
    if (![...state.structures.values()].some(s => s.kind === 'depot')) hint(t('needDepot'), 4500);
  });
  $('lineClear').addEventListener('click', () => { lineDraft = []; renderLines(); redraw(); });
  $('lineClose').addEventListener('click', () => select(TOOLS[0]));

  /* --- foglalt hely: rákérdezés --- */
  let pendingChoice = null;
  // choose('demolish' | 'free'); bármilyen más bezárás elveti a műveletet.
  function askOccupied(count, allowFree, choose) {
    $('occupiedText').textContent = t('occupiedText', { n: count });
    $('occupiedFree').hidden = !allowFree;
    pendingChoice = choose;
    $('occupiedDialog').returnValue = '';
    $('occupiedDialog').showModal();
  }
  $('occupiedDialog').addEventListener('close', () => {
    const answer = $('occupiedDialog').returnValue, choose = pendingChoice;
    pendingChoice = null;
    Report.log('occupied dialog', answer || 'cancel');
    if (choose && (answer === 'demolish' || answer === 'free')) choose(answer);
    else redraw();
  });

  const money = v => `${Math.round(v).toLocaleString(I18N.lang === 'en' ? 'en-GB' : 'hu-HU')} €`;
  function refused(result) {
    if (result.ok) return false;
    Report.log('no money', `cost ${result.cost}, have ${Math.round(Economy.money)}`);
    Sound.play('error');
    hint(t('noMoney', { cost: money(result.cost), money: money(Economy.money) }), 4500);
    return true;
  }
  function build(run) {
    City.begin();
    run();
    const result = City.commit();
    changed();
    updateHud();
    if (result.ok && result.cost) Sound.play('build');
    return !refused(result);
  }

  /* --- egyirányúsítás ---
     A húzás két vége közötti legrövidebb utat követi a meglévő utcákon, így kanyargós utcán is egy mozdulat. */
  function onewayPath(a, b) {
    Sim.sync();
    const near = c => {
      for (const p of nearby(c)) if (City.armsAt(City.idx(p.x, p.y)).some(r => r.type !== 'rail' && r.type !== 'highway')) return City.idx(p.x, p.y);
      return null;
    };
    const from = near(a), to = near(b), route = from !== null && to !== null && from !== to && Sim.findRoute(from, to, true);
    return route ? [from, ...route.map(s => s.node)].map(n => [n % City.W, n / City.W | 0]) : [];
  }
  const rebuilding = () => tool.road && drawMode === 'rebuild';
  // Egy koppintásnyi átépítés: a két kereszteződés közti szakasz.
  function blockPath(c) {
    const W = City.W, arms = n => City.armsAt(n).filter(a => a.type !== 'rail'), other = (n, a) => { const [i, j] = Curves.ends(a.key); return i === n ? j : i; };
    const spot = nearby(c).map(p => City.idx(p.x, p.y)).find(n => arms(n).length && arms(n).length < 3);
    if (spot === undefined) return [];
    const chain = [spot];
    for (const [k, first] of arms(spot).entries()) {
      let n = other(spot, first), key = first.key;
      for (;;) {
        if (k) chain.unshift(n); else chain.push(n);
        const next = arms(n);
        if (next.length !== 2 || n === spot || state.overpasses.has(n)) break;
        const arm = next.find(a => a.key !== key);
        key = arm.key; n = other(n, arm);
      }
      if (n === spot) break;      // körbeért
    }
    return chain.map(n => [n % W, n / W | 0]);
  }
  // A húzáshoz tartozó mezősor az eszköz és a rajzolási mód szerint.
  function linePoints(d) {
    if (tool.oneway) return onewayPath(d.a, d.b);
    if (rebuilding()) return d.a.x === d.b.x && d.a.y === d.b.y ? blockPath(d.a) : onewayPath(d.a, d.b);
    if (tool.road && drawMode === 'curve') return Curves.bow(d.a, d.b, d.trail);
    const line = City.line(d.a, d.b);
    // villamos: ha az egyenes elhagyja az utcát (például ívben kanyarodik), a meglévő utakat követi
    if (tool.id === 'tram' && City.edgesOf(line).some(k => (state.roads.get(k) || 'highway') === 'highway')) { const along = onewayPath(d.a, d.b); if (along.length > 1) return along; }
    return line;
  }
  const lineCost = points => tool.lane ? Economy.lanePrice(points, tool.id) : rebuilding() ? Economy.roadPrice(points.length ? points : [], tool.id) : Economy.roadPrice(points, tool.id);
  function applyRebuild(d, points) {
    const type = tool.id;
    if (points.length < 2) { hint(t('rebuildNone'), 4000); return; }
    let n = 0;
    if (!build(() => { n = City.rebuild(points, type); })) return;
    Report.log('rebuild ' + type, `${cellText(d.a)} → ${cellText(d.b)}, ${n} edges`);
    Sim.sync();
    hint(n ? t('rebuilt', { n: n * City.METERS_PER_CELL, type: t(type) }) : t('rebuildSame', { type: t(type) }), 4000);
  }
  function applyLane(d, points) {
    const kind = tool.id;
    let result = null;
    if (points.length > 1 && !build(() => { result = City.setLane(points, kind); })) return;
    Report.log('draw ' + kind, `${cellText(d.a)} → ${cellText(d.b)} ${result}`);
    if (result) Sim.sync();
    hint(t(kind + (result === 'set' ? 'On' : result ? 'Off' : 'None')), 4500);
  }
  function applyOneway(a, b) {
    const points = onewayPath(a, b);
    if (points.length < 2) { hint(t('onewayNoRoad'), 4000); return; }
    let result = null;
    const paid = build(() => { result = City.setOneway(points); });
    Report.log('draw oneway', `${cellText(a)} → ${cellText(b)} ${result}`);
    if (!paid) return;
    Sim.sync();
    const lost = Sim.cutOff();
    hint(lost ? t('onewayCut', { n: lost }) : t(result === 'removed' ? 'onewayOff' : 'onewayOn'), lost ? 7000 : 3000);
  }

  /* --- előnézet és megerősítés --- */
  const nearby = c => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: c.x + dx, y: c.y + dy })).filter(p => City.inside(p.x, p.y));
  let ghostCache = null, ghostKey = '';
  function ghostFor(a, b) {
    const key = `${tool.id} ${density} ${a.x} ${a.y} ${b.x} ${b.y} ${state.version} ${I18N.lang} ${Economy.creative || Economy.money >= Economy.itemPrice(tool.id)}`;
    if (key === ghostKey) return ghostCache;
    ghostKey = key;
    let g;
    if (tool.zone) {
      const info = City.zoneInfo(a, b), hit = City.lotsOn(City.areaCells(a, b), tool.id).length;
      g = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x) + 1, h: Math.abs(a.y - b.y) + 1 };
      if (!info.usable) Object.assign(g, { status: 'bad', label: t(info.rocky ? 'tooSteepShort' : 'cantHere') });
      else if (hit) Object.assign(g, { status: 'warn', label: t('wouldDemolish', { n: hit }) });
      else if (!info.nearRoad) Object.assign(g, { status: 'warn', label: t('noRoadNear') });
      else Object.assign(g, { status: 'ok' });
      // ár: az új és a más sűrűségűre átsorolt mezők
      if (info.usable) {
        const change = City.zoneChange(a, b, tool.id, density);
        if (!Economy.creative) g.cost = change.cost;
        if (change.moved && !change.fresh) g.label = t('densityChange', { n: change.moved, type: t(['suburb', 'normal', 'dense'][density - 1]) });
      }
    } else if (tool.place) {
      const plan = City.planStructure(tool.id, a, true);
      g = { ...plan.spot, icon: EMOJI[tool.id], unlinked: plan.unlinked, status: plan.reason ? 'bad' : plan.occupied || plan.unlinked ? 'warn' : 'ok',
        label: plan.reason ? t(plan.reason + 'Short') : plan.occupied ? t('wouldDemolish', { n: plan.occupied }) : t(plan.unlinked ? 'noRoadYet' : tool.id) };
      if (!plan.reason && City.PLACEMENT[tool.id] === 'shore' && Ports.KINDS.has(tool.id) && tool.id !== 'ferry' && !Ports.reaches(plan.spot)) Object.assign(g, { status: 'warn', label: t('portNoSeaShort') });
    } else {
      const junctions = tool.light ? City.junctions() : null;
      const roads = new Set();
      for (const [k, type] of state.roads) if (type !== 'highway') { const i = k >> 2, [dx, dy] = City.DIRS[k & 3]; roads.add(i); roads.add(i + dx + dy * City.W); }
      const rails = tool.id === 'tramStop' ? City.nodesOf(state.trams) : null;
      const ring = tool.round ? City.roundaboutSpot(a) : tool.over ? City.overpassSpot(a) : tool.clover ? City.interchangeSpot(a) : null;
      const spot = ring ? ring.node !== undefined && { x: ring.node % City.W, y: ring.node / City.W | 0 } : nearby(a).find(p => (junctions || rails || roads).has(City.idx(p.x, p.y)));
      const p = spot || a;
      g = { x: p.x, y: p.y, w: 1, h: 1, status: spot ? 'ok' : 'bad', label: spot ? t(tool.clover ? (ring.step === 'remove' ? 'cloverRemove' : 'interchange') : tool.over ? { build: 'overpass', flip: 'overFlip', remove: 'overRemove' }[ring.step] : ring && state.roundabouts.has(ring.node) ? 'removeRound' : tool.id) : t(ring ? ring.reason : tool.light ? 'needJunction' : rails ? 'needTramStop' : 'needRoadStop') };
      if (tool.clover && spot && ring.homes) Object.assign(g, { status: 'warn', label: t('wouldDemolish', { n: ring.homes }) });
      if (ring && (tool.over || tool.clover ? spot && ring.step !== 'build' : state.roundabouts.has(ring.node))) return (ghostCache = { ...g, kind: 'box' });
    }
    if (tool.place || tool.stop || tool.light) g.cost = Economy.itemPrice(tool.id);
    // kész felüljárónál csak a rámpákat kell kifizetni
    if (tool.clover && state.overpasses.has(City.idx(g.x, g.y))) g.cost -= Economy.itemPrice('overpass');
    if (!Economy.creative && g.cost && g.status !== 'bad') {
      if (!Economy.afford(g.cost)) Object.assign(g, { status: 'bad', label: t('noMoneyShort') });
      g.label = `${g.label ? g.label + ' · ' : ''}${money(g.cost)}`;
    }
    return (ghostCache = { ...g, kind: 'box' });
  }
  function ghostPreview() {
    if (drag?.kind === 'ward') {
      const { a, b } = drag, d = Council.byId(brush), hex = d ? Council.COLORS[d.color] : '#64748b';
      return { kind: 'box', status: 'ok', rgb: [1, 3, 5].map(n => parseInt(hex.slice(n, n + 2), 16)).join(), label: d ? wardName(d) : t('districtErase'),
        x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x) + 1, h: Math.abs(a.y - b.y) + 1 };
    }
    if (pending) return ghostFor(pending.a, pending.b);
    if (hover && (tool.place || tool.stop || tool.light)) return ghostFor(hover, hover);
    return null;
  }
  function updateConfirm() {
    $('confirm').hidden = !pending;
    if (!pending) return;
    const g = ghostFor(pending.a, pending.b);
    $('hint').classList.add('off');
    $('confirmText').textContent = g.status === 'bad' ? g.label : t('confirmHint');
    $('confirmOk').disabled = g.status === 'bad';
    redraw();
  }
  function clearPending() {
    pending = null;
    updateConfirm();
    redraw();
  }
  function confirmPending() {
    if (!pending || ghostFor(pending.a, pending.b).status === 'bad') return;
    const { a, b } = pending, item = tool, level = density;
    clearPending();
    if (item.zone) {
      const zone = skip => {
        build(() => City.addZone(a, b, item.id, skip, level));
        Report.log('zone ' + item.id, `density ${level}, ${cellText(a)} → ${cellText(b)}, lots now ${state.lots.size}`);
      };
      // az azonos típusú zóna nem írja felül a meglévő épületet
      const hit = City.lotsOn(City.areaCells(a, b), item.id);
      if (hit.length) askOccupied(hit.length, true, answer =>
        zone(answer === 'free' ? new Set(hit.flatMap(l => Lots.cellsOf(l, City.W))) : undefined));
      else zone();
    } else clickTool(a);
  }
  $('confirmOk').addEventListener('click', confirmPending);
  $('confirmCancel').addEventListener('click', () => { Report.log('preview cancel', tool.id); clearPending(); });

  // Kattintással elhelyezhető elemek (taxiállomás, depó, állomás, megálló, járat pontja).
  function clickTool(c) {
    if (tool.line) {
      const ref = stopAt(c);
      if (ref === null) hint(t('pickStop'), 3000);
      else if (lineDraft[lineDraft.length - 1] !== ref) lineDraft.push(ref);
      renderLines(); redraw();
      return;
    }
    if (tool.place) { placeAt(tool, c, false); return; }
    City.begin();
    let ok;
    if (tool.round) ok = City.toggleRoundabout(c);
    else if (tool.over) ok = City.toggleOverpass(c);
    else if (tool.clover) ok = City.toggleInterchange(c);
    else if (tool.light) ok = City.toggleLight(c);
    else if (tool.stop) {
      const near = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: c.x + dx, y: c.y + dy })).filter(p => City.inside(p.x, p.y));
      ok = near.some(p => tool.id === 'tramStop' ? City.addTramStop(p) : City.addStop(p));
    }
    const result = City.commit();
    if (refused(result)) return;
    Report.log('place ' + tool.id, `${cellText(c)} ${ok ? 'ok' : 'refused'}`);
    if (ok) { changed(); updateHud(); }
    else hint(t(tool.round ? City.roundaboutSpot(c).reason : tool.over ? City.overpassSpot(c).reason : tool.clover ? City.interchangeSpot(c).reason : tool.light ? 'needJunction' : tool.id === 'tramStop' ? 'needTramStop' : 'needRoadStop'), 3500);
  }

  function placeAt(item, c, demolish) {
    let result;
    if (!build(() => { result = City.placeStructure(item.id, c, demolish, true); })) return;
    Report.log('place ' + item.id, `${cellText(c)} ${result === true ? 'ok' : result ? 'occupied' : 'refused'}`);
    // sikeres lerakás után vissza Mozgatás módba, hogy ne rakjon le véletlenül még egyet
    if (result === true) {
      if (tool === item) select(TOOLS.find(x => x.id === 'pan'));
      const at = City.structureAt(c.x, c.y);
      if (at !== null && !City.linked(at)) hint(t('placedNoRoad'), 7000);
      else if (item.id === 'townHall') hint(t('hallReady'), 6000);
      return;
    }
    if (result) askOccupied(result.occupied, false, () => placeAt(item, c, true));
    else if (City.planStructure(item.id, c, true).reason === 'tooSteep') hint(t('tooSteep'), 4500);
    else hint(t({ river: 'needRiver', bank: 'needBank', rail: 'needRail', tram: 'needTram', ...City.NATURAL, shore: state.terrain.includes(City.TERRAIN.WATER) ? 'needShore' : 'needSea' }[City.PLACEMENT[item.id]] || (item.id === 'townHall' && [...state.structures.values()].some(s => s.kind === 'townHall') ? 'haveHall' : 'needRoom')), 3500);
  }

  /* --- nézet --- */
  const toWorld = (px, py) => ({ x: view.x + (px - width / 2) / view.zoom, y: view.y + (py - height / 2) / view.zoom });
  const toCell = e => {
    const p = toWorld(e.clientX, e.clientY);
    return {
      x: Math.min(City.W - 1, Math.max(0, Math.floor(p.x / CELL))),
      y: Math.min(City.H - 1, Math.max(0, Math.floor(p.y / CELL))),
    };
  };
  // Nyílbillentyűk: lenyomva tartva egyenletesen görget, Shifttel gyorsabban.
  const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }, arrows = new Set();
  let panFast = false;
  function panByKeys(dt) {
    if (document.querySelector('dialog[open]')) { arrows.clear(); return; }
    let dx = 0, dy = 0;
    for (const k of arrows) { dx += ARROWS[k][0]; dy += ARROWS[k][1]; }
    if (!dx && !dy) return;
    const step = (panFast ? 1500 : 600) * dt / Math.hypot(dx, dy) / view.zoom;
    view.x += dx * step; view.y += dy * step;
    clampView();
    redraw();
  }
  function clampView() {
    view.x = Math.min(City.W * CELL, Math.max(0, view.x));
    view.y = Math.min(City.H * CELL, Math.max(0, view.y));
  }
  function zoomAt(px, py, factor) {
    if (followed) { px = width / 2; py = height / 2; }
    const before = toWorld(px, py);
    view.zoom = Math.min(4, Math.max(.2, view.zoom * factor));
    const after = toWorld(px, py);
    Report.log('zoom', view.zoom.toFixed(2), true);
    view.x += before.x - after.x;
    view.y += before.y - after.y;
    clampView();
    redraw();
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, limits()[0]);
    width = window.innerWidth; height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    redraw();
  }

  /* --- mutató-események --- */
  // felszín alatti nézetben csak az alagút bontható
  const eraseAt = (x, y) => Renderer.deep ? City.eraseTunnel(x, y) : City.erase(x, y);
  function cancelDrag() {
    if (drag && (drag.kind === 'erase' || drag.kind === 'sculpt')) { City.cancel(); changed(); }
    drag = null;
    redraw();
  }

  canvas.addEventListener('pointerdown', e => {
    e.preventDefault();
    closeMenu();
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {       // második ujj: rajzolás helyett csippentés
      cancelDrag();
      pinch = pinchInfo();
      return;
    }
    if (pointers.size > 2) return;
    // a járművet csak koppintásra követi; húzva Mozgatás módban görget, vonaleszközzel rajzol
    const hit = (tool.id === 'pan' || (tool.road && !rebuilding()) || tool.oneway || tool.id === 'tram' || tool.id === 'rail') && e.button === 0 && !spaceDown ? moverAt(e.clientX, e.clientY) : null;
    if (e.button === 1 || e.button === 2 || spaceDown || tool.id === 'pan') {
      Report.log('pan', '', true);
      drag = { kind: 'pan', id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, tap: e.button === 0 && !spaceDown, hit };
    } else if (e.button === 0) {
      const c = toCell(e);
      if (tool.id === 'erase') {
        City.begin();
        eraseAt(c.x, c.y);
        drag = { kind: 'erase', id: e.pointerId, a: c, b: c, start: c };
        changed();
      } else if (tool.sculpt) {
        City.begin();
        City.sculptStart(tool.id, c.x, c.y);
        City.sculpt(c.x, c.y);
        drag = { kind: 'sculpt', id: e.pointerId, a: c, b: c, start: c };
        redraw();
      } else if (tool.ward) {
        if (!Council.active) { hint(t('councilLocked'), 4500); return; }
        if (brush === null) { brush = Council.districts[0]?.id ?? Council.add()?.id ?? null; renderDistricts(); }
        drag = { kind: 'ward', id: e.pointerId, a: c, b: c };
        redraw();
      } else if (tool.line) {
        drag = { kind: 'click', id: e.pointerId, a: c, b: c };
      } else if (tool.place || tool.stop || tool.light) {
        pending = { a: c, b: c };
        drag = { kind: 'ghost', id: e.pointerId };
        updateConfirm();
      } else if (tool.zone) {
        // a már kijelölt területen belülről húzva arrébb tolható
        const p = pending, inside = p && c.x >= Math.min(p.a.x, p.b.x) && c.x <= Math.max(p.a.x, p.b.x) && c.y >= Math.min(p.a.y, p.b.y) && c.y <= Math.max(p.a.y, p.b.y);
        if (!inside) pending = { a: c, b: c };
        drag = { kind: inside ? 'move' : 'rect', id: e.pointerId, from: c, a: pending.a, b: pending.b };
        updateConfirm();
      } else {
        drag = { kind: 'line', id: e.pointerId, a: c, b: c, hit, trail: [] };
        redraw();
      }
    }
  });

  function pinchInfo() {
    const [a, b] = [...pointers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, dist: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
  }

  canvas.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse' && (tool.place || tool.stop || tool.light)) { hover = toCell(e); redraw(); }
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size >= 2) {
      const now = pinchInfo();
      view.x -= (now.x - pinch.x) / view.zoom;
      view.y -= (now.y - pinch.y) / view.zoom;
      zoomAt(now.x, now.y, now.dist / pinch.dist);
      pinch = now;
      return;
    }
    if (!drag || drag.id !== e.pointerId) return;
    if (drag.kind === 'pan') {
      if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 6) drag.tap = false;
      if (followed && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 2) stopFollow();
      view.x -= (e.clientX - drag.x) / view.zoom;
      view.y -= (e.clientY - drag.y) / view.zoom;
      drag.x = e.clientX; drag.y = e.clientY;
      clampView();
    } else {
      const c = toCell(e);
      if (drag.kind === 'erase') {
        for (const [x, y] of City.line(drag.b, c)) eraseAt(x, y);
        changed();
      }
      if (drag.kind === 'sculpt') for (const [x, y] of City.line(drag.b, c)) City.sculpt(x, y);
      if (drag.kind === 'ghost') pending = { a: c, b: c };
      else if (drag.kind === 'move') {
        const dx = c.x - drag.from.x, dy = c.y - drag.from.y;
        const shift = p => ({ x: Math.min(City.W - 1, Math.max(0, p.x + dx)), y: Math.min(City.H - 1, Math.max(0, p.y + dy)) });
        pending = { a: shift(drag.a), b: shift(drag.b) };
      } else if (drag.kind === 'rect') pending = { a: drag.a, b: c };
      if (pending && drag.kind !== 'erase') updateConfirm();
      drag.b = drag.kind === 'move' ? drag.b : c;
      if (drag.kind === 'line') drag.trail.push([(e.clientX - width / 2) / view.zoom / CELL + view.x / CELL, (e.clientY - height / 2) / view.zoom / CELL + view.y / CELL]);
      if (drag.kind === 'line' && !Economy.creative && (!tool.oneway || tool.lane)) {
        const cost = lineCost(linePoints(drag));
        hint(t(Economy.afford(cost) ? 'priceTag' : 'noMoney', { cost: money(cost), money: money(Economy.money) }), 2500);
      }
    }
    redraw();
  });

  function pointerEnd(e) {
    if (!pointers.delete(e.pointerId)) return;
    if (pointers.size < 2) pinch = null;
    if (!drag || drag.id !== e.pointerId) return;
    const d = drag;
    drag = null;
    if (e.type === 'pointercancel') { drag = d; cancelDrag(); return; }
    if (d.kind === 'pan' && d.tap && tool.id === 'pan') { if (d.hit && !d.hit.done) follow(d.hit); else inspect(toCell(e)); }
    if (d.kind === 'ghost' || d.kind === 'rect' || d.kind === 'move') { updateConfirm(); redraw(); }
    else if (d.kind === 'sculpt') {
      const before = state.heightRev, result = City.commit();
      changed(); updateHud();
      Report.log('sculpt ' + tool.id, `${cellText(d.start)} → ${cellText(d.b)}, ${result.cost} €`);
      if (!refused(result)) {
        if (result.cost) { Sound.play('build'); hint(t('sculpted', { cost: money(result.cost) }), 2500); }
        else if (before === state.heightRev) hint(t('sculptNone'), 3500);
      }
    }
    else if (d.kind === 'ward') paintWard(d.a, d.b);
    else if (d.kind === 'click') clickTool(d.b);
    else if (d.kind === 'line') {
      const item = tool, points = linePoints(d);
      if (rebuilding()) { applyRebuild(d, points); return; }
      if (points.length < 2 && d.hit && !d.hit.done && item.id !== 'levee') { follow(d.hit); return; }
      if (item.lane) { applyLane(d, points); return; }
      if (item.oneway) { applyOneway(d.a, d.b); return; }
      const draw = () => {
        const before = state.version, paid = build(() => City.addPath(points, item.id));
        Sim.sync();
        if (item.id === 'tram' && paid && state.version === before && points.length > 1) hint(t('tramNeedRoad'), 4000);
        else if (paid && (item.id === 'tram' || item.id === 'tunnel')) hint(item.id === 'tram' ? tramStatus() : metroStatus(), 5000);
        Report.log('draw ' + item.id, `${cellText(d.a)} → ${cellText(d.b)}`);
      };
      const hit = item.id === 'tram' || item.id === 'tunnel' ? [] : City.lotsOn(City.pathCells(points));
      if (hit.length) askOccupied(hit.length, false, draw);
      else draw();
    } else if (d.kind === 'erase') {
      City.commit();
      changed();
      Report.log('erase', `${cellText(d.start)} → ${cellText(d.b)}`);
    }
  }
  canvas.addEventListener('pointerleave', () => { hover = null; redraw(); });
  canvas.addEventListener('pointerup', pointerEnd);
  canvas.addEventListener('pointercancel', pointerEnd);
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.deltaMode ? .05 : .0015)));
  }, { passive: false });

  $('zoomIn').addEventListener('click', () => zoomAt(width / 2, height / 2, 1.3));
  $('zoomOut').addEventListener('click', () => zoomAt(width / 2, height / 2, 1 / 1.3));
  const history = fn => { cancelDrag(); Report.log(fn === City.undo ? 'undo' : 'redo'); fn(); changed(); renderLines(); };
  $('undo').addEventListener('click', () => history(City.undo));
  $('redo').addEventListener('click', () => history(City.redo));

  /* --- menü, mentés, betöltés --- */
  const menu = $('menu'), menuBtn = $('menuBtn');
  function closeMenu() { menu.hidden = true; menuBtn.setAttribute('aria-expanded', 'false'); }
  menuBtn.addEventListener('click', () => {
    menu.hidden = !menu.hidden;
    menuBtn.setAttribute('aria-expanded', String(!menu.hidden));
  });
  menu.addEventListener('click', e => {
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (!action) return;
    closeMenu();
    cancelDrag();
    Report.log('menu', action);
    if (action === 'new') openNewGame();
    if (action === 'save') save();
    if (action === 'load') $('fileInput').click();
    if (action === 'slots') openSlots();
    if (action === 'events') setEvents(!Emergency.enabled);
    if (action === 'monthly') { setMonthly(!monthly); Report.log('monthly summary', monthly ? 'on' : 'off'); }
    if (action === 'goals') openGoals();
    if (action === 'tutorial') Tutorial.start();
    if (action === 'sound' || action === 'music') { const k = action === 'sound' ? 'effects' : 'music'; Sound.unlock(); Sound[k] = !Sound[k]; renderSound(); }
    if (action === 'quality') {
      quality = QUALITIES[(QUALITIES.indexOf(quality) + 1) % 3];
      tier = slowTime = 0;
      try { localStorage.setItem(QUALITY_KEY, quality); } catch (e) { /* privát mód */ }
      Report.log('quality', quality);
      applyQuality();
    }
    if (action === 'people') openPeople();
    if (action === 'council') openCouncil();
    if (action === 'goods') openGoods();
    if (action === 'extreme') openExtreme();
    if (action === 'budget') openBudget();
    if (action === 'creative') askCreative();
    if (action === 'help') $('helpDialog').showModal();
    if (action === 'changelog') showChangelog();
  });

  /* --- véletlen események --- */
  const EVENTS_KEY = 'citysimulator-events';
  function setEvents(on) {
    Emergency.enabled = on;
    try { localStorage.setItem(EVENTS_KEY, on ? '1' : '0'); } catch (e) { /* privát mód */ }
    $('eventsState').textContent = t(on ? 'on' : 'off');
    redraw();
  }

  /* --- havi pénzügyi összesítő --- */
  const MONTHLY_KEY = 'citysimulator-monthly', MONTH_CARD_MS = 6500;
  let monthly = true, monthTimer = null;
  function setMonthly(on) {
    monthly = on;
    try { localStorage.setItem(MONTHLY_KEY, on ? '1' : '0'); } catch (e) { /* privát mód */ }
    setText('monthlyState', t(on ? 'on' : 'off'));
    if (!on) hideMonth();
  }
  function hideMonth() { clearTimeout(monthTimer); $('monthCard').hidden = true; }
  // A bal kártya és a jobb felső gombok közé kerül; ha ott nem fér el, a kártya alá.
  function placeMonth() {
    if ($('monthCard').hidden) return;
    const card = $('monthCard'), info = $('info').getBoundingClientRect(), menu = $('topButtons').getBoundingClientRect(), gap = 8;
    const left = info.right + gap, room = menu.left - gap - left, beside = room >= 230;
    card.style.maxWidth = `${beside ? room : width - info.left - gap}px`;
    card.style.left = '0px';
    // a jobb szélső gombokat sem takarhatja el
    const side = $('side').getBoundingClientRect();
    if (!beside && side.top < info.bottom + gap + card.offsetHeight + gap) card.style.maxWidth = `${side.left - info.left - gap}px`;
    const w = card.offsetWidth;
    const x = beside ? Math.max(left, Math.min(left + room - w, (width - w) / 2)) : info.left;
    let y = beside ? info.top : info.bottom + gap;
    // a felül megjelenő követés- és oktatósáv alá húzódik
    for (const id of ['follow', 'tutorial']) {
      const r = $(id).getBoundingClientRect();
      if (r.width && r.top < y + card.offsetHeight && r.bottom > y && r.left < x + w && r.right > x) y = r.bottom + gap;
    }
    card.style.left = `${x}px`;
    card.style.top = `${y}px`;
  }
  Economy.onMonth = r => {
    if (!monthly) return;
    const card = $('monthCard'), net = Math.round(r.income) - Math.round(r.expense), name = I18N.list('months')[r.month % 12];
    const signed = v => `${v >= 0 ? '+' : '−'}${money(Math.abs(v))}`, part = (text, cls = '') => el('span', cls, { textContent: text });
    card.textContent = '';
    card.append(el('b', '', { textContent: `📅 ${name[0].toUpperCase()}${name.slice(1)}` }), part(`📈 ${signed(Math.round(r.income))}`), part(`📉 ${signed(-Math.round(r.expense))}`));
    if (!r.creative && Math.round(r.build)) card.append(part(`🏗️ ${signed(-Math.round(r.build))}`));
    card.append(part(`💰 ${signed(net)}`, net < 0 ? 'loss' : 'gain'));
    if (r.creative) card.append(part(t('creative'), 'tag'));
    card.hidden = false;
    placeMonth();
    clearTimeout(monthTimer);
    monthTimer = setTimeout(hideMonth, MONTH_CARD_MS);
  };
  $('monthCard').addEventListener('click', () => { hideMonth(); openBudget(); });
  window.addEventListener('resize', placeMonth);
  const monthWatch = new ResizeObserver(placeMonth);
  for (const id of ['info', 'follow', 'tutorial']) monthWatch.observe($(id));

  Seasons.onSeason = season => { hint(t(season + 'Hint'), 6000); Report.log('season', season); };

  /* --- gazdaság --- */
  function updateEconomy() {
    const creative = Economy.creative, r = Economy.report;
    setText('statMoney', creative ? '💰 ∞' : `💰 ${money(Economy.money)}`);
    $('statMoney').classList.toggle('bad', !creative && (Economy.money < 0 || (r.net < 0 && Economy.money < -12 * r.net)));
    setText('statHappy', `${r.happiness >= 60 ? '😊' : r.happiness >= 35 ? '😐' : '😠'} ${r.happiness}%`);
    for (const type of ['res', 'com', 'ind']) {
      const bar = $('bar-' + type), v = r.demand[type];
      bar.style.height = `${Math.round(Math.abs(v) / 100 * 9) + 1}px`;
      bar.classList.toggle('neg', v <= 0);
    }
    $('statMoney').title = $('statDemand').title = t('budget');
    const rank = Goals.summary().rank;
    setText('statRank', `🏆 ${t(rank)}`);
    $('creativeState').textContent = t(creative ? 'creativeOn' : 'off');
    $('creativeButton').disabled = creative;
    if ($('budgetDialog').open) renderBudget();
    if ($('goodsDialog').open) renderGoods();
    if ($('councilDialog').open) refreshCouncil();
    if ($('districtDialog').open) refreshDistrict();
    if (tool.ward) refreshDistricts();
  }
  function renderBudget() {
    const creative = Economy.creative, r = Economy.report;
    const signed = v => `${v >= 0 ? '+' : '−'}${money(Math.abs(v))}`;
    setText('budMoney', creative ? '∞' : money(Economy.money));
    setText('budNet', creative ? '—' : signed(r.net));
    for (const k of ['companies', 'sights', 'rail', 'fares', 'parking', 'ports', 'goods', 'post']) setText('inc-' + k, '+' + money(r.income[k]));
    for (const k of ['res', 'com', 'ind']) { setText('inc-' + k, '+' + money(r.income[k])); setText('taxv-' + k, Economy.tax[k] + '%'); setText('dem-' + k, (r.demand[k] > 0 ? '+' : '') + r.demand[k]); }
    for (const k of ['roads', 'buildings', 'city', 'buses', 'council', 'interest', 'imports']) setText('exp-' + k, '−' + money(r.expense[k]));
    setText('budWork', t('workLine', { w: r.workforce, j: r.jobs, h: r.happiness }));
    setText('budLoan', money(Economy.loan));
    $('loanTake').disabled = creative || Economy.loan + Economy.LOAN_STEP > Economy.LOAN_MAX;
    $('loanPay').disabled = creative || !Economy.loan || Economy.money < Math.min(Economy.loan, Economy.LOAN_STEP);
    $('budCreative').hidden = !creative;
  }
  function openBudget() {
    Economy.refresh();
    for (const k of ['res', 'com', 'ind']) $('tax-' + k).value = Economy.tax[k];
    renderBudget();
    $('budgetDialog').showModal();
    Report.log('open budget');
  }
  for (const id of ['statMoney', 'statDemand', 'statHappy']) $(id).addEventListener('click', openBudget);
  for (const k of ['res', 'com', 'ind']) $('tax-' + k).addEventListener('input', e => {
    Economy.setTax(k, +e.target.value);
    updateEconomy();
    changed();
  });
  for (const [id, action] of [['loanTake', 'borrow'], ['loanPay', 'repay']]) $(id).addEventListener('click', () => {
    Economy[action]();
    Report.log(action, `loan ${Economy.loan}`);
    updateEconomy();
    changed();
  });
  // Kreatív mód: visszavonhatatlan, ezért megerősítést kér és mentést ajánl.
  function askCreative() {
    if (Economy.creative) return;
    $('creativeSaved').textContent = '';
    $('creativeDialog').returnValue = '';
    $('creativeDialog').showModal();
  }
  $('creativeSave').addEventListener('click', () => { save(); if (!window.AndroidApp) $('creativeSaved').textContent = t('savedShort'); });
  $('creativeDialog').addEventListener('close', () => {
    if ($('creativeDialog').returnValue !== 'ok') return;
    Economy.enableCreative();
    Report.log('creative mode enabled');
    updateEconomy();
    changed();
    hint(t('creativeStarted'), 5000);
  });
  /* --- extrém mód --- */
  const DISASTER_ICON = { flood: '🌊', storm: '🌪️', blackout: '🔌' };
  const stars = n => '★'.repeat(n) + '☆'.repeat(3 - n);
  function updateDisaster() {
    const a = Disasters.active, bar = $('disasterBar');
    bar.hidden = !a;
    setText('extremeState', t(Disasters.on ? 'on' : 'off'));
    if (a) {
      const text = `${DISASTER_ICON[a.type]} ${t(a.type)} ${'❗'.repeat(a.level)} · ${t('phase_' + a.phase, { n: Disasters.left() })}`;
      if (bar.textContent !== text) bar.textContent = text;
      bar.dataset.phase = a.phase;
    }
    if ($('extremeDialog').open) renderExtreme();
  }
  let extremeText = '';
  function renderExtreme() {
    const a = Disasters.active, on = Disasters.on;
    $('extremeOn').checked = on;
    $('extremeNow').disabled = !on || !!a || !Disasters.ready();
    setText('extremeNext', a ? `${DISASTER_ICON[a.type]} ${t(a.type)} · ${t('phase_' + a.phase, { n: Disasters.left() })}${on ? '' : ` · ${t('extremeEnding')}`}` : !on ? t('extremeOff')
      : !Disasters.ready() ? t('extremeWait', { n: Disasters.MIN_POPULATION }) : t('extremeCalm', { n: Disasters.count }));
    const missions = Disasters.missions(), log = Disasters.log, key = JSON.stringify([missions, log, I18N.lang]);
    if (key === extremeText && $('missionList').children.length) return;
    extremeText = key;
    $('missionList').replaceChildren(...missions.map(m => {
      const li = el('li', m.done ? 'done' : '');
      li.append(el('span', '', { textContent: `${m.done ? '✅' : '⬜'} ${t(m.id)}` }), el('small', '', { textContent: money(m.reward) }));
      return li;
    }));
    $('disasterLogTitle').hidden = !log.length;
    $('disasterLog').replaceChildren(...log.map(e => {
      const li = el('li');
      li.append(el('span', '', { textContent: `${DISASTER_ICON[e.type]} ${t(e.type)} ${e.level}/3 · ${t('disasterLoss', { n: e.lost, cost: money(e.cost) })}` }), el('small', '', { textContent: stars(e.stars) }));
      li.lastChild.setAttribute('aria-label', `${e.stars}/3`);
      return li;
    }));
  }
  function openExtreme() {
    renderExtreme();
    $('extremeDialog').showModal();
    Report.log('open extreme mode');
  }
  function setExtreme(on) {
    Disasters.setOn(on);
    Report.log('extreme mode', on ? 'on' : 'off');
    updateDisaster();
    changed();
  }
  $('extremeOn').addEventListener('change', e => setExtreme(e.target.checked));
  $('extremeNow').addEventListener('click', () => { Disasters.start(); $('extremeDialog').close(); });
  $('disasterBar').addEventListener('click', openExtreme);
  Disasters.onChange = (event, d) => {
    Report.log('disaster ' + event, d.id || `${d.type} level ${d.level}${event === 'done' ? `, stars ${d.stars}, lost ${d.lost}` : ''}`);
    if (event === 'mission') { Sound.play('goal'); hint(`🎖️ ${t('missionDone')}: ${t(d.id)}${d.reward ? ` · +${money(d.reward)}` : ''}`, 7000); }
    else if (event === 'done') { Sound.play(d.stars > 1 ? 'goal' : 'error'); hint(`${DISASTER_ICON[d.type]} ${t('disasterOver', { s: stars(d.stars), n: d.lost })}${d.reward ? ` · +${money(d.reward)}` : ''}`, 9000); }
    else { Sound.play('alarm'); hint(`${DISASTER_ICON[d.type]} ${t(d.type + (event === 'warn' ? 'Warn' : 'Hit'))}`, 8000); }
    updateHud();
    changed();
  };

  /* --- összecsukható kártya és eszköztár --- */
  const COMPACT_KEY = 'citysimulator-compact';
  const compact = { info: false, dock: false };
  try { Object.assign(compact, JSON.parse(localStorage.getItem(COMPACT_KEY))); } catch (e) { /* privát mód */ }
  function applyCompact() {
    document.body.classList.toggle('miniinfo', !!compact.info);
    document.body.classList.toggle('minidock', !!compact.dock);
    for (const [id, on] of [['infoToggle', compact.info], ['dockToggle', compact.dock]]) {
      $(id).setAttribute('aria-expanded', String(!on));
      $(id).title = t(on ? 'expand' : 'collapse');
      $(id).setAttribute('aria-label', $(id).title);
    }
    renderDockTool();
  }
  function setCompact(part, on) {
    compact[part] = on;
    try { localStorage.setItem(COMPACT_KEY, JSON.stringify(compact)); } catch (e) { /* privát mód */ }
    placeMonth();
    Report.log('compact ' + part, on ? 'on' : 'off');
    applyCompact();
  }
  // Összecsukva az aktuális eszköz látszik; rákoppintva kinyílik az eszköztár.
  function renderDockTool() {
    const source = toolbar.querySelector(`[data-tool="${tool.id}"] .art`), box = $('dockTool');
    if (!source) return;
    const art = source.cloneNode(true), from = source.querySelector('canvas');
    if (from) art.querySelector('canvas').getContext('2d').drawImage(from, 0, 0);
    box.replaceChildren(art, el('span', '', { textContent: t(tool.id) }));
  }
  $('infoToggle').addEventListener('click', () => setCompact('info', !compact.info));
  $('dockToggle').addEventListener('click', () => setCompact('dock', !compact.dock));
  $('dockTool').addEventListener('click', () => setCompact('dock', false));

  Economy.onBroke = () => hint(t('broke'), 6000);

  /* --- térképrétegek --- */
  const LAYERS = [['', '🗺️'], ['happiness', '😊'], ['level', '🏙️'], ['value', '💎'], ['pollution', '🏭'], ['traffic', '🚦'], ['district', '📍'], ['density', '🏘️'], ['height', '⛰️'], ['flood', '🌊'], ['resources', '⛏️'],
    ['power', '⚡'], ['water', '💧'], ['trash', '🗑️'], ['post', '📮'], ['police', '🚓'], ['fire', '🚒'], ['health', '🏥'], ['education', '🎓'], ['age', '🎂'], ['green', '🌳'], ['leisure', '🎡'], ['metro', '🚇']];
  const layersButton = el('button');
  layersButton.id = 'layersBtn';
  layersButton.textContent = '🗺️';
  const layersStack = el('div', 'card stack');
  layersStack.appendChild(layersButton);
  $('undo').parentElement.before(layersStack);
  function renderLayers() {
    $('layers').textContent = '';
    for (const [id, icon] of LAYERS) {
      const b = el('button');
      b.type = 'button';
      b.dataset.layer = id;
      b.textContent = `${icon} ${t('layer_' + (id || 'none'))}`;
      b.setAttribute('aria-pressed', String((Renderer.layer || '') === id));
      b.addEventListener('click', () => {
        Renderer.layer = id || null;
        layersButton.setAttribute('aria-pressed', String(!!id));
        $('layers').hidden = true;
        if (id) hint(`${icon} ${t('layerHint_' + id)}`, 4000);
        renderTraffic();
        Report.log('layer', id || 'none');
        redraw();
      });
      $('layers').appendChild(b);
    }
  }
  layersButton.addEventListener('click', () => {
    renderLayers();
    $('layers').hidden = !$('layers').hidden;
    $('inspector').hidden = true;
    inspected = null;
  });

  /* --- forgalmi kártya: jelmagyarázat, folyamatosság, leglassabb utcák --- */
  function renderTraffic() {
    const card = $('trafficCard');
    card.hidden = Renderer.layer !== 'traffic' || inspected !== null;
    if (card.hidden) return;
    const flow = Sim.fluency(), park = Sim.parkingUsage(), list = Sim.jammed(3);
    setText('trafficFlow', flow.n ? t('trafficFlow', { n: flow.share, m: flow.n }) : t('trafficEmpty'));
    setText('trafficParking', t('trafficParking', { n: park.used, m: park.total }));
    setText('trafficWorst', t(list.length ? 'trafficWorst' : 'trafficCalm'));
    const sign = list.map(j => `${j.name}|${j.pace}|${j.key}`).join() + I18N.lang;
    if ($('trafficList').dataset.sign === sign) return;
    $('trafficList').dataset.sign = sign;
    $('trafficList').replaceChildren(...list.map(j => {
      const li = el('li'), b = el('button', '', { type: 'button' }), dot = el('i', 'pace p' + j.pace);
      b.append(dot, el('span', '', { textContent: j.name }), el('small', '', { textContent: t('pace' + j.pace) }));
      b.addEventListener('click', () => {
        const p = Curves.point(j.key, .5);
        Object.assign(view, { x: p.x, y: p.y, zoom: Math.max(view.zoom, 1.4) });
        followed = null;
        Report.log('jump to jam');
        redraw();
      });
      li.appendChild(b);
      return li;
    }));
  }
  $('trafficClose').addEventListener('click', () => {
    Renderer.layer = null;
    layersButton.setAttribute('aria-pressed', 'false');
    renderTraffic();
    redraw();
  });
  setInterval(renderTraffic, 1000);

  /* --- épület adatlap --- */
  let inspected = null;
  function buildingAt(c) {
    const inside = l => c.x >= l.x && c.x < l.x + l.w && c.y >= l.y && c.y < l.y + l.h;
    for (const [key, b] of Sim.buildings) if (inside(b.lot)) return key;
    return null;
  }
  function inspect(c) {
    inspected = buildingAt(c);
    if (inspected !== null) { $('layers').hidden = true; Report.log('inspect', cellText(c)); }
    renderInspector();
  }
  // Termelő üzem adatlapja: készletek, hatékonyság, akadály.
  function renderPlant(p, company, list) {
    for (const g of p.goods) {
      const li = el('li'), label = el('span', '', { textContent: `${g.icon} ${t('good_' + g.good)}${p.cap ? '' : ` (${t(g.out ? 'gdOut' : 'gdIn')})`}` }), num = el('b', '', { textContent: p.cap ? g.n : `${g.n}/${g.cap}` });
      li.append(label, num);
      list.appendChild(li);
    }
    const parts = [`💼 ${company.jobs}`];
    if (p.cap) parts.push(`📦 ${p.total}/${p.cap}`); else parts.push(`⚙️ ${t('gdSpeed', { n: p.speed })}`);
    if (p.land !== null) parts.push(`⛰️ ${t('gdLand', { n: p.land })}`);
    if (p.trouble) parts.push(`⚠️ ${t(p.trouble)}`);
    setText('insNext', parts.join(' · '));
  }
  /* --- termelés: áruk készlete és forgalma --- */
  function renderGoods() {
    const body = $('goodsRows'), n = v => Math.round(v).toLocaleString(t('locale'));
    body.textContent = '';
    for (const g of Goods.table()) {
      const row = el('tr');
      row.append(el('td', '', { textContent: `${g.icon} ${t('good_' + g.good)}` }), ...[n(g.stock), n(g.last.made), n(g.last.used), n(g.last.bought), n(g.last.sold), money(g.price)].map(textContent => el('td', '', { textContent })));
      body.appendChild(row);
    }
    setText('goodsMoney', Goods.count ? t('goodsMoney', { a: money(Goods.income()), b: money(Goods.imports()) }) : t('goodsNone'));
    setText('goodsLink', t(Goods.cargoLink() ? 'goodsLinked' : 'goodsLink'));
    $('goodsAuto').checked = Goods.auto;
  }
  function openGoods() {
    renderGoods();
    $('goodsDialog').showModal();
    Report.log('open goods');
  }
  $('goodsAuto').addEventListener('change', e => { Goods.auto = e.target.checked; Report.log('auto import', String(Goods.auto)); changed(); });
  function renderInspector() {
    const b = inspected === null ? null : Sim.buildings.get(inspected);
    $('inspector').hidden = !b;
    if (!b) inspected = null;
    renderTraffic();
    if (!b) return;
    const factors = $('insFactors');
    factors.textContent = '';
    $('insCouncil').hidden = b.type !== 'townHall';
    if (b.structure) {
      setText('insTitle', t(b.type));
      if (b.lot.name) setText('insTitle', `${b.lot.name} · ${t(b.type)}`);
      const company = City.COMPANIES[b.type], sight = City.SIGHTS[b.type];
      setText('insMain', `${t('upkeep')}: ${money(Economy.upkeep(b.type))} / ${t('perMonth')}`);
      const plant = Goods.info(inspected);
      if (plant) renderPlant(plant, company, factors);
      else setText('insNext', Leisure.KINDS[b.type] ? leisureStatus(inspected, b, company, sight) : company ? t('companyInfo', { jobs: company.jobs, income: money(company.income) })
        : Education.LEVELS[b.type] ? t('schoolInfo', { n: Education.seats(inspected).used, m: Education.seats(inspected).total })
        : People.CARE[b.type] ? t(b.type === 'creche' ? 'crecheInfo' : 'elderInfo', { n: People.seats(inspected).used, m: People.seats(inspected).total }) : b.type === 'socialCentre' ? t('socialInfo') : b.type === 'townHall' ? t('hallInfo')
        : b.type === 'ferry' ? ferryStatus(inspected)
        : Post.KINDS[b.type] ? postStatus(inspected)
        : Ports.KINDS.has(b.type) ? portStatus(inspected, b.type)
        : b.type === 'library' ? t('libraryInfo') : b.type === 'metro' ? metroStatus() : b.type === 'tramDepot' ? tramStatus()
        : sight ? t('sightInfo', { draw: Math.round(sight.draw * 100), ticket: money(sight.ticket) }) : '');
      if (!City.linked(inspected)) setText('insNext', t('noRoadInfo'));
      $('insRename').hidden = !company && !sight;
      return;
    }
    $('insRename').hidden = true;
    const level = Develop.levelOf(inspected);
    const cap = City.levelCap(inspected), dense = City.densityOf(inspected);
    setText('insTitle', `${t(b.type + level)} · ${t('level')} ${level}/${cap}${dense !== 2 ? ' · ' + t(dense === 1 ? 'suburb' : 'dense') : ''}`);
    if (!b.done) { setText('insMain', t('underConstruction')); setText('insNext', Economy.allows(b.type, inspected) ? '' : t('needDemand')); return; }
    const who = b.type === 'res' ? (b.occupied ? `👥 ${City.residentsOf(inspected)} · 🎓 ${Math.round(Education.of(inspected))}%` : t('empty')) : `💼 ${City.jobsOf(b)}`;
    if (b.type === 'res' && b.occupied) {
      const h = People.of(inspected), li = el('li', 'ages'), count = [['👶', a => a < 3], ['🧒', a => a >= 3 && a < 18], ['🧑', a => a >= 18 && a < 65], ['👵', a => a >= 65]]
        .map(([icon, test]) => [icon, h.ages.filter(test).length]).filter(([, n]) => n).map(([icon, n]) => `${icon} ${n}`).join('  ');
      li.append(el('span', '', { textContent: count }), el('small', '', { textContent: t('agesLine', { list: [...h.ages].sort((a, b) => b - a).slice(0, 12).join(', ') + (h.ages.length > 12 ? '…' : '') }) }));
      factors.appendChild(li);
    }
    const mail = b.mail >= 1 ? ` · 📦 ${Math.floor(b.mail)}` : '';
    setText('insMain', `${who}${mail} · 😊 ${Develop.happiness(inspected, b)}% · 💎 ${Develop.value(Develop.centre(b.lot), b.type)}${(d => d ? ` · 📍 ${wardName(d)}` : '')(Council.districtOf(inspected))}`);
    for (const [name, v] of Develop.factors(inspected, b)) {
      const li = el('li'), label = el('span'), num = el('b');
      label.textContent = t(name);
      num.textContent = (v > 0 ? '+' : '') + v;
      li.className = v > 0 ? 'plus' : 'minus';
      li.append(label, num);
      factors.appendChild(li);
    }
    const missing = Develop.missing(inspected, b);
    setText('insNext', level >= cap ? t(cap < 3 ? 'suburbMax' : 'maxLevel') : b.upgrade ? t('upgrading') : missing.length ? `${t('toNext')} ${missing.map(m => t(m)).join(', ')}` : t('readyNext'));
  }
  $('insRename').addEventListener('click', () => {
    const s = inspected === null ? null : City.state.structures.get(inspected);
    if (!s) return;
    const name = window.prompt(t('renamePrompt'), s.name || '');
    if (name === null) return;
    s.name = name.trim().slice(0, 24) || undefined;
    Report.log('rename building', s.kind);   // a nevet nem naplózzuk
    changed();
    autosave();
    renderInspector();
  });
  $('inspectorClose').addEventListener('click', () => { inspected = null; renderInspector(); });
  setInterval(() => { if (inspected !== null) renderInspector(); }, 1000);

  /* --- városvezetés: rendeletek, jegyárak, kerületek --- */
  let brush = null;           // a kerület-ecset: kerület azonosítója, 0: radír, null: még nincs
  let editing = null;         // a beállítóablakban nyitott kerület
  const wardName = d => d.name || t('districtN', { n: d.id });
  const wardStats = id => Economy.report.wards.get(id) || { population: 0, lots: 0, jobs: 0, homes: 0, happy: 0 };
  const wardLine = d => { const s = wardStats(d.id); return `👥 ${s.population.toLocaleString(t('locale'))} · 💼 ${s.jobs.toLocaleString(t('locale'))}${s.homes ? ` · 😊 ${Math.round(s.happy / s.homes)}%` : ''}`; };
  function paintWard(a, b) {
    if (brush === null || !Council.active) return;
    let hit = false;
    build(() => { hit = Council.paint(a, b, brush); });
    if (!hit) return;
    Report.log('district paint', `${cellText(a)} → ${cellText(b)} ${brush ? '#' + brush : 'erase'}`);
    Economy.refresh();
    renderDistricts();
  }
  // A kerület-eszköz oldalsó listája.
  function renderDistricts() {
    const open = !!tool.ward, list = $('wardList');
    $('wardPanel').hidden = !open;
    if (!open) return;
    if (brush && !Council.byId(brush)) brush = null;
    brush ??= Council.districts[0]?.id ?? null;
    setText('wardNote', t(!Council.active ? 'councilLocked' : Council.districts.length ? 'wardPick' : 'wardFirst'));
    $('wardAdd').disabled = !Council.active || Council.districts.length >= Council.MAX_DISTRICTS;
    $('wardErase').hidden = !Council.districts.length;
    $('wardErase').disabled = !Council.active;
    $('wardErase').setAttribute('aria-pressed', String(brush === 0));
    list.replaceChildren(...Council.districts.map(d => {
      const row = el('li', 'lineRow'), dot = el('i', 'dot'), pickButton = el('button', 'wardPick'), edit = el('button', 'mini', { textContent: '⚙️', title: t('districtEdit') });
      dot.style.background = Council.COLORS[d.color];
      pickButton.dataset.ward = d.id;
      pickButton.setAttribute('aria-pressed', String(brush === d.id));
      pickButton.append(el('b', '', { textContent: wardName(d) }), el('small', '', { textContent: wardLine(d) }));
      pickButton.addEventListener('click', () => { brush = d.id; renderDistricts(); });
      edit.setAttribute('aria-label', `${t('districtEdit')}: ${wardName(d)}`);
      edit.addEventListener('click', () => openDistrict(d.id));
      row.append(dot, pickButton, edit);
      return row;
    }));
  }
  function refreshDistricts() {
    const shown = [...$('wardList').querySelectorAll('[data-ward]')];
    if (shown.length !== Council.districts.length || shown.some((b, n) => +b.dataset.ward !== Council.districts[n].id) || $('wardAdd').disabled === (Council.active && Council.districts.length < Council.MAX_DISTRICTS)) { renderDistricts(); return; }
    shown.forEach((b, n) => { const text = wardLine(Council.districts[n]); if (b.lastChild.textContent !== text) b.lastChild.textContent = text; });
  }
  $('wardAdd').addEventListener('click', () => {
    const d = Council.add();
    if (!d) return;
    brush = d.id;
    Report.log('district add', `#${d.id}`);
    changed();
    renderDistricts();
    hint(t('districtHint'), 3500);
  });
  $('wardErase').addEventListener('click', () => { brush = brush === 0 ? null : 0; renderDistricts(); });
  $('wardClose').addEventListener('click', () => select(TOOLS[0]));

  // Egy rendelet jelölőnégyzete; id: kerület, 0: az egész város.
  const rulePrice = (rule, s) => { const p = Council.priceOf(rule, s); return p ? `${money(p)} / ${t('perMonth')}` : t('free'); };
  function ruleRow(rule, id) {
    const label = el('label', 'rule'), box = el('input'), text = el('span');
    box.type = 'checkbox';
    box.dataset.rule = rule;
    text.append(el('b', '', { textContent: `${RULE_ICON[rule]} ${t('rule_' + rule)}` }), el('small', '', { textContent: t('ruleInfo_' + rule) }));
    label.append(box, text, el('em'));
    box.addEventListener('change', () => {
      Council.setRule(rule, box.checked, id);
      Report.log('ordinance', `${rule} ${box.checked ? 'on' : 'off'}${id ? ' district #' + id : ''}`);
      updateEconomy();
      changed();
    });
    return label;
  }
  const RULE_ICON = { saver: '💡', recycle: '♻️', checkup: '🩺', watch: '🔦', fireCheck: '🧯', family: '👶', quiet: '🌙', clean: '🍃', business: '📈' };
  const FARE_ICON = { bus: '🚌', tram: '🚋', metro: '🚇', train: '🚆', ferry: '🛥️', sights: '🎟️', post: '📮' };
  const slider = (title, max, step, apply) => {
    const label = el('label', 'taxrow'), input = el('input');
    Object.assign(input, { type: 'range', min: 0, max, step });
    label.append(el('span', '', { textContent: title }), input, el('b'), el('small'));
    input.addEventListener('input', () => { apply(+input.value); updateEconomy(); changed(); });
    return label;
  };
  const price = v => v ? `${v.toLocaleString(t('locale'), { maximumFractionDigits: 1 })} €` : t('free');

  function openCouncil() {
    Economy.refresh();
    $('ruleList').replaceChildren(...Council.RULE_KEYS.map(rule => ruleRow(rule, 0)));
    $('fareList').replaceChildren(...Council.FARE_KEYS.map(mode => {
      const row = slider(`${FARE_ICON[mode]} ${t('fare_' + mode)}`, Council.FARES[mode] * Council.FARE_MAX, .5, v => Council.setFare(mode, v));
      row.dataset.fare = mode;
      row.querySelector('input').addEventListener('change', () => Report.log('fare', `${mode} ${Council.fares[mode]}`));
      return row;
    }));
    const fee = slider(`🅿️ ${t('parkingFee')}`, Council.PARK_MAX, .5, v => Council.setParking(v));
    fee.dataset.fare = 'parking';
    fee.querySelector('input').addEventListener('change', () => Report.log('parking fee', String(Council.parking)));
    $('fareList').appendChild(fee);
    renderWards();
    refreshCouncil();
    $('councilDialog').showModal();
    Report.log('open council');
  }
  function renderWards() {
    $('councilWards').replaceChildren(...Council.districts.map(d => {
      const row = el('li', 'lineRow'), dot = el('i', 'dot'), text = el('span', 'name'), edit = el('button', 'mini', { type: 'button', textContent: '⚙️', title: t('districtEdit') });
      dot.style.background = Council.COLORS[d.color];
      text.append(el('b', '', { textContent: wardName(d) }), el('small', '', { textContent: wardLine(d) }));
      edit.setAttribute('aria-label', `${t('districtEdit')}: ${wardName(d)}`);
      edit.addEventListener('click', () => openDistrict(d.id));
      row.append(dot, text, edit);
      return row;
    }));
  }
  function refreshCouncil() {
    const r = Economy.report, active = Council.active;
    $('councilLock').hidden = active;
    $('councilBuild').hidden = active;
    setText('councilCost', t('councilCost', { c: money(r.expense.council), n: money(r.net) }));
    $('councilCost').hidden = !active;
    for (const label of $('ruleList').children) {
      const box = label.querySelector('input'), rule = box.dataset.rule;
      box.checked = Council.rules.includes(rule);
      box.disabled = !active;
      const text = rulePrice(rule, r.total);
      if (label.lastChild.textContent !== text) label.lastChild.textContent = text;
    }
    for (const row of $('fareList').children) {
      const mode = row.dataset.fare, input = row.querySelector('input'), fee = mode === 'parking', v = fee ? City.state.council.parking : Council.fares[mode];
      input.disabled = !active;
      if (+input.value !== v) input.value = v;
      row.children[2].textContent = price(v);
      row.children[3].textContent = !active ? '' : fee ? t('driversPart', { n: Math.round(100 - Council.parkShift * 100) }) : t(mode === 'post' ? 'mailPart' : mode === 'sights' ? 'guestsPart' : 'ridersPart', { n: Math.round(Council.appeal(mode) * 100) });
    }
    setText('councilWardNote', Council.districts.length ? '' : t('noDistricts'));
    $('councilDraw').disabled = !active;
  }
  const startTool = id => { $('councilDialog').close(); select(TOOLS.find(x => x.id === id)); };
  $('councilDraw').addEventListener('click', () => startTool('district'));
  $('councilBuild').addEventListener('click', () => startTool('townHall'));
  $('insCouncil').addEventListener('click', openCouncil);

  function openDistrict(id) {
    const d = Council.byId(id);
    if (!d) return;
    editing = id;
    Economy.refresh();
    $('districtName').value = d.name;
    $('districtName').placeholder = t('districtN', { n: id });
    $('districtDot').style.background = Council.COLORS[d.color];
    disarm();
    $('districtTaxes').replaceChildren(...['res', 'com', 'ind'].map(type => {
      const row = slider(t(type), 20, 1, v => Council.setTax(id, type, v));
      row.dataset.tax = type;
      return row;
    }));
    $('districtRules').replaceChildren(...Council.RULE_KEYS.filter(rule => !Council.RULES[rule].city).map(rule => ruleRow(rule, id)));
    refreshDistrict();
    $('districtDialog').showModal();
    Report.log('open district', `#${id}`);
  }
  function refreshDistrict() {
    const d = Council.byId(editing);
    if (!d) return;
    const active = Council.active, s = wardStats(d.id);
    setText('districtStats', `${wardLine(d)} · ${t('squares', { n: Council.size(d.id).toLocaleString(t('locale')) })}`);
    $('districtOwnTax').checked = !!d.tax;
    $('districtOwnTax').disabled = !active;
    for (const row of $('districtTaxes').children) {
      const type = row.dataset.tax, input = row.querySelector('input'), v = d.tax ? d.tax[type] : Economy.tax[type];
      input.disabled = !d.tax || !active;
      if (+input.value !== v) input.value = v;
      row.children[2].textContent = v + '%';
      row.children[3].textContent = d.tax ? t('cityRate', { n: Economy.tax[type] }) : '';
    }
    for (const label of $('districtRules').children) {
      const box = label.querySelector('input'), rule = box.dataset.rule, whole = Council.rules.includes(rule);
      box.checked = whole || d.rules.includes(rule);
      box.disabled = whole || !active;
      label.lastChild.textContent = whole ? t('wholeCity') : rulePrice(rule, s);
    }
  }
  $('districtOwnTax').addEventListener('change', e => {
    Council.setTax(editing, null, e.target.checked);
    Report.log('district tax', `#${editing} ${e.target.checked ? 'own' : 'city'}`);
    updateEconomy();
    changed();
  });
  $('districtName').addEventListener('change', e => { Council.rename(editing, e.target.value); changed(); });
  $('districtName').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
  // A törlés két koppintás, és visszavonható.
  let armed = false;
  function disarm() { armed = false; $('districtDelete').textContent = `🗑️ ${t('districtDelete')}`; $('districtDelete').classList.remove('armed'); }
  $('districtDelete').addEventListener('click', () => {
    if (!armed) { armed = true; $('districtDelete').textContent = t('districtSure'); $('districtDelete').classList.add('armed'); return; }
    const id = editing;
    build(() => Council.drop(id));
    Report.log('district delete', `#${id}`);
    $('districtDialog').close();
  });
  $('districtDialog').addEventListener('close', () => {
    if (Council.byId(editing)) Council.rename(editing, $('districtName').value);
    editing = null;
    changed();
    renderDistricts();
    if ($('councilDialog').open) renderWards();
  });

  /* --- lakosság: korfa, népmozgalom, elköltözési okok --- */
  const svgEl = (tag, attrs) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
  const monthName = m => new Date(Date.UTC(2026, m, 1)).toLocaleDateString(t('locale'), { year: 'numeric', month: 'short', timeZone: 'UTC' });
  function renderPeople() {
    const c = People.count(), n = v => Math.round(v).toLocaleString(t('locale')), share = v => c.population ? Math.round(v / c.population * 100) : 0;
    setText('pplMain', `👥 ${n(c.population)}`);
    setText('pplSplit', t('pplSplit', { k: share(c.kids), w: share(c.workers), s: share(c.seniors), a: c.average.toLocaleString(t('locale'), { maximumFractionDigits: 1 }) }));
    const most = Math.max(1, ...c.bands);
    $('pplBands').replaceChildren(...People.BANDS.map((from, i) => {
      const row = el('div', 'band', { title: `${from}${i === 8 ? '+' : `–${from + 9}`}: ${n(c.bands[i])} (${share(c.bands[i])}%)` }), track = el('span', 'track'), bar = el('i');
      bar.style.width = `${c.bands[i] / most * 100}%`;
      track.append(bar);
      row.append(el('span', '', { textContent: i === 8 ? '80+' : `${from}–${from + 9}` }), track, el('b', '', { textContent: n(c.bands[i]) }));
      return row;
    }).reverse());
    const now = People.totals(0), year = People.totals(12);
    for (const k of ['born', 'died', 'came', 'left']) { setText('ppl-now-' + k, n(now[k])); setText('ppl-year-' + k, n(year[k])); }
    setText('pplWhy', year.why.length ? `${t('whyLeft')} ${year.why.slice(0, 4).map(([k, v]) => `${t(k)} (${n(v)})`).join(', ')}` : t('nobodyLeft'));
    drawHistory([...People.history().map(r => [r[0], r[1]]), [state.month, c.population]], n);
  }
  function drawHistory(points, n) {
    const box = $('pplChart'), W = 320, H = 92, top = 14, foot = 74, most = Math.max(10, ...points.map(p => p[1]));
    box.hidden = points.length < 3;
    setText('pplChartNote', points.length < 3 ? t('historySoon') : '');
    if (box.hidden) return;
    const x = i => 6 + i / (points.length - 1) * (W - 12), y = v => foot - v / most * (foot - top);
    const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p[1]).toFixed(1)}`).join('');
    const label = (i, anchor, text, py) => { const e = svgEl('text', { x: x(i), y: py, 'text-anchor': anchor }); e.textContent = text; return e; };
    const cursor = svgEl('line', { class: 'cursor', y1: top, y2: foot, visibility: 'hidden' }), dot = svgEl('circle', { class: 'dot', r: 4 }), last = points.length - 1, value = label(last, 'end', '', 10);
    const mark = (i, live) => {
      dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(points[i][1]));
      cursor.setAttribute('x1', x(i)); cursor.setAttribute('x2', x(i));
      cursor.setAttribute('visibility', live ? 'visible' : 'hidden');
      value.textContent = live ? `${monthName(points[i][0])}: ${n(points[i][1])}` : n(points[i][1]);
      value.setAttribute('x', x(i)); value.setAttribute('text-anchor', i > last / 2 ? 'end' : 'start');
    };
    box.replaceChildren(svgEl('line', { class: 'axis', x1: 6, x2: W - 6, y1: foot, y2: foot }), cursor, svgEl('path', { class: 'series', d: line }), dot, value,
      label(0, 'start', monthName(points[0][0]), 88), label(last, 'end', monthName(points[last][0]), 88));
    mark(last, false);
    box.onpointermove = box.onpointerdown = e => { const r = box.getBoundingClientRect(); mark(Math.max(0, Math.min(last, Math.round(((e.clientX - r.left) / r.width * W - 6) / (W - 12) * last))), true); };
    box.onpointerleave = () => mark(last, false);
  }
  function openPeople() {
    renderPeople();
    $('peopleDialog').showModal();
    Report.log('open population');
  }
  $('statPeople').addEventListener('click', openPeople);

  /* --- célok, oktató mód, hang --- */
  function renderGoals() {
    const s = Goals.summary();
    setText('goalRank', `🏆 ${t(s.rank)} · 👥 ${s.population}`);
    $('goalProgress').value = s.next ? s.next.progress : 1;
    setText('goalNext', s.next ? t('nextRank', { name: t(s.next.id), n: s.next.population, reward: money(s.next.reward) }) : t('topRank'));
    const list = $('goalList');
    list.textContent = '';
    for (const g of s.goals) {
      const li = el('li'), label = el('span'), reward = el('small');
      li.className = g.done ? 'done' : '';
      label.textContent = `${g.done ? '✅' : '⬜'} ${t(g.id)}`;
      reward.textContent = money(g.reward);
      li.append(label, reward);
      list.appendChild(li);
    }
  }
  function openGoals() {
    Goals.check();
    renderGoals();
    $('goalsDialog').showModal();
    Report.log('open goals');
  }
  $('statRank').addEventListener('click', openGoals);
  Leisure.onEvent = (phase, e) => {
    const place = state.structures.get(e.key)?.name || t(e.kind);
    hint(`🎉 ${t(phase === 'start' ? 'eventStart' : 'eventEnd', { event: t(e.name), place })}${e.paid ? ` · +${money(e.paid)}` : ''}`, 6000);
    Report.log('leisure event ' + phase, `${e.kind} ${e.name}`);
  };
  Goals.onReach = reached => {
    Sound.play('goal');
    const names = reached.map(r => t(r.id)).join(', '), reward = reached.reduce((a, r) => a + r.reward, 0);
    hint(`🏆 ${names}${reward ? ` · +${money(reward)}` : ''}`, 6000);
    Report.log('goal', reached.map(r => r.id).join(' '));
    updateHud();
    changed();
  };
  function renderSound() {
    setText('soundState', t(Sound.effects ? 'on' : 'off'));
    setText('musicState', t(Sound.music ? 'on' : 'off'));
    setText('qualityState', t('q_' + quality));
  }
  // gombnyomásokra halk kattanás
  document.addEventListener('click', e => { if (e.target.closest('button')) Sound.play('click'); });

  /* --- nyelv --- */
  function setLanguage(lang) {
    I18N.set(lang);
    try { localStorage.setItem(LANG_KEY, I18N.lang); } catch (e) { /* privát mód */ }
    for (const b of document.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', String(b.dataset.lang === I18N.lang));
    for (const b of toolbar.querySelectorAll('[data-tool]')) {
      const item = TOOLS.find(x => x.id === b.dataset.tool);
      b.title = item.key ? `${t(item.id)} (${item.key.toUpperCase()})` : t(item.id);
    }
    renderLines();
    renderDistricts();
    $('eventsState').textContent = t(Emergency.enabled ? 'on' : 'off');
    $('monthlyState').textContent = t(monthly ? 'on' : 'off');
    renderSound();
    applyCompact();
    updateDisaster();
    Tutorial.render();
    renderChangelog();
    renderHelp();
    if (followed) $('followText').textContent = describe(followed);
    $('hint').classList.add('off');
    updateHud();
    redraw();
  }
  for (const b of document.querySelectorAll('[data-lang]'))
    b.addEventListener('click', () => {
      setLanguage(b.dataset.lang);
      Report.log('language', I18N.lang);
      closeMenu();
      if ($('langDialog').open) $('langDialog').close();
    });

  function renderHelp() {
    $('helpList').replaceChildren(...I18N.list('helpItems').map(([head, text]) => {
      const li = document.createElement('li');
      li.append(Object.assign(document.createElement('b'), { textContent: head + ': ' }), text);
      return li;
    }));
  }

  /* --- változásnapló --- */
  function renderChangelog() {
    $('changelogList').replaceChildren(...CHANGELOG.map((release, n) => {
      const section = document.createElement('section');
      const title = document.createElement('h3');
      title.textContent = t('versionWord', { v: release.version }) + (n === 0 ? ` (${t('current')})` : '');
      const list = document.createElement('ul');
      for (const text of release[I18N.lang]) list.appendChild(Object.assign(document.createElement('li'), { textContent: text }));
      section.append(title, list);
      return section;
    }));
  }
  function showChangelog() {
    $('changelogDialog').showModal();
    $('changelogList').scrollTop = 0;
  }
  // Bármilyen bezárás (gomb vagy Esc) után ez a verzió látottnak számít.
  $('changelogDialog').addEventListener('close', () => {
    try { localStorage.setItem(SEEN_KEY, APP_VERSION); } catch (e) { /* privát mód */ }
    ensureCity();
  });
  function showChangelogIfNew() {
    let seen = null;
    try { seen = localStorage.getItem(SEEN_KEY); } catch (e) { /* privát mód */ }
    if (seen !== APP_VERSION) showChangelog();
    else ensureCity();
  }

  // A 0.2 előtti mentések még nem tárolták a verziót: azok 0.1-esek.
  function warnIfOtherVersion(saved) {
    const version = typeof saved === 'string' ? saved.slice(0, 20) : '0.1';
    if (version === APP_VERSION) return;
    $('versionText').textContent = t('versionText', { old: version, now: APP_VERSION });
    $('versionDialog').returnValue = '';
    $('versionDialog').showModal();
  }
  $('versionDialog').addEventListener('close', () => {
    if ($('versionDialog').returnValue === 'changelog') showChangelog();
  });

  /* --- új játék --- */
  function openNewGame() {
    const dlg = $('newDialog');
    dlg.querySelector('form').elements.city.value = '';
    dlg.querySelector('form').elements.creative.checked = false;
    dlg.querySelector('form').elements.extreme.checked = false;
    dlg.querySelector('form').elements.tutorial.checked = !Tutorial.seen();
    $('newWarn').hidden = $('newCancel').hidden = !hasCity;
    dlg.returnValue = '';
    dlg.showModal();
  }
  // Első indításkor kötelező várost létrehozni.
  function ensureCity() { if (!hasCity && !$('newDialog').open) openNewGame(); }
  $('newDialog').addEventListener('cancel', e => { if (!hasCity) e.preventDefault(); });
  $('newDialog').addEventListener('close', () => {
    const dlg = $('newDialog');
    if (dlg.returnValue !== 'ok') { if (!hasCity) openNewGame(); return; }
    const f = dlg.querySelector('form').elements;
    City.reset(f.city.value.trim(), f.terrain.value, f.size.value, I18N.lang, f.relief.value);
    if (f.extreme.checked) Disasters.setOn(true);
    if (f.creative.checked) Economy.enableCreative();
    hasCity = true;
    Report.log('new game', `size=${f.size.value} (${City.W}×${City.H}) terrain=${f.terrain.value} relief=${f.relief.value} extreme=${f.extreme.checked} streets=${state.streetLang}`);
    afterReplace(t('started'));
    hint(t('entryHint'), 7000);
    if (f.tutorial.checked) Tutorial.start(); else Tutorial.stop();
  });

  function afterReplace(message) {
    stopFollow();
    inspected = null;
    $('inspector').hidden = true;
    Sim.reset();
    $('cityName').value = state.name;
    const [cx, cy] = state.entry || [City.W / 2, City.H / 2];
    view.x = cx * CELL; view.y = cy * CELL;
    if (lineDraft) lineDraft = [];
    changed();
    renderLines();
    hint(message);
  }

  let savedAs = '';
  // Az Android-alkalmazásban a rendszer kérdezi meg, hova kerüljön a fájl; az eredményt esemény jelzi.
  window.addEventListener('appsaved', e => {
    Report.log('save file in app', e.detail ? 'ok' : 'failed');
    hint(e.detail ? t('saved', { file: savedAs }) : t('appSaveFailed'), 5000);
  });
  function save() {
    const text = City.saveText(), safe = state.name.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'varos';
    savedAs = `${safe}-${new Date().toISOString().slice(0, 10)}.citysim.json`;
    if (window.AndroidApp) { window.AndroidApp.save(savedAs, text); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = savedAs;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    Report.log('save file', `lots ${state.lots.size}, roads ${state.roads.size}`);
    hint(t('saved', { file: a.download }), 4000);
  }

  $('fileInput').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = ''; // ugyanaz a fájl újra kiválasztható legyen
    if (!file) return;
    try {
      if (file.size > 2e7) throw new Error('errBig');
      loadCity(await file.text(), 'file');
    } catch (err) { hint(loadError(err), 5000); }
  });
  function loadCity(text, source) {
    const data = JSON.parse(text);
    City.load(data);
    Tutorial.stop();
    if (!state.name) state.name = t('unnamed');
    hasCity = true;
    Report.log('load ' + source, `version ${String(data.appVersion || '0.1').slice(0, 20)}, ${City.W}×${City.H}, lots ${state.lots.size}, roads ${state.roads.size}`);
    afterReplace(t('loaded', { name: state.name }));
    warnIfOtherVersion(data.appVersion);
  }
  function loadError(err) {
    const known = ['errApp', 'errFormat', 'errSize', 'errBig'].includes(err.message) ? err.message : 'errData';
    Report.log('load failed', err instanceof SyntaxError ? 'invalid JSON' : `${err.name}: ${err.message}`.slice(0, 200));
    return t('loadFailed') + t(err instanceof SyntaxError ? 'errJson' : known);
  }

  /* --- mentési helyek --- */
  const slotInfo = () => ({ name: state.name, savedAt: Date.now(), size: `${City.W}×${City.H}`, population: Sim.stats().population, version: APP_VERSION, creative: Economy.creative });
  const slotStatus = text => { $('slotStatus').textContent = text; };
  let slotBusy = false;
  // Egyszerre egy művelet fut; a hiba az ablakban jelenik meg, a játék megy tovább.
  async function slotAction(name, run) {
    if (slotBusy) return;
    slotBusy = true;
    try {
      const message = await run();
      Report.log('save slot', name);
      if (message) slotStatus(message);
    } catch (err) {
      Report.log('save slot failed', `${name}: ${err?.name}: ${err?.message}`.slice(0, 200));
      slotStatus(t(err?.message === 'slotsFull' ? 'slotsFull' : err?.name === 'QuotaExceededError' ? 'slotNoSpace' : 'slotError', { n: Slots.MAX }));
    }
    slotBusy = false;
    if ($('slotsDialog').open) await renderSlots();
  }
  async function renderSlots() {
    let list = [];
    try { list = await Slots.list(); } catch (err) {
      Report.log('save slots unavailable', `${err?.name}: ${err?.message}`.slice(0, 200));
      slotStatus(t('slotUnavailable'));
      $('slotNew').disabled = true;
      $('slotCount').textContent = '';
      $('slotList').replaceChildren();
      return;
    }
    $('slotNew').disabled = !hasCity || list.length >= Slots.MAX;
    $('slotCount').textContent = `${list.length}/${Slots.MAX}`;
    $('slotList').replaceChildren(...list.map(slot => {
      const row = el('li'), when = new Date(slot.savedAt).toLocaleString(t('locale'), { dateStyle: 'medium', timeStyle: 'short' });
      // a felülíró, betöltő és törlő gomb második koppintásra hajtja végre a műveletet
      const button = (icon, key, run) => {
        const b = el('button', 'mini', { type: 'button', textContent: icon, title: t(key) });
        b.setAttribute('aria-label', `${t(key)}: ${slot.name}`);
        let armed = null;
        b.addEventListener('click', () => {
          if (armed) { clearTimeout(armed); armed = null; slotAction(key, run); return; }
          slotStatus(t(key + 'Ask', { name: slot.name }));
          b.classList.add('armed');
          b.textContent = t('slotSure');
          armed = setTimeout(() => { armed = null; b.classList.remove('armed'); b.textContent = icon; }, 5000);
        });
        return b;
      };
      const text = el('div', 'slotText');
      text.append(el('b', '', { textContent: slot.name }), el('small', '', { textContent: `${when} · 👥 ${slot.population?.toLocaleString(t('locale')) ?? '–'} · ${slot.size} · v${slot.version}${slot.creative ? ' · 🎨' : ''}` }));
      row.append(text,
        button('📂', 'slotLoad', async () => {
          const saved = await Slots.read(slot.id);
          try { loadCity(saved, 'slot'); } catch (err) { return loadError(err); }
          $('slotsDialog').close();
        }),
        button('💾', 'slotOverwrite', async () => { await Slots.save(slotInfo(), City.saveText(), slot.id); return t('slotSaved'); }),
        button('🗑️', 'slotDelete', async () => { await Slots.remove(slot.id); return t('slotDeleted'); }));
      row.children[2].disabled = !hasCity;
      return row;
    }));
    $('slotAuto').textContent = autosaved ? t('slotAuto', { time: autosaved.toLocaleTimeString(t('locale'), { hour: '2-digit', minute: '2-digit' }) }) : hasCity ? t('slotAutoFail') : '';
  }
  function openSlots() {
    slotStatus('');
    autosave();
    $('slotsDialog').showModal();
    renderSlots();
  }
  $('slotNew').addEventListener('click', () => slotAction('new', async () => { await Slots.save(slotInfo(), City.saveText()); return t('slotSaved'); }));

  $('cityName').addEventListener('input', e => {
    if (!e.target.value.trim()) return; // a városnév nem lehet üres
    state.name = e.target.value;
    copied = false;
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(autosave, 500);
  });
  $('cityName').addEventListener('change', e => { e.target.value = state.name; });

  /* --- hibabejelentés --- */
  const count = values => [...values].reduce((out, v) => (out[v] = (out[v] || 0) + 1, out), {});
  function reportState() {
    Sim.sync();
    const s = Sim.stats(), buildings = [...Sim.buildings.values()];
    const shown = [...document.querySelectorAll('dialog[open]')].map(d => d.id).filter(id => id !== 'bugDialog');
    return {
      version: { game: APP_VERSION, 'save format': 1, language: I18N.lang, 'street names': state.streetLang },
      env: {
        browser: navigator.userAgent,
        viewport: `${width}×${height} @${dpr}x`,
        touch: navigator.maxTouchPoints > 0,
        'served from': window.AndroidApp ? 'Android app' : location.protocol === 'file:' ? 'local file' : location.host,
        'frame time ms (avg / worst recent)': `${frameAvg.toFixed(0)} / ${frameMax.toFixed(0)}`,
      },
      game: {
        'city started': hasCity,
        map: `${City.W}×${City.H}`,
        'time of day': `${clockText()} (${paused ? 'paused' : speed + '×'})`,
        view: `centre ${cellText({ x: view.x / CELL | 0, y: view.y / CELL | 0 })}, zoom ${view.zoom.toFixed(2)}`,
        tool: tool.id,
        'following a car': !!followed,
        'road edges': count(state.roads.values()),
        'pavement edges': state.paths.size,
        'rail edges / trains': `${state.rails.size} / ${Rail.trains.length}`,
        'tram edges / stops / trams': `${state.trams.size} / ${state.tramStops.size} / ${Lines.trams.length}`,
        'metro tunnel edges / stations / trains': `${state.tunnels.size} / ${Lines.status().metroStations} / ${Lines.metros.length}`,
        'airports / planes': `${Ports.airports.size} / ${Ports.planes.length}`,
        'harbours / ships': `${Ports.harbours.size} / ${Ports.ships.length}, problems: ${[...Ports.airports.keys(), ...Ports.harbours.keys()].map(k => Ports.trouble(k)).filter(Boolean).join(', ') || 'none'}`,
        roundabouts: state.roundabouts.size,
        'one-way edges / buildings cut off': `${state.oneway.size} / ${Sim.cutOff()}`,
        overpasses: state.overpasses.size,
        interchanges: state.interchanges.size,
        'leisure venues / guests / event': `${Leisure.venues.length} / ${Leisure.venues.reduce((n, v) => n + Leisure.guests(v.key), 0)} / ${Leisure.event ? Leisure.event.kind : 'none'}`,
        'post stations / couriers / waiting / late / delivered': (m => `${m.sites} / ${m.busy} of ${m.units} / ${m.waiting} / ${m.late} / ${m.delivered}`)(Post.stats()),
        'ferry piers / boats / carried': `${Ferry.piers.size} / ${Ferry.boats.length} / ${Ferry.carried}`,
        'parking fee / traffic flow': `${Council.parking} / ${Sim.fluency().share}% of ${Sim.fluency().n}`,
        'draw mode': drawMode || 'straight',
        'curved road chains': Curves.chains(k => state.roads.get(k)).length,
        'bus lane / bikeway edges': `${state.busLanes.size} / ${state.bikeways.size}`,
        'education index / taken seats': `${Education.index()} / ${Education.stats().map(s => `${s.kind} ${s.taken}/${s.seats}`).join(', ')}`,
        'ages 0-17 / 18-64 / 65+ / average': (c => `${c.kids} / ${c.workers} / ${c.seniors} / ${c.average.toFixed(1)}`)(People.count()),
        'last 12 months born / died / in / out': (v => `${v.born} / ${v.died} / ${v.came} / ${v.left}, reasons: ${v.why.map(([k, c]) => `${k} ${c}`).join(', ') || 'none'}`)(People.totals(12)),
        'social care taken / seats / needed': People.care().map(c => `${c.kind} ${c.taken}/${c.seats}/${c.wanted}`).join(', '),
        'bridge edges': [...state.roads.keys(), ...state.rails].filter(City.wet).length,
        'zoned squares': count(state.zones.values()),
        'density squares (1 low, 3 high)': count(state.density.values()),
        'production sites / loads on the way / auto import': `${Goods.count} / ${Goods.hauls} / ${Goods.auto}`,
        'goods stock': Goods.table().map(g => `${g.good} ${Math.round(g.stock)}`).join(', '),
        'production problems': [...state.structures].filter(([k]) => Goods.trouble(k)).map(([k, s]) => `${s.kind} ${Goods.trouble(k)}`).join(', ') || 'none',
        'goods sales / imports a month': `${Math.round(Goods.income())} / ${Math.round(Goods.imports())}`,
        'relief (highest / hilly squares) / levees': `${state.height.reduce((a, v) => Math.max(a, v), 0)} / ${state.height.reduce((n, v) => n + (v > 0), 0)} / ${state.levees.size}`,
        'extreme mode': `${Disasters.on ? 'on' : 'off'}, active ${Disasters.active ? `${Disasters.active.type} ${Disasters.active.phase}` : 'none'}, survived ${Disasters.count}`,
        'compact HUD': `info ${compact.info}, toolbar ${compact.dock}`,
        lots: count([...state.lots.values()].map(l => l.type)),
        'buildings finished': `${buildings.filter(b => b.done).length}/${buildings.length}`,
        'population / jobs / waiting houses': `${s.population} / ${s.jobs} / ${s.waiting}`,
        'vehicles / walkers / visitors': `${s.cars} / ${s.walkers} / ${s.visitors}`,
        'parking used': Object.values(Sim.parkingUsage()).join(' / '),
        'motorway entries': Sim.gateways.length,
        structures: count([...state.structures.values()].map(x => x.kind)),
        economy: `${Economy.creative ? 'creative' : 'money ' + Math.round(Economy.money)}, loan ${Economy.loan}, tax ${Object.values(Economy.tax).join('/')}, happiness ${Economy.report.happiness}, demand ${Object.values(Economy.report.demand).join('/')}, net ${Math.round(Economy.report.net)}`,
        'town hall': Council.active,
        ordinances: Council.rules.join(', ') || 'none',
        fares: Object.entries(Council.fares).map(([k, v]) => `${k} ${v}`).join(', '),
        districts: Council.districts.map(d => `#${d.id}: ${Council.size(d.id)} squares, tax ${d.tax ? Object.values(d.tax).join('/') : 'city'}, rules ${d.rules.join(' ') || 'none'}`).join('; ') || 'none',
        levels: count([...state.levels.values()]),
        goals: [...state.goals || []].join(' ') || 'none',
        'tutorial step': Tutorial.step,
        sound: `${Sound.effects ? 'on' : 'off'} / music ${Sound.music ? 'on' : 'off'} (${Sound.state})`,
        graphics: `${quality}, tier ${tier}, drawn @${dpr}x of ${window.devicePixelRatio}x`,
        'map layer': Renderer.layer || 'none',
        season: `${Seasons.season()} (month ${state.month}), ${Seasons.weather}, ${Seasons.temperature()} C, snow ${state.snow.toFixed(2)}, potholes ${state.potholes.size}`,
        'preview open': !!pending,
        'traffic lights': state.lights.size,
        'random events': Emergency.enabled ? 'on' : 'off',
        'open incidents': count(Emergency.incidents.map(i => i.type)),
        'emergency units free/total': Object.entries(Emergency.stats()).map(([k, v]) => `${k} ${v.free}/${v.total}`).join(', '),
        'power demand / supply kW': `${Math.round(Utility.totals.power.demand)} / ${Math.round(Utility.totals.power.supply)}`,
        'water demand / supply m3/h': `${Math.round(Utility.totals.water.demand)} / ${Math.round(Utility.totals.water.supply)}`,
        'placed buildings without road': [...City.unlinked()].map(k => state.structures.get(k).kind).join(', ') || 'none',
        'buildings without power / water / trash': Object.values(Utility.totals.problems).join(' / '),
        'bus stops / lines': `${state.stops.size} / ${state.lines.map(l => `${l.stops.length} stops ${l.buses} buses`).join(', ') || 0}`,
        'undo available': City.canUndo(),
        'other open dialogs': shown.join(', ') || 'none',
      },
    };
  }
  let snapshot = null;
  function updateReport() {
    $('bugOpen').href = Report.issueUrl($('bugText').value, snapshot);
    $('bugPreview').textContent = Report.compose($('bugText').value, snapshot);
  }
  $('bugBtn').addEventListener('click', () => {
    closeMenu();
    cancelDrag();
    Report.log('open bug report');
    snapshot = reportState(); // a megnyitás pillanatának állapota
    $('bugText').value = '';
    $('bugStatus').textContent = '';
    updateReport();
    $('bugDialog').showModal();
  });
  $('bugText').addEventListener('input', updateReport);
  $('bugSave').addEventListener('click', () => { save(); if (!window.AndroidApp) $('bugStatus').textContent = t('bugSaved'); });
  $('bugCopy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(Report.compose($('bugText').value, snapshot));
      $('bugStatus').textContent = t('bugCopied');
    } catch (e) { $('bugStatus').textContent = t('bugCopyFail'); }
  });
  // a link megnyílása után zárjuk be az ablakot
  $('bugOpen').addEventListener('click', () => setTimeout(() => $('bugDialog').close(), 100));

  /* --- billentyűzet --- */
  window.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || document.querySelector('dialog[open]')) return;
    const k = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (k === 'z') { e.preventDefault(); history(e.shiftKey ? City.redo : City.undo); }
      if (k === 'y') { e.preventDefault(); history(City.redo); }
      if (k === 's') { e.preventDefault(); save(); }
      return;
    }
    panFast = e.shiftKey;
    if (ARROWS[e.key] && e.target.tagName !== 'SELECT') {
      e.preventDefault();
      if (followed) stopFollow();
      arrows.add(e.key);
      return;
    }
    if (k === '+' || k === '-') { zoomAt(width / 2, height / 2, k === '+' ? 1.3 : 1 / 1.3); return; }
    if (k === ' ') { if (e.target.tagName !== 'BUTTON') { spaceDown = true; e.preventDefault(); } return; }
    if (k === 'enter' && pending && e.target.tagName !== 'BUTTON') { confirmPending(); return; }
    if (k === 'escape') { clearPending(); cancelDrag(); closeMenu(); $('inspector').hidden = true; stopFollow(); if (lineDraft || tool.ward) select(TOOLS[0]); return; }
    if (k === 'p') { $('pause').click(); return; }
    if (k === 'h') { const all = !(compact.info && compact.dock); setCompact('info', all); setCompact('dock', all); return; }
    const item = TOOLS.find(x => x.key === k);
    if (item) select(item);
  });
  window.addEventListener('keyup', e => { if (e.key === ' ') spaceDown = false; arrows.delete(e.key); panFast = e.shiftKey; });
  window.addEventListener('blur', () => { spaceDown = false; arrows.clear(); });
  window.addEventListener('pagehide', autosave);
  // telefonon a háttérbe tett lapot a rendszer figyelmeztetés nélkül bezárhatja
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) autosave();
    else { last = null; Renderer.invalidate(); redraw(); }
  });
  window.addEventListener('resize', resize);

  /* --- indulás: nyelv → változásnapló → (ha kell) új játék --- */
  Report.log('--- session start', 'v' + APP_VERSION);
  $('versionBadge').textContent = 'v' + APP_VERSION;
  try { monthly = localStorage.getItem(MONTHLY_KEY) !== '0'; } catch (e) { /* privát mód */ }
  try { Emergency.enabled = localStorage.getItem('citysimulator-events') !== '0'; } catch (e) { /* privát mód */ }
  showCategory('roads');
  (async () => {
  const claimed = await claimSave();
  saveKey = claimed.key;
  let restored = false, stored = null;
  try {
    const saved = claimed.text;
    if (saved) { City.load(JSON.parse(saved)); restored = hasCity = true; }
  } catch (e) {
    console.warn('Az automatikus mentés nem olvasható:', e);
    Report.log('autosave unreadable', `${e.name}: ${e.message}`.slice(0, 200));
  }
  if (restored) Report.log('autosave restored', `${City.W}×${City.H}, lots ${state.lots.size}, roads ${state.roads.size}`);
  try { stored = localStorage.getItem(LANG_KEY); } catch (e) { /* privát mód */ }
  if (!restored) City.reset('', 'river');
  $('cityName').value = state.name;
  Sim.reset();
  applyQuality();
  select(tool);
  const browser = (navigator.language || '').toLowerCase().startsWith('hu') ? 'hu' : 'en';
  setLanguage(I18N.has(stored) ? stored : browser);
  changed();
  copied = restored && !!claimed.copy;
  requestAnimationFrame(frame);
  $('langDialog').addEventListener('close', () => {
    showChangelogIfNew();
    if (copied) hint(t('tabCopy'), 9000);
    else if (restored) hint(t('restored'));
    else hint(`${t(tool.id)}: ${t(tool.hint)}`);
    rescueSaves();
  });
  $('langDialog').showModal();
  })();
})();
