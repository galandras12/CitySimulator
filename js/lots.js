'use strict';
/* Telkek: a zónamezőket utcára néző telkekre osztja, és megtervezi az épületeket.
   Saját (kanonikus) koordináták: u az utcával párhuzamos, v az utca felé nő, (0,0) a telek közepe. */
const Lots = (() => {
  const C = 24;
  const FRONT = [[0, 1], [0, -1], [1, 0], [-1, 0]]; // az utca iránya: D, É, K, Ny
  const ANGLE = [0, Math.PI, -Math.PI / 2, Math.PI / 2];

  function rng(seed) {
    let s = (seed * 2654435761) >>> 0 || 1;
    return () => {
      s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }

  const cellsOf = (l, W) => {
    const out = [];
    for (let y = l.y; y < l.y + l.h; y++) for (let x = l.x; x < l.x + l.w; x++) out.push(y * W + x);
    return out;
  };
  const frontCells = l => {
    const out = [];
    if (l.dir < 2) for (let x = l.x; x < l.x + l.w; x++) out.push([x, l.dir ? l.y : l.y + l.h - 1]);
    else for (let y = l.y; y < l.y + l.h; y++) out.push([l.dir === 2 ? l.x + l.w - 1 : l.x, y]);
    return out;
  };

  /* Érvénytelen telkek törlése, majd a szabad, utca melletti zónamezők felosztása.
     A meglévő telkek megmaradnak, így bővítéskor nem rendeződik át a város. */
  function update({ W, H, lots, zones, roadCells, blocked }) {
    const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
    const road = (x, y) => inside(x, y) && roadCells[y * W + x] === 1;
    const taken = new Uint8Array(W * H);
    for (const [key, l] of lots) {
      const [fx, fy] = FRONT[l.dir], x1 = l.x + l.w, y1 = l.y + l.h;
      let ok = true;
      for (let y = l.y; y < y1 && ok; y++) for (let x = l.x; x < x1 && ok; x++) {
        const i = y * W + x;
        ok = !blocked[i] && !taken[i] && zones.get(i) === l.type;
      }
      if (ok && l.dir < 2) for (let x = l.x; x < x1 && ok; x++) ok = road(x, (l.dir ? l.y : y1 - 1) + fy);
      else if (ok) for (let y = l.y; y < y1 && ok; y++) ok = road((l.dir === 2 ? x1 - 1 : l.x) + fx, y);
      if (!ok) { lots.delete(key); continue; }
      for (let y = l.y; y < y1; y++) for (let x = l.x; x < x1; x++) taken[y * W + x] = 1;
    }

    // csak az utca melletti szabad zónamező lehet egy új telek kezdőpontja
    const candidates = [];
    for (const i of zones.keys()) {
      if (taken[i] || blocked[i]) continue;
      const x = i % W, y = (i / W) | 0;
      if (road(x, y + 1) || road(x, y - 1) || road(x + 1, y) || road(x - 1, y)) candidates.push(i);
    }
    candidates.sort((a, b) => a - b);
    for (let dir = 0; dir < 4; dir++) {
      const [fx, fy] = FRONT[dir];
      const [ax, ay] = dir < 2 ? [1, 0] : [0, 1];
      for (const i of candidates) {
        const x = i % W, y = (i / W) | 0, type = zones.get(i);
        const free = (cx, cy) => {
          const c = cy * W + cx;
          return inside(cx, cy) && zones.get(c) === type && !taken[c] && !blocked[c];
        };
        if (!free(x, y) || !road(x + fx, y + fy)) continue;
        const r = rng(i + 17);

        // mennyi hely van az utca mentén és hátrafelé
        let maxAlong = 1;
        while (maxAlong < 7 && free(x + ax * maxAlong, y + ay * maxAlong) && road(x + ax * maxAlong + fx, y + ay * maxAlong + fy)) maxAlong++;
        let room = 1;
        while (room < 12 && free(x - fx * room, y - fy * room)) room++;
        const twoStreets = road(x - fx * room, y - fy * room);
        let maxDepth = room;
        if (twoStreets && (type === 'res' || room > 4)) maxDepth = Math.ceil(room / 2);

        let along, depth;
        const pick = r();
        if (type === 'res') {
          along = pick < .72 ? 1 : 2;
          depth = 2;
        } else if (type === 'com') {
          if (maxAlong >= 4 && maxDepth >= 3 && pick < .75) { along = 4 + (r() * 4 | 0); depth = 5; }      // pláza
          else if (maxAlong >= 3 && maxDepth >= 2) { along = 3 + (r() * 2 | 0); depth = 3; }               // üzletudvar
          else { along = 1 + (r() * 3 | 0); depth = 2; }                                                   // üzletsor
        } else {
          along = 2 + (r() * 3 | 0);
          depth = 2 + (r() * 3 | 0);
        }
        along = Math.min(along, maxAlong);
        depth = Math.min(depth, maxDepth);
        // üzlet és gyár ne hagyjon maga mögött használhatatlan egysoros csíkot
        if (type !== 'res' && maxDepth <= 5 && maxDepth - depth <= 1) depth = maxDepth;
        // a hátsó sorok csak a teljes szélességben szabad részig nyúlhatnak
        let d = 1;
        const rowFree = j => Array.from({ length: along }, (_, k) => free(x + ax * k - fx * j, y + ay * k - fy * j)).every(Boolean);
        while (d < depth && rowFree(d)) d++;

        const xs = [x, x + ax * (along - 1) - fx * (d - 1)], ys = [y, y + ay * (along - 1) - fy * (d - 1)];
        const lot = { x: Math.min(...xs), y: Math.min(...ys), w: Math.abs(xs[0] - xs[1]) + 1, h: Math.abs(ys[0] - ys[1]) + 1, dir, type };
        lots.set(lot.y * W + lot.x, lot);
        for (const c of cellsOf(lot, W)) taken[c] = 1;
      }
    }
  }

  /* Kanonikus koordináta -> világkoordináta */
  function toWorld(l, u, v) {
    const cx = (l.x + l.w / 2) * C, cy = (l.y + l.h / 2) * C;
    if (l.dir === 0) return [cx + u, cy + v];
    if (l.dir === 1) return [cx - u, cy - v];
    if (l.dir === 2) return [cx + v, cy - u];
    return [cx - v, cy + u];
  }

  /* --- épülettervek --- */
  const box = (u0, v0, u1, v1, k = 'main') => ({ u: u0, v: v0, w: u1 - u0, h: v1 - v0, k });

  function plan(l, seed) {
    const r = rng(seed * 7 + l.w * 31 + l.h);
    const along = l.dir < 2 ? l.w : l.h, deep = l.dir < 2 ? l.h : l.w;
    const L = along * C, D = deep * C;
    const p = { L, D, along, deep, ground: [], parts: [], deco: [], windows: [], slots: [], door: null, drive: null, dock: null, pin: null };
    ({ res: planHome, com: planShop, ind: planFactory })[l.type](p, r);
    return p;
  }

  const tree = (p, u, v, rad) => p.deco.push({ kind: 'tree', u, v, r: rad });
  function planHome(p, r) {
    const { L, D, along, deep } = p, front = D / 2, back = -D / 2;
    const side = r() < .5 ? -1 : 1;                    // melyik oldalon a kocsibejáró
    const du = side * (L / 2 - 4.5);
    const hx0 = side > 0 ? -L / 2 + 2 : -L / 2 + 10, hx1 = side > 0 ? L / 2 - 10 : L / 2 - 2;
    const setback = 3 + r() * 3;
    const depth = deep === 1 ? 10 + r() * 4 : 14 + r() * 8;
    const v1 = front - setback, v0 = Math.max(back + 2, v1 - depth), hw = hx1 - hx0;
    const shape = Math.floor(r() * (along > 1 ? 5 : 4));
    if (shape === 0) p.parts.push(box(hx0, v0, hx1, v1));
    else if (shape === 1) {                            // L alak
      const wing = hw * (.4 + r() * .15);
      p.parts.push(box(hx0, v1 - (v1 - v0) * .6, hx1, v1), box(side > 0 ? hx0 : hx1 - wing, v0, side > 0 ? hx0 + wing : hx1, v1 - (v1 - v0) * .6));
    } else if (shape === 2) {                          // keskenyebb ház hátsó toldalékkal
      p.parts.push(box(hx0 + 1, v0 + 4, hx1 - 1, v1), box(hx0 + hw * .25, v0, hx0 + hw * .7, v0 + 4, 'annex'));
    } else if (shape === 3) {                          // lépcsőzetes ikertömb
      p.parts.push(box(hx0, v0, hx0 + hw * .55, v1 - 3), box(hx0 + hw * .55, v0 + 3, hx1, v1));
    } else {                                           // U alak (széles telken)
      const wing = hw * .26;
      p.parts.push(box(hx0, v0, hx1, v0 + (v1 - v0) * .45), box(hx0, v0 + (v1 - v0) * .45, hx0 + wing, v1), box(hx1 - wing, v0 + (v1 - v0) * .45, hx1, v1));
    }
    // egyetlen bejárat: az utca felőli legelső falon
    const facade = p.parts.reduce((a, b) => (b.v + b.h > a.v + a.h + .1 || (Math.abs(b.v + b.h - a.v - a.h) <= .1 && b.w > a.w) ? b : a));
    p.door = { u: facade.u + facade.w / 2, v: facade.v + facade.h };
    p.ground.push({ ...box(p.door.u - 1.2, p.door.v, p.door.u + 1.2, front), k: 'walk' });

    let garageV = front - 18;                          // garázs nélkül: két autó egymás mögött
    const garage = r() < .5;
    if (garage) {
      garageV = front - 11 - r() * 3;
      p.parts.push(box(du - 3.8, Math.max(back + 2, garageV - 9), du + 3.8, garageV, 'annex'));
    }
    p.drive = { u: du, v: front - 6 };
    // parkolóhelyek: a bejárón látszik az autó, a garázsban nem
    p.slots.push({ u: du, v: front - 5, a: -Math.PI / 2 });
    p.slots.push(garage ? { u: du, v: garageV - 4, a: -Math.PI / 2, hidden: true } : { u: du, v: front - 14, a: -Math.PI / 2 });
    p.ground.push({ ...box(du - 3, garageV, du + 3, front), k: 'drive' });

    if (deep > 1) {
      const yard = v0 - back;
      if (yard > 12 && r() < .55) p.parts.push(box(-side * (L / 2 - 12) - 5, back + 2, -side * (L / 2 - 12) + 5, back + 9 + r() * 3, 'annex'));
      if (yard > 14 && r() < .18) p.ground.push({ ...box(side * 1, back + 3, side * 1 + 8, back + 9), k: 'pool' });
      for (let n = r() * 3 | 0; n >= 0; n--) tree(p, (r() - .5) * (L - 8), back + 4 + r() * Math.max(1, yard - 8), 2 + r() * 2);
    } else if (r() < .5) tree(p, -side * (L / 2 - 4), front - 3, 2);

    for (const q of p.parts) {
      if (q.k !== 'main') continue;
      for (const [u, v] of [[q.u + q.w * .22, q.v + q.h - .6], [q.u + q.w * .78, q.v + q.h - .6], [q.u + .6, q.v + q.h * .45], [q.u + q.w - .6, q.v + q.h * .55], [q.u + q.w * .5, q.v + .6]])
        p.windows.push({ u, v });
    }
  }

  function planShop(p, r) {
    const { L, D, along, deep } = p, front = D / 2, back = -D / 2;
    const AWNINGS = ['#e57373', '#64b5f6', '#81c784', '#ffb74d', '#ba68c8'];
    const awning = (u0, u1, v) => p.deco.push({ kind: 'awning', u: u0, v, w: u1 - u0, color: AWNINGS[r() * AWNINGS.length | 0] });
    const carpark = (u0, v0, u1, v1) => {
      p.ground.push({ ...box(u0, v0, u1, v1), k: 'parking' });
      for (let v = v0 + 3; v + 9 <= v1; v += 13)
        for (let u = u0 + 3; u + 5 <= u1; u += 7) {
          p.deco.push({ kind: 'stall', u, v, h: 8 });
          p.slots.push({ u: u + 3.5, v: v + 4, a: -Math.PI / 2 });
        }
    };
    p.drive = { u: 0, v: front - 5 };
    p.dock = { u: -L / 2 + 8, v: front - 2.5, a: 0 };  // áruátvétel
    if (deep === 1) {                                  // szorosan egymás melletti üzletsor
      p.ground.push({ ...box(-L / 2, front - 6, L / 2, front), k: 'parking' });
      for (let u = -L / 2 + 16; u + 6 <= L / 2; u += 12) p.slots.push({ u: u + 1, v: front - 3, a: 0 });
      const units = Math.max(1, Math.round(L / 16)), uw = (L - 1) / units;
      for (let n = 0; n < units; n++) {
        const u0 = -L / 2 + .5 + n * uw;
        p.parts.push(box(u0, back + 2 + (r() * 3 | 0), u0 + uw, front - 7));
        awning(u0 + 1, u0 + uw - 1, front - 7);
      }
    } else if (along >= 4 && deep >= 3) {              // pláza nagy parkolóval
      const mid = back + D * (.44 + r() * .1);
      p.parts.push(box(-L / 2 + 3, back + 3, L / 2 - 3, mid));
      let left = -L / 2 + 2;
      if (r() < .5) {                                  // L alakú oldalszárny
        p.parts.push(box(-L / 2 + 3, mid, -L / 2 + 3 + C, front - 8));
        left += C + 3;
      }
      awning(-12, 12, mid);
      carpark(left, mid + 4, L / 2 - 2, front - 1);
      p.drive = { u: L / 2 - 8, v: front - 8 };
    } else if (along >= 3) {                           // üzletudvar: kis egységek a parkoló körül
      const wing = 17;
      const n = Math.max(2, Math.round(L / 24)), uw = (L - 4) / n;
      for (let k = 0; k < n; k++) p.parts.push(box(-L / 2 + 2 + k * uw, back + 2, -L / 2 + 1 + (k + 1) * uw, back + 17));
      for (const s of [-1, 1]) {
        const u0 = s < 0 ? -L / 2 + 2 : L / 2 - 2 - wing;
        p.parts.push(box(u0, back + 18, u0 + wing, front - 4, 'annex'));
      }
      carpark(-L / 2 + wing + 3, back + 18, L / 2 - wing - 3, front - 1);
    } else {                                           // üzlet raktárral és kis parkolóval
      const mid = back + D * .58;
      p.parts.push(box(-L / 2 + 2, mid - 14 - r() * 6, L / 2 - 2, mid));
      p.parts.push(box(-L / 2 + 3, back + 2, -L / 2 + 13 + r() * 6, back + 10, 'annex'));
      awning(-L / 2 + 4, L / 2 - 4, mid);
      carpark(-L / 2 + 1, mid + 3, L / 2 - 1, front - 1);
    }
    const main = p.parts[0];
    p.door = { u: p.parts.length && deep > 1 ? 0 : main.u + main.w / 2, v: deep > 1 && along >= 3 && !(along >= 4 && deep >= 3) ? back + 17 : main.v + main.h };
    if (r() < .35) p.pin = { u: main.u + main.w / 2, v: main.v + main.h / 2, kind: r() * 4 | 0 };
  }

  function planFactory(p, r) {
    const { L, D, along, deep } = p, front = D / 2, back = -D / 2;
    p.ground.push({ ...box(-L / 2 + 1, back + 1, L / 2 - 1, front), k: 'yard' });
    const side = r() < .5 ? -1 : 1;
    const gate = side * (L / 2 - 7);
    p.drive = { u: gate, v: front - 6 };
    p.dock = { u: gate, v: front - 9, a: -Math.PI / 2 };
    p.ground.push({ ...box(gate - 4, front - 12, gate + 4, front), k: 'drive' });
    const hallFront = deep === 1 ? front - 13 : Math.min(front - 13, back + D * (.55 + r() * .15));
    // dolgozói parkoló a kapu mellett
    const u0 = side > 0 ? -L / 2 + 2 : gate + 6, u1 = side > 0 ? gate - 6 : L / 2 - 2;
    if (u1 - u0 >= 7) {
      p.ground.push({ ...box(u0, front - 11, u1, front - 1), k: 'parking' });
      for (let u = u0; u + 6 <= u1; u += 7) {
        p.deco.push({ kind: 'stall', u, v: front - 10, h: 8 });
        p.slots.push({ u: u + 3.5, v: front - 6, a: -Math.PI / 2 });
      }
    }
    const shape = along > 1 && deep > 1 ? r() * 3 | 0 : 0;
    if (shape === 0) p.parts.push(box(-L / 2 + 3, back + 3, L / 2 - 3, hallFront));
    else if (shape === 1) {                            // két párhuzamos csarnok
      p.parts.push(box(-L / 2 + 3, back + 3, -2, hallFront), box(2, back + 3, L / 2 - 3, hallFront - r() * 6));
    } else {                                           // L alakú csarnok
      p.parts.push(box(-L / 2 + 3, back + 3, L / 2 - 3, back + (hallFront - back) * .55),
        box(side > 0 ? -L / 2 + 3 : 1, back + (hallFront - back) * .55, side > 0 ? -1 : L / 2 - 3, hallFront));
    }
    const main = p.parts[0];
    p.door = { u: main.u + main.w / 2, v: main.v + main.h };
    for (let v = back + 7; v < hallFront - 6; v += 8) p.deco.push({ kind: 'roof', u: main.u + 3, v, w: main.w - 6 });
    if (deep > 1) {
      const ou = -side * (L / 2 - 11);
      if (r() < .7 && front - hallFront > 24) p.parts.push(box(ou - 8, hallFront + 2, ou + 8, front - 13, 'annex'));   // iroda
      if (r() < .5 && front - hallFront > 22) {
        const n = 1 + (r() * 3 | 0);
        for (let k = 0; k < n; k++) p.deco.push({ kind: 'silo', u: gate - side * (10 + k * 9), v: hallFront + 6, r: 4 });
      }
    }
    if (r() < .5) p.deco.push({ kind: 'chimney', u: main.u + main.w - 6, v: main.v + 6, r: 3.5 });
  }

  // Parkolók és közművek alaprajza; false, ha a fajta máshol készül.
  function extraPlan(p, kind, L, D, front, back) {
    const l = -L / 2, part = (u, v, w, h, k = 'main') => p.parts.push({ u, v, w, h, k });
    const deco = (k, u, v, extra) => p.deco.push({ kind: k, u, v, ...extra });
    const flat = k => { p.ground[0] = { ...p.ground[0], k }; };
    if (kind.startsWith('park')) {
      for (let v = front - 14; v > back + 6; v -= 22)
        for (let u = l + 3; u + 7 <= L / 2 - 2; u += 7) {
          deco('stall', u, v - 5, { h: 10 });
          p.slots.push({ u: u + 3.5, v, a: -Math.PI / 2 });
        }
      return true;
    }
    if (kind === 'garage' || kind === 'underground') {
      if (kind === 'garage') {
        part(l + 3, back + 3, L - 6, D - 12);
        for (let v = back + 10; v < front - 14; v += 9) deco('roof', l + 7, v, { w: L - 14 });
      } else {
        part(-9, front - 16, 18, 12, 'annex');        // lehajtó
        for (const du of [-14, 14]) deco('tree', du, back + 10, { r: 5 });
      }
      for (let n = 0; n < (kind === 'garage' ? 60 : 80); n++) p.slots.push({ u: 0, v: front - 12, a: -Math.PI / 2, hidden: true });
      return true;
    }
    const bays = (n, step = 9, u0 = l + 10) => {
      for (let k = 0; k < n && u0 + k * step <= L / 2 - 6; k++) {
        const u = u0 + k * step;
        deco('stall', u - step / 2, front - 17, { h: 15 });
        p.slots.push({ u, v: front - 9, a: -Math.PI / 2 });
      }
    };
    const trees = list => { for (const [u, v] of list) deco('tree', u, v, { r: 5 }); };
    if (Venues.plan(kind, { l, L, D, back, front, part, deco, flat, trees, bays })) return true;
    const dock = () => { p.dock = { u: L / 2 - 11, v: front - 14, a: -Math.PI / 2 }; };
    switch (kind) {
      case 'trainStation':
        flat('walk');
        part(l + 8, back + 8, L - 16, D * .4);
        part(-11, back + 4, 22, D * .55, 'annex');
        p.ground.push({ u: l, v: back + 1, w: L, h: 6, k: 'yard' });
        bays(5, 9);
        return true;
      case 'cargoTerminal':
        flat('yard');
        part(l + 6, back + 8, L * .35, D * .45);
        for (let n = 0; n < 8; n++) part(2 + (n % 4) * 13, back + 8 + (n / 4 | 0) * 13, 11, 9, 'annex');
        dock();
        bays(3);
        return true;
      case 'farm':
        flat('res');
        part(l + 8, back + 8, 30, 18);
        part(l + 42, back + 10, 14, 12, 'annex');
        deco('silo', l + 64, back + 15, { r: 6 });
        p.ground.push({ u: l + 4, v: back + 30, w: L - 8, h: 5, k: 'drive' }, { u: L / 2 - 16, v: back + 30, w: 10, h: D - 30, k: 'drive' });
        for (const [u, v, w, h] of [[l + 72, back + 5, L - 78, 22], [l + 5, back + 38, L * .5 - 28, D - 60], [l + L * .5 - 18, back + 38, L * .5 - 4, D - 60]]) deco('field', u, v, { w, h });
        bays(4);
        dock();
        return true;
      case 'forestry':
        flat('res');
        part(l + 8, front - 40, 24, 16);
        for (let v = back + 9; v < front - 44; v += 13) for (let u = l + 8; u < L / 2 - 5; u += 13) deco('tree', u + (v * 7 % 5), v, { r: 5.5 });
        for (let n = 0; n < 4; n++) deco('box', 2 + (n % 2) * 21, front - 39 + (n >> 1) * 8, { w: 18, h: 6, color: '#8d6e4b' });
        bays(3);
        dock();
        return true;
      case 'mine':
        flat('yard');
        deco('tank', -L / 6, back + 26, { r: 21, color: '#8d8271' });
        deco('tank', -L / 6, back + 26, { r: 15, color: '#6b6256' });
        deco('tank', -L / 6, back + 26, { r: 8, color: '#453f38' });
        part(L / 2 - 32, back + 8, 24, 30);
        for (const [u, v, r] of [[L / 2 - 40, back + 50, 9], [L / 2 - 20, back + 48, 7]]) deco('pile', u, v, { r, color: '#7c6f64' });
        bays(4);
        dock();
        return true;
      case 'foodPlant':
        flat('yard');
        part(l + 6, back + 6, L * .6, D * .46);
        for (const v of [back + 14, back + 32]) deco('silo', L / 2 - 14, v, { r: 7 });
        bays(5);
        dock();
        return true;
      case 'sawmill':
        flat('yard');
        part(l + 6, back + 6, L * .5, D * .42);
        for (let n = 0; n < 6; n++) deco('box', 10 + (n % 2) * 17, back + 7 + (n >> 1) * 9, { w: 14, h: 7, color: n % 2 ? '#d7a86e' : '#8d6e4b' });
        bays(4);
        dock();
        return true;
      case 'steelworks':
        flat('yard');
        part(l + 6, back + 6, L * .62, D * .4);
        part(l + 6, back + 10 + D * .4, L * .3, 14, 'annex');
        for (const n of [0, 1]) deco('chimney', L / 2 - 14 - n * 14, back + 14, { r: 5, smoke: true });
        deco('pile', L / 2 - 22, back + 38, { r: 10, color: '#6b4f3f' });
        bays(6);
        dock();
        return true;
      case 'furnitureFactory':
        flat('yard');
        part(l + 6, back + 6, L - 12, D * .34);
        part(l + 6, back + 6, L * .32, D * .5, 'annex');
        for (let u = l + 14; u < L / 2 - 12; u += 12) deco('roof', u, back + 14, { w: 8 });
        bays(5);
        dock();
        return true;
      case 'machineFactory':
        flat('yard');
        part(l + 6, back + 6, L * .56, D * .5);
        part(l + 12 + L * .56, back + 6, L * .24, D * .34, 'annex');
        for (let v = back + 14; v < back + D * .5; v += 9) deco('roof', l + 12, v, { w: L * .56 - 12 });
        deco('tank', L / 2 - 16, back + 42, { r: 6, color: '#90a4ae' });
        bays(7);
        dock();
        return true;
      case 'warehouse':
        flat('yard');
        part(l + 5, back + 5, L - 10, D * .5);
        for (let n = 0; n < 4; n++) deco('box', l + 40 + n * 14, back + 9 + D * .5, { w: 11, h: 5, color: ['#1d4ed8', '#d97706', '#0f766e', '#64748b'][n] });
        bays(2);
        dock();
        return true;
      case 'stormCentre':
        flat('yard');
        part(l + 6, back + 6, L * .6, D * .5);
        part(L / 2 - 26, back + 6, 18, 18, 'annex');
        deco('chimney', L / 2 - 17, back + 15, { r: 4 });       // rádiótorony
        deco('tree', l + 9, front - 9, { r: 5 });
        bays(4);
        return true;
      case 'floodPump':
        part(l + 6, back + 6, L * .5, D * .5);
        for (const u of [L / 2 - 14, L / 2 - 14]) deco('tank', u, back + 16, { r: 9, color: '#0284c7' });
        return true;
      case 'battery':
        flat('yard');
        for (let n = 0; n < 4; n++) deco('box', l + 8 + n * 15, back + 8, { w: 11, h: D * .5, color: n % 2 ? '#0f766e' : '#14b8a6' });
        return true;
      case 'bakery':
      case 'cafe':
        part(l + 5, back + 6, L - 10, D * .5);
        if (kind === 'cafe') for (const u of [l + 10, 0, L / 2 - 10]) deco('tank', u, front - 20, { r: 3.5, color: '#f4a261' });
        bays(3);
        dock();
        return true;
      case 'market':
        part(l + 6, back + 6, L - 12, D * .52);
        bays(8);
        dock();
        return true;
      case 'fuel':
        part(l + 5, back + 5, L * .4, D * .35);
        part(2, back + 14, L / 2 - 8, D * .34, 'annex');
        for (const u of [12, 26]) deco('tank', u, back + 20, { r: 3, color: '#e53935' });
        bays(5);
        return true;
      case 'hotel':
        part(l + 6, back + 6, L - 12, D * .3);
        part(l + 6, back + 6, 18, D - 26, 'annex');
        deco('tank', L / 4, 2, { r: 8, color: '#4fc3f7' });
        bays(6);
        return true;
      case 'office':
        part(l + 10, back + 8, L - 20, D - 30);
        part(l + 18, back + 16, L - 36, D - 46, 'annex');
        bays(7);
        return true;
      case 'playground':
        flat('res');
        deco('tank', -10, -8, { r: 9, color: '#ffd166' });
        deco('tank', 11, 7, { r: 6, color: '#ef476f' });
        p.ground.push({ u: -18, v: 9, w: 14, h: 8, k: 'walk' });
        trees([[l + 7, back + 7], [L / 2 - 7, back + 7], [L / 2 - 7, front - 7]]);
        return true;
      case 'fountain':
        flat('walk');
        deco('tank', 0, 0, { r: 15, color: '#b0bec5' });
        deco('tank', 0, 0, { r: 11, color: '#4fc3f7' });
        deco('tank', 0, 0, { r: 4, color: '#e1f5fe' });
        trees([[l + 6, back + 6], [L / 2 - 6, back + 6], [l + 6, front - 6], [L / 2 - 6, front - 6]]);
        return true;
      case 'museum':
        flat('walk');
        part(l + 8, back + 6, L - 16, D * .42);
        for (let u = l + 14; u < L / 2 - 12; u += 12) deco('tank', u, back + D * .42 + 10, { r: 2.5, color: '#f5f5f4' });
        bays(6);
        return true;
      case 'church':
        flat('res');
        part(-12, back + 8, 24, D - 34);
        part(-22, back + 22, 44, 16, 'annex');
        part(-8, front - 28, 16, 16, 'annex');
        deco('tank', 0, front - 20, { r: 4, color: '#c9a227' });
        trees([[l + 8, back + 8], [L / 2 - 8, back + 8], [l + 8, front - 12], [L / 2 - 8, front - 12]]);
        return true;
      case 'stadium':
        flat('yard');
        part(l + 8, back + 6, L - 16, 16);
        part(l + 8, front - 44, L - 16, 16);
        part(l + 8, back + 24, 16, D - 70, 'annex');
        part(L / 2 - 24, back + 24, 16, D - 70, 'annex');
        p.ground.push({ u: l + 26, v: back + 24, w: L - 52, h: D - 70, k: 'res' }, { u: -1, v: back + 24, w: 2, h: D - 70, k: 'walk' });
        bays(14);
        return true;
      case 'zoo':
        flat('res');
        p.ground.push({ u: -4, v: back + 4, w: 8, h: D - 8, k: 'walk' }, { u: l + 4, v: -12, w: L - 8, h: 7, k: 'walk' });
        deco('tank', -L / 4, back + 26, { r: 14, color: '#81d4fa' });
        deco('tank', L / 4, back + 22, { r: 10, color: '#d7b98e' });
        part(l + 10, 2, L * .25, 18, 'annex');
        part(L / 4 - 8, 0, L * .2, 22, 'annex');
        for (let n = 0; n < 14; n++) deco('tree', l + 10 + (n * 37) % (L - 20), back + 10 + (n * 53) % (D - 45), { r: 5 });
        bays(10);
        return true;
      case 'clinic':
        part(l + 5, back + 5, L - 10, D - 16);
        deco('cross', 0, back + 5 + (D - 16) / 2, { r: 7, color: '#2e7d32' });
        return true;
      case 'hospitalSmall':
        part(l + 6, back + 6, L - 12, D * .5);
        part(l + 6, back + 6, 22, D - 34, 'annex');
        deco('cross', 6, back + 6 + D * .25, { r: 11, color: '#e53935' });
        bays(2, 14, L / 2 - 30);
        return true;
      case 'hospitalBig':
        part(l + 6, back + 6, L * .52, D - 34);
        part(l + 6 + L * .52, back + 22, L * .12, D - 66, 'annex');
        deco('cross', l + 6 + L * .26, back + 6 + (D - 34) / 2, { r: 17, color: '#e53935' });
        deco('helipad', L / 2 - 30, back + 30, { r: 22 });
        bays(5, 13);
        return true;
      case 'policeSmall':
      case 'policeBig': {
        const n = kind === 'policeBig' ? 5 : 2;
        part(l + 5, back + 5, L - 10, D - 28);
        deco('badge', 0, back + 5 + (D - 28) / 2, { r: kind === 'policeBig' ? 9 : 6 });
        bays(n, 13);
        return true;
      }
      case 'fireSmall':
      case 'fireBig': {
        const n = kind === 'fireBig' ? 4 : 2;
        part(l + 5, back + 4, L - 10, D - 30);
        if (kind === 'fireBig') part(L / 2 - 17, back + 6, 10, 10, 'annex');   // szárítótorony
        for (let k = 0; k < n; k++) deco('gate', l + 8 + k * 18, front - 28, {});
        bays(n, 18, l + 15);
        return true;
      }
      case 'crematorium':
        flat('yard');
        part(l + 10, back + 12, L - 30, D * .45);
        deco('chimney', L / 2 - 12, back + 16, { r: 4.5, smoke: true });
        for (const u of [l + 9, L / 2 - 9]) deco('tree', u, front - 9, { r: 5 });
        bays(1, 14, -6);
        return true;
      case 'roadDepot':
        part(l + 5, back + 5, L * .55, D * .45);
        deco('pile', L / 2 - 18, back + 17, { r: 11, color: '#eceff1' });   // sókupac
        deco('pile', L / 2 - 36, back + 15, { r: 7, color: '#3f3f46' });    // aszfalt
        bays(4, 17, l + 13);
        return true;
      case 'treatmentRiver':
        part(l + 5, front - 22, 24, 14);
        for (const [u, v] of [[l + 17, back + 17], [L / 2 - 17, back + 17], [L / 2 - 17, front - 19]]) deco('tank', u, v, { r: 14, color: '#29b6f6' });
        return true;
      case 'garden':
        flat('res');
        p.ground.push({ u: -3.5, v: back, w: 7, h: D, k: 'walk' }, { u: l, v: -3.5, w: L, h: 7, k: 'walk' });
        deco('tank', -L / 4 - 2, -D / 4 - 2, { r: 8, color: '#4fc3f7' });
        for (const [u, v] of [[L / 4 + 2, -D / 4], [L / 4 + 12, -D / 4 - 8], [L / 4, D / 4], [L / 4 + 10, D / 4 + 8], [-L / 4, D / 4 + 4], [-L / 4 - 10, D / 4 - 6], [L / 4 - 8, -D / 4 - 10]])
          deco('tree', u, v, { r: 6 });
        return true;
      case 'school':
        flat('yard');
        part(l + 6, back + 6, L - 12, D * .34);
        part(l + 6, back + 6, 20, D - 24, 'annex');
        part(L / 2 - 26, back + 6, 20, D - 24, 'annex');
        deco('tree', -14, front - 14, { r: 5 });
        deco('tree', 14, front - 14, { r: 5 });
        return true;
      case 'airportSmall':
      case 'airport': {
        const big = kind === 'airport', r = big ? 20 : 14, wide = big ? 24 : 17, taxi = big ? 52 : 36, apron = big ? 66 : 44, end = big ? 108 : 66;
        flat('res');
        const strip = (u0, v0, u1, v1, k) => p.ground.push({ u: u0, v: back + v0, w: u1 - u0, h: v1 - v0, k });
        strip(l + 6, taxi - 5, L / 2 - 6, taxi + 5, 'apron');
        for (const s of [-1, 1]) strip(s * (L / 2 - 16) - 7, r, s * (L / 2 - 16) + 7, taxi + 5, 'apron');
        strip(l + 14, taxi, L / 2 - 14, end, 'apron');
        strip(l + 14, end + (big ? 28 : 13), L / 2 - 14, D, 'parking');
        deco('runway', l + 4, back + r - wide / 2, { w: L - 8, h: wide });
        deco('taxiway', l + 18, back + taxi, { w: L - 36, stands: big ? [-84, -28, 28, 84] : [-32, 32], to: back + apron });
        if (big) {
          part(-104, back + end, 208, 24);
          part(-24, back + end - 6, 48, 34, 'annex');
          part(l + 16, back + end + 8, 14, 14, 'annex');          // irányítótorony
          deco('tank', l + 23, back + end + 13, { r: 5, color: '#7dd3fc' });
        } else {
          part(-30, back + end, 60, 12);
          part(l + 14, back + taxi + 8, 26, 22, 'annex');         // hangár
        }
        bays(big ? 26 : 16);
        return true;
      }
      case 'port':
        flat('quay');
        part(l + 12, back + 24, L - 24, 20);
        part(-13, back + 21, 26, 26, 'annex');
        for (let u = l + 8; u < L / 2; u += 17) deco('tank', u, back + 5, { r: 1.7, color: '#334155' });    // kikötőbakok
        p.ground.push({ u: -4, v: back, w: 8, h: 22, k: 'walk' });
        bays(9);
        return true;
      case 'postOffice':
        flat('walk');
        part(l + 6, back + 5, L - 12, D * .5);
        deco('envelope', 0, back + 5 + D * .25, { w: 15, h: 10 });
        bays(2);
        deco('tank', L / 2 - 9, front - 8, { r: 2.4, color: '#dc2626' });
        return true;
      case 'parcelHub':
        flat('yard');
        part(l + 6, back + 6, L - 12, D * .5);
        part(l + 6, back + 6, 24, D * .5 + 9, 'annex');
        deco('envelope', 12, back + 6 + D * .25, { w: 26, h: 17 });
        for (let n = 0; n < 4; n++) deco('bin', l + 40 + n * 17, back + 8 + D * .5, { color: ['#d6a56a', '#c08a4d'][n % 2] });
        bays(8, 11, l + 14);
        return true;
      case 'parcelLocker':
        flat('walk');
        part(l + 3, back + 4, L - 6, 7);
        deco('lockers', l + 3, back + 11, { w: L - 6 });
        return true;
      case 'ferry':
        flat('quay');
        part(l + 7, back + 18, L * .42, 16);
        p.ground.push({ u: 6, v: back, w: 10, h: D, k: 'walk' });
        for (const u of [l + 5, 0, L / 2 - 5]) deco('tank', u, back + 4, { r: 1.6, color: '#334155' });
        deco('tree', L / 2 - 8, front - 9, { r: 3.5 });
        return true;
      case 'cargoPort':
        flat('quay');
        for (let n = 0; n < 15; n++) deco('box', l + 10 + (n % 5) * 17, back + 32 + (n / 5 | 0) * 9, { w: 15, h: 7, color: ['#1d4ed8', '#dc2626', '#0f766e', '#d97706', '#64748b'][(n * 7 + 3) % 5] });
        part(L / 2 - 42, back + 30, 34, 24);
        for (const u of [-38, 14]) deco('crane', u, back + 12, {});
        dock();
        bays(4);
        return true;
      case 'kindergarten':
        flat('res');
        part(l + 5, back + 4, L - 10, D * .42);
        deco('tank', -10, front - 13, { r: 5, color: '#ffd166' });
        deco('tank', 4, front - 12, { r: 3.5, color: '#ef476f' });
        deco('tree', L / 2 - 7, front - 9, { r: 4 });
        return true;
      case 'highSchool':
        flat('yard');
        part(l + 6, back + 6, L * .48, D - 28);
        part(l + 6, back + 6, L * .3, 16, 'annex');
        p.ground.push({ u: 6, v: back + 6, w: L / 2 - 12, h: D - 26, k: 'res' }, { u: 6 + (L / 2 - 12) / 2 - .6, v: back + 6, w: 1.2, h: D - 26, k: 'walk' });   // sportpálya
        deco('tree', 10, front - 9, { r: 5 });
        deco('tree', L / 2 - 10, front - 9, { r: 5 });
        return true;
      case 'creche':
        flat('res');
        part(l + 6, back + 5, L - 12, D * .38);
        part(l + 6, back + 5, 13, D * .55, 'annex');
        deco('tank', 2, front - 14, { r: 5, color: '#fda4af' });       // homokozó
        deco('tank', 14, front - 11, { r: 3, color: '#7dd3fc' });
        deco('tree', L / 2 - 6, front - 8, { r: 4 });
        return true;
      case 'dayClub':
        flat('res');
        part(l + 5, back + 5, L - 10, D * .4);
        p.ground.push({ u: -8, v: back + D * .4 + 7, w: 16, h: 12, k: 'walk' });   // terasz
        for (const u of [-4, 4]) deco('tank', u, back + D * .4 + 13, { r: 2, color: '#fef3c7' });
        trees([[l + 7, front - 8], [L / 2 - 7, front - 8]]);
        return true;
      case 'elderHome':
        flat('res');
        part(l + 6, back + 6, L - 12, D * .3);
        part(l + 6, back + 6, 18, D * .6, 'annex');
        part(L / 2 - 24, back + 6, 18, D * .6, 'annex');
        p.ground.push({ u: -3, v: back + D * .3 + 6, w: 6, h: D * .6, k: 'walk' });
        deco('tank', 0, 4, { r: 6, color: '#4fc3f7' });
        trees([[-14, 8], [14, 8], [l + 8, front - 8], [L / 2 - 8, front - 8]]);
        return true;
      case 'townHall':
        flat('walk');
        part(l + 6, back + 5, L - 12, D * .42);
        part(-13, back + 3, 26, D * .42 + 8, 'annex');
        for (const u of [-9, -3, 3, 9]) deco('tank', u, back + D * .42 + 13, { r: 1.7, color: '#f5f5f4' });   // oszlopsor
        deco('tank', -L / 4, front - 13, { r: 5, color: '#4fc3f7' });
        trees([[l + 7, front - 8], [-L / 4 + 13, front - 8], [L / 2 - 7, front - 30]]);
        bays(3, 14, L / 4 - 6);
        return true;
      case 'socialCentre':
        flat('walk');
        part(l + 6, back + 5, L - 12, D * .5);
        part(-9, back + 3, 18, D * .5 + 6, 'annex');
        bays(3);
        return true;
      case 'library':
        flat('walk');
        part(l + 6, back + 5, L - 12, D * .5);
        for (const u of [-12, -4, 4, 12]) deco('tank', u, back + 5 + D * .5 + 3, { r: 1.6, color: '#f5f5f4' });
        trees([[l + 7, front - 7], [L / 2 - 7, front - 7]]);
        return true;
      case 'metro':
        flat('walk');
        part(-11, back + 8, 22, 15, 'annex');
        p.ground.push({ u: -6, v: 2, w: 12, h: 12, k: 'yard' });       // lépcső a mélybe
        for (let v = 3; v < 14; v += 3) p.ground.push({ u: -6, v, w: 12, h: 1, k: 'drive' });
        trees([[l + 6, front - 7], [L / 2 - 6, front - 7]]);
        return true;
      case 'tramDepot':
        flat('yard');
        part(l + 5, back + 4, L - 10, D * .5);
        for (let n = 0; n < 4; n++) {
          deco('gate', l + 12 + n * 20, back + 4 + D * .5, {});
          for (const d of [5, 9]) p.ground.push({ u: l + 12 + n * 20 + d, v: back + 7 + D * .5, w: .9, h: D * .5 - 7, k: 'drive' });
        }
        return true;
      case 'university':
        flat('yard');
        part(l + 7, back + 7, L - 14, D * .28);
        part(l + 7, back + D * .42, L * .26, D * .42, 'annex');
        part(L / 2 - 7 - L * .26, back + D * .42, L * .26, D * .42, 'annex');
        deco('tank', 0, D * .16, { r: 9, color: '#4fc3f7' });
        for (const u of [-26, -13, 13, 26]) deco('tree', u, front - 10, { r: 5 });
        return true;
      case 'cemetery':
        flat('yard');
        p.ground.push({ u: -4, v: back + 2, w: 8, h: D - 4, k: 'walk' });
        part(L / 2 - 26, front - 22, 20, 14, 'annex');        // ravatalozó
        deco('graves', l + 6, back + 6, { w: L - 12, h: D - 34 });
        for (let u = l + 8; u < L / 2 - 30; u += 18) deco('tree', u, front - 5, { r: 4 });
        bays(2, 14, l + 12);
        return true;
      case 'solar':
        flat('yard');
        for (let v = back + 4; v + 7 < front - 2; v += 11)
          for (let u = l + 4; u + 12 <= L / 2 - 3; u += 14) deco('panel', u, v, { w: 12, h: 7 });
        return true;
      case 'wind':
        flat('yard');
        deco('turbine', 0, 0, { r: 20 });
        return true;
      case 'gas':
        part(l + 6, back + 8, L * .45, D * .5);
        for (const n of [0, 1]) deco('tank', L / 2 - 17, back + 17 + n * 24, { r: 10 });
        deco('chimney', l + 16, front - 16, { r: 4 });
        return true;
      case 'coal':
        part(l + 6, back + 6, L * .5, D * .55);
        for (const n of [0, 1]) deco('chimney', l + 14 + n * 14, front - 16, { r: 5, smoke: true });
        deco('pile', L / 2 - 22, back + 20, { r: 14, color: '#37373a' });
        deco('pile', L / 2 - 16, front - 20, { r: 10, color: '#2b2b2e' });
        return true;
      case 'nuclear':
        flat('yard');
        part(l + 8, back + 40, L * .4, D - 52);
        for (const n of [0, 1]) deco('cooling', L / 2 - 30 - n * 46, back + 28, { r: 20 });
        deco('tank', l + 26, back + 22, { r: 12 });
        return true;
      case 'hydro':
        p.ground.length = 0;                          // a víz látszódjon alatta
        part(l + 1, -7, L - 2, 14);
        for (let u = l + 8; u < L / 2 - 6; u += 12) part(u, -10, 5, 20, 'annex');
        return true;
      case 'pumpGround':
      case 'pumpRiver':
        part(-14, back + 8, 28, 18);
        deco('tank', 0, front - 12, { r: 6, color: '#4fc3f7' });
        return true;
      case 'tower':
        flat('yard');
        deco('tank', 0, 0, { r: 17, color: '#81d4fa' });
        return true;
      case 'treatment':
        part(l + 5, front - 24, 30, 16);
        for (const [u, v] of [[l + 18, back + 18], [L / 2 - 18, back + 18], [L / 2 - 18, front - 20]]) deco('tank', u, v, { r: 13, color: '#4fc3f7' });
        return true;
      case 'wasteDepot':
        part(l + 5, back + 5, L - 10, 20);
        for (let n = 0; n < 3; n++) p.slots.push({ u: l + 16 + n * 20, v: front - 16, a: -Math.PI / 2 });
        for (const s of p.slots) deco('stall', s.u - 8, s.v - 12, { h: 22 });
        return true;
      case 'landfill':
        flat('yard');
        for (let n = 0; n < 9; n++) deco('pile', l + 18 + (n % 4) * 26 + (n % 3) * 3, back + 18 + (n / 4 | 0) * 22, { r: 11, color: ['#8d7b68', '#7a6f63', '#9a8c78'][n % 3] });
        part(L / 2 - 22, front - 18, 16, 12, 'annex');
        return true;
      case 'recycling':
        part(l + 5, back + 5, L - 10, D * .5);
        ['#1e88e5', '#43a047', '#fdd835', '#8d6e63'].forEach((color, n) => deco('bin', l + 8 + n * 15, front - 20, { color }));
        return true;
      default:
        return false;
    }
  }

  /* Közlekedési és közmű épületek alaprajza, beállói. */
  function structurePlan(s) {
    const along = s.dir < 2 ? s.w : s.h, deep = s.dir < 2 ? s.h : s.w;
    const L = along * C, D = deep * C, front = D / 2, back = -D / 2;
    const p = { L, D, along, deep, ground: [], parts: [], deco: [], windows: [], slots: [], door: null, dock: null, pin: null, drive: { u: 0, v: front - 5 } };
    p.ground.push({ ...box(-L / 2 + 1, back + 1, L / 2 - 1, front), k: 'parking' });
    if (extraPlan(p, s.kind, L, D, front, back)) return p;
    if (s.kind === 'taxi') {
      p.parts.push(box(-L / 2 + 4, back + 3, L / 2 - 4, back + 15));
      for (let n = 0; n < 3; n++) {
        const u = -L / 2 + 10 + n * 14;
        p.deco.push({ kind: 'stall', u: u - 6, v: front - 24, h: 20 });
        p.slots.push({ u, v: front - 14, a: -Math.PI / 2 });
      }
    } else if (s.kind === 'depot') {
      p.parts.push(box(-L / 2 + 4, back + 3, L / 2 - 4, back + 26));
      for (let n = 0; n < 6; n++) {
        const u = -L / 2 + 10 + n * 15.2;
        p.deco.push({ kind: 'stall', u: u - 7.6, v: front - 34, h: 28 });
        p.slots.push({ u, v: front - 20, a: -Math.PI / 2 });
      }
    } else {                                            // nagy buszállomás: fedett peronok
      p.parts.push(box(-L / 2 + 6, back + 4, L / 2 - 6, back + 16));
      for (let n = 0; n < 4; n++) {
        const v = back + 25 + n * 11;
        p.ground.push({ ...box(-L / 2 + 8, v + 3.5, L / 2 - 26, v + 6), k: 'walk' });
        p.slots.push({ u: -L / 2 + 30 + (n % 2) * 24, v: v - .5, a: 0 });
      }
      p.drive = { u: L / 2 - 12, v: front - 5 };
    }
    return p;
  }

  return { C, FRONT, ANGLE, structurePlan, update, cellsOf, frontCells, toWorld, plan };
})();
