'use strict';
/* Sport és szórakozás: nyitvatartás évszak, időjárás és napszak szerint, valódi vendégek
   (a lakók kikapcsolódni járnak), rendezvények, valamint az egészségre és a bűnözésre gyakorolt hatás. */
const Leisure = (() => {
  const { state } = City;
  const DAY = [480, 1200], SUMMER = [4, 8], WARM = [2, 10];
  // cap: férőhely; hours: nyitva (perc); months: nyitva tartó hónapok (0 = január); indoor: esőben, hóban is nyitva
  // like: mennyire vonzó; event: milyen rendezvény lehet itt
  const KINDS = {
    tennis: { cap: 12, hours: [480, 1260], months: WARM, like: 1 },
    gridiron: { cap: 60, hours: [540, 1320], months: WARM, like: 1.2, event: 'evMatch' },
    soccer: { cap: 60, hours: [540, 1320], months: WARM, like: 1.6, event: 'evMatch' },
    baseball: { cap: 60, hours: [540, 1320], months: WARM, like: 1.1, event: 'evMatch' },
    athletics: { cap: 70, hours: DAY, months: WARM, like: 1.2, event: 'evRace' },
    runTrack: { cap: 24, hours: [360, 1320], like: 1 },
    pool: { cap: 30, hours: DAY, months: SUMMER, like: 2, swim: true },
    lido: { cap: 90, hours: DAY, months: SUMMER, like: 3, swim: true, event: 'evBeach' },
    riverBeach: { cap: 60, hours: DAY, months: SUMMER, like: 2.4, swim: true, event: 'evBeach' },
    funfair: { cap: 90, hours: [600, 1380], months: WARM, like: 3, event: 'evFair' },
    rollerPark: { cap: 24, hours: [540, 1290], like: 1.3, ice: true },
    bmx: { cap: 18, hours: DAY, months: WARM, like: 1, event: 'evRace' },
    motocross: { cap: 40, hours: [600, 1140], months: WARM, like: 1.1, event: 'evRace' },
    grove: { cap: 100, hours: [360, 1320], like: 1.8 },
    ridingCamp: { cap: 26, hours: DAY, months: WARM, like: 1.2 },
    camping: { cap: 50, hours: [420, 1380], months: [3, 9], like: 1.2 },
    concertPark: { cap: 120, hours: [840, 1400], months: [3, 9], like: 1.6, event: 'evConcert' },
    opera: { cap: 80, hours: [960, 1400], indoor: true, like: 1.6, event: 'evPremiere' },
    restaurant: { cap: 24, hours: [660, 1400], indoor: true, like: 2 },
    boatPark: { cap: 40, hours: DAY, months: [3, 9], like: 1.7 },
    fishingPier: { cap: 10, hours: [300, 1260], months: [2, 10], like: .8 },
    nightclub: { cap: 50, hours: [1260, 1680], indoor: true, like: 4 },
  };
  const SPORT = new Set(['tennis', 'gridiron', 'soccer', 'baseball', 'athletics', 'runTrack', 'pool', 'rollerPark', 'bmx', 'motocross', 'ridingCamp']);
  const REACH = 60, EVENT_FROM = 930, EVENT_LENGTH = 330;

  let venues = [], guests = new Map(), tick = 0, event = null, eventDay = -1, last = 0, fit = 0, listener = null;

  const inSeason = kind => { const m = KINDS[kind]?.months, now = Seasons.month(); return !m || (now >= m[0] && now <= m[1]); };
  const bad = () => Seasons.weather === 'storm' || Seasons.weather === 'snow';
  // Miért van zárva? null = nyitva.
  function closed(kind) {
    const k = KINDS[kind];
    if (!k) return null;
    if (!inSeason(kind)) return 'leisureSeason';
    if (!k.indoor && !(k.ice && Seasons.season() === 'winter') && (Seasons.weather === 'storm' || (k.months && (bad() || state.snow > .4)))) return 'leisureWeather';
    const m = Sim.minutes, [a, b] = k.hours;
    return (m >= a && m < b) || m + 1440 < b ? null : 'leisureHours';
  }
  // áram nélkül a zárt helyek és a vidámpark nem üzemel
  const closedAt = b => closed(b.type) || (b.power === false && (KINDS[b.type]?.indoor || b.type === 'funfair') ? 'fNoPower' : null);
  const openAt = key => { const b = Sim.buildings.get(key); return !!b && !closedAt(b); };
  // a jegybevétel szezonon kívül szünetel
  const season = kind => inSeason(kind) ? 1 : 0;

  function survey() {
    venues = [];
    for (const [key, s] of state.structures) {
      if (!KINDS[s.kind]) continue;
      const b = Sim.buildings.get(key);
      if (b?.done && b.type === s.kind && Sim.accessNode(key) !== null) venues.push({ key, kind: s.kind, x: s.x + s.w / 2, y: s.y + s.h / 2 });
    }
    guests = new Map();
    if (!venues.length) return;
    for (const [, b] of Sim.homes) for (const p of b.residents) if (!p.busy && p.at === 'leisure') guests.set(p.place, (guests.get(p.place) || 0) + 1);
    // a helyben parkoló vendégautók utasai
    for (const v of Sim.guests) if (v.leave !== null && KINDS[Sim.buildings.get(v.dest)?.type]) guests.set(v.dest, (guests.get(v.dest) || 0) + 2);
  }

  // Hová menjen kikapcsolódni? A közeli, népszerű, épp nyitva tartó helyek közül választ, ahol még van hely.
  function choose(person) {
    const home = Sim.buildings.get(person.place)?.lot;
    if (!home) return null;
    const list = [];
    let sum = 0;
    for (const v of venues) {
      const k = KINDS[v.kind], d = Math.hypot(v.x - home.x, v.y - home.y);
      if (d > REACH || (person.student && v.kind === 'nightclub') || !openAt(v.key) || (guests.get(v.key) || 0) >= k.cap) continue;
      const w = k.like * (event?.key === v.key ? 5 : 1) * (k.swim && Seasons.weather === 'heat' ? 3 : 1) / (1 + d / 10);
      list.push([v.key, sum += w]);
    }
    const at = Math.random() * sum;
    return list.find(([, w]) => at <= w)?.[0] ?? null;
  }

  // Rendezvény: legfeljebb naponta egy, délután és este; a végén egyszeri jegybevétellel.
  function updateEvent() {
    const day = state.month, m = Sim.minutes;
    if (event) {
      const b = Sim.buildings.get(event.key);
      if (b?.type !== event.kind) { event = null; return; }
      if (m >= EVENT_FROM && m < EVENT_FROM + EVENT_LENGTH) return;
      const paid = Economy.creative ? 0 : Math.round((City.SIGHTS[event.kind]?.ticket || 0) * .3 * Council.revenue('sights') / 10) * 10;
      Economy.refund(paid);
      const done = { ...event, paid };
      event = null;
      listener?.('end', done);
      return;
    }
    if (day === eventDay || m < EVENT_FROM || m > EVENT_FROM + 60) return;
    eventDay = day;
    const halls = venues.filter(v => KINDS[v.kind].event && openAt(v.key));
    if (!halls.length || Economy.report.population < 30 || Math.random() > .6) return;
    begin(halls[Math.floor(Math.random() * halls.length)]);
  }
  function begin(v) {
    event = { key: v.key, kind: v.kind, name: KINDS[v.kind].event };
    listener?.('start', event);
  }

  // A sportpálya közelében élők aránya: ettől ritkább a betegség és a bűnözés.
  function health() {
    const g = Develop.fields().sport, homes = Sim.homes, step = Math.max(1, homes.length / 400 | 0);
    let near = 0, n = 0;
    for (let i = 0; i < homes.length; i += step) { n++; near += g[Develop.centre(homes[i][1].lot)]; }
    fit = n ? near / n : 0;
  }

  function update(dt) {
    if ((tick += dt) < 1) return;
    tick = 0;
    survey();
    updateEvent();
    if (Sim.now - last > 6 || last > Sim.now) { last = Sim.now; health(); }
  }
  function reset() {
    venues = []; guests = new Map(); event = null; eventDay = -1; tick = 1; last = -10; fit = 0;
  }
  Sim.extensions.push({ update, reset });

  return {
    KINDS, SPORT, closedAt, openAt, inSeason, season, choose,
    get any() { return venues.length > 0; },
    get event() { return event; },
    get venues() { return venues; },
    guests: key => Math.min(guests.get(key) || 0, KINDS[state.structures.get(key)?.kind]?.cap || 0),
    // mennyire telt a hely (0..1), a mozgó alakok rajzához
    fill(key, b) {
      if (closedAt(b)) return 0;
      return event?.key === key ? 1 : Math.min(1, .15 + (guests.get(key) || 0) / KINDS[b.type].cap * 1.5);
    },
    clubs: () => venues.filter(v => v.kind === 'nightclub'),
    sickness: () => 1 - .25 * fit,
    crime: () => (1 - .15 * fit) * (1 + Math.min(.2, .05 * venues.filter(v => v.kind === 'nightclub').length)),
    set onEvent(fn) { listener = fn; },
  };
})();
