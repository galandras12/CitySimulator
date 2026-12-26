'use strict';
/* Íves utak: a rács élei mentén a töréspontokat sima ív váltja ki. A rajzolás, a forgalom és a villamos is ebből a
   közös geometriából dolgozik, menteni nem kell. Egy lekerekített csomópontban az út a két szomszédos él felezőpontját
   összekötő szakasz közepén halad át; két csomópont között az él felezőpontja a másodfokú Bézier-ív vezérlőpontja. */
const Curves = (() => {
  const { CELL, DIRS, ROAD_KEYS, state } = City;
  const STEPS = 5;                                   // ennyi szakaszból áll egy él íve
  const center = i => [(i % City.W + .5) * CELL, ((i / City.W | 0) + .5) * CELL];
  const ends = key => { const i = key >> 2, [dx, dy] = DIRS[key & 3]; return [i, i + dx + dy * City.W]; };
  // Két útág (a csomópontból kifelé mutató irány) lekerekíthető-e: 45°-os törés, vagy két egyenes ág derékszöge.
  const bends = (ax, ay, bx, by) => {
    const dot = ax * bx + ay * by;
    if (ax + bx === 0 && ay + by === 0) return false;
    return dot < 0 || (dot === 0 && ax * ay === 0 && bx * by === 0);
  };

  // Itt a pontos középre épül valami (átjáró, körforgalom, felüljáró, lámpa), ezért marad a törés.
  function rigid() {
    const out = new Set(state.lights), W = City.W;
    for (const key of state.rails) for (const n of ends(key)) out.add(n);
    for (const set of [state.roundabouts, state.overpasses.keys()])
      for (const n of set) for (const dy of [-W, 0, W]) for (const dx of [-1, 0, 1]) out.add(n + dx + dy);
    for (const n of state.interchanges) for (const step of [-2, 2, -2 * W, 2 * W]) out.add(n + step);
    return out;
  }

  /* Az autópálya-csomópont rámpája a középponthoz képest: h az érkezés iránya, left: balra kanyarodik-e.
     Jobbra egy ív visz át; balra a jármű áthalad a kereszteződésen, majd háromnegyed kört tesz jobbra (lóhere).
     a, b: a sáv távolsága az út közepétől érkezéskor és távozáskor; from, to: milyen messziről indul és hol ér véget. */
  const RAMP = 42;
  function ramp([hx, hy], left, a, b, from = RAMP, to = RAMP) {
    const rx = -hy, ry = hx, at = (u, v) => [hx * u + rx * v, hy * u + ry * v], out = [];
    if (!left) {
      const [x0, y0, x1, y1, x2, y2] = [-from, a, -Math.min(30, from), Math.min(30, to), -b, to];
      for (let k = 0; k <= 10; k++) { const t = k / 10, s = 1 - t; out.push(at(s * s * x0 + 2 * s * t * x1 + t * t * x2, s * s * y0 + 2 * s * t * y1 + t * t * y2)); }
      return { pts: out, turn: 3 };
    }
    out.push(at(-from, a), at(4, a));
    for (let k = 0; k <= 12; k++) { const q = k / 12 * Math.PI * 1.5; out.push(at(20 + 8 * Math.sin(q), 20 - 8 * Math.cos(q))); }
    out.push(at(b, 5), at(b, -to));
    return { pts: out, turn: 2 };
  }

  function network(edges, roads) {
    let seen = -1, nodes = new Map();                // csomópont -> { x, y, a, b }: az ívvel összekötött két él
    function sync() {
      if (seen === state.version) return;
      seen = state.version;
      nodes = new Map();
      const arms = new Map(), skip = rigid();
      for (const key of edges().keys()) {
        const [dx, dy] = DIRS[key & 3], [i, j] = ends(key);
        for (const [n, x, y] of [[i, dx, dy], [j, -dx, -dy]]) { const list = arms.get(n); if (list) list.push([x, y, key]); else arms.set(n, [[x, y, key]]); }
      }
      for (const [n, list] of arms) {
        if (list.length < 2 || list.length > 3 || skip.has(n)) continue;
        const pair = list.length === 2 ? (bends(...list[0].slice(0, 2), ...list[1].slice(0, 2)) ? list : null) : fork(list);
        if (!pair) continue;
        const [p, q] = pair, [x, y] = center(n);
        nodes.set(n, { x: x + (p[0] + q[0]) * CELL / 4, y: y + (p[1] + q[1]) * CELL / 4, a: p[2], b: q[2], sx: p[0] + q[0], sy: p[1] + q[1], square: p[0] * q[0] + p[1] * q[1] === 0 });
      }
    }
    // Elágazás: ha nincs egyenesen átmenő ág, a rangosabb, enyhén törő pár megy át ívben.
    function fork(list) {
      const pairs = [[0, 1], [0, 2], [1, 2]].map(([a, b]) => [list[a], list[b]]);
      if (pairs.some(([p, q]) => p[0] + q[0] === 0 && p[1] + q[1] === 0) || list.some(p => state.trams.has(p[2]))) return null;
      const rank = ([p, q]) => roads ? Math.min(...[p, q].map(v => ROAD_KEYS.indexOf(state.roads.get(v[2])))) : 0;
      const fit = pairs.filter(([p, q]) => p[0] * q[0] + p[1] * q[1] < 0).sort((a, b) => rank(b) - rank(a));
      return fit.length && (fit.length === 1 || rank(fit[0]) > rank(fit[1])) ? fit[0] : null;
    }
    const at = n => { sync(); const v = nodes.get(n); return v ? [v.x, v.y] : center(n); };
    // Az él íve [ax, ay, mx, my, bx, by], egyenes élnél null.
    function arc(key) {
      sync();
      const [i, j] = ends(key);
      if (!nodes.has(i) && !nodes.has(j)) return null;
      const [cx, cy] = center(i), [dx, dy] = DIRS[key & 3], [ax, ay] = at(i), [bx, by] = at(j);
      return [ax, ay, cx + dx * CELL / 2, cy + dy * CELL / 2, bx, by];
    }
    // Pont és egységnyi irány az élen (t: 0..1, az él kezdőmezejétől).
    function point(key, t) {
      const g = arc(key);
      let x, y, vx, vy;
      if (g) {
        const [ax, ay, mx, my, bx, by] = g, s = 1 - t;
        x = s * s * ax + 2 * s * t * mx + t * t * bx; y = s * s * ay + 2 * s * t * my + t * t * by;
        vx = s * (mx - ax) + t * (bx - mx); vy = s * (my - ay) + t * (by - my);
      } else {
        const [ax, ay] = center(key >> 2);
        [vx, vy] = DIRS[key & 3];
        x = ax + vx * CELL * t; y = ay + vy * CELL * t;
      }
      const len = Math.hypot(vx, vy);
      return { x, y, ux: vx / len, uy: vy / len };
    }
    function trace(path, key) {
      const g = arc(key), [i, j] = ends(key);
      if (g) { path.moveTo(g[0], g[1]); path.quadraticCurveTo(g[2], g[3], g[4], g[5]); }
      else { path.moveTo(...center(i)); path.lineTo(...center(j)); }
    }
    const through = (n, a, b) => { sync(); const v = nodes.get(n); return !!v && ((v.a === a && v.b === b) || (v.a === b && v.b === a)); };
    /* Sáv a "from" csomóponttól az él másik végéig, a menetirány szerinti jobb oldalon "off" távolságra;
       start, stop: ennyi képpont marad le a két végéből. */
    function lane(key, from, off, start = 0, stop = 0) {
      const back = from !== key >> 2, [dx, dy] = DIRS[key & 3], len = Math.hypot(dx, dy) * CELL, steps = arc(key) ? STEPS : 1, out = [];
      for (let n = 0; n <= steps; n++) {
        const t = start / len + (1 - (start + stop) / len) * n / steps, p = point(key, back ? 1 - t : t), s = back ? -1 : 1;
        out.push([p.x - p.uy * s * off, p.y + p.ux * s * off]);
      }
      return out;
    }
    // Az összefüggő, azonos fajtájú íves élek egy-egy hosszú töröttvonalként (rajzoláshoz és feliratokhoz).
    function chains(typeOf) {
      sync();
      const done = new Set(), out = [];
      for (const first of edges().keys()) {
        if (done.has(first) || !arc(first)) continue;
        const type = typeOf(first), [i, j] = ends(first), steps = [[first, i]];
        done.add(first);
        for (const forward of [true, false]) {
          for (let n = forward ? j : i, key = first; ;) {
            const v = nodes.get(n), next = v && (v.a === key ? v.b : v.b === key ? v.a : undefined);
            if (next === undefined || done.has(next) || typeOf(next) !== type) break;
            const [a, b] = ends(next), far = a === n ? b : a;
            done.add(next);
            if (forward) steps.push([next, n]); else steps.unshift([next, far]);
            key = next; n = far;
          }
        }
        const pts = [];
        steps.forEach(([key, from], n) => pts.push(...lane(key, from, 0).slice(n ? 1 : 0)));
        out.push({ type, pts, keys: steps.map(s => s[0]), key: first });
      }
      return out;
    }
    return { at, arc, point, trace, through, lane, chains, bent: n => { sync(); return nodes.has(n); }, get nodes() { sync(); return nodes; } };
  }

  // Még meg nem épült vonal (mezők sora) lekerekített alakja, az előnézethez.
  function smooth(cells) {
    const mid = cells.map(([x, y], n) => {
      const c = [(x + .5) * CELL, (y + .5) * CELL], p = cells[n - 1], q = cells[n + 1];
      if (!p || !q) return c;
      const a = [p[0] - x, p[1] - y], b = [q[0] - x, q[1] - y];
      return bends(...a, ...b) ? [c[0] + (a[0] + b[0]) * CELL / 4, c[1] + (a[1] + b[1]) * CELL / 4] : c;
    });
    const out = mid.slice(0, 1);
    for (let n = 1; n < cells.length; n++) {
      const [ax, ay] = mid[n - 1], [bx, by] = mid[n], mx = (cells[n - 1][0] + cells[n][0] + 1) * CELL / 2, my = (cells[n - 1][1] + cells[n][1] + 1) * CELL / 2;
      for (let k = 1; k <= STEPS; k++) { const t = k / STEPS, s = 1 - t; out.push([s * s * ax + 2 * s * t * mx + t * t * bx, s * s * ay + 2 * s * t * my + t * t * by]); }
    }
    return out;
  }

  /* Rajzolt ív: másodfokú görbe a két végpont között, amely a húzás legkiugróbb pontján halad át.
     trail: a húzás pontjai mezőkoordinátában. Az eredmény szomszédos mezők sora. */
  function bow(a, b, trail) {
    const ax = a.x + .5, ay = a.y + .5, bx = b.x + .5, by = b.y + .5, len = Math.hypot(bx - ax, by - ay);
    if (len < 1) return [[a.x, a.y]];
    let far = 0, peak = null;
    for (const [x, y] of trail) {
      const d = Math.abs((x - ax) * (by - ay) - (y - ay) * (bx - ax)) / len;
      if (d > far) { far = d; peak = [x, y]; }
    }
    let mx = (ax + bx) / 2, my = (ay + by) / 2;
    if (far > .9) {
      const [px, py] = peak, t = Math.max(.25, Math.min(.75, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / len / len)), s = 1 - t;
      mx = (px - s * s * ax - t * t * bx) / (2 * s * t); my = (py - s * s * ay - t * t * by) / (2 * s * t);
    }
    const n = Math.ceil((Math.hypot(mx - ax, my - ay) + Math.hypot(bx - mx, by - my)) * 6), cells = [];
    for (let k = 0; k <= n; k++) {
      const t = k / n, s = 1 - t;
      const x = Math.max(0, Math.min(City.W - 1, Math.floor(s * s * ax + 2 * s * t * mx + t * t * bx))), y = Math.max(0, Math.min(City.H - 1, Math.floor(s * s * ay + 2 * s * t * my + t * t * by)));
      const last = cells[cells.length - 1];
      if (last && last[0] === x && last[1] === y) continue;
      // a lépcsős sarok helyett átlósan halad
      const before = cells[cells.length - 2];
      if (before && Math.max(Math.abs(before[0] - x), Math.abs(before[1] - y)) < 2) cells.pop();
      cells.push([x, y]);
    }
    return cells;
  }

  const roads = network(() => state.roads, true), { at, arc, point, trace, through, lane, chains, bent } = roads;
  // Derékszögű ívek: [mező, az ív belső oldala felé mutató irány, él] – itt a belső telek sarkából kell levágni.
  const corners = () => [...roads.nodes].filter(([, v]) => v.square).map(([n, v]) => [n, v.sx, v.sy, v.a]);
  return { ramp, RAMP, at, arc, point, trace, through, lane, chains, bent, corners, walks: network(() => state.paths, false), smooth, bow, ends };
})();
