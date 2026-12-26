'use strict';
/* Utcanevek. Az egymást folytató, azonos jellegű útszakaszok egy utcát alkotnak; minden utca egyedi nevet kap,
   és azt bővítéskor, visszavonáskor és mentésben is megtartja. */
const Streets = (() => {
  const { DIRS, state, hash } = City;
  const NAMES = {
    // az első 20 név sorrendje kötött: a régebbi városok utcái ezekből kapták a nevüket
    hu: {
      names: ['Kossuth Lajos', 'Petőfi Sándor', 'Rákóczi', 'Ady Endre', 'Jókai Mór', 'Széchenyi', 'Arany János', 'Deák Ferenc',
        'Bartók Béla', 'József Attila', 'Árpád', 'Dózsa György', 'Akácfa', 'Hársfa', 'Tölgyfa', 'Liliom', 'Vörösmarty', 'Kölcsey', 'Zrínyi', 'Bem József',
        'Kodály Zoltán', 'Mikszáth Kálmán', 'Móricz Zsigmond', 'Radnóti Miklós', 'Babits Mihály', 'Kosztolányi Dezső', 'Móra Ferenc', 'Gárdonyi Géza', 'Tompa Mihály', 'Katona József',
        'Madách Imre', 'Csokonai', 'Berzsenyi Dániel', 'Kazinczy', 'Batthyány', 'Bethlen Gábor', 'Hunyadi János', 'Mátyás király', 'Szent István', 'Szent László',
        'Béla király', 'Bocskai', 'Klapka György', 'Damjanich János', 'Görgey Artúr', 'Eötvös Loránd', 'Semmelweis', 'Bolyai János', 'Jedlik Ányos', 'Puskás Tivadar',
        'Munkácsy Mihály', 'Csontváry', 'Erkel Ferenc', 'Liszt Ferenc', 'Lehár Ferenc', 'Kálmán Imre', 'Ybl Miklós', 'Baross Gábor', 'Wesselényi', 'Táncsics Mihály',
        'Gesztenye', 'Nyírfa', 'Fűzfa', 'Diófa', 'Cseresznye', 'Almafa', 'Mandula', 'Szilva', 'Barack', 'Som',
        'Rózsa', 'Tulipán', 'Ibolya', 'Orgona', 'Szegfű', 'Nefelejcs', 'Pipacs', 'Kamilla', 'Levendula', 'Jázmin',
        'Fecske', 'Gólya', 'Pacsirta', 'Rigó', 'Galamb', 'Sólyom', 'Szarvas', 'Őz', 'Mókus', 'Nyúl',
        'Malom', 'Templom', 'Iskola', 'Vasút', 'Kert', 'Szőlő', 'Forrás', 'Patak', 'Híd', 'Part',
        'Napsugár', 'Hajnal', 'Csillag', 'Hold', 'Szivárvány', 'Béke', 'Szabadság', 'Honvéd', 'Vadász', 'Halász',
        'Kovács', 'Takács', 'Fazekas', 'Molnár', 'Pásztor', 'Erdő', 'Mező', 'Domb', 'Völgy', 'Kút'],
      suffix: { street: 'utca', side: 'utca', big: 'út', main: 'út', multilane: 'körút' },
      number: (n, suffix) => `${n}. ${suffix}`,
    },
    en: {
      names: ['Church', 'Station', 'Victoria', 'Baker', 'Mill', 'Park', 'King’s', 'Queen’s', 'Albert', 'Windsor',
        'Oak', 'Elm', 'Willow', 'Chestnut', 'Orchard', 'Meadow', 'Nelson', 'Wellington', 'Chapel', 'Kingsway',
        'High', 'Bridge', 'River', 'Market', 'School', 'Garden', 'Forest', 'Hill', 'Valley', 'Spring',
        'Maple', 'Birch', 'Beech', 'Ash', 'Cedar', 'Hazel', 'Holly', 'Rowan', 'Poplar', 'Sycamore',
        'Rose', 'Lily', 'Violet', 'Primrose', 'Lavender', 'Jasmine', 'Heather', 'Ivy', 'Bluebell', 'Clover',
        'Churchill', 'Shakespeare', 'Dickens', 'Newton', 'Darwin', 'Byron', 'Milton', 'Tennyson', 'Wordsworth', 'Austen',
        'Cromwell', 'Marlborough', 'Trafalgar', 'Waterloo', 'York', 'Lancaster', 'Cambridge', 'Oxford', 'Bristol', 'Durham',
        'Kent', 'Devon', 'Cornwall', 'Essex', 'Sussex', 'Norfolk', 'Suffolk', 'Somerset', 'Dorset', 'Chester',
        'Swan', 'Robin', 'Falcon', 'Heron', 'Kingfisher', 'Nightingale', 'Fox', 'Badger', 'Deer', 'Squirrel',
        'Abbey', 'Priory', 'Manor', 'Castle', 'Tower', 'Grange', 'Cooper’s', 'Miller’s', 'Fisher’s', 'Weaver’s',
        'North', 'South', 'East', 'West', 'Union', 'Crown', 'George', 'Edward', 'Charlotte', 'Regent',
        'Brook', 'Lake', 'Stone', 'Hawthorn', 'Juniper', 'Sunny', 'Harbour', 'Quarry', 'Barn', 'Well'],
      suffix: { street: 'Close', side: 'Lane', big: 'Street', main: 'Road', multilane: 'Avenue' },
      number: (n, suffix) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'} ${suffix}`,
    },
  };
  const MOTORWAY = 100000;                 // ettől a sorszámtól autópálya (M1, M2, …)
  const book = () => NAMES[state.streetLang] || NAMES.hu;

  let ids = new Map();                     // él -> utca sorszáma; a lebontott élekét is őrzi, így visszavonáskor visszakapja
  let chains = [], mark = null;

  // Az utak változását jelzi; más szerkesztés után nem kell újraszámolni.
  function signature() {
    let a = state.roads.size, b = 0;
    for (const [key, type] of state.roads) {
      const v = Math.imul(key * 8 + City.ROAD_KEYS.indexOf(type) + 1, 2654435761);
      a = (a + v) | 0;
      b ^= v ^ (v >>> 13);
    }
    return `${a},${b},${state.streetLang},${City.W}`;
  }

  // Láncokba fűzi az éleket: csomópontonként a legkevésbé megtörő, azonos jellegű pár folytatja egymást.
  function build() {
    const W = City.W, suffix = book().suffix, keys = [...state.roads.keys()], at = new Map(), parent = keys.map((_, n) => n);
    const kind = keys.map(k => { const t = state.roads.get(k); return t === 'highway' ? 'M' : suffix[t]; });
    const add = (node, n, dir) => { const list = at.get(node); if (list) list.push([n, dir]); else at.set(node, [[n, dir]]); };
    keys.forEach((key, n) => {
      const i = key >> 2, d = key & 3, [dx, dy] = DIRS[d];
      add(i, n, d);
      add(i + dx + dy * W, n, d + 4);
    });
    const root = n => { while (parent[n] !== n) n = parent[n] = parent[parent[n]]; return n; };
    for (const arms of at.values()) {
      if (arms.length < 2) continue;
      const used = new Set();
      for (const bend of [0, 1]) for (let a = 0; a < arms.length; a++) for (let b = a + 1; b < arms.length; b++) {
        const [n, p] = arms[a], [m, q] = arms[b];
        if (used.has(n) || used.has(m) || kind[n] !== kind[m]) continue;
        const turn = Math.abs(((p - q + 8) % 8) - 4);        // 0: egyenesen tovább, 1: 45 fokos törés
        if (turn !== bend) continue;
        used.add(n); used.add(m);
        parent[root(n)] = root(m);
      }
    }
    const groups = new Map();
    keys.forEach((key, n) => { const r = root(n), g = groups.get(r); if (g) g.keys.push(key); else groups.set(r, { kind: kind[n], keys: [key] }); });
    return [...groups.values()].sort((a, b) => b.keys.length - a.keys.length || a.keys[0] - b.keys[0]);
  }

  const top = counts => { let best = null, n = 0; for (const [k, v] of counts) if (v > n) { best = k; n = v; } return best; };

  // A korábbi (1.4 és régebbi) kiosztás: a leghosszabb egyenes rész helyéből számolt név.
  function legacy(chain) {
    const W = City.W, counts = new Map();
    for (const key of chain.keys) {
      const x = (key >> 2) % W, y = (key >> 2) / W | 0, d = key & 3, line = [y, x - y, x, x + y][d] * 4 + d;
      counts.set(line, (counts.get(line) || 0) + 1);
    }
    const v = top(counts), d = ((v % 4) + 4) % 4, line = (v - d) / 4;
    return chain.kind === 'M' ? MOTORWAY + Math.floor(hash(line, 9) * 7) : Math.floor(hash(line, d + 11) * 20);
  }

  function update() {
    const now = signature();
    if (now === mark) return;
    mark = now;
    chains = build();
    const taken = new Set(), fresh = [];
    for (const c of chains) {
      const votes = new Map();
      for (const k of c.keys) { const id = ids.get(k); if (id !== undefined && id >= MOTORWAY === (c.kind === 'M') && !taken.has(id)) votes.set(id, (votes.get(id) || 0) + 1); }
      c.id = top(votes);
      if (c.id === null) fresh.push(c); else taken.add(c.id);
    }
    // lehetőleg olyan nevet kap, amelyet lebontott (visszavonható) utca sem viselt
    const remembered = fresh.length ? new Set(ids.values()) : null, count = book().names.length;
    for (const c of fresh) {
      const free = n => !taken.has(n) && !remembered.has(n);
      let id = legacy(c);
      if (!free(id)) {
        const motorway = c.kind === 'M', from = motorway ? MOTORWAY : 0;
        const start = motorway ? 0 : Math.floor(hash(c.keys[0], 12) * count);
        const search = ok => { for (let n = 0; n < count; n++) { const k = from + (start + n) % count; if (ok(k)) return k; } return null; };
        id = search(free) ?? search(n => !taken.has(n));
        if (id === null) for (id = from + count; taken.has(id); id++);
      }
      c.id = id;
      taken.add(id);
    }
    for (const c of chains) for (const k of c.keys) ids.set(k, c.id);
  }

  function nameOf(key) {
    update();
    const id = ids.get(key), type = state.roads.get(key), { names, suffix, number } = book();
    if (id === undefined || !type) return '';
    if (id >= MOTORWAY) return 'M' + (id - MOTORWAY + 1);
    return id < names.length ? `${names[id]} ${suffix[type]}` : number(id - names.length + 1, suffix[type]);
  }

  return {
    update, nameOf,
    idOf: key => { update(); return ids.get(key); },
    // mentéshez elég utcánként egy él és a sorszám
    save: () => { update(); return chains.map(c => [c.keys[0], c.id]); },
    restore(list) {
      ids = new Map();
      mark = null;
      for (const [key, id] of Array.isArray(list) ? list.filter(Array.isArray) : [])
        if (state.roads.has(key) && Number.isInteger(id) && id >= 0 && id < 2 * MOTORWAY) ids.set(key, id);
    },
  };
})();
