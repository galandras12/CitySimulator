'use strict';
/* Városvezetés: rendeletek, kerületek saját adóval és helyi rendeletekkel, jegyárak.
   Csak városházával érvényes; nélküle minden az alapértékre áll vissza, de a beállítások megmaradnak. */
const Council = (() => {
  const { state } = City;
  /* rendelet -> havi költség: head lakosonként, lot épületenként, job állásonként.
     city: csak az egész városra hozható, a többi kerületenként is. */
  const RULES = {
    saver: { head: .8 }, recycle: { head: 1 }, checkup: { head: 1.5 }, watch: { head: 1 }, fireCheck: { lot: 8 },
    family: { head: 1.2 }, quiet: {}, clean: {}, business: { job: 3, city: true },
  };
  const RULE_KEYS = Object.keys(RULES);
  const SPARED = { checkup: .3, watch: .35, fireCheck: .5 };     // az esetek ekkora részét előzi meg
  // jegyfajta -> alapár (€)
  const FARES = { bus: 2, tram: 2, metro: 3, train: 5, ferry: 3, sights: 8, post: 3 };
  const FARE_KEYS = Object.keys(FARES), FARE_MAX = 3;            // legfeljebb az alapár háromszorosa
  const PARK_MAX = 6, PARK_SHIFT = .7;                           // legnagyobb parkolási díj (€), és ennyi autóst tart vissza
  const MAX_DISTRICTS = 8, MAX_ID = 250, TAXED = ['res', 'com', 'ind'];
  const COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];

  const fresh = () => ({ rules: [], fares: { ...FARES }, parking: 0, districts: [], next: 1 });
  const data = () => state.council || (state.council = fresh());
  let rev = 0;
  const touch = () => { rev++; Economy.started(); };

  let hallAt = -1, hallKey = null;
  function hall() {
    if (hallAt !== state.version) {
      hallAt = state.version;
      hallKey = null;
      for (const [key, s] of state.structures) if (s.kind === 'townHall' && City.linked(key)) hallKey = key;
    }
    return hallKey;
  }
  const active = () => hall() !== null;

  /* --- kerületek --- */
  const byId = id => id ? data().districts.find(d => d.id === id) || null : null;
  const at = cell => byId(state.wards[cell]);
  function districtOf(key) {
    if (!data().districts.length) return null;
    const b = Sim.buildings.get(key);
    return b ? at(Develop.centre(b.lot)) : null;
  }
  function add() {
    const d = data();
    if (!active() || d.districts.length >= MAX_DISTRICTS) return null;
    // az azonosítót nem osztja ki újra, amíg lehet: a visszavonás így nem keveri össze a kerületeket
    let id = d.next;
    while (id > MAX_ID || byId(id)) id = id >= MAX_ID ? 1 : id + 1;
    d.next = id + 1;
    const color = COLORS.findIndex((c, n) => !d.districts.some(o => o.color === n));
    const made = { id, name: '', color, tax: null, rules: [] };
    d.districts.push(made);
    // egy régen törölt, azonos számú kerület maradéka ne kerüljön bele
    if (state.wards.includes(id)) { state.wards = state.wards.map(v => v === id ? 0 : v); state.version++; }
    touch();
    return made;
  }
  function drop(id) {
    data().districts = data().districts.filter(d => d.id !== id);
    state.wards = state.wards.map(v => v === id ? 0 : v);
    state.version++;
    touch();
  }
  // Visszavonáskor a közben törölt kerület is visszatér; a meglévők mostani beállításai maradnak.
  function revive(list) {
    for (const old of list) if (!byId(old.id) && data().districts.length < MAX_DISTRICTS) {
      const taken = data().districts.some(d => d.color === old.color);
      data().districts.push(taken ? { ...old, color: COLORS.findIndex((c, n) => !data().districts.some(o => o.color === n)) } : old);
    }
    rev++;
  }
  // Téglalap besorolása (id 0: kivétel a kerületből); true, ha változott valami.
  function paint(a, b, id) {
    if (!active()) return false;
    let hit = false;
    for (const i of City.areaCells(a, b)) if (state.wards[i] !== id) { state.wards[i] = id; hit = true; }
    if (hit) { state.version++; rev++; }
    return hit;
  }
  const size = id => { let n = 0; for (const v of state.wards) if (v === id) n++; return n; };

  /* --- rendeletek --- */
  const everywhere = rule => active() && data().rules.includes(rule);
  // Érvényes-e a rendelet az adott épületre?
  function on(rule, key) {
    if (!active()) return false;
    if (data().rules.includes(rule)) return true;
    return data().districts.some(d => d.rules.includes(rule)) && !!districtOf(key)?.rules.includes(rule);
  }
  const spares = (rule, key) => on(rule, key) && Math.random() < SPARED[rule];
  function setRule(rule, value, id = 0) {
    const target = id ? byId(id) : data();
    if (!target || !RULES[rule] || (id && RULES[rule].city)) return;
    target.rules = target.rules.filter(r => r !== rule).concat(value ? rule : []);
    touch();
  }
  const priceOf = (rule, s) => (RULES[rule].head || 0) * s.population + (RULES[rule].lot || 0) * s.lots + (RULES[rule].job || 0) * s.jobs;
  // Havi költség; total és wards: a gazdasági jelentés összesítései.
  function cost(total, wards) {
    if (!active()) return 0;
    let sum = 0;
    for (const rule of RULE_KEYS) {
      if (data().rules.includes(rule)) sum += priceOf(rule, total);
      else for (const d of data().districts) if (d.rules.includes(rule) && wards.has(d.id)) sum += priceOf(rule, wards.get(d.id));
    }
    return sum;
  }

  /* --- adó --- */
  const tax = (type, key) => (active() ? districtOf(key)?.tax?.[type] : null) ?? cityTax(type);
  const cityTax = type => Economy.tax[type];
  function setTax(id, type, value) {
    const d = byId(id);
    if (!d) return;
    if (type === null) d.tax = value ? { ...Economy.tax } : null;
    else if (d.tax) d.tax[type] = Math.max(0, Math.min(20, value | 0));
    touch();
  }
  function rename(id, name) {
    const d = byId(id);
    if (d) { d.name = String(name).trim().slice(0, 30); rev++; }
  }

  /* --- jegyárak --- */
  const ratio = mode => active() ? data().fares[mode] / FARES[mode] : 1;
  // Az utazási kedv az alapárhoz képest: ingyen másfélszeres, háromszoros árnál senki sem utazik.
  const appeal = mode => Math.max(0, 1.5 - .5 * ratio(mode));
  const revenue = mode => ratio(mode) * appeal(mode);
  function setFare(mode, value) {
    if (!(mode in FARES)) return;
    data().fares[mode] = Math.max(0, Math.min(FARES[mode] * FARE_MAX, Math.round(value * 2) / 2));
    touch();
  }
  // Parkolási díj az üzleteknél és a nyilvános parkolókban; városháza nélkül ingyenes.
  const parking = () => active() ? data().parking : 0;
  function setParking(value) {
    data().parking = Math.max(0, Math.min(PARK_MAX, Math.round(value * 2) / 2)) || 0;
    touch();
  }
  // Mennyire örülnek a lakók a menetjegyek árának? Csak a működő járművek számítanak.
  let mood = 0, moodAt = '';
  function fareMood() {
    if (!active()) return 0;
    const key = `${rev} ${state.version} ${Sim.now / 5 | 0}`;
    if (key === moodAt) return mood;
    moodAt = key;
    const modes = [['bus', Transit.buses.length], ['tram', Lines.trams.length], ['metro', Lines.metros.length], ['train', Rail.running], ['ferry', Ferry.boats.length], ['post', Post.active]].filter(([, run]) => run).map(([mode]) => ratio(mode));
    mood = modes.length ? 4 * (1 - modes.reduce((s, v) => s + v, 0) / modes.length) : 0;
    return mood;
  }

  /* --- mentés --- */
  function restore(raw) {
    const out = fresh();
    rev++;
    hallAt = -1;
    if (!raw || typeof raw !== 'object') return out;
    const list = v => Array.isArray(v) ? v : [], num = (v, max, fallback) => Number.isFinite(v) ? Math.max(0, Math.min(max, v)) : fallback;
    const rules = (v, local) => RULE_KEYS.filter(r => list(v).includes(r) && !(local && RULES[r].city));
    out.rules = rules(raw.rules, false);
    for (const mode of FARE_KEYS) out.fares[mode] = Math.round(num(raw.fares?.[mode], FARES[mode] * FARE_MAX, FARES[mode]) * 2) / 2;
    out.parking = Math.round(num(raw.parking, PARK_MAX, 0) * 2) / 2;   // 2.1 előtti mentésben nincs
    for (const d of list(raw.districts).slice(0, MAX_DISTRICTS)) {
      if (!d || !Number.isInteger(d.id) || d.id < 1 || d.id > MAX_ID || out.districts.some(o => o.id === d.id)) continue;
      const free = n => Number.isInteger(n) && n >= 0 && n < COLORS.length && !out.districts.some(o => o.color === n);
      out.districts.push({
        id: d.id, name: typeof d.name === 'string' ? d.name.slice(0, 30) : '', color: free(d.color) ? d.color : COLORS.findIndex((c, n) => free(n)),
        tax: d.tax && typeof d.tax === 'object' ? Object.fromEntries(TAXED.map(k => [k, Math.round(num(d.tax[k], 20, 9))])) : null, rules: rules(d.rules, true),
      });
    }
    out.next = Number.isInteger(raw.next) && raw.next >= 1 && raw.next <= MAX_ID + 1 ? raw.next : Math.max(0, ...out.districts.map(d => d.id)) + 1;
    return out;
  }

  return {
    RULES, RULE_KEYS, FARES, FARE_KEYS, FARE_MAX, MAX_DISTRICTS, COLORS, fresh, restore, add, drop, revive, paint, size, at, byId, districtOf,
    on, everywhere, spares, setRule, priceOf, cost, tax, setTax, rename, ratio, appeal, revenue, setFare, fareMood, setParking, PARK_MAX,
    get parking() { return parking(); }, get parkShift() { return parking() / PARK_MAX * PARK_SHIFT; },
    get active() { return active(); }, get hall() { return hall(); }, get rev() { return rev; },
    get districts() { return data().districts; }, get rules() { return data().rules; }, get fares() { return data().fares; },
  };
})();
