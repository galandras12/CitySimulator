'use strict';
/* Oktatás: férőhelyek, beiskolázás házanként, iskolázottság és hatása a gazdaságra és a bűnözésre. */
const Education = (() => {
  const { state } = City;
  // fajta -> férőhely, legnagyobb távolság (mező), ennyit ad az iskolázottsághoz
  const LEVELS = {
    kindergarten: { seats: 60, reach: 14, gain: 10 },
    school: { seats: 180, reach: 20, gain: 30 },
    highSchool: { seats: 220, reach: 30, gain: 25 },
    university: { seats: 500, reach: 60, gain: 25 },
  };
  const KINDS = Object.keys(LEVELS);
  const BASE = 10, LIBRARY = 10, LIBRARY_REACH = 16;   // iskola nélkül ennyi; könyvtár közelében ennyivel több
  const PACE = 480;                                    // kb. két hónap alatt közelít a célértékhez

  const places = {};               // fajta -> Map(ház -> iskola)
  let schools = [], schoolsAt = '';
  let taken = new Map(), pupils = {}, turn = 0, tick = 0, average = BASE, homes = [];

  const middle = l => [l.x + l.w / 2, l.y + l.h / 2];
  const ready = (key, kind) => { const b = Sim.buildings.get(key); return b?.done && b.type === kind && Sim.accessNode(key) !== null; };
  const listOf = kind => [...state.structures].filter(([k, s]) => s.kind === kind && ready(k, kind)).map(([key, s]) => ({ key, at: middle(s), left: LEVELS[kind]?.seats }));

  // Egy iskolafajta férőhelyeinek kiosztása: mindenki a legközelebbi, még nem betelt intézménybe jár.
  function enrol(kind) {
    const { reach } = LEVELS[kind], schools = listOf(kind), map = new Map();
    let wanted = 0;
    for (const home of homes) {
      const n = People.pupils(home.key, kind);
      wanted += n;
      let best = null, bestD = reach;
      for (const s of schools) {
        if (s.left < n) continue;
        const d = Math.hypot(s.at[0] - home.at[0], s.at[1] - home.at[1]);
        if (d <= bestD) { best = s; bestD = d; }
      }
      if (best) { best.left -= n; map.set(home.key, best.key); }
    }
    places[kind] = map;
    for (const s of schools) taken.set(s.key, LEVELS[kind].seats - s.left);
    pupils[kind] = { wanted, seats: schools.length * LEVELS[kind].seats, taken: schools.reduce((a, s) => a + LEVELS[kind].seats - s.left, 0) };
  }

  function listHomes() {
    homes = [];
    for (const [key, b] of Sim.buildings) if (b.type === 'res' && b.done && b.occupied) homes.push({ key, at: middle(b.lot) });
  }

  // Az iskolázottság lassan közelít ahhoz, amit a környék iskolái lehetővé tesznek.
  function learn(dt) {
    const libraries = listOf('library'), k = Math.min(1, dt / PACE);
    let sum = 0, n = 0;
    for (const { key, at } of homes) {
      let goal = BASE;
      for (const kind of KINDS) if (places[kind]?.has(key)) goal += LEVELS[kind].gain;
      if (goal < 100 && libraries.some(s => Math.hypot(s.at[0] - at[0], s.at[1] - at[1]) <= LIBRARY_REACH)) goal = Math.min(100, goal + LIBRARY);
      const now = state.education.get(key) ?? BASE, next = now + (goal - now) * k, people = City.residentsOf(key);
      state.education.set(key, next);
      sum += next * people;
      n += people;
    }
    average = n ? sum / n : BASE;
  }

  function assign() {
    listHomes();
    taken = new Map();
    KINDS.forEach(enrol);
  }

  // Másodpercenként egy iskolafajta frissül, hogy nagy városban se akadjon meg a játék.
  function update(dt) {
    if ((tick += dt) < 1) return;
    const passed = tick;
    tick = 0;
    if (turn === 0) { listHomes(); for (const k of taken.keys()) if (!state.structures.has(k)) taken.delete(k); }
    if (turn < KINDS.length) enrol(KINDS[turn]); else learn(passed * (KINDS.length + 1));
    turn = (turn + 1) % (KINDS.length + 1);
  }

  function reset() {
    schoolsAt = '';
    for (const k of KINDS) delete places[k];
    taken = new Map();
    pupils = {};
    homes = [];
    turn = tick = 0;
    let sum = 0;
    for (const v of state.education.values()) sum += v;
    average = state.education.size ? sum / state.education.size : BASE;
  }

  /* --- iskolába járás --- */
  const holiday = () => Seasons.month() === 6 || Seasons.month() === 7;   // nyári szünet
  const schoolOf = p => { const key = places[People.pupil(p.home)]?.get(p.home); return key !== undefined && Sim.buildings.has(key) ? key : null; };
  const attends = p => !holiday() && Sim.minutes >= p.out && Sim.minutes < p.back && schoolOf(p) !== null;

  /* --- hatások --- */
  const over = () => Math.max(0, average - 30) / 70;
  const boost = () => 1 + .25 * over();                 // legfeljebb 25% többletbevétel az üzletekből és az iparból
  const crime = () => 1 - .4 * over();                  // legfeljebb 40%-kal ritkább bűnesetek
  // van iskola a környéken, de oda már nem fért be
  function crowded(key) {
    if (!places.school || places.school.has(key)) return false;
    const b = Sim.buildings.get(key);
    if (!b) return false;
    const [x, y] = middle(b.lot);
    // házanként hívják, ezért a lista egy másodpercig (vagy építkezésig) érvényes
    const id = `${state.version} ${Sim.now | 0}`;
    if (id !== schoolsAt) { schoolsAt = id; schools = listOf('school'); }
    return schools.some(s => Math.hypot(s.at[0] - x, s.at[1] - y) <= LEVELS.school.reach);
  }

  Sim.extensions.push({ update, reset });

  return {
    LEVELS, KINDS, attends, schoolOf, boost, crime, crowded, holiday, assign, learn,
    of: key => state.education.get(key) ?? BASE,
    index: () => Math.round(average),
    seats: key => ({ used: Math.round(taken.get(key) || 0), total: LEVELS[state.structures.get(key)?.kind]?.seats || 0 }),
    stats: () => KINDS.map(kind => ({ kind, wanted: Math.round(pupils[kind]?.wanted || 0), taken: Math.round(pupils[kind]?.taken || 0), seats: Math.round(pupils[kind]?.seats || 0) })),
  };
})();
