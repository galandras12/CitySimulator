'use strict';
/* Komp: a kompkikötők között ingázó hajók, amelyek gyalogosan érkező utasokat visznek át a vízen.
   Az egymással összefüggő vízen lévő kikötők egy körjáratot alkotnak. */
const Ferry = (() => {
  const { state } = City;
  const REACH = 14, CAPACITY = 40, PATIENCE = 120, INCOME = 260;
  const MIN_DETOUR = 1.25;         // ennyiszer hosszabb legyen szárazföldön, hogy megérje a komp
  const COLORS = ['#ea580c', '#0e7490', '#7c3aed', '#15803d'];
  let boats = [], piers = new Map(), waiting = new Map(), signature = '', water = null, carried = 0, patience = 0;

  const dist = (a, b) => Math.hypot(a % City.W - b % City.W, (a / City.W | 0) - (b / City.W | 0));
  const home = r => Sim.settle(r.person, r.person.home, 'home');

  /* --- hálózat --- */
  function sync() {
    const list = [...state.structures].filter(([, s]) => s.kind === 'ferry'), next = list.map(([k, s]) => `${k}:${s.dir}`).join() + '|' + City.W;
    const now = list.length ? Ports.waters() : null;
    if (next === signature && now === water) return;
    signature = next;
    water = now;
    for (const b of boats) b.riders.forEach(home);
    for (const queue of waiting.values()) queue.forEach(home);
    boats = [];
    waiting = new Map();
    piers = new Map(list.map(([key, s]) => [key, { key, ...Ports.quay(s, true), line: null, served: 0 }]));
    const left = new Set([...piers.values()].filter(p => p.node !== null));
    let count = 0;
    while (left.size) {
      // a legközelebbi, még ki nem szolgált kikötő a következő
      const [first] = left, tour = [first], legs = [];
      left.delete(first);
      let net = Ports.explore(first.node);
      for (;;) {
        const to = [...left].filter(p => net.dist.has(p.node)).sort((a, b) => net.dist.get(a.node) - net.dist.get(b.node))[0], from = tour[tour.length - 1];
        const goal = to || (tour.length > 1 ? first : null);
        if (!goal) break;
        legs.push(leg(from, goal, net.line(goal.node)));
        if (!to) break;
        left.delete(to);
        tour.push(to);
        net = Ports.explore(to.node);
      }
      if (tour.length < 2) continue;
      const line = { id: count++, tour, legs, length: legs.reduce((s, l) => s + l[l.length - 1].s, 0) };
      tour.forEach(p => { p.line = line; });
      const n = Math.min(4, Math.ceil(tour.length / 2));
      for (let k = 0; k < n; k++) {
        const at = Math.floor(k * tour.length / n), p = tour[at];
        boats.push({ line, at, ferry: true, color: COLORS[line.id % COLORS.length], phase: 'docked', until: Sim.now + 2 + k, riders: [], x: p.berth[0], y: p.berth[1], angle: Math.atan2(p.along[1], p.along[0]), seed: k });
      }
    }
  }
  // Egy szakasz pontjai; a hajó a menetirány szerinti jobb oldalon halad, és a parthoz közel lassít.
  function leg(a, b, line) {
    const shift = line.map(([x, y], i) => {
      const [px, py] = line[Math.max(0, i - 1)], [qx, qy] = line[Math.min(line.length - 1, i + 1)], len = Math.hypot(qx - px, qy - py) || 1;
      return [x - (qy - py) / len * 5, y + (qx - px) / len * 5];
    });
    const pts = [a.berth, ...shift, b.berth], cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = cum[cum.length - 1];
    return pts.map(([x, y], i) => ({ x, y, s: cum[i], v: Math.min(52, 9 + Math.min(cum[i], total - cum[i]) * .4) }));
  }

  /* --- utasok --- */
  function nearest(node, line) {
    let best = null, d = REACH;
    for (const p of piers.values()) {
      const n = p.line && (!line || p.line === line) ? Sim.accessNode(p.key) : null;
      if (n !== null && dist(n, node) <= d) { d = dist(n, node); best = p; }
    }
    return best;
  }
  // Komppal: gyalog a kikötőig, átkelés, majd gyalog a célig. Csak akkor, ha a szárazföldi út jóval hosszabb.
  function ride(person, dest, type) {
    if (!boats.length) return false;
    const from = Sim.accessNode(person.place), to = Sim.accessNode(dest), src = Sim.buildings.get(person.place);
    if (from === null || to === null || !src) return false;
    const a = nearest(from), b = a && nearest(to, a.line);
    if (!b || a === b) return false;
    const [na, nb] = [a, b].map(p => Sim.accessNode(p.key)), land = Sim.findRoute(from, to, true), walks = [Sim.findRoute(from, na, true), Sim.findRoute(nb, to, true)];
    if (walks.some(w => !w)) return false;
    // víz mellett haladni egyharmadnyi gyaloglásnak számít
    const sail = dist(na, nb) / 3 + 4;
    if (land && Sim.routeLength(land) < MIN_DETOUR * (Sim.routeLength(walks[0]) + Sim.routeLength(walks[1]) + sail)) return false;
    const walker = Sim.launch({ kind: 'walk', person, color: '#5f6368', from, to: na, startPos: src.mouth, endPos: Sim.buildings.get(a.key).mouth, label: ['from' + person.at, 'toFerry'] });
    if (!walker) return false;
    const rider = { person, dest, type, alight: b.key, since: null };
    person.busy = true;
    walker.onArrive = () => {
      if (!piers.get(a.key)?.line || piers.get(b.key)?.line !== piers.get(a.key).line) { home(rider); return; }
      rider.since = Sim.now;
      if (!waiting.has(a.key)) waiting.set(a.key, []);
      waiting.get(a.key).push(rider);
    };
    return true;
  }
  function leave(rider, key) {
    const { person, dest, type } = rider, pier = Sim.buildings.get(key), drop = Sim.buildings.get(dest);
    if (!pier || !drop) { home(rider); return; }
    const walker = Sim.launch({ kind: 'walk', person, color: '#5f6368', from: Sim.accessNode(key), to: Sim.accessNode(dest), startPos: pier.mouth, endPos: drop.mouth, label: ['fromFerry', 'toGoal'] });
    if (!walker) { home(rider); return; }
    walker.onArrive = () => Sim.buildings.has(dest) ? Sim.settle(person, dest, type) : home(rider);
  }
  function dock(boat, pier) {
    pier.served++;
    boat.riders = boat.riders.filter(r => { if (r.alight !== pier.key) return true; carried++; leave(r, pier.key); return false; });
    board(boat, pier);
  }
  function board(boat, pier) {
    waiting.set(pier.key, (waiting.get(pier.key) || []).filter(r => {
      if (boat.riders.length >= CAPACITY) return true;
      boat.riders.push(r);
      return false;
    }));
  }

  /* --- közlekedés --- */
  const stormy = () => Seasons.weather === 'storm';
  function update(dt) {
    for (const b of boats) {
      const { tour, legs } = b.line;
      if (b.phase === 'docked') {
        if (Sim.now < b.until || stormy()) continue;
        board(b, tour[b.at]);                       // az utolsó pillanatban érkezők is felszállnak
        b.track = Ports.track(legs[b.at]);
        b.at = (b.at + 1) % tour.length;
        b.phase = 'sailing';
      } else if (Ports.advance(b, dt, 1.8)) {
        b.phase = 'docked';
        b.until = Sim.now + 6;
        dock(b, tour[b.at]);
      }
    }
    if ((patience += dt) < 5) return;
    patience = 0;
    for (const [key, queue] of waiting) waiting.set(key, queue.filter(r => { if (Sim.now - r.since < PATIENCE) return true; leave(r, key); return false; }));
  }
  function reset() {
    boats = [];
    piers = new Map();
    waiting = new Map();
    signature = '';
    water = null;
    carried = 0;
  }

  // Miért nem jár a komp? null = jár.
  function trouble(key) {
    const p = piers.get(key);
    if (!p || p.node === null) return 'ferryNoWater';
    if (Sim.accessNode(key) === null) return 'portNoRoad';
    return !p.line ? 'ferryAlone' : stormy() ? 'ferryStorm' : null;
  }
  const working = () => [...piers.values()].filter(p => p.line && Sim.accessNode(p.key) !== null).length;

  Sim.extensions.push({ ferry: ride, sync, update, reset });

  return {
    trouble,
    income: () => working() * INCOME * Council.revenue('ferry'),
    waitingAt: key => waiting.get(key)?.length || 0,
    get boats() { return boats; },
    get piers() { return piers; },
    get carried() { return carried; },
  };
})();
