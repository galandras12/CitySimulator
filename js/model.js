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

  const state = {
    name: '',
    streetLang: 'hu',   // az utcanevek nyelve: az új játék indításakor rögzül
    lots: new Map(),    // bal felső mező -> telek
    time: 390,          // napszak percben (mentéshez)
    terrain: new Uint8Array(W * H),
    zones: new Map(),   // mezőindex -> zónatípus
    roads: new Map(),   // élkulcs -> úttípus
    paths: new Set(),   // élkulcs (járda)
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

  const snapshot = () => ({ terrain: state.terrain.slice(), lots: new Map(state.lots), zones: new Map(state.zones), roads: new Map(state.roads), paths: new Set(state.paths) });
  function restore(s) {
    state.terrain = s.terrain.slice();
    state.zones = new Map(s.zones);
    state.lots = new Map(s.lots);
    state.roads = new Map(s.roads);
    state.paths = new Set(s.paths);
    state.version++;
  }
  function begin() { pending = { snap: snapshot(), version: state.version }; }
  function commit() {
    if (pending && pending.version !== state.version) {
      undoStack.push(pending.snap);
      if (undoStack.length > 60) undoStack.shift();
      redoStack.length = 0;
    }
    pending = null;
  }
  function cancel() {
    if (pending && pending.version !== state.version) restore(pending.snap);
    pending = null;
  }
  function undo() { if (undoStack.length) { redoStack.push(snapshot()); restore(undoStack.pop()); } }
  function redo() { if (redoStack.length) { undoStack.push(snapshot()); restore(redoStack.pop()); } }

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

  function addPath(points, type) {
    for (let i = 1; i < points.length; i++) {
      const [ax, ay] = points[i - 1], [bx, by] = points[i];
      const key = edgeBetween(ax, ay, bx, by);
      if (key === null) continue;
      if (type === 'walk') {
        if (state.paths.has(key)) continue;
        state.paths.add(key);
      } else {
        if (state.roads.get(key) === type) continue;
        state.roads.set(key, type);
      }
      state.zones.delete(idx(ax, ay));
      state.zones.delete(idx(bx, by));
      state.version++;
    }
  }

  function addZone(a, b, type) {
    const used = nodesOf(state.roads.keys());
    for (const i of nodesOf(state.paths)) used.add(i);
    for (let y = Math.min(a.y, b.y); y <= Math.max(a.y, b.y); y++) {
      for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x++) {
        const i = idx(x, y);
        if (used.has(i) || state.terrain[i] === TERRAIN.WATER || state.zones.get(i) === type) continue;
        state.zones.set(i, type);
        state.version++;
      }
    }
  }

  function erase(x, y) {
    let changed = state.zones.delete(idx(x, y));
    for (let d = 0; d < 4; d++) {
      const [dx, dy] = DIRS[d];
      for (const [ox, oy] of [[x, y], [x - dx, y - dy]]) {
        if (!inside(ox, oy)) continue;
        const key = edgeKey(ox, oy, d);
        const road = state.roads.delete(key), path = state.paths.delete(key);
        changed = road || path || changed;
      }
    }
    if (changed) state.version++;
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
    const roadCells = nodesOf(state.roads.keys(), k => state.roads.get(k) !== 'highway');
    const blocked = nodesOf(state.roads.keys());
    for (const i of nodesOf(state.paths)) blocked.add(i);
    Lots.update({ W, H, lots: state.lots, zones: state.zones, roadCells, blocked });
    let meters = 0;
    for (const key of state.roads.keys()) meters += METERS_PER_CELL * (key & 1 ? Math.SQRT2 : 1);
    cache = { meters };
    cacheVersion = state.version;
    return cache;
  }

  /* --- új játék, mentés, betöltés --- */
  function reset(name, kind, size = 'medium', streetLang = 'hu') {
    [W, H] = SIZES[size] || SIZES.medium;
    state.name = name || '';
    state.streetLang = streetLang;
    state.time = 390;
    state.terrain = new Uint8Array(W * H);
    state.zones = new Map();
    state.lots = new Map();
    state.roads = new Map();
    state.paths = new Set();
    if (kind === 'river') generateTerrain(Math.random() * 1000);
    undoStack.length = redoStack.length = 0;
    state.version++;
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

  function serialize() {
    derived();
    return {
      app: 'CitySimulator', format: 1, appVersion: APP_VERSION, savedAt: new Date().toISOString(),
      name: state.name, streetLang: state.streetLang, width: W, height: H, time: Math.round(state.time),
      terrain: rle(state.terrain),
      zones: [...state.zones].map(([i, t]) => [i, ZONE_KEYS.indexOf(t)]),
      lots: [...state.lots.values()].map(l => [l.x, l.y, l.w, l.h, l.dir]),
      roads: [...state.roads].map(([k, t]) => [k, ROAD_KEYS.indexOf(t)]),
      paths: [...state.paths],
    };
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

    [W, H] = size;
    state.name = String(data.name || '').slice(0, 40);
    state.streetLang = data.streetLang === 'en' ? 'en' : 'hu'; // a 0.3 előtti mentések magyarok
    state.time = Number.isFinite(data.time) && data.time >= 0 && data.time < 1440 ? data.time : 390;
    state.terrain = terrain;
    state.zones = zones;
    state.lots = lots;
    state.roads = roads;
    state.paths = paths;
    undoStack.length = redoStack.length = 0;
    state.version++;
  }

  return {
    get W() { return W; }, get H() { return H; }, SIZES, CELL, METERS_PER_CELL, DIRS, ROADS, ROAD_KEYS, ZONES, TERRAIN, state,
    inside, idx, edgeKey, line, addPath, addZone, erase, hash, derived,
    begin, commit, cancel, undo, redo,
    canUndo: () => undoStack.length > 0, canRedo: () => redoStack.length > 0,
    reset, serialize, load,
  };
})();
