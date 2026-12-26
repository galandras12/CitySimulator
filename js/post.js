'use strict';
/* Posta és csomagszállítás. A küldemény kívülről (autópálya, reptér, teherkikötő, teherpályaudvar) kamionnal
   az elosztóba jön, onnan a postára, majd futárral a címzetthez vagy csomagautomatába.
   A futárok a feladott küldeményt is elhozzák; ezt az elosztó kamionja viszi ki a városból.
   A készlet végig követett: ami nincs raktáron, azt nem lehet kézbesíteni. */
const Post = (() => {
  const { state } = City;
  const DAY = 240, MONTH = 240, PERIOD = 400;          // PERIOD: ennyi idő alatt gyűlik össze egy átlagos ház egy küldeménye
  const PRICE = 3;                                     // € kézbesített vagy elvitt küldeményenként, alap díjnál
  const LATE = 360, LOOK = 1;
  const MAX_VANS = 30, MAX_WALKERS = 15;
  // reach: kiszolgált sugár (mező), units: futárok, stock: raktár, order: ez alatt rendel, batch: egy szállítmány
  const KINDS = {
    postOffice: { reach: 20, units: ['post', 'bike'], stock: 80, order: 30, batch: 30 },
    parcelHub: { reach: 40, units: ['post', 'post', 'post', 'post', 'post', 'post'], stock: 400, order: 200, batch: 100 },
    parcelLocker: { reach: 8, units: [], stock: 40 },
  };
  const ROUNDS = { post: { stops: 12, load: 30, reach: Infinity }, bike: { stops: 6, load: 8, reach: 9 } };
  const COLOR = '#f59e0b';
  const RUSH = [.9, .9, 1, 1, 1, .9, .8, .8, 1, 1.1, 1.4, 1.8];   // havi forgalom: novemberi akciók, karácsony

  const blank = () => ({ stores: new Map(), pay: Array(12).fill(0), open: 0, clock: 0, delivered: 0, sent: 0, wait: 0 });
  const data = () => state.post || (state.post = blank());
  const store = key => data().stores.get(key);

  let sites = [], units = new Map(), rounds = new Set(), hauls = new Set(), walks = new Set(), waits = new Map();
  let ghosts = [], homes = new Map(), stale = true, tick = 0, now = { waiting: 0, late: 0, served: 0, quality: 0 };

  const cell = b => Develop.centre(b.lot);
  const dist = (a, b) => Math.hypot(a % City.W - b % City.W, (a / City.W | 0) - (b / City.W | 0));
  // Térbeli rács, hogy nagy városban is csak a közeli címeket kelljen megnézni; az elemek helye: at.
  const TILE = 12;
  function tiles(list) {
    const map = new Map();
    for (const s of list) {
      const id = (s.at / City.W / TILE | 0) * 1000 + (s.at % City.W / TILE | 0), t = map.get(id);
      if (t) t.push(s); else map.set(id, [s]);
    }
    return map;
  }
  function within(map, at, reach) {
    const x = at % City.W, y = at / City.W | 0, out = [];
    for (let j = Math.max(0, (y - reach) / TILE | 0); j <= (y + reach) / TILE; j++) for (let i = Math.max(0, (x - reach) / TILE | 0); i <= (x + reach) / TILE; i++)
      for (const s of map.get(j * 1000 + i) || []) if (dist(at, s.at) <= reach) out.push(s);
    return out;
  }
  const ready = key => !!Sim.buildings.get(key)?.done && Sim.accessNode(key) !== null && !Disasters.flooded(key);
  const receives = b => b.done && !b.structure && (b.type !== 'res' || b.occupied);
  const earn = n => { data().open += n * PRICE * Council.ratio('post'); };

  /* --- állomások --- */
  function sync() {
    const d = data();
    sites = [...state.structures].filter(([, s]) => KINDS[s.kind]).map(([key, s]) => ({ key, kind: s.kind, def: KINDS[s.kind] }));
    const alive = new Set(sites.map(s => s.key));
    for (const key of d.stores.keys()) if (!alive.has(key)) d.stores.delete(key);
    for (const { key, def } of sites) {
      if (!d.stores.has(key)) d.stores.set(key, { in: 0, out: 0 });
      const b = Sim.buildings.get(key);
      if (b && units.get(key)?.b !== b) {
        units.set(key, { b, list: def.units.map((body, n) => ({ body, busy: false, slot: body === 'bike' ? null : b.slots[n] || null })) });
        for (const u of units.get(key).list) stand(u);
      }
    }
    for (const key of units.keys()) if (!alive.has(key)) units.delete(key);
    stale = true;
  }
  const stand = u => { if (u.slot) u.slot.car = u.busy ? null : { body: 'post', color: COLOR }; };

  // Melyik ház melyik automatához tartozik (a legközelebbihez).
  function assign() {
    stale = false;
    homes = new Map();
    const lockers = sites.filter(s => s.kind === 'parcelLocker' && ready(s.key)).map(s => ({ key: s.key, at: cell(Sim.buildings.get(s.key)) }));
    if (!lockers.length) return;
    const map = tiles(lockers);
    for (const [key, b] of Sim.buildings) {
      if (b.structure || b.type !== 'res') continue;
      const at = cell(b), near = within(map, at, KINDS.parcelLocker.reach);
      if (near.length) homes.set(key, near.reduce((p, q) => dist(q.at, at) < dist(p.at, at) ? q : p).key);
    }
  }

  /* --- küldemények --- */
  const flow = () => RUSH[Seasons.month()] * Council.appeal('post') / PERIOD;
  function rate(key, b) {
    const size = b.type === 'res' ? .5 + City.residentsOf(key) / 8 : b.type === 'com' ? 1.3 : .8;
    return Math.min(3, size);
  }
  // Gyűlnek a küldemények a lefedett házaknak; közben összeáll a kézbesítendők listája.
  function gather(dt) {
    const cover = Develop.fields().post, list = [], stat = { waiting: 0, late: 0, served: 0, quality: 0 };
    const grow = flow() * dt;
    let all = 0;
    for (const [key, b] of Sim.buildings) {
      if (!receives(b)) continue;
      all++;
      if (!cover[cell(b)]) { b.mail = 0; b.mailAt = null; continue; }
      b.mail = Math.min(6, (b.mail || 0) + rate(key, b) * grow);
      stat.served++;
      if (b.mail < 1) { b.mailAt = null; continue; }
      b.mailAt ??= Sim.now;
      stat.waiting += Math.floor(b.mail);
      if (late(b)) stat.late++;
      if (!b.mailed && !(b.mailWait > Sim.now)) list.push({ key, b, n: Math.floor(b.mail) });
    }
    stat.quality = all ? (stat.served - stat.late) / all : 0;
    now = stat;
    return list;
  }
  const late = b => b.mailAt !== null && b.mailAt !== undefined && Sim.now - b.mailAt > LATE;

  function hand(stop, round) {
    const { b, key, n } = stop;
    if (stop.locker) {
      const s = store(key), space = s ? Math.max(0, KINDS.parcelLocker.stock - s.in) : 0, put = Math.min(n, space);
      if (s) s.in += put;
      round.load -= put;
      return;
    }
    round.load -= n;
    receive(b, n);
    // feladott küldemény: a webáruházak sokat adnak fel
    round.out += b.type === 'com' ? 1 + (Math.random() < .5) : b.type === 'ind' ? 1 : +(Math.random() < .3);
  }
  function receive(b, n) {
    const d = data(), days = (Sim.now - (b.mailAt ?? Sim.now)) / DAY;
    d.wait = d.delivered ? d.wait + (days - d.wait) * .03 : days;
    d.delivered += n;
    earn(n);
    b.mail = Math.max(0, (b.mail || 0) - n);
    b.mailAt = b.mail >= 1 ? Sim.now : null;
  }

  /* --- futárok --- */
  const release = stop => { stop.b.mailed = false; };
  // Körút: a legrégebben várótól indul, majd mindig a legközelebbi következő címre megy.
  function plan(site, unit, map, offices) {
    const r = ROUNDS[unit.body], b = Sim.buildings.get(site.key), home = cell(b), reach = Math.min(site.def.reach, r.reach), hub = site.kind === 'parcelHub';
    const near = within(map, home, reach).filter(s => !s.b.mailed);
    if (!near.length) return null;
    const urgency = s => (s.locker ? 2 : 0) + s.b.mail - (hub && (s.office ??= within(offices, s.at, KINDS.postOffice.reach).length > 0) ? 1 : 0) + (late(s.b) ? 2 : 0);
    let at = near.reduce((p, q) => urgency(q) > urgency(p) ? q : p), left = Math.min(r.load, store(site.key).in);
    const stops = [], pool = new Set(near);
    while (at && left > 0 && stops.length < r.stops) {
      pool.delete(at);
      const n = Math.min(at.n, left);
      stops.push({ key: at.key, b: at.b, n, locker: at.locker });
      left -= n;
      let next = null, best = 14;
      for (const s of pool) { const d = dist(at.at, s.at); if (d < best) { best = d; next = s; } }
      at = next;
    }
    return stops;
  }
  function depart(site, unit, stops) {
    const load = stops.reduce((n, s) => n + s.n, 0), round = { site: site.key, unit, stops, load, out: 0, due: null, home: store(site.key) };
    const start = Sim.accessNode(site.key);
    for (const s of stops) s.b.mailed = true;
    round.home.in -= load;
    unit.busy = true;
    rounds.add(round);
    let shown = 0;
    for (const x of rounds) if (x.due === null) shown++;
    // nagy forgalomnál a kör láthatatlanul megy végig
    if (shown > MAX_VANS || Sim.crowded()) {
      if (!Sim.findRoute(start, Sim.accessNode(stops[0].key))) { finish(round); return; }
      round.due = Sim.now + 25 + stops.length * 4;
      ghosts.push(round);
    } else drive(round, start, site.key);
    stand(unit);
  }
  function drive(round, node, from) {
    const src = Sim.buildings.get(from), kind = round.unit.body;
    const go = (key, label) => {
      const b = Sim.buildings.get(key), to = Sim.accessNode(key);
      return b && to !== null ? Sim.launch({ kind, body: kind, color: COLOR, from: node, to, startPos: src?.mouth, endPos: b.mouth, label }) : null;
    };
    const first = from === round.site ? 'fromPost' : 'fromMailRound';
    while (round.stops.length) {
      const stop = round.stops[0], mover = Sim.buildings.get(stop.key) === stop.b ? go(stop.key, [first, stop.locker ? 'toLocker' : 'toAddress']) : null;
      if (!mover) { round.stops.shift(); release(stop); stop.b.mailWait = Sim.now + 30; continue; }
      mover.onArrive = () => {
        round.stops.shift();
        release(stop);
        if (Sim.buildings.get(stop.key) === stop.b) hand(stop, round);
        drive(round, mover.end, stop.key);
      };
      return;
    }
    const back = from !== round.site && Sim.buildings.has(round.site) ? go(round.site, ['fromMailRound', 'toPost']) : null;
    if (back) back.onArrive = () => finish(round); else finish(round);
  }
  // A kör vége: a kézbesítetlen és a feladott küldemény a raktárba kerül.
  function finish(round) {
    if (!rounds.delete(round)) return;
    round.stops.forEach(release);
    round.stops = [];
    round.home.in += round.load;
    round.home.out += round.out;
    round.unit.busy = false;
    stand(round.unit);
  }

  /* --- utánpótlás --- */
  // Rakomány a (from) helyről a (to) állomásra; a jármű a feladott küldeményekkel tér vissza. null: a városon kívül.
  function supply(from, to, n, body) {
    const gate = Sim.gateways.length ? Sim.pick(Sim.gateways) : null, node = key => key === null ? gate : Sim.accessNode(key), [a, b] = [node(from), node(to)];
    if (a === null || b === null || !Sim.findRoute(a, b)) return false;
    const target = store(to), h = { to, from, target, n, out: 0, due: null, site: from !== null && store(from) ? from : null };
    const place = (key, dir) => key === null ? dir + 'Outside' : store(key) ? dir + 'Hub' : dir + 'Cargo';
    const arrive = () => {
      target.in += h.n;
      h.n = 0;
      h.out = target.out;
      target.out = 0;
    };
    const home = () => {
      if (!hauls.delete(h)) return;
      if (h.site !== null && store(h.site)) store(h.site).out += h.out;
      else { data().sent += h.out; earn(h.out); }
    };
    hauls.add(h);
    if (h.site !== null) store(from).in -= n;
    const trip = (start, end, s, e, label) => Sim.launch({ kind: 'post', body, color: COLOR, from: start, to: end, startPos: s === null ? undefined : Sim.buildings.get(s)?.mouth, endPos: e === null ? undefined : Sim.buildings.get(e)?.mouth, label });
    const mover = Sim.crowded() ? null : trip(a, b, from, to, [place(from, 'from'), place(to, 'to')]);
    if (!mover) { h.due = Sim.now + 30; h.done = () => { arrive(); home(); }; return true; }
    mover.onArrive = () => {
      arrive();
      const back = trip(mover.end, a, to, from, [place(to, 'from'), place(from, 'to')]);
      if (back) back.onArrive = home; else home();
    };
    return true;
  }
  const incoming = key => { let n = 0; for (const h of hauls) if (h.to === key) n += h.n; return n; };
  // Honnan jön a távolsági küldemény? Ha van teherforgalmi kapcsolat, a fele onnan.
  function origins() {
    const out = Sim.gateways.length ? [null] : [];
    for (const [key, s] of state.structures) {
      const works = s.kind === 'cargoTerminal' ? Rail.trains.some(x => x.cargo) : ['airport', 'airportSmall', 'cargoPort'].includes(s.kind) && !Ports.trouble(key);
      if (works && ready(key)) out.push(key);
    }
    return out;
  }
  function restock(site) {
    const { key, def, kind } = site, s = store(key);
    if (!def.order || !ready(key) || waits.get(key) > Sim.now) return;
    const coming = incoming(key);
    // sok feladott küldeményért akkor is jön jármű, ha még van készlet
    const full = s.out >= def.batch * .4 && ![...hauls].some(h => h.to === key);
    if ((s.in + coming >= def.order && !full) || (coming && kind === 'postOffice')) return;
    const room = Math.max(0, def.stock - s.in - coming);
    if (kind === 'postOffice') {
      const at = cell(Sim.buildings.get(key)), hubs = sites.filter(h => h.kind === 'parcelHub' && ready(h.key)).sort((p, q) => dist(at, cell(Sim.buildings.get(p.key))) - dist(at, cell(Sim.buildings.get(q.key))));
      for (const h of hubs) if (store(h.key).in >= def.batch && supply(h.key, key, Math.min(room, def.batch), 'truck')) { waits.delete(key); return; }
      if (hubs.length && (s.in > 0 || full)) return;             // megvárja, amíg az elosztó kap árut
    }
    const list = origins(), first = Sim.pick(list.length ? list : [null]);
    // elosztó nélkül csak kis tételben jön a küldemény
    const n = Math.min(room, kind === 'parcelHub' ? def.batch : 20), body = kind === 'parcelHub' ? 'semi' : 'truck';
    if ([first, ...list.filter(o => o !== first)].some(o => (o !== null || Sim.gateways.length) && supply(o, key, n, body))) waits.set(key, 0);
    else waits.set(key, Sim.now + 8);
  }

  /* --- csomagautomata: a lakó gyalog megy érte --- */
  function pickUp(key, b, lockerKey) {
    const s = store(lockerKey), n = Math.min(Math.floor(b.mail), s.in);
    if (n < 1) return;
    s.in -= n;
    b.mailed = true;
    const w = { key, b, n, locker: lockerKey, due: null, store: s };
    walks.add(w);
    const done = () => {
      if (!walks.delete(w)) return;
      b.mailed = false;
      if (Sim.buildings.get(key) === b) receive(b, n); else s.in += n;
    };
    w.done = done;
    const box = Sim.buildings.get(lockerKey), go = (x, y, p, q, label) => Sim.launch({ kind: 'walk', color: '#7c3aed', from: x, to: y, startPos: p.mouth, endPos: q.mouth, label });
    const out = walks.size <= MAX_WALKERS ? go(Sim.accessNode(key), Sim.accessNode(lockerKey), b, box, ['fromhome', 'toLocker']) : null;
    if (!out) { w.due = Sim.now + 20; return; }
    out.onArrive = () => {
      const back = go(out.end, Sim.accessNode(key), box, b, ['fromLocker', 'tohome']);
      if (back) back.onArrive = done; else done();
    };
  }

  /* --- fő ciklus --- */
  const working = () => Sim.minutes >= 420 && Sim.minutes < 1140;         // 7–19 óra
  function update(dt) {
    const d = data();
    for (d.clock += dt; d.clock >= MONTH / 12; d.clock -= MONTH / 12) { d.pay.shift(); d.pay.push(d.open); d.open = 0; }
    if (!sites.length && !hauls.size && !rounds.size) { now = { waiting: 0, late: 0, served: 0, quality: 0 }; return; }
    if ((tick += dt) < LOOK) return;
    const step = tick;
    tick = 0;
    for (const h of [...hauls]) if (h.due !== null && Sim.now >= h.due) h.done();
    for (const w of [...walks]) if (w.due !== null && Sim.now >= w.due) w.done();
    ghosts = ghosts.filter(r => {
      if (Sim.now < r.due) return true;
      for (const s of r.stops) { release(s); if (Sim.buildings.get(s.key) === s.b) hand(s, r); }
      r.stops = [];
      finish(r);
      return false;
    });
    if (stale) assign();
    const waiting = gather(step);
    for (const site of sites) restock(site);
    // automaták: ami bent van, azért jönnek; ami hiányzik, azt a futár viszi
    const wanted = new Map(), doors = [];
    let walkers = 3 + (sites.length >> 2);
    for (const s of waiting) {
      const locker = homes.get(s.key);
      if (locker === undefined || !ready(locker)) { doors.push(s); continue; }
      if (store(locker).in >= 1 && Sim.minutes >= 360 && Sim.minutes < 1320) { if (walkers-- > 0) pickUp(s.key, s.b, locker); }
      else { const w = wanted.get(locker) || { n: 0, mail: 0, at: Infinity }; w.n += s.n; w.at = Math.min(w.at, s.b.mailAt); wanted.set(locker, w); }
    }
    if (!working()) return;
    const free = sites.filter(s => s.def.units.length && ready(s.key) && store(s.key).in >= 1 && idle(s).length);
    if (!free.length) return;
    for (const [key, w] of wanted) {
      const b = Sim.buildings.get(key);
      b.mail = w.n;
      b.mailAt = w.at;
      if (!b.mailed && !(b.mailWait > Sim.now) && w.n >= 2) doors.push({ key, b, n: Math.min(w.n + 4, KINDS.parcelLocker.stock), locker: true });
    }
    const offices = tiles(sites.filter(s => s.kind === 'postOffice' && ready(s.key)).map(s => ({ at: cell(Sim.buildings.get(s.key)) })));
    for (const s of doors) s.at = cell(s.b);
    const map = tiles(doors);
    let budget = 2 + (free.length >> 3);           // nagy városban több kör indul egyszerre
    const turn = Sim.now | 0;
    for (let i = 0; i < free.length && budget > 0; i++) {
      const site = free[(i + turn) % free.length];
      for (const unit of idle(site)) {
        const stops = plan(site, unit, map, offices);
        if (!stops?.length) continue;
        depart(site, unit, stops);
        budget--;
        break;
      }
    }
  }
  // Az induló futárok: áram nélkül az elosztó fele kapacitással válogat, hóban nincs kerékpár.
  function idle(site) {
    const list = units.get(site.key)?.list || [], b = Sim.buildings.get(site.key);
    const cap = site.kind === 'parcelHub' && b.power === false ? list.length / 2 : list.length, busy = list.filter(u => u.busy).length;
    return busy >= cap ? [] : list.filter(u => !u.busy && (u.body !== 'bike' || Seasons.bikeFriendly()));
  }
  function reset() {
    sites = [];
    units = new Map();
    rounds = new Set();
    hauls = new Set();
    walks = new Set();
    waits = new Map();
    ghosts = [];
    homes = new Map();
    stale = true;
    tick = 0;
    now = { waiting: 0, late: 0, served: 0, quality: 0 };
    sync();
  }
  Sim.extensions.push({ sync, update, reset });

  /* --- kijelzés --- */
  // Mi akadályozza a munkát? (fordítási kulcs vagy null)
  function trouble(key) {
    const site = sites.find(s => s.key === key);
    if (!site) return null;
    if (Sim.accessNode(key) === null) return 'gdNoRoad';
    if (site.kind === 'parcelLocker') return Develop.fields().post[cell(Sim.buildings.get(key))] ? null : 'postNoServer';
    if (store(key).in < 1) return incoming(key) ? 'postComing' : 'postNoSupply';
    if (site.kind === 'parcelHub' && Sim.buildings.get(key).power === false) return 'postNoPower';
    return null;
  }
  function info(key) {
    const site = sites.find(s => s.key === key), s = store(key);
    if (!site || !s) return null;
    const list = units.get(key)?.list || [];
    return { kind: site.kind, in: Math.floor(s.in), out: Math.floor(s.out), cap: site.def.stock, busy: list.filter(u => u.busy).length, units: list.length, trouble: trouble(key) };
  }
  const stats = () => {
    const all = [...units.values()].flatMap(u => u.list);
    return { ...now, sites: sites.length, busy: all.filter(u => u.busy).length, units: all.length, delivered: data().delivered, sent: data().sent, wait: data().wait };
  };

  /* --- mentés --- */
  // Ami úton van, a mentésben már raktáron van, így betöltéskor nem vész el.
  function save() {
    const d = data(), stores = new Map([...d.stores].map(([k, s]) => [k, { ...s }])), add = (key, what, n) => { const s = stores.get(key); if (s) s[what] += n; };
    for (const r of rounds) { add(r.site, 'in', r.load); add(r.site, 'out', r.out); }
    for (const h of hauls) { add(h.to, 'in', h.n); add(h.site ?? h.to, 'out', h.out); }
    for (const w of walks) add(w.locker, 'in', w.n);
    if (!stores.size && !d.delivered) return undefined;
    return { stores: [...stores].map(([k, s]) => [k, Math.round(s.in), Math.round(s.out)]), pay: d.pay.map(Math.round), open: Math.round(d.open), clock: Math.round(d.clock * 10) / 10, delivered: d.delivered, sent: d.sent, wait: Math.round(d.wait * 100) / 100 };
  }
  function read(v) {
    const d = blank(), num = (x, max = 1e9) => Number.isFinite(x) && x > 0 ? Math.min(max, x) : 0;
    if (!v || typeof v !== 'object') return d;
    if (Array.isArray(v.stores)) for (const e of v.stores) if (Array.isArray(e) && Number.isInteger(e[0])) d.stores.set(e[0], { in: num(e[1], 999), out: num(e[2], 9999) });
    if (Array.isArray(v.pay)) d.pay = d.pay.map((_, i) => num(v.pay[i], 1e8));
    d.open = num(v.open, 1e8);
    d.clock = num(v.clock, 19.9);
    d.delivered = num(v.delivered);
    d.sent = num(v.sent);
    d.wait = num(v.wait, 99);
    return d;
  }

  return {
    KINDS, info, stats, trouble, save, read, late,
    income: () => data().pay.reduce((a, b) => a + b, 0),
    get active() { return sites.some(s => s.def.units.length); },
    get quality() { return now.quality; },
    get delivered() { return data().delivered; },
  };
})();
