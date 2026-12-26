'use strict';
/* Élő lakosság: minden lakott háznak valódi háztartása van, a lakók életkorával.
   Egy játékhónap alatt mindenki egy évet öregszik. Ebből adódik a születés, a halál, a kirepülő
   fiatalok, a be- és elköltözés, az iskolai igény, a munkaerő és a szociális ellátás. */
const People = (() => {
  const { state } = City;
  const MONTH = 240, ROWS = 36, MAX_AGE = 110;
  // intézmény -> kiket lát el (életkor), férőhely, legnagyobb távolság (mező)
  const CARE = {
    creche: { from: 0, to: 2, seats: 40, reach: 16 },
    dayClub: { from: 65, to: 79, seats: 60, reach: 18 },
    elderHome: { from: 80, to: MAX_AGE, seats: 80, reach: 45 },
  };
  const CARE_KINDS = Object.keys(CARE);
  const SCHOOL_AGES = { kindergarten: [3, 5, 1], school: [6, 13, 1], highSchool: [14, 17, 1], university: [18, 22, .45] };
  const EXPECT = 400;                 // ekkora városban már hiányolják a szociális ellátást

  const rnd = (a, b) => a + Math.random() * (b - a), int = (a, b) => Math.floor(rnd(a, b + 1));
  const clean = () => ({ rows: [], now: [0, 0, 0, 0], why: {}, born: 0 });
  const vital = () => state.vital || (state.vital = clean());

  /* --- háztartás --- */
  function household(ages) {
    const h = { ages, kids: 0, workers: 0, seniors: 0, pupil: null, text: null };
    for (const a of ages) if (a < 18) h.kids++; else if (a < 65) h.workers++; else h.seniors++;
    h.pupil = ['school', 'highSchool', 'university'].find(k => ages.some(a => a >= SCHOOL_AGES[k][0] && a <= SCHOOL_AGES[k][1])) || null;
    return h;
  }
  const store = (key, ages) => { const h = household(ages); state.people.set(key, h); return h; };

  // n fő családokra osztva. settled: régóta itt élők (nyugdíjasokkal); különben főleg fiatal beköltözők.
  function families(n, settled) {
    const ages = [];
    while (ages.length < n) {
      const left = n - ages.length, r = Math.random();
      if (r < (settled ? .26 : .06)) { const a = int(65, settled ? 88 : 74); ages.push(a); if (left > 1 && Math.random() < .6) ages.push(Math.max(60, a + int(-5, 3))); }
      else if (r < .42 || left === 1) ages.push(int(19, settled ? 62 : 42));
      else {
        const a = int(24, settled ? 56 : 42);
        ages.push(a, Math.max(20, a + int(-4, 4)));
        for (let k = int(0, 3); k > 0 && ages.length < n; k--) ages.push(int(0, Math.min(18, a - 20)));
      }
    }
    return ages;
  }
  // A ház lakói; ha a mentés még nem ismerte őket, most jönnek létre.
  function of(key) {
    const h = state.people.get(key);
    if (h) return h;
    const b = Sim.buildings.get(key);
    if (!b?.occupied || b.type !== 'res') return null;
    const made = store(key, families(City.residentsOf(key), true));
    state.losses.delete(key);         // 1.5.2-es mentés: a hiányzó lakók már le vannak vonva
    return made;
  }
  // Új család érkezett egy üres házba.
  function settle(key) {
    const n = Math.max(1, Math.round(City.capacityOf(key) * rnd(.65, .95)));
    state.losses.delete(key);
    store(key, families(n, false));
    vital().now[2] += n;
  }

  /* --- elköltözés --- */
  let leaving = new Map();            // ház -> elköltözés oka: akkor indulnak, ha mindenki otthon van
  const because = (reason, n) => { const v = vital(); v.now[3] += n; v.why[reason] = (v.why[reason] || 0) + n; };
  function depart(key) {
    const b = Sim.buildings.get(key), from = Sim.accessNode(key);
    if (Sim.movers.filter(m => m.departing).length >= 4 || !Sim.gateways.length || from === null) return;
    const to = Sim.gateways.find(g => Sim.reachable(from, g));
    if (to === undefined) return;
    Sim.launch({ kind: 'car', body: 'wagon', color: '#8d6e63', from, to, startPos: b.mouth, label: ['fromhome', 'toOutside'], departing: true });
  }
  // Miért rossz itt? A legnagyobb levonás az ok.
  function reason(key, b) {
    let worst = ['rLife', 0];
    for (const f of Develop.factors(key, b)) if (f[1] < worst[1]) worst = f;
    return worst[0];
  }
  function leave(key, why) {
    const b = Sim.buildings.get(key), n = state.people.get(key)?.ages.length ?? 0;
    why ||= reason(key, b);
    if (!Sim.moveOut(key)) return false;
    if (n) { because(why, n); depart(key); }
    leaving.delete(key);
    return true;
  }

  /* --- halál --- */
  function remove(key, h, n) {
    h.ages.splice(n, 1);
    const out = store(key, h.ages);
    vital().now[1]++;
    if (!out.ages.length) leaving.set(key, 'rLife');
  }
  // Váratlan haláleset (például ellátatlan beteg): nagyobb eséllyel idős lakó.
  function lose(key) {
    const h = of(key);
    if (!h?.ages.length) return;
    const weights = h.ages.map(a => .2 + (a / 50) ** 3);
    let r = Math.random() * weights.reduce((s, v) => s + v, 0), n = 0;
    while (n < weights.length - 1 && (r -= weights[n]) > 0) n++;
    remove(key, h, n);
  }

  /* --- egy év egy háztartás életében --- */
  let room = [];                      // házak, ahol van szabad hely: ide költöznek a kirepülő fiatalok
  const spare = key => { const b = Sim.buildings.get(key), h = b?.occupied && state.people.get(key); return !!h && h.ages.length > 0 && !leaving.has(key) && h.ages.length < City.capacityOf(key); };
  function year(key, b) {
    const h = of(key);
    if (!h || leaving.has(key)) return;
    const g = Develop.fields(), i = Develop.centre(b.lot), happy = b.happy ?? 50, v = vital();
    const report = Economy.report, idle = report.workforce ? Math.max(0, report.workforce - report.jobs) / report.workforce : 0;
    let ages = h.ages.map(a => a + 1);

    // halál: 80 éves kor körül gyorsul fel; orvos és idősellátás csökkenti
    const risk = (g.health[i] ? 1 : 1.6) * (Council.on('checkup', key) ? .9 : 1);
    for (let n = ages.length - 1; n >= 0; n--) {
      const a = ages[n], cared = a >= 80 ? served('elderHome', key) : a >= 65 && served('dayClub', key);
      if (a < MAX_AGE && Math.random() >= Math.min(.7, .00005 * Math.exp(.09 * a) * risk * (cared ? .8 : 1))) continue;
      ages.splice(n, 1);
      v.now[1]++;
      Emergency.mourn(key, b);
    }

    // kirepülő fiatalok: másik házba vagy a városon kívülre
    for (let n = ages.length - 1; n >= 0; n--) {
      const a = ages[n];
      if (a < 19 || a > 29 || Math.random() > .25 || !ages.some(x => x >= a + 18)) continue;
      const target = room.length ? Sim.pick(room) : null;
      if (target !== null && target !== key && spare(target)) {
        ages.splice(n, 1);
        store(target, [...state.people.get(target).ages, a]);
      } else if (Math.random() < .25 + idle * .5) { ages.splice(n, 1); because(idle > .25 ? 'rJobs' : 'rHome', 1); }
    }

    // születés: a 20–42 éves párok, ha van hely; jobb környéken és bölcsőde mellett gyakrabban
    const size = City.capacityOf(key), fertile = ages.filter(a => a >= 20 && a <= 42).length;
    const rate = .055 * Math.max(.4, Math.min(1.4, happy / 55)) * (served('creche', key) ? 1.25 : 1) * (Council.on('family', key) ? 1.4 : 1);
    for (let n = fertile > 1 ? fertile : 0; n > 0; n--) if (ages.length < size && Math.random() < rate) { ages.push(0); v.now[0]++; v.born++; }

    // beköltözők a szabad helyekre, ha élhető a környék és kell a városba lakó
    if (ages.length && ages.length < size && happy >= 40 && Economy.allows('res', key) && Math.random() < .6 * Math.max(.3, 1 - 1.5 * idle)) {
      const n = Math.ceil((size - ages.length) * rnd(.2, .6));
      ages = ages.concat(families(n, false));
      v.now[2] += n;
    }
    // szintcsökkenés után a felesleg elköltözik
    while (ages.length > size) { ages.splice(Math.random() * ages.length | 0, 1); because('rHome', 1); }

    const next = store(key, ages);
    if (!ages.length) { leaving.set(key, 'rLife'); return; }
    // az egész család elmegy: elégedetlenség vagy munkanélküliség miatt; a családsegítő sokakat itt tart
    const stay = g.social[i] ? .5 : 1;
    if (Math.random() < Math.max(0, 40 - happy) / 100 * stay) leaving.set(key, reason(key, b));
    else if (next.workers && Math.random() < Math.max(0, idle - .25) * .15 * stay) leaving.set(key, 'rJobs');
  }

  /* --- szociális ellátás: férőhelyek kiosztása házanként --- */
  const places = {};
  let taken = new Map(), needs = {}, turn = 0;
  const served = (kind, key) => !!places[kind]?.has(key);
  const middle = l => [l.x + l.w / 2, l.y + l.h / 2];
  const between = (ages, from, to) => { let n = 0; for (const a of ages) if (a >= from && a <= to) n++; return n; };
  function assign(kind) {
    const { from, to, seats, reach } = CARE[kind], map = new Map(), list = [];
    for (const [k, s] of state.structures) if (s.kind === kind && Sim.accessNode(k) !== null) list.push({ key: k, at: middle(s), left: seats });
    let wanted = 0;
    for (const [key, h] of state.people) {
      const n = between(h.ages, from, to), b = n && Sim.buildings.get(key);
      if (!b) continue;
      wanted += n;
      const [x, y] = middle(b.lot);
      let best = null, far = reach;
      for (const s of list) { const d = Math.hypot(s.at[0] - x, s.at[1] - y); if (s.left >= n && d <= far) { best = s; far = d; } }
      if (best) { best.left -= n; map.set(key, best.key); }
    }
    places[kind] = map;
    for (const s of list) taken.set(s.key, seats - s.left);
    needs[kind] = { wanted, seats: list.length * seats, taken: list.reduce((a, s) => a + seats - s.left, 0) };
  }
  // Az elégedettség tételei egy házra.
  function factors(key) {
    const h = state.people.get(key), out = [];
    if (!h) return out;
    const missing = population >= EXPECT ? -3 : 0;
    if (h.ages.some(a => a <= CARE.creche.to)) out.push(['fCreche', served('creche', key) ? 6 : missing]);
    if (h.seniors) out.push(['fElder', served('dayClub', key) || served('elderHome', key) ? 6 : missing]);
    return out;
  }

  // Házi gondozás: a családsegítő autója időnként idős lakót látogat.
  let visitTimer = 30;
  function homeCare(dt) {
    if ((visitTimer -= dt) > 0) return;
    visitTimer = rnd(25, 60);
    const centres = [...state.structures].filter(([k, s]) => s.kind === 'socialCentre' && Sim.accessNode(k) !== null);
    if (!centres.length) return;
    const [key, s] = Sim.pick(centres), from = Sim.accessNode(key), base = Sim.buildings.get(key);
    const homes = [...state.people].filter(([k, h]) => h.seniors && Sim.accessNode(k) !== null && Math.hypot((k % City.W) - s.x, (k / City.W | 0) - s.y) <= 24);
    if (!homes.length || !base) return;
    const home = Sim.pick(homes)[0], b = Sim.buildings.get(home), to = Sim.accessNode(home);
    if (!b || !Sim.reachable(from, to)) return;
    const look = { kind: 'car', body: 'hatch', color: '#0d9488' };
    const car = Sim.launch({ ...look, from, to, startPos: base.mouth, endPos: b.mouth, label: ['fromCare', 'toSenior'] });
    if (car) car.onArrive = () => Sim.launch({ ...look, from: to, to: from, startPos: b.mouth, endPos: base.mouth, label: ['fromSenior', 'toCare'] });
  }

  /* --- idő --- */
  let pass = null, tick = 0, population = 0, lastMonth = null, summary = null;
  function update(dt) {
    if (!pass) {
      const list = [...Sim.buildings].filter(([, b]) => b.type === 'res' && b.done && b.occupied);
      // betöltés után véletlen helyről indul, hogy a sűrű mentés ne öregítsen egyes házakat jobban
      pass = { list, start: Math.random() * list.length | 0, at: 0, part: 0 };
    }
    pass.part += dt / MONTH;
    const end = Math.min(pass.list.length, Math.floor(pass.part * pass.list.length));
    for (; pass.at < end; pass.at++) {
      const [key, b] = pass.list[(pass.start + pass.at) % pass.list.length];
      if (Sim.buildings.get(key) === b && b.occupied) year(key, b);
    }
    if (pass.part >= 1) pass = null;

    homeCare(dt);
    if ((tick += dt) < 1) return;
    tick = 0;
    summary = null;
    for (const [key, why] of leaving) if (!Sim.buildings.get(key)?.occupied) leaving.delete(key); else leave(key, why);
    if (turn === 0) for (const k of taken.keys()) if (!state.structures.has(k)) taken.delete(k);
    if (turn < CARE_KINDS.length) assign(CARE_KINDS[turn]);
    else {
      population = 0;
      room = [];
      for (const [key, h] of state.people) { population += h.ages.length; if (spare(key)) room.push(key); }
    }
    turn = (turn + 1) % (CARE_KINDS.length + 1);
    if (lastMonth === null) lastMonth = state.month;
    if (state.month !== lastMonth) { lastMonth = state.month; close(); }
  }
  // Hónapzárás: a napló egy sora [hónap, lakosság, születés, halál, be-, elköltözés, okok].
  function close() {
    const v = vital();
    v.rows.push([state.month - 1, count().population, ...v.now, v.why]);
    if (v.rows.length > ROWS) v.rows.shift();
    v.now = [0, 0, 0, 0];
    v.why = {};
  }
  function reset() {
    leaving = new Map(); taken = new Map(); room = []; needs = {}; pass = summary = lastMonth = null;
    for (const k of CARE_KINDS) delete places[k];
    turn = tick = population = 0;
    visitTimer = 30;
  }

  /* --- összesítés --- */
  const BANDS = [0, 10, 20, 30, 40, 50, 60, 70, 80];
  function count() {
    if (summary) return summary;
    const bands = BANDS.map(() => 0), out = { population: 0, kids: 0, workers: 0, seniors: 0, bands, average: 0 };
    for (const [key, b] of Sim.buildings) {
      if (b.type !== 'res' || !b.done || !b.occupied) continue;
      const h = of(key);
      out.kids += h.kids; out.workers += h.workers; out.seniors += h.seniors;
      for (const a of h.ages) { out.population++; out.average += a; bands[Math.min(8, a / 10 | 0)]++; }
    }
    out.average = out.population ? out.average / out.population : 0;
    return (summary = out);
  }
  // Az utolsó n lezárt hónap és a folyó hónap összege.
  function totals(n) {
    const v = vital(), sum = [...v.now], why = { ...v.why };
    for (const row of n ? v.rows.slice(-n) : []) { for (let k = 0; k < 4; k++) sum[k] += row[k + 2]; for (const [r, c] of Object.entries(row[6])) why[r] = (why[r] || 0) + c; }
    return { born: sum[0], died: sum[1], came: sum[2], left: sum[3], why: Object.entries(why).sort((a, b) => b[1] - a[1]) };
  }

  /* --- mentés: életkoronként két jegy, 36-os számrendszerben --- */
  const encode = h => h.text ??= h.ages.map(a => a.toString(36).padStart(2, '0')).join('');
  const save = () => [...state.people].filter(([k]) => state.lots.has(k)).map(([k, h]) => [k, encode(h)]);
  // Ellenőrzött visszaolvasás; hibás adatnál kivételt dob.
  function read(list, cellIndex) {
    return new Map(list.map(item => {
      if (!Array.isArray(item) || typeof item[1] !== 'string' || item[1].length > 200 || !/^([0-3][0-9a-z])*$/.test(item[1])) throw new Error('errData');
      return [cellIndex(item[0]), household((item[1].match(/../g) || []).map(s => Math.min(MAX_AGE, parseInt(s, 36))))];
    }));
  }
  function readVital(data) {
    const out = clean(), n = v => Number.isFinite(v) && v >= 0 ? Math.round(v) : 0;
    if (!data || typeof data !== 'object') return out;
    const reasons = o => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k, v]) => /^\w{1,20}$/.test(k) && n(v)).slice(0, 30).map(([k, v]) => [k, n(v)]));
    if (Array.isArray(data.rows)) out.rows = data.rows.filter(Array.isArray).slice(-ROWS).map(r => [...[0, 1, 2, 3, 4, 5].map(k => n(r[k])), reasons(r[6])]);
    if (Array.isArray(data.now)) out.now = [0, 1, 2, 3].map(k => n(data.now[k]));
    out.why = reasons(data.why);
    out.born = n(data.born);
    return out;
  }

  Sim.extensions.push({ update, reset });

  return {
    CARE, CARE_KINDS, BANDS, of, settle, leave, lose, factors, served, count, totals, save, read, readVital, clean,
    pupils: (key, kind) => { const h = of(key), [from, to, share] = SCHOOL_AGES[kind]; return h ? between(h.ages, from, to) * share : 0; },
    pupil: key => state.people.get(key)?.pupil ?? null,
    // a k. látható felnőtt dolgozik-e, vagy már nyugdíjas
    works: (key, k) => { const h = state.people.get(key); return !h || h.workers > k; },
    history: () => vital().rows,
    born: () => vital().born,
    care: () => CARE_KINDS.map(kind => ({ kind, wanted: 0, seats: 0, taken: 0, ...needs[kind] })),
    seats: key => ({ used: taken.get(key) || 0, total: CARE[state.structures.get(key)?.kind]?.seats || 0 }),
    // idős városban több a beteg
    sickness: () => { const c = count(); return c.population ? .7 + 1.8 * c.seniors / c.population : 1; },
    leaving: () => leaving.size,
    _year: year, _assign: () => CARE_KINDS.forEach(assign),
  };
})();
