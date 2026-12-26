'use strict';
/* A sport- és szórakozóhelyek alaprajza és rajza. A 'venue' díszek a talajra kerülnek (pálya, víz, ösvény),
   az 'act' díszek képkockánként mozognak (játékosok, úszók, csónakok, óriáskerék). */
const Venues = (() => {
  const CLOTH = ['#ef4444', '#2563eb', '#f59e0b', '#16a34a', '#db2777', '#7c3aed', '#0ea5e9', '#f8fafc'];
  const noise = n => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

  // Zárt, lekerekített vonal a sarokpontokból (Chaikin-simítás).
  function loop(pts, rounds = 3) {
    for (let k = 0; k < rounds; k++) pts = pts.flatMap((p, i) => { const q = pts[(i + 1) % pts.length]; return [[p[0] * .75 + q[0] * .25, p[1] * .75 + q[1] * .25], [p[0] * .25 + q[0] * .75, p[1] * .25 + q[1] * .75]]; });
    return pts;
  }
  // Ugyanez nyitott vonalra: a két vége a helyén marad.
  function soft(pts, rounds = 3) {
    for (let k = 0; k < rounds; k++) pts = [pts[0], ...pts.slice(1).flatMap((q, i) => { const p = pts[i]; return [[p[0] * .75 + q[0] * .25, p[1] * .75 + q[1] * .25], [p[0] * .25 + q[0] * .75, p[1] * .25 + q[1] * .75]]; }), pts[pts.length - 1]];
    return pts;
  }
  // Két félkörrel lezárt ovális pálya.
  function oval(u, v, w, h) {
    const r = h / 2, out = [];
    for (let k = 0; k <= 12; k++) { const a = -Math.PI / 2 + Math.PI * k / 12; out.push([u + w - r + Math.cos(a) * r, v + r + Math.sin(a) * r]); }
    for (let k = 0; k <= 12; k++) { const a = Math.PI / 2 + Math.PI * k / 12; out.push([u + r + Math.cos(a) * r, v + r + Math.sin(a) * r]); }
    return out;
  }
  const along = pts => {
    const at = [0];
    for (let i = 0; i < pts.length; i++) { const q = pts[(i + 1) % pts.length]; at.push(at[i] + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1])); }
    return { pts, at, len: at[pts.length] };
  };
  function point({ pts, at, len }, d) {
    d = ((d % len) + len) % len;
    let lo = 0, hi = pts.length;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (at[m] <= d) lo = m; else hi = m; }
    const a = pts[lo], b = pts[(lo + 1) % pts.length], t = (d - at[lo]) / (at[lo + 1] - at[lo] || 1);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, Math.atan2(b[1] - a[1], b[0] - a[0])];
  }

  function plan(kind, { l, L, D, back, front, part, deco, flat, trees, bays }) {
    const r = -l, F = front - 20;                    // F: a parkolósáv fölötti rész alja
    const art = (name, o) => deco('venue', 0, 0, { art: name, ...o }), act = (name, o) => deco('act', 0, 0, { act: name, ...o });
    const area = (u, v, w, h, color, o) => art('area', { x: u, y: v, w, h, color, ...o });
    const pitch = (sport, u, v, w, h) => art('pitch', { sport, x: u, y: v, w, h });
    const track = (pts, w, color, line) => art('path', { pts, w, color, line, closed: true });
    const water = (u, v, rx, ry) => art('pond', { x: u, y: v, rx, ry });
    const ride = (pts, kindOf, n, speed, o) => act('ride', { way: along(pts), as: kindOf, n, speed, ...o });
    const wood = (n, u, v, w, h, seed, free = () => true, size = 5) => {
      for (let k = 0; k < n; k++) { const x = u + noise(seed + k) * w, y = v + noise(seed + k + 50.5) * h; if (free(x, y)) deco('tree', x, y, { r: size + noise(seed + k + 9) * 2 }); }
    };
    switch (kind) {
      case 'tennis':
        flat('res');
        for (const u of [l + 5, 2]) { pitch('tennis', u, back + 5, 29, 44); act('team', { x: u + 5, y: back + 9, w: 19, h: 36, n: 4 }); }
        part(r - 20, F - 2, 14, 11, 'annex');
        bays(4);
        return true;
      case 'gridiron':
        flat('walk');
        area(l + 3, back + 3, L - 6, F - back - 2, '#7fb069', { snowy: 1 });
        part(-58, back + 4, 116, 11);
        pitch('gridiron', -68, back + 18, 136, 58);
        part(-58, F - 11, 116, 9, 'annex');
        act('team', { x: -56, y: back + 23, w: 112, h: 48, n: 22 });
        bays(15);
        return true;
      case 'soccer':
        flat('walk');
        area(l + 3, back + 3, L - 6, F - back - 2, '#86bb6d', { snowy: 1 });
        part(-46, back + 4, 92, 11);
        pitch('soccer', -58, back + 18, 116, 66);
        act('team', { x: -52, y: back + 22, w: 104, h: 58, n: 22 });
        part(-30, F - 7, 60, 7, 'annex');
        bays(12);
        return true;
      case 'baseball':
        flat('res');
        art('diamond', { x: 0, y: F - 12, r: Math.min(F - back - 18, 98) });
        act('team', { x: -46, y: back + 14, w: 92, h: F - back - 34, n: 12 });
        part(l + 6, F - 26, 20, 22, 'annex');
        part(r - 26, F - 26, 20, 22, 'annex');
        bays(12);
        return true;
      case 'athletics': {
        flat('walk');
        area(l + 3, back + 3, L - 6, F - back - 2, '#8bbd72', { snowy: 1 });
        const v = back + 18, h = F - back - 32;
        track(oval(l + 16, v + 5, L - 32, h - 10), 12, '#c65b3f', 3);
        pitch('soccer', -58, v + 15, 116, h - 30);
        art('path', { pts: [[l + 40, v + h + 5], [30, v + h + 5]], w: 4, color: '#c65b3f' });    // távolugró nekifutó és homokgödör
        area(32, v + h + 1, 18, 8, '#ecd9a3');
        part(-70, back + 4, 140, 11);
        ride(oval(l + 16, v + 5, L - 32, h - 10), 'runner', 14, 11, { spread: 9 });
        act('team', { x: -50, y: v + 20, w: 100, h: h - 40, n: 8 });
        bays(18);
        return true;
      }
      case 'runTrack': {
        flat('res');
        const w = L - 18, h = F - back - 14, x = l + 9, y = back + 8;
        const way = loop([[x, y], [x + w * .45, y + h * .18], [x + w, y], [x + w * .86, y + h * .5], [x + w, y + h], [x + w * .5, y + h * .8], [x, y + h], [x + w * .14, y + h * .5]]);
        track(way, 5, '#c96f4a', 1);
        water(6, back + 8 + h * .5, 14, 9);
        trees([[-22, back + 8 + h * .42], [-28, back + 8 + h * .62], [30, back + 8 + h * .45], [r - 6, back + 40], [l + 6, back + 40]]);
        ride(way, 'runner', 9, 9, { spread: 3 });
        bays(5);
        return true;
      }
      case 'pool':
        flat('walk');
        part(l + 5, back + 4, L - 10, 13);
        art('pool', { x: l + 6, y: back + 21, w: 40, h: 25, lanes: 4 });
        art('pool', { x: 16, y: back + 24, w: 14, h: 14 });
        act('swim', { x: l + 8, y: back + 23, w: 36, h: 21, n: 8 });
        art('umbrellas', { at: [[14, F - 1], [24, F - 1], [32, back + 42]] });
        bays(5);
        return true;
      case 'lido': {
        flat('res');
        art('pool', { x: l + 6, y: back + 7, w: 62, h: 27, lanes: 5 });
        art('pond', { x: 38, y: back + 24, rx: 26, ry: 16, pool: true });
        art('pond', { x: 38, y: back + 24, rx: 6, ry: 4, land: true });
        art('pool', { x: l + 8, y: back + 44, w: 24, h: 12 });
        // óriáscsúszda a toronyból a medencébe
        art('path', { pts: soft([[r - 8, F - 12], [r - 20, F - 22], [r - 10, F - 32], [r - 26, F - 36], [48, back + 36]]), w: 4, color: '#f43f5e' });
        art('path', { pts: soft([[r - 12, F - 8], [40, F - 14], [46, F - 26], [30, F - 32], [34, back + 38]]), w: 4, color: '#facc15' });
        part(r - 14, F - 14, 10, 10, 'annex');
        part(-24, F - 13, 40, 12);
        art('umbrellas', { at: [[l + 42, back + 42], [l + 52, back + 46], [l + 62, back + 42], [l + 42, back + 56], [l + 54, back + 60], [l + 12, F - 8], [l + 24, F - 4], [l + 36, F - 8]] });
        act('swim', { x: l + 9, y: back + 10, w: 56, h: 21, n: 12 });
        act('swim', { x: 18, y: back + 14, w: 40, h: 20, n: 9, round: true });
        trees([[2, back + 8], [2, back + 44], [6, back + 58]]);
        bays(12);
        return true;
      }
      case 'riverBeach': {
        flat('res');
        area(l + 1, back + 1, L - 2, D * .28, 'water');
        area(l + 1, back + D * .24, L - 2, F - back - D * .24 - 4, '#f2dfae', { snowy: .8, wave: true });
        const spots = [];
        for (let k = 0; k < 12; k++) spots.push([l + 10 + k * 9.2, back + D * .24 + 9 + (k * 5) % 13]);
        art('umbrellas', { at: spots });
        part(r - 26, F - 9, 20, 9, 'annex');
        act('swim', { x: l + 6, y: back + 3, w: L - 12, h: D * .2, n: 14 });
        act('team', { x: l + 14, y: F - 16, w: 26, h: 12, n: 5 });                 // strandröplabda
        bays(9);
        return true;
      }
      case 'funfair': {
        flat('walk');
        area(l + 4, back + 4, L - 8, F - back - 4, '#cfe3b4', { snowy: 1, r: 8 });
        art('path', { pts: [[l + 8, 6], [r - 8, 6]], w: 9, color: '#ead9b6' });
        art('path', { pts: [[-14, back + 8], [-14, F - 4]], w: 8, color: '#ead9b6' });
        const rail = loop([[4, back + 8], [r - 8, back + 8], [r - 10, back + 40], [r - 34, back + 22], [r - 44, back + 54], [r - 12, back + 58], [r - 14, -6], [2, -6], [20, back + 34]]);
        art('path', { pts: rail, w: 4.5, color: '#475569', closed: true, ties: true });
        ride(rail, 'train', 1, 42);
        act('wheel', { x: l + 36, y: back + 38, r: 27 });
        act('carousel', { x: l + 30, y: 30, r: 13 });
        act('carousel', { x: 18, y: 30, r: 10, cups: true });
        art('tents', { at: [[-32, 22, '#ef4444'], [44, 24, '#2563eb'], [58, 34, '#f59e0b'], [44, 42, '#16a34a'], [-30, 40, '#db2777']], r: 6, round: true });
        part(-10, F - 10, 24, 9);
        act('walk', { x: l + 12, y: 2, w: L - 24, h: 8, n: 16 });
        trees([[l + 8, F - 8], [r - 8, F - 8], [l + 8, back + 8], [-4, back + 10]]);
        bays(15);
        return true;
      }
      case 'rollerPark': {
        flat('yard');
        const x = l + 6, y = back + 6, w = L - 12, h = F - back - 10;
        art('rink', { x, y, w, h });
        ride(oval(x + 5, y + 5, w - 10, h - 10), 'skater', 6, 13, { spread: 6 });
        ride(oval(x + 14, y + 12, w - 28, h - 24), 'skater', 4, -11, { spread: 3 });
        bays(5);
        return true;
      }
      case 'bmx':
      case 'motocross': {
        const moto = kind === 'motocross', x = l + 10, y = back + 10, w = L - 20, h = F - back - (moto ? 30 : 18);
        flat('res');
        area(l + 4, back + 4, L - 8, F - back - 6, moto ? '#c9ab7c' : '#d8bf93', { snowy: 1, r: 10 });
        const way = loop([[0, 0], [.3, .02], [.36, .5], [.5, .5], [.54, 0], [1, 0], [1, .45], [.72, .36], [.7, .68], [1, .74], [1, 1], [.4, 1], [.34, .76], [.16, .76], [.14, 1], [0, 1]].map(([a, b]) => [x + a * w, y + b * h]));
        track(way, moto ? 9 : 6, moto ? '#8f6b42' : '#a98253');
        const line = along(way), n = moto ? 9 : 7;
        art('jumps', { at: Array.from({ length: n }, (_, k) => point(line, line.len * (k + .4) / n)), w: moto ? 9 : 6 });
        if (moto) { part(-22, F - 12, 44, 10, 'annex'); wood(14, l + 8, back + 8, L - 16, F - back - 16, 31, (u, v) => way.every(q => Math.hypot(q[0] - u, q[1] - v) > 12)); }
        ride(way, moto ? 'moto' : 'cyclist', moto ? 7 : 5, moto ? 30 : 16, { spread: moto ? 5 : 3 });
        bays(moto ? 14 : 6);
        return true;
      }
      case 'grove': {
        flat('res');
        const x = l + 14, y = back + 14, w = L - 28, h = F - back - 26;
        const ring = loop([[x, y], [x + w * .5, y + h * .1], [x + w, y], [x + w * .94, y + h * .5], [x + w, y + h], [x + w * .5, y + h * .92], [x, y + h], [x + w * .06, y + h * .5]]);
        const lanes = [[[x + 4, y + h * .5], [-40, -14], [0, y + h * .38], [40, 8], [x + w - 4, y + h * .5]], [[0, y + 6], [-12, y + h * .3], [6, y + h * .6], [0, F + 2]]];
        track(ring, 5, '#e8dcc0');
        for (const pts of lanes) art('path', { pts: soft(pts), w: 4, color: '#e8dcc0' });
        water(L * .24, y + h * .7, 28, 15);
        water(-L * .26, y + h * .24, 17, 10);
        art('umbrellas', { at: [[-52, 34], [-40, 40]], blanket: true });
        const near = (u, v) => [...ring, ...lanes.flatMap(p => p.flatMap((a, i) => i ? [0, .25, .5, .75, 1].map(t => [p[i - 1][0] + (a[0] - p[i - 1][0]) * t, p[i - 1][1] + (a[1] - p[i - 1][1]) * t]) : []))].every(q => Math.hypot(q[0] - u, q[1] - v) > 9)
          && Math.hypot((u - L * .24) / 34, (v - y - h * .7) / 21) > 1 && Math.hypot((u + L * .26) / 23, (v - y - h * .24) / 16) > 1;
        wood(100, l + 7, back + 7, L - 14, F - back - 10, 71, near);
        ride(ring, 'walker', 16, 4, { spread: 3 });
        act('walk', { x: -8, y: y + 10, w: 14, h: h - 16, n: 8 });
        bays(9);
        return true;
      }
      case 'ridingCamp': {
        flat('res');
        part(l + 6, back + 6, 18, 62);
        part(l + 24, back + 6, 34, 16, 'annex');
        area(-4, back + 8, 70, 40, '#e3cc98', { snowy: .8, fence: true, r: 6 });
        area(-4, back + 54, 70, F - back - 58, '#a9d08a', { snowy: 1, fence: true, r: 4 });
        area(l + 28, back + 28, 34, 40, '#a9d08a', { snowy: 1, fence: true, r: 4 });
        ride(oval(4, back + 14, 54, 28), 'horse', 4, 9, { spread: 2 });
        ride(oval(6, back + 60, 50, F - back - 72), 'horse', 3, -5, { spread: 4 });
        act('walk', { x: l + 32, y: back + 34, w: 26, h: 28, n: 3, horse: true });
        trees([[l + 10, F - 6], [l + 24, F - 4], [l + 40, F - 8]]);
        bays(6);
        return true;
      }
      case 'camping': {
        flat('res');
        art('path', { pts: loop([[l + 14, back + 22], [r - 14, back + 22], [r - 14, F - 20], [l + 14, F - 20]]), w: 6, color: '#dccfae', closed: true });
        art('tents', { r: 6, at: [[l + 26, back + 38, '#f97316'], [l + 42, back + 36, '#0ea5e9'], [l + 28, back + 56, '#16a34a'], [l + 46, back + 58, '#eab308'], [10, back + 38, '#7c3aed'], [26, back + 40, '#ef4444'], [44, back + 38, '#0d9488'], [14, F - 34, '#f97316'], [48, F - 34, '#2563eb']] });
        for (let k = 0; k < 5; k++) deco('box', l + 14 + k * 25, back + 5, { w: 15, h: 8, color: '#f8fafc' });     // lakókocsik
        act('fire', { x: 0, y: back + 58 });
        part(r - 30, F - 13, 24, 11);
        wood(16, l + 6, back + 16, L - 12, F - back - 20, 13, (u, v) => (u < l + 11 || u > r - 11 || v > F - 14) && u < r - 32);
        trees([[-6, back + 34], [62, back + 60]].filter(q => q[0] < r - 6));
        act('walk', { x: l + 20, y: back + 28, w: L - 40, h: F - back - 52, n: 7 });
        bays(8);
        return true;
      }
      case 'concertPark': {
        flat('res');
        art('fan', { x: 0, y: back + 24, r: Math.min(F - back - 30, 86) });
        part(-30, back + 5, 60, 17);
        for (const u of [-40, 32]) part(u, back + 9, 8, 12, 'annex');
        act('audience', { x: 0, y: back + 26, from: 14, r: 80, n: 90 });
        act('beams', { x: 0, y: back + 22 });
        art('tents', { at: [[l + 14, F - 14, '#ef4444'], [l + 28, F - 8, '#f59e0b'], [r - 14, F - 14, '#2563eb'], [r - 28, F - 8, '#16a34a']], r: 6, round: true });
        trees([[l + 8, back + 10], [l + 20, back + 8], [r - 8, back + 10], [r - 20, back + 8], [l + 8, back + 30], [r - 8, back + 30]]);
        bays(12);
        return true;
      }
      case 'opera':
        flat('walk');
        part(l + 10, back + 8, L - 20, F - back - 20);
        part(-24, back + 4, 48, 24, 'annex');                                         // zsinórpadlás
        for (let k = 0; k < 4; k++) area(-26 - k, F - 11 + k * 2, 52 + 2 * k, 1.4, '#b8a98c');   // lépcső
        for (let u = -24; u <= 24; u += 8) deco('tank', u, F - 10.5, { r: 1.7, color: '#fff7e0' });   // oszlopok
        area(-3, F - 12, 6, 10, '#b91c1c');
        trees([[l + 6, F - 4], [r - 6, F - 4], [l + 18, F - 2], [r - 18, F - 2]]);
        bays(11);
        return true;
      case 'restaurant':
        flat('walk');
        part(l + 4, back + 4, L - 8, 17);
        for (let k = 0; k < 5; k++) deco('awning', l + 4 + k * 8, back + 21, { w: 8, color: k % 2 ? '#fff7ed' : '#b91c1c' });
        art('umbrellas', { at: [[l + 9, F - 0.5], [l + 19, F - 0.5], [l + 29, F - 0.5], [l + 39, F - 0.5]], tables: true });
        bays(4);
        return true;
      case 'boatPark': {
        flat('res');
        const y = (back + F) / 2 - 2;
        track(loop([[l + 8, back + 8], [r - 8, back + 8], [r - 8, F - 6], [l + 8, F - 6]]), 4, '#e8dcc0');
        water(2, y, 54, (F - back) / 2 - 11);
        art('pond', { x: -14, y: y - 6, rx: 10, ry: 6, land: true });
        deco('tree', -16, y - 8, { r: 5 }); deco('tree', -9, y - 5, { r: 4 });
        art('path', { pts: [[26, F - 8], [26, y + 12]], w: 4, color: '#a16207' });
        part(32, F - 16, 22, 12);
        act('boats', { x: 2, y, rx: 44, ry: (F - back) / 2 - 20, n: 9 });
        wood(12, l + 4, back + 4, L - 8, F - back - 6, 5, (u, v) => Math.hypot((u - 2) / 64, (v - y) / ((F - back) / 2 + 2)) > 1 && v < F - 18);
        bays(8);
        return true;
      }
      case 'fishingPier':
        flat('res');
        area(l + 1, back + 1, L - 2, D * .5, 'water');
        art('path', { pts: [[0, 4], [0, back + 10]], w: 7, color: '#a16207', ties: true });
        art('path', { pts: [[-16, back + 10], [16, back + 10]], w: 6, color: '#a16207', ties: true });
        part(l + 6, 6, 14, 10, 'annex');
        trees([[r - 8, 10]]);
        act('fishers', { at: [[-14, back + 9, -1], [-5, back + 8, -1], [6, back + 8, -1], [14, back + 9, -1], [3, back + 24, 1], [-3, back + 30, -1]] });
        bays(4);
        return true;
      case 'nightclub':
        flat('yard');
        part(l + 4, back + 4, L - 8, 21);
        act('neon', { x: l + 4, y: back + 4, w: L - 8, h: 21, up: true });
        bays(4);
        return true;
    }
    return false;
  }

  /* --- rajz --- */
  const wet = () => Seasons.month() >= 4 && Seasons.month() <= 8;    // májustól szeptemberig van víz a medencékben
  function trace(ctx, pts, closed) {
    ctx.beginPath();
    pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    if (closed) ctx.closePath();
  }
  const dot = (ctx, x, y, r, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); };
  const box = (ctx, x, y, w, h, color) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };

  const PITCH = {
    soccer(ctx, d, tone) {
      for (let k = 0; k < 10; k++) box(ctx, d.x + k * d.w / 10, d.y, d.w / 10, d.h, tone(k % 2 ? '#5fa84f' : '#6bb55a', .9));
      ctx.strokeRect(d.x + 2, d.y + 2, d.w - 4, d.h - 4);
      ctx.beginPath(); ctx.moveTo(d.x + d.w / 2, d.y + 2); ctx.lineTo(d.x + d.w / 2, d.y + d.h - 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(d.x + d.w / 2, d.y + d.h / 2, d.h * .13, 0, 7); ctx.stroke();
      for (const s of [0, 1]) for (const [w, h] of [[.15, .58], [.05, .27]]) ctx.strokeRect(s ? d.x + d.w - 2 - d.w * w : d.x + 2, d.y + d.h * (1 - h) / 2, d.w * w, d.h * h);
    },
    gridiron(ctx, d, tone) {
      box(ctx, d.x, d.y, d.w, d.h, tone('#5d9e4c', .9));
      const e = d.w / 12;                                                          // célterület
      box(ctx, d.x + 1, d.y + 1, e, d.h - 2, tone('#b4382f', .7)); box(ctx, d.x + d.w - e - 1, d.y + 1, e, d.h - 2, tone('#2456a6', .7));
      ctx.strokeRect(d.x + 1, d.y + 1, d.w - 2, d.h - 2);
      ctx.beginPath();
      for (let k = 0; k <= 10; k++) { const u = d.x + 1 + e + k * (d.w - 2 - 2 * e) / 10; ctx.moveTo(u, d.y + 1); ctx.lineTo(u, d.y + d.h - 1); }
      for (let k = 1; k < 50; k++) { const u = d.x + 1 + e + k * (d.w - 2 - 2 * e) / 50; for (const v of [.36, .62]) { ctx.moveTo(u, d.y + d.h * v); ctx.lineTo(u, d.y + d.h * v + 1.4); } }
      ctx.stroke();
      ctx.strokeStyle = '#facc15'; ctx.lineWidth = 1.3;                            // kapuvilla
      for (const u of [d.x - .5, d.x + d.w + .5]) { ctx.beginPath(); ctx.moveTo(u, d.y + d.h * .42); ctx.lineTo(u, d.y + d.h * .58); ctx.stroke(); }
    },
    tennis(ctx, d, tone) {
      box(ctx, d.x, d.y, d.w, d.h, tone('#4d8f6b', .9));
      const x = d.x + d.w / 2 - 8, y = d.y + 7, h = d.h - 14;
      box(ctx, x, y, 16, h, tone('#c8643c', .9));
      ctx.strokeRect(x, y, 16, h); ctx.strokeRect(x + 2, y, 12, h); ctx.strokeRect(x + 2, y + h * .23, 12, h * .54);
      ctx.beginPath(); ctx.moveTo(x + 8, y + h * .23); ctx.lineTo(x + 8, y + h * .77); ctx.stroke();
      ctx.strokeStyle = '#1f2937'; ctx.beginPath(); ctx.moveTo(x - 2, y + h / 2); ctx.lineTo(x + 18, y + h / 2); ctx.stroke();
    },
  };
  const DRAW = {
    area(ctx, d, { C, tone }) {
      ctx.fillStyle = d.color === 'water' ? C.water : tone(d.color, d.snowy || 0);
      ctx.beginPath(); ctx.roundRect(d.x, d.y, d.w, d.h, d.r || 0); ctx.fill();
      if (d.fence) { ctx.strokeStyle = tone('#8d6e4c'); ctx.lineWidth = 1.1; ctx.stroke(); }
      if (d.wave) {                                                                  // hullámzó partvonal
        ctx.fillStyle = C.water; ctx.beginPath(); ctx.moveTo(d.x, d.y - 1);
        for (let u = 0; u <= d.w; u += 5) ctx.lineTo(d.x + Math.min(u, d.w), d.y + 2.5 + Math.sin(u * .16) * 2);
        ctx.lineTo(d.x + d.w, d.y - 1); ctx.fill();
      }
    },
    pitch(ctx, d, { tone }) { ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = .8; PITCH[d.sport](ctx, d, tone); },
    diamond(ctx, d, { tone }) {
      const { x, y, r } = d, wedge = (q, color) => { ctx.fillStyle = tone(color, .9); ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, q, -Math.PI * .75, -Math.PI * .25); ctx.fill(); };
      dot(ctx, x, y, 11, tone('#b98553', .9));
      wedge(r, '#b98553'); wedge(r - 5, '#5fa84f'); wedge(r * .48, '#c4925f');
      const s = r * .3;
      ctx.save(); ctx.translate(x, y); ctx.rotate(-Math.PI / 4); box(ctx, 3, -s - 0, s - 3, s - 3, tone('#6bb55a', .9)); ctx.restore();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = .9;
      ctx.beginPath(); ctx.moveTo(x - r * .707, y - r * .707); ctx.lineTo(x, y); ctx.lineTo(x + r * .707, y - r * .707); ctx.stroke();
      const q = s * .707;
      for (const [u, v] of [[0, 0], [q, -q], [0, -2 * q], [-q, -q]]) box(ctx, x + u - 1.4, y + v - 1.4, 2.8, 2.8, '#fff');
      dot(ctx, x, y - q, 2.6, tone('#b98553', .9));
    },
    path(ctx, d, { tone }) {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      trace(ctx, d.pts, d.closed);
      ctx.strokeStyle = tone(d.color, .6, -.18); ctx.lineWidth = d.w + 1; ctx.stroke();
      ctx.strokeStyle = tone(d.color, .75); ctx.lineWidth = d.w; ctx.stroke();
      if (d.ties) { ctx.lineCap = 'butt'; ctx.setLineDash([1.2, 2]); ctx.strokeStyle = tone(d.color, 0, -.35); ctx.lineWidth = d.w; ctx.stroke(); ctx.setLineDash([]); }
      if (d.line) {
        ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = .5;
        if (d.line === 1) { ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]); return; }
        // sávok: a középvonallal párhuzamos, beljebb és kijjebb tolt oválisok
        const x = Math.min(...d.pts.map(p => p[0])), y = Math.min(...d.pts.map(p => p[1])), w = Math.max(...d.pts.map(p => p[0])) - x, h = Math.max(...d.pts.map(p => p[1])) - y;
        for (const o of [-4.5, -1.5, 1.5, 4.5]) { trace(ctx, oval(x - o, y - o, w + 2 * o, h + 2 * o), true); ctx.stroke(); }
      }
    },
    pond(ctx, d, { tone, C }) {
      const color = d.land ? C.res : d.pool ? (wet() ? '#5fd0f0' : '#d5dde3') : frozen() ? '#dcecf7' : '#6fbbe6';
      ctx.fillStyle = tone('#e6d6ad', .8); ctx.beginPath(); ctx.ellipse(d.x, d.y, d.rx + 1.8, d.ry + 1.8, 0, 0, 7); ctx.fill();
      ctx.fillStyle = d.land ? color : tone(color); ctx.beginPath(); ctx.ellipse(d.x, d.y, d.rx, d.ry, 0, 0, 7); ctx.fill();
    },
    pool(ctx, d, { tone }) {
      ctx.fillStyle = tone('#f8fafc', .5); ctx.beginPath(); ctx.roundRect(d.x - 2, d.y - 2, d.w + 4, d.h + 4, 3); ctx.fill();
      ctx.fillStyle = tone(wet() ? '#4cc9f0' : '#cbd5dc'); ctx.beginPath(); ctx.roundRect(d.x, d.y, d.w, d.h, 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = .7;
      if (d.lanes) { ctx.setLineDash([2, 1]); ctx.beginPath(); for (let k = 1; k <= d.lanes; k++) { const v = d.y + k * d.h / (d.lanes + 1); ctx.moveTo(d.x + 1, v); ctx.lineTo(d.x + d.w - 1, v); } ctx.stroke(); ctx.setLineDash([]); }
    },
    rink(ctx, d, { tone }) {
      const ice = Seasons.season() === 'winter';                                    // télen jégpálya
      ctx.fillStyle = tone(ice ? '#e3f3fc' : '#b9c2cf'); ctx.beginPath(); ctx.roundRect(d.x, d.y, d.w, d.h, d.h / 2.4); ctx.fill();
      ctx.strokeStyle = tone(ice ? '#3b82f6' : '#f97316'); ctx.lineWidth = 1.8; ctx.stroke();
      ctx.lineWidth = .7; ctx.strokeStyle = ice ? '#ef4444' : 'rgba(255,255,255,.8)';
      ctx.beginPath(); ctx.arc(d.x + d.w / 2, d.y + d.h / 2, d.h * .17, 0, 7); ctx.stroke();
    },
    umbrellas(ctx, d, { tone }, detail) {
      if (!detail || (!d.blanket && Seasons.season() === 'winter')) return;
      d.at.forEach(([x, y], i) => {
        const color = CLOTH[i % CLOTH.length];
        if (d.blanket) { box(ctx, x - 4, y - 3, 8, 6, tone('#ef4444')); return; }
        if (d.tables) for (const s of [-1, 1]) dot(ctx, x + s * 3.4, y + 1.5, 1, tone('#7c5a3a')); else box(ctx, x + 1.5, y + 1.5, 2.6, 5, tone(CLOTH[(i + 3) % 8]));
        dot(ctx, x + .8, y + 1, 3.4, 'rgba(0,0,0,.18)'); dot(ctx, x, y, 3.4, tone(color));
        ctx.fillStyle = 'rgba(255,255,255,.75)';
        for (let k = 0; k < 3; k++) { const a = k * 2.094; ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, 3.4, a, a + 1.047); ctx.fill(); }
      });
    },
    tents(ctx, d, { tone }) {
      for (const [x, y, color] of d.at) {
        const r = d.r;
        if (d.round) {
          dot(ctx, x + 1.4, y + 2, r, 'rgba(0,0,0,.18)'); dot(ctx, x, y, r, tone(color, .5));
          ctx.fillStyle = tone('#fffaf0', .5);
          for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, r, a, a + Math.PI / 4); ctx.fill(); }
        } else {
          box(ctx, x - r + 1.5, y - r * .7 + 2, 2 * r, r * 1.4, 'rgba(0,0,0,.16)');
          box(ctx, x - r, y - r * .7, 2 * r, r * .7, tone(color, .6)); box(ctx, x - r, y, 2 * r, r * .7, tone(color, .6, -.22));
        }
      }
    },
    jumps(ctx, d, { tone }) {
      for (const [x, y, a] of d.at) { ctx.save(); ctx.translate(x, y); ctx.rotate(a); box(ctx, -4, -d.w / 2, 4, d.w, tone('#e2c79a', .8)); box(ctx, 0, -d.w / 2, 3, d.w, tone('#6f5232', .6)); ctx.restore(); }
    },
    fan(ctx, d, { tone }) {
      ctx.fillStyle = tone('#cfe6a9', 1); ctx.beginPath(); ctx.moveTo(d.x, d.y); ctx.arc(d.x, d.y, d.r, Math.PI * .2, Math.PI * .8); ctx.fill();
      ctx.strokeStyle = tone('#e8dcc0', .7); ctx.lineWidth = 2.4;
      for (const q of [.55, 1]) { ctx.beginPath(); ctx.arc(d.x, d.y, d.r * q, Math.PI * .2, Math.PI * .8); ctx.stroke(); }
    },
  };
  const frozen = () => Seasons.season() === 'winter' && City.state.snow > .15;
  const draw = (ctx, d, look, detail) => DRAW[d.art](ctx, d, look, detail);

  /* --- mozgó alakok --- */
  const person = (ctx, x, y, color) => { dot(ctx, x + .5, y + .6, 1.5, 'rgba(0,0,0,.2)'); dot(ctx, x, y, 1.5, color); dot(ctx, x, y, .75, '#f1c9a5'); };
  const RIDERS = {
    runner: (ctx, k) => person(ctx, 0, 0, CLOTH[k % 7]),
    walker: (ctx, k) => person(ctx, 0, 0, CLOTH[k * 3 % 7]),
    skater: (ctx, k) => { box(ctx, -1.6, -.9, 3.2, .5, '#334155'); person(ctx, 0, 0, CLOTH[k % 7]); },
    cyclist: (ctx, k) => { box(ctx, -2.8, -.4, 5.6, .8, '#1f2937'); person(ctx, 0, 0, CLOTH[k % 7]); },
    moto(ctx, k, t) { dot(ctx, -5 - (t * 9 + k) % 2, noise(k + (t * 6 | 0)) * 2 - 1, 1.8, 'rgba(180,140,95,.45)'); box(ctx, -3.6, -.8, 7.2, 1.6, '#111827'); box(ctx, -1.6, -1.1, 3.4, 2.2, CLOTH[k % 7]); dot(ctx, -.4, 0, 1.2, '#f8fafc'); },
    horse(ctx, k) {
      const coat = ['#7c4a21', '#4a2c17', '#b98a5a', '#e7e2d9'][k % 4];
      ctx.fillStyle = coat; ctx.beginPath(); ctx.ellipse(0, 0, 4, 1.6, 0, 0, 7); ctx.fill(); box(ctx, 3, -.7, 2.6, 1.4, coat); person(ctx, -.4, 0, CLOTH[k % 7]);
    },
  };
  const ACT = {
    team(ctx, d, { n, t }) {
      for (let k = 0; k < n; k++) {
        const a = noise(k + 1), b = noise(k + 30), s = .25 + noise(k + 60) * .4;
        person(ctx, d.x + d.w * (.5 + .5 * Math.sin(t * s + a * 6.3) * (.4 + .6 * b)), d.y + d.h * (.5 + .5 * Math.sin(t * s * 1.3 + b * 6.3 + 1)), k % 2 ? '#dc2626' : '#2563eb');
      }
    },
    walk(ctx, d, { n, t }) {
      for (let k = 0; k < n; k++) {
        const p = (noise(k + 3) + t * .012 * (k % 2 ? 1 : -1) * (1 + noise(k + 8)) + 10) % 2, x = d.x + d.w * (d.w > d.h ? Math.abs(p - 1) : noise(k + 5)), y = d.y + d.h * (d.w > d.h ? noise(k + 5) : Math.abs(p - 1));
        if (d.horse) { ctx.save(); ctx.translate(x, y); RIDERS.horse(ctx, k); ctx.restore(); } else person(ctx, x, y, CLOTH[k % 8]);
      }
    },
    swim(ctx, d, { n, t }) {
      for (let k = 0; k < n; k++) {
        let x = .5 + .5 * Math.sin(t * (.12 + noise(k) * .2) + k * 2.1), y = noise(k + 17);
        if (d.round) { const a = k * 2.4 + t * .1, q = .45 + .5 * noise(k + 4); x = .5 + .5 * q * Math.cos(a); y = .5 + .5 * q * Math.sin(a); }
        const u = d.x + d.w * x, v = d.y + d.h * y;
        ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = .5; ctx.beginPath(); ctx.arc(u, v, 1.8 + Math.sin(t * 3 + k) * .5, 0, 7); ctx.stroke();
        dot(ctx, u, v, 1.1, k % 3 ? '#f1c9a5' : CLOTH[k % 7]);
      }
    },
    ride(ctx, d, { n, t, fill }) {
      if (d.as === 'train') {                                                       // hullámvasút
        for (let k = 0; k < 6; k++) { const [x, y, a] = point(d.way, (fill ? t * d.speed : 40) - k * 5.4); ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = k ? '#ef4444' : '#facc15'; ctx.beginPath(); ctx.roundRect(-2.5, -1.9, 5, 3.8, 1); ctx.fill(); if (fill) dot(ctx, 0, 0, 1, '#f1c9a5'); ctx.restore(); }
        return;
      }
      for (let k = 0; k < n; k++) {
        const [x, y, a] = point(d.way, d.way.len * k / d.n + t * d.speed * (.8 + .4 * noise(k + 2)) + 200 * noise(k)), off = (noise(k + 40) - .5) * (d.spread || 0);
        ctx.save(); ctx.translate(x - Math.sin(a) * off, y + Math.cos(a) * off); ctx.rotate(a + (d.speed < 0 ? Math.PI : 0)); RIDERS[d.as](ctx, k, t); ctx.restore();
      }
    },
    boats(ctx, d, { n, t }) {
      for (let k = 0; k < Math.max(2, n); k++) {
        const idle = k >= n, a = idle ? .9 + k * .16 : k * 2.4 + t * .06 * (1 + noise(k)), q = idle ? 1 : .5 + .5 * noise(k + 7);
        ctx.save(); ctx.translate(d.x + Math.cos(a) * d.rx * q, d.y + Math.sin(a) * d.ry * q); ctx.rotate(a + Math.PI / 2);
        ctx.fillStyle = ['#b45309', '#dc2626', '#f8fafc', '#0f766e'][k % 4]; ctx.beginPath(); ctx.ellipse(0, 0, 4.4, 1.9, 0, 0, 7); ctx.fill();
        box(ctx, -2.4, -.9, 4.8, 1.8, 'rgba(60,35,15,.55)');
        if (!idle) { ctx.strokeStyle = '#e7d3ad'; ctx.lineWidth = .6; const s = Math.sin(t * 2.4 + k) * 1.4; ctx.beginPath(); ctx.moveTo(s, -4.4); ctx.lineTo(-s, 4.4); ctx.stroke(); dot(ctx, 0, 0, 1.1, CLOTH[k % 7]); }
        ctx.restore();
      }
    },
    audience(ctx, d, { n, t, fill, event }) {
      for (let k = 0; k < n; k++) {
        const a = Math.PI * (.22 + .56 * noise(k + 11)), q = d.from + (d.r - d.from) * Math.sqrt(noise(k + 77)) * (.4 + .6 * fill), hop = event ? Math.abs(Math.sin(t * 5 + k)) * .8 : 0;
        dot(ctx, d.x + Math.cos(a) * q, d.y + Math.sin(a) * q - hop, 1.3, CLOTH[k % 8]);
      }
    },
    beams(ctx, d, { t, event, dark, fill }) {
      if (!fill || (!event && dark < .3)) return;
      for (let k = 0; k < 5; k++) {
        const a = Math.PI / 2 + Math.sin(t * .9 + k * 1.3) * .7, x = d.x - 24 + k * 12;
        ctx.fillStyle = ['rgba(244,63,94,.24)', 'rgba(56,189,248,.24)', 'rgba(250,204,21,.24)', 'rgba(167,139,250,.26)', 'rgba(52,211,153,.24)'][k];
        ctx.beginPath(); ctx.moveTo(x, d.y); ctx.lineTo(x + Math.cos(a - .1) * 70, d.y + Math.sin(a - .1) * 70); ctx.lineTo(x + Math.cos(a + .1) * 70, d.y + Math.sin(a + .1) * 70); ctx.fill();
      }
    },
    // az óriáskerék szemből látszik, ezért a telek irányától függetlenül függőleges
    wheel(ctx, d, { t, angle, dark, fill }) {
      const spin = fill ? t * .22 : 0, { r } = d;
      ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(-angle);
      ctx.fillStyle = 'rgba(0,0,0,.14)'; ctx.beginPath(); ctx.ellipse(6, r * .82, r * .9, 5, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#64748b'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(-r * .5, r * .84); ctx.lineTo(0, 0); ctx.lineTo(r * .5, r * .84); ctx.stroke();
      ctx.strokeStyle = dark > .3 ? '#f0abfc' : '#e2e8f0'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, r * .84, 0, 7); ctx.stroke();
      ctx.lineWidth = .7; ctx.beginPath(); for (let k = 0; k < 12; k++) { const a = spin + k * Math.PI / 6; ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * r * .84, Math.sin(a) * r * .84); } ctx.stroke();
      for (let k = 0; k < 12; k++) { const a = spin + k * Math.PI / 6, x = Math.cos(a) * r * .84, y = Math.sin(a) * r * .84; ctx.fillStyle = CLOTH[k % 7]; ctx.beginPath(); ctx.roundRect(x - 2.4, y - .5, 4.8, 4.6, 1.2); ctx.fill(); if (dark > .3) dot(ctx, x, y, 1, '#fef9c3'); }
      dot(ctx, 0, 0, 2.6, '#facc15');
      ctx.restore();
    },
    carousel(ctx, d, { t, fill }) {
      const spin = fill ? t * .7 : 0;
      dot(ctx, d.x + 2, d.y + 2.5, d.r, 'rgba(0,0,0,.18)');
      if (d.cups) { dot(ctx, d.x, d.y, d.r, '#e0e7ff'); for (let k = 0; k < 5; k++) { const a = spin + k * 1.2566; dot(ctx, d.x + Math.cos(a) * d.r * .62, d.y + Math.sin(a) * d.r * .62, 2.8, CLOTH[k]); dot(ctx, d.x + Math.cos(a) * d.r * .62, d.y + Math.sin(a) * d.r * .62, 1.6, '#fff7ed'); } return; }
      for (let k = 0; k < 12; k++) { const a = spin + k * Math.PI / 6; ctx.fillStyle = k % 2 ? '#fff7ed' : '#e11d48'; ctx.beginPath(); ctx.moveTo(d.x, d.y); ctx.arc(d.x, d.y, d.r, a, a + Math.PI / 6 + .02); ctx.fill(); }
      dot(ctx, d.x, d.y, 2, '#facc15');
    },
    fire(ctx, d, { t, dark, fill }) {
      dot(ctx, d.x, d.y, 3.4, '#78716c'); dot(ctx, d.x, d.y, 2.4, '#292524');
      if (!fill || dark < .2) return;
      dot(ctx, d.x, d.y, 13, 'rgba(251,146,60,.16)'); dot(ctx, d.x, d.y, 2.2 + Math.sin(t * 9) * .4, '#f97316'); dot(ctx, d.x, d.y, 1.1, '#fde047');
    },
    fishers(ctx, d, { n, t }) {
      d.at.slice(0, Math.max(1, Math.ceil(n))).forEach(([x, y, s], k) => {
        ctx.strokeStyle = '#7c5a3a'; ctx.lineWidth = .6; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + s * (k % 2 ? 3 : 6), y - 8); ctx.stroke();
        dot(ctx, x + s * (k % 2 ? 3 : 6), y - 8 + Math.sin(t * 2 + k) * .5, .8, '#ef4444'); person(ctx, x, y, CLOTH[k]);
      });
    },
    neon(ctx, d, { t, dark, fill }) {
      const on = fill && dark > .15;
      ['#f472b6', '#22d3ee', '#a78bfa'].forEach((c, k) => { ctx.strokeStyle = on ? c : '#64748b'; ctx.globalAlpha = on ? .55 + .45 * Math.sin(t * 4 + k * 2) ** 2 : .5; ctx.lineWidth = 1.4; ctx.strokeRect(d.x + 3 + k * 3, d.y + 3 + k * 2.4, d.w - 6 - k * 6, d.h - 6 - k * 4.8); });
      ctx.globalAlpha = 1;
      if (on) { const g = ctx.createRadialGradient(0, d.y + d.h, 2, 0, d.y + d.h, 34); g.addColorStop(0, 'rgba(244,114,182,.4)'); g.addColorStop(1, 'rgba(244,114,182,0)'); ctx.fillStyle = g; ctx.fillRect(-34, d.y + d.h - 20, 68, 44); }
    },
  };
  function perform(ctx, d, b, angle, dark) {
    const key = b.lot.y * City.W + b.lot.x, fill = Leisure.fill(key, b);
    const n = Math.ceil((d.n || (d.at?.length ?? 0)) * fill);
    if (!fill && !['wheel', 'carousel', 'boats', 'fire', 'neon', 'ride'].includes(d.act)) return;
    if (!fill && d.act === 'boats' && Seasons.season() === 'winter') return;
    ACT[d.act](ctx, d, { n, fill, t: Sim.now, angle, dark, event: Leisure.event?.key === key });
  }

  return { plan, draw, perform };
})();
