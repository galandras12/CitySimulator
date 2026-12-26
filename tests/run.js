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
