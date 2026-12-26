'use strict';
/* Termelési láncok: természeti kincsek, farm, erdészet, bánya, feldolgozó üzemek és raktár.
   Az áru teherautón, rakományonként mozog; a bevétel a következő hónapban, egyenletesen folyik be. */
const Goods = (() => {
  const { state, hash } = City;
  const MONTH = 240, LOAD = 20, MAX_HAULS = 24, STEP = 1;
  const ITEMS = {
    grain: { icon: '🌾', price: 8 }, wood: { icon: '🪵', price: 8 }, ore: { icon: '🪨', price: 9 },
    food: { icon: '🥫', price: 22 }, planks: { icon: '📏', price: 22 }, steel: { icon: '🔩', price: 32 },
    furniture: { icon: '🪑', price: 56 }, machines: { icon: '⚙️', price: 130 },
  };
  // out: termék, rate: havi mennyiség teljes üzemben, in: havi alapanyagigény, field: melyik természeti kincsre települ
  const KINDS = {
    farm: { out: 'grain', rate: 120, field: 'soil' }, forestry: { out: 'wood', rate: 120, field: 'forest' }, mine: { out: 'ore', rate: 120, field: 'ore', power: true },
    foodPlant: { out: 'food', rate: 90, in: { grain: 120 }, power: true }, sawmill: { out: 'planks', rate: 90, in: { wood: 120 }, power: true },
    steelworks: { out: 'steel', rate: 80, in: { ore: 120 }, power: true }, furnitureFactory: { out: 'furniture', rate: 60, in: { planks: 90 }, power: true },
    machineFactory: { out: 'machines', rate: 40, in: { steel: 60, planks: 45 }, power: true },
    warehouse: { store: 1200 },
  };
  const OUT_CAP = 160, IN_CAP = 80;                 // készlet üzemenként
  const HARVEST = [0, 0, 0, .5, 1, 1.5, 2.5, 3, 2.5, 1, 0, 0];   // a termés eloszlása januártól; összege 12
  const IMPORT = 1.4, LOCAL = 1.2, CARGO_BONUS = 1.1;            // a kiviteli árhoz képest
  // helyi vevők: havi kereslet lakosonként, illetve ipari munkahelyenként
  const WANTED = { food: ['com', r => r.population * .25], furniture: ['com', r => r.population * .06], machines: ['ind', r => r.jobs * .03] };

  const blank = () => ({ auto: true, stores: new Map(), quota: {}, sales: Array(12).fill(0), buys: Array(12).fill(0), openSales: 0, openBuys: 0, clock: 0, month: null, now: {}, last: {}, local: 0, harvested: 0 });
  const data = () => state.goods || (state.goods = blank());

  /* --- természeti kincsek: a mentett magból mindig ugyanaz a térkép --- */
  let map = null, mapKey = '', rev = 0;
  function fields() {
    const W = City.W, H = City.H, key = `${state.seed} ${W} ${H} ${rev}`;
    if (map && key === mapKey) return map;
    mapKey = key;
    map = {};
    [['soil', 5, 8, 14], ['forest', 4, 6, 11], ['ore', 4, 5, 9]].forEach(([name, many, small, large], salt) => {
      const g = map[name] = new Uint8Array(W * H), n = Math.max(3, Math.round(many * W * H / 19200));
      for (let i = 0; i < n; i++) {
        const at = k => hash(i * 7 + k, state.seed + salt * 101);
        const cx = 6 + at(0) * (W - 12), cy = 6 + at(1) * (H - 12), r = small + at(2) * (large - small), turn = at(3) * 6;
        for (let y = Math.max(0, Math.floor(cy - r * 1.3)); y < Math.min(H, cy + r * 1.3); y++)
          for (let x = Math.max(0, Math.floor(cx - r * 1.3)); x < Math.min(W, cx + r * 1.3); x++) {
            const edge = r * (1 + .25 * Math.sin(Math.atan2(y - cy, x - cx) * 3 + turn)), d = Math.hypot(x - cx, y - cy) / edge;
            if (d < 1) g[y * W + x] = Math.max(g[y * W + x], Math.round(100 * Math.min(1, 1.5 * (1 - d * d))));
          }
      }
    });
    for (let i = 0; i < W * H; i++) {
      if (state.terrain[i] === City.TERRAIN.WATER) map.soil[i] = map.forest[i] = map.ore[i] = 0;
      else if (state.terrain[i] === City.TERRAIN.PARK) map.forest[i] = Math.max(map.forest[i], 70);
    }
    return map;
  }
  // Az épület és 3 mezős környezete átlagos gazdagsága, 0..100.
  function richness(kind, s) {
    const g = fields()[KINDS[kind].field], W = City.W;
    let sum = 0, n = 0;
    for (let y = s.y - 3; y < s.y + s.h + 3; y++) for (let x = s.x - 3; x < s.x + s.w + 3; x++) { n++; if (City.inside(x, y)) sum += g[y * W + x]; }
    return sum / n;
  }
  const yieldOf = (kind, s) => Math.max(.3, Math.min(1, richness(kind, s) / 60));
  const fits = (kind, s) => richness(kind, s) >= 18;

  /* --- készletek --- */
  const store = key => data().stores.get(key);
  const have = (key, good) => store(key)?.[good] || 0;
  const total = key => Object.values(store(key) || {}).reduce((a, b) => a + b, 0);
  const put = (key, good, n) => { const s = store(key); if (s) s[good] = Math.max(0, (s[good] || 0) + n); };
  const note = (good, what, n) => { const row = data().now[good] || (data().now[good] = { made: 0, used: 0, sold: 0, bought: 0 }); row[what] += n; };

  let cut = false;                                  // az utolsó próbálkozásnál nem volt útvonal
  const lost = new Set();                           // üzemek, ahonnan és ahová nem vezet út
  let sites = [], hauls = new Set(), waits = new Map(), customers = {}, customersAt = -99, tick = 0;
  function sync() {
    const d = data();
    sites = [...state.structures].filter(([, s]) => KINDS[s.kind]).map(([key, s]) => ({ key, s, kind: s.kind, def: KINDS[s.kind], land: KINDS[s.kind].field ? yieldOf(s.kind, s) : 1 }));
    const alive = new Set(sites.map(q => q.key));
    for (const key of d.stores.keys()) if (!alive.has(key)) d.stores.delete(key);
    for (const { key } of sites) if (!d.stores.has(key)) d.stores.set(key, {});
  }
  const incoming = (key, good) => { let n = 0; for (const h of hauls) if (h.to === key && (!good || h.good === good)) n += h.qty; return n; };
  const ready = key => Sim.buildings.get(key)?.done && Sim.accessNode(key) !== null;

  /* --- termelés --- */
  function power() { const p = Utility.totals.power; return p.demand > 0 ? Math.min(1, p.supply / p.demand) : p.supply > 0 ? 1 : 0; }
  function speed(site) {
    if (site.def.store) return 1;
    return Math.min(1, Economy.report.filled) * site.land * (site.kind === 'farm' ? HARVEST[state.month % 12] : 1) * (site.def.power ? power() : 1);
  }
  function produce(site, dt) {
    const { key, def } = site;
    if (def.store || !ready(key)) return;
    let part = speed(site) * dt / MONTH;
    part = Math.min(part, Math.max(0, OUT_CAP - have(key, def.out)) / def.rate);
    for (const [good, rate] of Object.entries(def.in || {})) part = Math.min(part, have(key, good) / rate);
    if (part <= 0) return;
    for (const [good, rate] of Object.entries(def.in || {})) { put(key, good, -part * rate); note(good, 'used', part * rate); }
    put(key, def.out, part * def.rate);
    note(def.out, 'made', part * def.rate);
    if (site.kind === 'farm') data().harvested += part * def.rate;
  }

  /* --- szállítás --- */
  function deliver(h) {
    if (!hauls.delete(h)) return;
    if (h.to !== null && KINDS[state.structures.get(h.to)?.kind]) put(h.to, h.good, h.qty);
  }
  // Egy rakomány indítása; null: a térkép szélén túl. Ha már sok a jármű, a rakomány láthatatlanul ér célba.
  function haul(from, to, good, sold = false) {
    const src = from === null ? null : Sim.buildings.get(from), dst = to === null ? null : Sim.buildings.get(to);
    const gate = Sim.gateways.length ? Sim.pick(Sim.gateways) : null;
    const a = from === null ? gate : Sim.accessNode(from), b = to === null ? gate : Sim.accessNode(to);
    const fail = () => { cut = true; return false; };       // nincs útvonal
    if (a === null || b === null) return fail();
    const h = { from, to: sold ? null : to, good, qty: LOAD, due: null };
    let shown = 0;
    for (const x of hauls) if (x.due === null) shown++;
    if (shown >= MAX_HAULS || Sim.crowded()) {
      if (!Sim.findRoute(a, b)) return fail();
      h.due = Sim.now + 30;
    } else {
      const place = (key, dir) => { const kind = state.structures.get(key)?.kind; return key === null ? (dir === 'from' ? 'fromOutside' : 'toOutside') : kind === 'warehouse' ? dir + 'Warehouse' : KINDS[kind] ? dir + (KINDS[kind].field ? 'Raw' : 'Plant') : Sim.buildings.get(key).type === 'com' ? dir + 'Store' : dir + 'Factory'; };
      const body = Sim.pick(['truck', 'truck', 'semi']), color = Sim.pick(['#eceff1', '#1565c0', '#c62828', '#2e7d32', '#f9a825']);
      const mover = Sim.launch({ kind: 'truck', body, color, from: a, to: b, startPos: src?.mouth, endPos: dst?.mouth, label: [place(from, 'from'), place(to, 'to')], dest: to, cargo: good });
      if (!mover) return fail();
      if (src?.dock) { mover.pts.unshift({ x: src.dock.x, y: src.dock.y, v: 1.2 }); [mover.x, mover.y] = [src.dock.x, src.dock.y]; }
      mover.onArrive = () => {
        deliver(h);
        // lerakodás után visszaindul
        if (dst?.dock && !dst.truck && Sim.buildings.get(to) === dst) dst.truck = { body, color, until: Sim.now + Sim.rnd(4, 8), back: from };
      };
    }
    hauls.add(h);
    if (from !== null) put(from, good, -LOAD);
    return true;
  }
  const near = (key, list) => {
    const W = City.W, d = k => Math.abs(k % W - key % W) + Math.abs((k / W | 0) - (key / W | 0));
    return list.sort((p, q) => d(p.key) - d(q.key));
  };
  const users = good => sites.some(q => q.def.in?.[good] && ready(q.key));
  const cargoLink = () => Rail.trains.some(x => x.cargo) || [...Ports.harbours].some(([key, h]) => h.kind === 'cargoPort' && !Ports.trouble(key));
  const exportPrice = good => ITEMS[good].price * (cargoLink() ? CARGO_BONUS : 1);
  function sell(from, good, price) {
    data().openSales += price * LOAD;
    note(good, 'sold', LOAD);
  }
  // Helyi eladás boltnak vagy gyárnak, a kereslet erejéig.
  function sellLocal(key, good) {
    const d = data(), list = customers[WANTED[good]?.[0]];
    if (!list?.length || (d.quota[good] || 0) < LOAD) return false;
    if (!haul(key, Sim.pick(list), good, true)) return false;
    d.quota[good] -= LOAD;
    d.local++;
    sell(key, good, ITEMS[good].price * LOCAL);
    return true;
  }
  function sellOut(key, good) {
    if (!haul(key, null, good, true)) return false;
    sell(key, good, exportPrice(good));
    return true;
  }
  function trade(site) {
    const { key, def } = site;
    if (!ready(key) || Sim.now < (waits.get(key) || 0)) return;
    cut = false;
    const rest = s => { waits.set(key, Sim.now + s); if (s === 3) lost.delete(key); else if (cut) lost.add(key); };
    // alapanyag: előbb a város termelőitől és raktáraiból, végül importból
    for (const good of Object.keys(def.in || {})) {
      const level = have(key, good) + incoming(key, good);
      if (level > IN_CAP - LOAD) continue;
      const sources = near(key, sites.filter(q => q.key !== key && (q.def.out === good || q.def.store) && have(q.key, good) >= LOAD && ready(q.key)));
      if (sources.some(q => haul(q.key, key, good))) { rest(3); return; }
      const local = sites.some(q => q.def.out === good && ready(q.key) && speed(q) > .1);
      const cost = ITEMS[good].price * IMPORT * LOAD;
      if (data().auto && level <= (local ? 3 : LOAD) && Economy.afford(cost) && haul(null, key, good)) {
        data().openBuys += cost;
        note(good, 'bought', LOAD);
        rest(3);
        return;
      }
    }
    for (const good of def.store ? Object.keys(store(key)) : [def.out]) {
      const n = have(key, good), needed = users(good);
      if (n < LOAD) continue;
      if (sellLocal(key, good)) { rest(3); return; }
      const cap = def.store ? def.store * .9 : OUT_CAP * .75, fill = def.store ? total(key) : n;
      if (needed && fill < cap * (def.store ? 1 : .5)) continue;                // félreteszi a helyi üzemeknek
      if (needed && !def.store && near(key, sites.filter(q => q.def.store && ready(q.key) && total(q.key) + incoming(q.key) + LOAD <= q.def.store)).some(q => haul(key, q.key, good))) { rest(3); return; }
      if (needed && fill < cap) continue;
      if (sellOut(key, good)) { rest(3); return; }
      rest(8);                                       // nincs út a város szélére: később újra
      return;
    }
    rest(cut ? 8 : 2);
  }

  function update(dt) {
    const d = data();
    // havi összesítő és a pénz szétosztása 20 másodperces szakaszokra
    if (d.month === null) d.month = state.month;
    if (d.month !== state.month) { d.month = state.month; d.last = d.now; d.now = {}; }
    for (d.clock += dt; d.clock >= MONTH / 12; d.clock -= MONTH / 12) {
      d.sales.shift(); d.sales.push(d.openSales); d.openSales = 0;
      d.buys.shift(); d.buys.push(d.openBuys); d.openBuys = 0;
    }
    if (!sites.length && !hauls.size) return;
    for (const h of hauls) if (h.due !== null && Sim.now >= h.due) deliver(h);
    if ((tick += dt) < STEP) return;
    const step = tick;
    tick = 0;
    const r = Economy.report;
    for (const [good, [, demand]] of Object.entries(WANTED)) { const monthly = demand(r); d.quota[good] = Math.min(Math.max(LOAD * 2, monthly), (d.quota[good] || 0) + monthly * step / MONTH); }
    if (Sim.now - customersAt > 5 || Sim.now < customersAt) {
      customersAt = Sim.now;
      customers = { com: [], ind: [] };
      for (const [key, b] of Sim.buildings) if (b.done && b.dock && customers[b.type]) customers[b.type].push(key);
    }
    for (const site of sites) { produce(site, step); trade(site); }
  }
  function reset() {
    rev++;
    hauls = new Set();
    waits = new Map();
    lost.clear();
    customers = {}; customersAt = -99;
    tick = 0;
    sync();
  }
  Sim.extensions.push({ sync, update, reset });

  /* --- kijelzés --- */
  const siteAt = key => sites.find(q => q.key === key);
  // Mi akadályozza a termelést? (fordítási kulcs vagy null)
  function trouble(key) {
    const q = siteAt(key);
    if (!q || !Sim.buildings.get(key)?.done) return null;
    if (Sim.accessNode(key) === null || lost.has(key)) return 'gdNoRoad';
    if (q.def.store) return total(key) >= q.def.store * .95 ? 'gdFull' : null;
    if (Economy.report.filled < .05) return 'gdNoStaff';
    if (q.def.power && power() < .3) return 'gdNoPower';
    if (q.kind === 'farm' && !HARVEST[state.month % 12]) return 'gdWinter';
    if (have(key, q.def.out) >= OUT_CAP - 1) return 'gdFull';
    if (Object.keys(q.def.in || {}).some(good => have(key, good) < .5)) return 'gdNoInput';
    return null;
  }
  function info(key) {
    const q = siteAt(key);
    if (!q) return null;
    const goods = q.def.store ? Object.keys(ITEMS).filter(g => have(key, g) >= 1) : [...Object.keys(q.def.in || {}), q.def.out];
    return {
      kind: q.kind, trouble: trouble(key), speed: Math.round(speed(q) * 100), land: q.def.field ? Math.round(q.land * 100) : null, total: Math.floor(total(key)), cap: q.def.store || null,
      goods: goods.map(good => ({ good, icon: ITEMS[good].icon, n: Math.floor(have(key, good)), cap: q.def.store || (good === q.def.out ? OUT_CAP : IN_CAP), out: good === q.def.out })),
    };
  }
  function label(key) {
    const q = siteAt(key);
    if (!q) return '';
    return q.def.store ? `📦 ${Math.floor(total(key))}/${q.def.store}` : `${trouble(key) ? '⚠️ ' : ''}${ITEMS[q.def.out].icon} ${Math.floor(have(key, q.def.out))}`;
  }
  function table() {
    const d = data(), zero = { made: 0, used: 0, sold: 0, bought: 0 };
    return Object.entries(ITEMS).map(([good, { icon }]) => ({ good, icon, price: exportPrice(good), stock: sites.reduce((n, q) => n + have(q.key, good), 0), now: d.now[good] || zero, last: d.last[good] || zero }));
  }

  /* --- mentés --- */
  // Az úton lévő rakomány a mentésben már a célnál van, így betöltéskor nem vész el.
  function save() {
    const d = data(), round = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v * 100) / 100]));
    const stores = [...d.stores].map(([key, s]) => { const out = { ...s }; for (const h of hauls) if (h.to === key) out[h.good] = (out[h.good] || 0) + h.qty; return [key, round(out)]; });
    const rows = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, round(v)]));
    return { auto: d.auto, stores, quota: round(d.quota), sales: d.sales.map(Math.round), buys: d.buys.map(Math.round), open: [Math.round(d.openSales), Math.round(d.openBuys)], clock: Math.round(d.clock * 10) / 10, month: d.month, now: rows(d.now), last: rows(d.last), local: d.local, harvested: Math.round(d.harvested) };
  }
  // Hibás vagy hiányzó adat helyett nullából indul.
  function read(v) {
    const d = blank(), num = (x, max = 1e6) => Number.isFinite(x) && x > 0 ? Math.min(max, x) : 0;
    if (!v || typeof v !== 'object') return d;
    d.auto = v.auto !== false;
    if (Array.isArray(v.stores)) for (const e of v.stores) {
      if (!Array.isArray(e) || !Number.isInteger(e[0]) || !e[1] || typeof e[1] !== 'object') continue;
      d.stores.set(e[0], Object.fromEntries(Object.keys(ITEMS).filter(g => num(e[1][g])).map(g => [g, num(e[1][g], 2000)])));
    }
    for (const g of Object.keys(WANTED)) if (num(v.quota?.[g])) d.quota[g] = num(v.quota[g], 1e4);
    for (const k of ['sales', 'buys']) if (Array.isArray(v[k])) d[k] = d[k].map((_, i) => num(v[k][i], 1e8));
    d.openSales = num(v.open?.[0], 1e8); d.openBuys = num(v.open?.[1], 1e8);
    d.clock = num(v.clock, 19.9);
    d.month = Number.isInteger(v.month) ? v.month : null;
    for (const k of ['now', 'last']) for (const g of Object.keys(ITEMS)) if (v[k]?.[g]) d[k][g] = Object.fromEntries(['made', 'used', 'sold', 'bought'].map(c => [c, num(v[k][g][c])]));
    d.local = num(v.local); d.harvested = num(v.harvested, 1e9);
    return d;
  }
  const sum = list => list.reduce((a, b) => a + b, 0);

  return {
    ITEMS, KINDS, LOAD, fields, richness, yieldOf, fits, info, label, table, save, read, blank, trouble, exportPrice, cargoLink,
    income: () => sum(data().sales), imports: () => sum(data().buys),
    get auto() { return data().auto; }, set auto(v) { data().auto = !!v; },
    get count() { return sites.length; }, get hauls() { return hauls.size; },
    get local() { return data().local; }, get harvested() { return data().harvested; },
  };
})();
