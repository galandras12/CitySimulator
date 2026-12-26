'use strict';
/* Automata tesztek valódi böngészőben (Playwright): node tests/run.js [szűrő]
   Minden teszt friss, üres várossal indul; az oldalon keletkező hiba is bukás. */
const path = require('path'), assert = require('assert');
const { chromium } = require('playwright');
const PAGE = 'file://' + path.join(__dirname, '..', 'index.html');

async function open(browser, o = {}) {
  const ctx = await browser.newContext(o.context || { viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await p.goto(PAGE);
  await p.click(`#langDialog [data-lang=${o.lang || 'hu'}]`);
  await p.click('#changelogDialog [value=ok]');
  await p.fill('#newDialog [name=city]', 'Teszt');
  await p.check(`#newDialog [value=${o.size || 'small'}]`);
  await p.check(`#newDialog [name=terrain][value=${o.terrain || 'flat'}]`);
  await p.check('#newDialog [name=relief][value=flat]');
  await p.check('#newDialog [name=creative]');
  if (o.extreme) await p.check('#newDialog [name=extreme]');
  await p.uncheck('#newDialog [name=tutorial]');
  await p.click('#newDialog [value=ok]');
  await p.waitForFunction(() => City.state.name === 'Teszt');
  return { p, ctx, errors };
}
// Kisváros a bevezető út végén, felgyorsítva addig, amíg lakói lesznek.
const town = p => p.evaluate(() => {
  const [ex, ey] = City.state.entry, cx = City.W / 2 | 0, cy = City.H / 2 | 0;
  const road = (a, b, type) => City.addPath(City.line({ x: a[0], y: a[1] }, { x: b[0], y: b[1] }), type);
  City.begin();
  road([ex, ey], [cx, cy], 'main');
  for (const dy of [-6, 0, 6]) road([cx - 15, cy + dy], [cx + 15, cy + dy], 'side');
  for (const dx of [-15, 0, 15]) road([cx + dx, cy - 6], [cx + dx, cy + 6], 'side');
  City.addZone({ x: cx - 14, y: cy - 5 }, { x: cx - 1, y: cy - 1 }, 'res');
  City.addZone({ x: cx + 1, y: cy - 5 }, { x: cx + 14, y: cy - 1 }, 'com');
  City.addZone({ x: cx - 14, y: cy + 1 }, { x: cx + 14, y: cy + 5 }, 'res');
  City.commit();
  Sim.sync();
  for (let i = 0; i < 2500; i++) Sim.update(.1);
});

const TESTS = {
  async 'fordítás: minden szöveg megvan magyarul és angolul'(b) {
    const { p, errors } = await open(b);
    const missing = await p.evaluate(() => {
      const keys = [...document.querySelectorAll('*')].flatMap(e => Object.entries(e.dataset).filter(([k]) => k.startsWith('i18n')).map(([, v]) => v));
      const out = [];
      for (const lang of ['hu', 'en']) { I18N.set?.(lang); for (const k of new Set(keys)) if (I18N.t(k) === k || I18N.t(k) === undefined) out.push(`${lang}:${k}`); }
      return out;
    });
    assert.deepStrictEqual(missing, []);
    return errors;
  },
  async 'város: beköltöznek, a mentés visszatöltve ugyanaz'(b) {
    const { p, errors } = await open(b);
    await town(p);
    const r = await p.evaluate(() => {
      const text = () => JSON.stringify({ ...City.serialize(), savedAt: 0 });
      const population = Sim.stats().population, a = text();
      City.load(JSON.parse(a));
      return { population, same: a === text() };
    });
    assert(r.population > 20, `lakosság: ${r.population}`);
    assert(r.same, 'a visszatöltött mentés eltér');
    return errors;
  },
  async 'szerkesztés: véletlen műveletek visszavonhatók és betölthetők'(b) {
    const { p, errors } = await open(b, { terrain: 'river' });
    const r = await p.evaluate(() => {
      let seed = 12345;
      const R = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
      const cell = () => ({ x: 20 + R(40), y: 15 + R(40) }), out = { undo: 0, load: [] };
      const parts = () => { const d = City.serialize(), o = {}; for (const k of ['roads', 'zones', 'structures', 'roundabouts', 'lights', 'oneway', 'overpasses', 'busLanes', 'bikeways', 'levees', 'trams', 'rails']) o[k] = JSON.stringify([...(d[k] || [])].map(v => JSON.stringify(v)).sort()); return o; };
      const TYPES = ['street', 'side', 'big', 'main', 'multilane', 'highway', 'rail', 'tram'];
      for (let n = 0; n < 500; n++) {
        const before = JSON.stringify(parts()), a = cell(), c = cell();
        if (R(2)) c.x = a.x; else c.y = a.y;
        City.begin();
        const kind = R(9);
        if (kind < 4) City.addPath(City.line(a, c), TYPES[R(8)]);
        else if (kind === 4) City.toggleRoundabout(a);
        else if (kind === 5) City.toggleLight(a);
        else if (kind === 6) City.setLane(City.line(a, c), R(2) ? 'busLanes' : 'bikeways');
        else if (kind === 7) City.toggleOverpass(a);
        else City.addZone(a, { x: a.x + R(6), y: a.y + R(6) }, 'res');
        const version = City.state.version, done = City.commit();
        if (done.ok && City.canUndo() && JSON.stringify(parts()) !== before && n % 5 === 0) { City.undo(); if (JSON.stringify(parts()) !== before) out.undo++; City.redo(); }
        if (n % 20 === 0) { const x = parts(); City.load(JSON.parse(City.saveText())); Sim.reset(); const y = parts(); for (const k in x) if (x[k] !== y[k]) out.load.push(k); }
      }
      return out;
    });
    assert.deepStrictEqual(r, { undo: 0, load: [] });
    return errors;
  },
  async 'extrém mód: a zajló katasztrófa túléli az újratöltést és a kikapcsolást'(b) {
    const { p, errors } = await open(b, { extreme: true });
    await town(p);
    const r = await p.evaluate(() => {
      const sign = a => a && [a.type, a.level, a.phase, Math.round(a.t), a.lost, a.hurt.size].join();
      Disasters.start('storm', 3);
      for (let i = 0; i < 600; i++) Sim.update(.1);
      const before = sign(Disasters.active);
      City.load(JSON.parse(City.saveText()));
      Sim.reset();
      const after = sign(Disasters.active);
      Disasters.setOn(false);
      const still = !!Disasters.active;
      for (let i = 0; i < 2500 && Disasters.active; i++) Sim.update(.1);
      return { before, after, still, over: !Disasters.active, count: Disasters.count };
    });
    assert(r.before.startsWith('storm,3,hit'), r.before);
    assert.strictEqual(r.after, r.before);
    assert(r.still && r.over && r.count === 1, JSON.stringify(r));
    return errors;
  },
  async 'forgalom: az autók kikerülik a dugót, a busz és a szirénázó nem'(b) {
    const { p, errors } = await open(b);
    const r = await p.evaluate(() => {
      const road = (a, c) => City.addPath(City.line({ x: a[0], y: a[1] }, { x: c[0], y: c[1] }), 'side'), id = (x, y) => y * City.W + x;
      City.begin();
      road([30, 30], [60, 30]); road([30, 30], [30, 34]); road([30, 34], [60, 34]); road([60, 34], [60, 30]);
      City.commit();
      Sim.sync();
      const from = id(31, 30), to = id(59, 30), detour = live => Sim.findRoute(from, to, false, false, live).some(s => s.node === id(45, 34));
      const before = detour(1);
      let during = false;
      for (let i = 0; i < 400; i++) {
        if (i % 8 === 0) for (let k = 0; k < 3; k++) { const m = Sim.launch({ kind: 'car', body: 'sedan', color: '#f00', from, to }); if (m) m.factor = k ? 1.2 : .12; }
        Sim.update(.1);
        during ||= detour(1);
      }
      return { before, during, bus: detour(0), siren: detour(2) };
    });
    assert.deepStrictEqual(r, { before: false, during: true, bus: false, siren: false });
    return errors;
  },
  async 'csomópont: minden irányba át lehet hajtani, visszavonható és menthető'(b) {
    const { p, errors } = await open(b);
    const r = await p.evaluate(() => {
      const road = (a, c, type) => City.addPath(City.line({ x: a[0], y: a[1] }, { x: c[0], y: c[1] }), type), id = (x, y) => y * City.W + x, X = 40, Y = 30, n = id(X, Y);
      City.begin();
      road([X - 8, Y], [X + 8, Y], 'highway'); road([X, Y - 8], [X, Y + 8], 'side');
      City.commit();
      const ends = [id(X - 7, Y), id(X + 7, Y), id(X, Y - 7), id(X, Y + 7)];
      const links = () => { Sim.sync(); return ends.flatMap(a => ends.map(c => a !== c && !!Sim.findRoute(a, c))).filter(Boolean).length; };
      City.begin(); City.toggleOverpass({ x: X, y: Y }); City.commit();
      const over = links();
      City.begin(); City.toggleInterchange({ x: X, y: Y }); City.commit();
      const clover = links();
      // végig is ér rajta mindenki, ugrás nélkül
      let arrived = 0, jump = 0;
      for (const a of ends) for (const c of ends) if (a !== c) { const m = Sim.launch({ kind: 'car', body: 'sedan', color: '#f00', from: a, to: c }); m.onArrive = () => arrived++; m.pts.forEach((q, i) => { if (i) jump = Math.max(jump, Math.hypot(q.x - m.pts[i - 1].x, q.y - m.pts[i - 1].y)); }); }
      for (let i = 0; i < 600; i++) Sim.update(.1);
      City.load(JSON.parse(City.saveText())); Sim.reset();
      const kept = City.state.interchanges.has(n), loaded = links();
      City.begin(); road([X + 1, Y], [X + 1, Y + 5], 'street'); City.commit();   // leágazás a rámpánál
      const pruned = !City.state.interchanges.size;
      City.undo();
      return { over, clover, arrived, jump: jump < 60, kept, loaded, pruned, back: City.state.interchanges.has(n) };
    });
    assert.deepStrictEqual(r, { over: 4, clover: 12, arrived: 12, jump: true, kept: true, loaded: 12, pruned: true, back: true });
    return errors;
  },
  async 'komp: átviszi az utast, ha a szárazföldi út hosszabb'(b) {
    const { p, errors } = await open(b);
    const r = await p.evaluate(() => {
      const road = (a, c) => City.addPath(City.line({ x: a[0], y: a[1] }, { x: c[0], y: c[1] }), 'side'), W = City.W;
      // a véletlen helyen érkező bevezető út ne essen a kikötők helyére
      for (const k of ['roads', 'fixed']) City.state[k].clear();
      City.begin();
      for (let y = 28; y <= 38; y++) for (let x = 10; x <= 70; x++) City.state.terrain[y * W + x] = City.TERRAIN.WATER;
      City.state.version++;
      road([20, 25], [74, 25]); road([20, 41], [74, 41]); road([74, 25], [74, 41]);
      const piers = [City.placeStructure('ferry', { x: 30, y: 27 }), City.placeStructure('ferry', { x: 30, y: 39 })];
      City.addZone({ x: 24, y: 23 }, { x: 36, y: 24 }, 'res'); City.addZone({ x: 24, y: 42 }, { x: 36, y: 43 }, 'com');
      City.commit();
      Sim.sync();
      for (let i = 0; i < 1500; i++) Sim.update(.1);
      const home = [...Sim.buildings].find(([, q]) => q.type === 'res')[0], shop = [...Sim.buildings].find(([, q]) => q.type === 'com')[0];
      const person = { home, place: home, at: 'home', busy: false }, went = Sim.extensions.some(e => e.ferry?.(person, shop, 'shop'));
      for (let i = 0; i < 2500 && person.busy; i++) Sim.update(.1);
      return { piers, boats: Ferry.boats.length, went, at: person.at, there: person.place === shop, carried: Ferry.carried > 0, trouble: [...Ferry.piers.keys()].map(k => Ferry.trouble(k)) };
    });
    assert.deepStrictEqual(r, { piers: [true, true], boats: 1, went: true, at: 'shop', there: true, carried: true, trouble: [null, null] });
    return errors;
  },
  async 'út nélkül: az épület lerakható, jelzi a hiányt, és utólag bármelyik oldalról beköthető'(b) {
    const { p, errors } = await open(b);
    const r = await p.evaluate(() => {
      const cx = City.W / 2 | 0, cy = City.H / 2 | 0, do_ = fn => { City.begin(); const v = fn(); City.commit(); Sim.sync(); return v; };
      City.state.terrain.fill(0);
      const out = { strict: City.placeStructure('clinic', { x: cx, y: cy + 20 }), sides: [] };
      for (const kind of ['gas', 'school', 'fireBig', 'parkMedium']) for (let side = 0; side < 4; side++) {
        const y = cy + 25, before = City.state.structures.size;
        const ok = do_(() => City.placeStructure(kind, { x: cx, y }, false, true)), key = City.structureAt(cx, y), s = City.state.structures.get(key);
        const cut = !City.linked(key) && Sim.accessNode(key) === null;
        const mx = s.x + (s.w >> 1), my = s.y + (s.h >> 1);
        const [a, z] = [[[mx, s.y + s.h + 6], [mx, my]], [[mx, s.y - 6], [mx, my]], [[s.x + s.w + 6, my], [mx, my]], [[s.x - 6, my], [mx, my]]][side].map(([x, y]) => ({ x, y }));
        do_(() => City.addPath(City.line(a, z), 'side'));
        const joined = City.linked(key) && Sim.accessNode(key) !== null;
        City.undo(); Sim.sync();
        const back = !City.linked(key);
        City.undo(); Sim.sync();
        out.sides.push(ok === true && cut && joined && back && City.state.structures.size === before);
      }
      do_(() => City.placeStructure('gas', { x: cx, y: cy + 25 }, false, true));
      const run = () => { for (let i = 0; i < 30; i++) Sim.update(.1); return Utility.totals.power.supply; };
      const dead = run(), s = City.state.structures.get(City.structureAt(cx, cy + 25));
      do_(() => City.addPath(City.line({ x: s.x - 4, y: s.y - 1 }, { x: s.x + 8, y: s.y - 1 }), 'side'));
      return { ...out, sides: out.sides.every(Boolean), dead, live: run() };
    });
    assert.deepStrictEqual(r, { strict: false, sides: true, dead: 0, live: 2000 });
    return errors;
  },
  async 'havi összesítő: a könyvelés egyezik a pénzzel, az építkezés külön tétel, és kikapcsolható'(b) {
    const { p, errors } = await open(b);
    await town(p);
    const month = () => p.evaluate(() => { const m = City.state.month; for (let i = 0; i < 4000 && City.state.month === m; i++) Sim.update(.1); Sim.update(.1); });
    const card = () => p.evaluate(() => { const c = document.getElementById('monthCard'); return c.hidden ? null : c.textContent; });
    await month();
    const creative = await card();
    // gazdasági módban: a pénz változása = bevétel − kiadás − építés
    const books = await p.evaluate(() => {
      City.state.economy = Economy.fresh();
      const keep = City.state.economy, start = keep.money;
      Sim.update(.1);
      for (let i = 0; i < 300; i++) Sim.update(.1);
      City.begin(); City.addPath(City.line({ x: 3, y: 3 }, { x: 13, y: 3 }), 'side'); City.commit();
      City.begin(); City.addPath(City.line({ x: 3, y: 6 }, { x: 13, y: 6 }), 'side'); City.commit();
      City.undo();
      Economy.refund(500); Economy.refund(-200);
      const k = keep.book, same = Math.abs(keep.money - start - (k.income - k.expense - k.build)) < .01;
      const saved = JSON.stringify(keep.book);
      City.load(JSON.parse(City.saveText())); Sim.reset();
      return { same, build: k.build > 0, kept: JSON.stringify(City.state.economy.book) === saved };
    });
    await month();
    const paid = await card();
    await p.click('#monthCard');
    const budget = await p.evaluate(() => document.getElementById('budgetDialog').open);
    await p.evaluate(() => document.getElementById('budgetDialog').close());
    await p.click('#menuBtn'); await p.click('[data-action=monthly]');
    await month();
    const off = await card();
    assert.ok(/📈 \+.*📉 −.*💰/.test(creative) && creative.includes('Kreatív') && !creative.includes('🏗️'), creative);
    assert.ok(paid.includes('🏗️ −') && !paid.includes('Kreatív'), paid);
    assert.deepStrictEqual({ ...books, budget, off }, { same: true, build: true, kept: true, budget: true, off: null });
    return errors;
  },
  async 'szabadidő: a lakók eljárnak a pályákra, a strand télen zárva van'(b) {
    const { p, errors } = await open(b);
    await town(p);
    const r = await p.evaluate(() => {
      const cx = City.W / 2 | 0, cy = City.H / 2 | 0, put = (kind, y) => { for (let x = cx - 14; x < cx + 14; x++) if (City.placeStructure(kind, { x, y }) === true) return City.idx(City.structureAt?.(x, y)?.x ?? x, City.structureAt?.(x, y)?.y ?? y); return null; };
      City.begin();
      const built = [put('soccer', cy - 9), put('pool', cy - 8), put('restaurant', cy + 7), put('grove', cy + 9)];
      City.commit();
      Emergency.enabled = false;
      const state = City.state;
      state.month = 5;
      let most = 0, trips = 0, summer = 0;
      const seen = new Set(), run = n => { for (let i = 0; i < n; i++) { Sim.update(.1); if (i % 10) continue; for (const m of Sim.movers) if (m.label?.[1] === 'toleisure' && !seen.has(m)) { seen.add(m); trips++; } most = Math.max(most, ...Leisure.venues.map(v => Leisure.guests(v.key))); } };
      run(4800);
      summer = Economy.refresh().income.sights;
      state.month = 0;
      while (Math.abs(Sim.minutes - 720) > 2) Sim.update(.1);
      state.month = 0;
      Seasons.weather = 'clear'; state.snow = 0;
      const pool = [...Sim.buildings.values()].find(q => q.type === 'pool'), winter = Economy.refresh().income.sights;
      const closed = Leisure.closedAt(pool);
      while (Math.abs(Sim.minutes - 1420) > 2) Sim.update(.1);
      const late = Sim.homes.flatMap(([, h]) => h.residents).filter(q => q.at === 'leisure' && !q.busy).length;
      const kinds = () => [...City.state.structures.values()].map(q => q.kind).sort().join(), before = kinds();
      City.load(JSON.parse(City.saveText())); Sim.reset();
      return { built: built.every(q => q !== null), trips: trips > 10, guests: most > 0, closed, seasonal: summer > winter, same: before === kinds(), late };
    });
    assert.deepStrictEqual(r, { built: true, trips: true, guests: true, closed: 'leisureSeason', seasonal: true, same: true, late: 0 });
    return errors;
  },
  async 'posta: a küldemény az elosztón és az automatán át célba ér, és semmi nem vész el'(b) {
    const { p, errors } = await open(b);
    await town(p);
    const r = await p.evaluate(() => {
      const cx = City.W / 2 | 0, cy = City.H / 2 | 0, built = {};
      const put = (kind, y) => { built[kind] = false; for (let x = cx - 14; x < cx + 14 && !built[kind]; x++) built[kind] = City.placeStructure(kind, { x, y }) === true; };
      const before = Economy.report.income.post;
      City.begin();
      put('parcelHub', cy - 9); put('postOffice', cy + 8);
      City.removeZone?.({ x: cx - 9, y: cy + 1 }, { x: cx - 9, y: cy + 1 });
      put('parcelLocker', cy + 7);
      City.commit();
      Sim.sync();
      const seen = new Set();
      for (let i = 0; i < 9600; i++) { Sim.update(.1); if (i % 5 === 0) for (const m of Sim.movers) if (m.label) seen.add(m.label[1]); }
      // a feladott küldemény az elosztóban gyűlik, amíg kamion nem jön érte
      for (let i = 0; i < 20000 && !Post.stats().sent; i++) Sim.update(.1);
      const s = Post.stats(), text = () => JSON.stringify(City.serialize().post), a = text(), stock = JSON.parse(a).stores.every(e => e[1] >= 0 && e[2] >= 0);
      City.load(JSON.parse(City.saveText())); Sim.reset();
      return { built, before, stock, many: s.delivered > 40, sent: s.sent > 0, late: s.late <= s.served * .1, income: Economy.report.income.post > 0,
        trips: ['toHub', 'toAddress', 'toLocker', 'toPost'].filter(k => !seen.has(k)), same: a === text() || [a, text()], info: s };
    });
    const { info, ...rest } = r;
    assert.deepStrictEqual(rest, { built: { parcelHub: true, postOffice: true, parcelLocker: true }, before: 0, stock: true, many: true, sent: true, late: true, income: true, trips: [], same: true }, JSON.stringify([rest, info]));
    return errors;
  },
  async 'parkolási díj: bevételt hoz, és bekerül a mentésbe'(b) {
    const { p, errors } = await open(b);
    await town(p);
    const r = await p.evaluate(() => {
      const free = Council.parking, W = City.W, cx = W / 2 | 0, cy = City.H / 2 | 0;
      City.begin();
      let hall = false;
      for (let x = cx - 14; x < cx + 14 && !hall; x++) hall = City.placeStructure('townHall', { x, y: cy - 8 }) === true;
      City.commit();
      Sim.sync();
      Council.setParking(4);
      let best = 0;
      for (let i = 0; i < 2400; i++) { Sim.update(.1); best = Math.max(best, Economy.report.income.parking); }
      City.load(JSON.parse(City.saveText()));
      return { free, hall, earns: best > 0, fee: Council.parking, shift: Council.parkShift > .4 };
    });
    assert.deepStrictEqual(r, { free: 0, hall: true, earns: true, fee: 4, shift: true });
    return errors;
  },
  async 'felület: semmi nem lóg ki, telefonon elég nagyok a gombok'(b) {
    const errors = [];
    for (const [width, height, lang] of [[320, 568, 'hu'], [390, 844, 'en'], [844, 390, 'hu']]) {
      const { p, ctx, errors: e } = await open(b, { lang, context: { viewport: { width, height }, hasTouch: true, isMobile: true } });
      const r = await p.evaluate(() => {
        const out = [], box = e => { const q = e.getBoundingClientRect(); return q.width && q.height ? q : null; };
        for (const e of document.querySelectorAll('.card')) { const q = box(e); if (q && (q.left < -1 || q.top < -1 || q.right > innerWidth + 1 || q.bottom > innerHeight + 1)) out.push('kilóg: ' + (e.id || e.className)); }
        for (const e of document.querySelectorAll('.tab, #info button')) { const q = box(e); if (q && (q.height < 32 || q.width < 36)) out.push(`kicsi: ${e.id || e.dataset.tab} ${Math.round(q.width)}×${Math.round(q.height)}`); }
        return out;
      });
      assert.deepStrictEqual(r, [], `${width}×${height}`);
      errors.push(...e);
      await ctx.close();
    }
    return errors;
  },
};

(async () => {
  const browser = await chromium.launch(), filter = process.argv[2] || '';
  let failed = 0;
  await Promise.all(Object.entries(TESTS).filter(([name]) => name.includes(filter)).map(async ([name, test]) => {
    const start = Date.now();
    try {
      const errors = await test(browser);
      assert.deepStrictEqual(errors, [], 'hiba az oldalon');
      console.log(`✔ ${name} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
    } catch (e) {
      failed++;
      console.log(`✘ ${name}\n  ${e.message}`);
    }
  }));
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
