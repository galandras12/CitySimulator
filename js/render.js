'use strict';
/* Térkép kirajzolása Google Maps-szerű stílusban. */
const Renderer = (() => {
  const { W, H, CELL, DIRS, ROADS, ROAD_KEYS, ZONES, TERRAIN, state, idx, inside, edgeKey, hash } = City;
  const STREET_NAMES = ['Kossuth Lajos', 'Petőfi Sándor', 'Rákóczi', 'Ady Endre', 'Jókai Mór', 'Széchenyi', 'Arany János', 'Deák Ferenc',
    'Bartók Béla', 'József Attila', 'Árpád', 'Dózsa György', 'Akácfa', 'Hársfa', 'Tölgyfa', 'Liliom', 'Vörösmarty', 'Kölcsey', 'Zrínyi', 'Bem József'];
  const SUFFIX = { street: 'utca', side: 'utca', big: 'út', main: 'út', multilane: 'körút' };

  let runsCache = null, runsVersion = -1;

  // Az azonos típusú, egy irányba eső éleket hosszú szakaszokká vonja össze.
  function runs() {
    if (runsVersion === state.version) return runsCache;
    const build = (has, typeOf) => {
      const out = [];
      for (const key of has.keys()) {
        const i = key >> 2, d = key & 3, x = i % W, y = (i / W) | 0;
        const [dx, dy] = DIRS[d], type = typeOf(key);
        const same = (nx, ny) => inside(nx, ny) && has.has(edgeKey(nx, ny, d)) && typeOf(edgeKey(nx, ny, d)) === type;
        if (same(x - dx, y - dy)) continue;
        let n = 1;
        while (same(x + dx * n, y + dy * n)) n++;
        out.push({ type, key, d, n, x1: (x + .5) * CELL, y1: (y + .5) * CELL, x2: (x + dx * n + .5) * CELL, y2: (y + dy * n + .5) * CELL });
      }
      return out;
    };
    const roads = {};
    for (const t of ROAD_KEYS) roads[t] = [];
    for (const r of build(state.roads, k => state.roads.get(k))) roads[r.type].push(r);
    runsCache = { roads, paths: build(state.paths, () => 'walk') };
    runsVersion = state.version;
    return runsCache;
  }

  function stroke(ctx, list, width, color, dash, cap = 'round') {
    if (!list.length) return;
    ctx.beginPath();
    for (const r of list) { ctx.moveTo(r.x1, r.y1); ctx.lineTo(r.x2, r.y2); }
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.lineCap = cap;
    ctx.setLineDash(dash || []);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function rect(ctx, x, y, w, h, fill, edge) {
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
    if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = .8; ctx.strokeRect(x, y, w, h); }
  }

  function pin(ctx, x, y, color, glyph) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, y, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 8px Roboto, Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(glyph, x, y + .5);
  }

  function building(ctx, i, type, x, y, detail) {
    const r = hash(i, 1), c = CELL;
    if (type === 'res') {
      const fill = '#e8e4dc', edge = '#c9c2b4';
      if (r < .5) rect(ctx, x + 4, y + 5, c - 9, c - 11, fill, edge);
      else if (r < .8) { rect(ctx, x + 3, y + 3, 8, c - 6, fill, edge); rect(ctx, x + 13, y + 6, 8, 11, fill, edge); }
      else { rect(ctx, x + 4, y + 4, 14, 8, fill, edge); rect(ctx, x + 4, y + 12, 8, 8, fill, edge); }
    } else if (type === 'com') {
      rect(ctx, x + 2, y + 3, c - 4, c - 6, '#fbe3b5', '#e0bd7a');
      if (detail && hash(i, 2) < .2) {
        const kinds = [['#4285f4', '€'], ['#f29900', '☕'], ['#1e8e3e', '✚'], ['#4285f4', 'P']];
        const [color, glyph] = kinds[Math.floor(hash(i, 3) * kinds.length)];
        pin(ctx, x + c / 2, y + c / 2, color, glyph);
      }
    } else {
      rect(ctx, x + 1.5, y + 2, c - 3, c - 5, '#d7d4de', '#b3adc2');
      if (r < .6) rect(ctx, x + 4, y + 6, c - 12, 3, '#c4bfd0');
      if (detail && hash(i, 4) < .25) {
        ctx.fillStyle = '#8a8499';
        ctx.beginPath(); ctx.arc(x + c - 7, y + 8, 3.5, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  // Terep "marching squares" eljárással: a mezőközepek alapján egyenes és 45°-os partvonal.
  function terrain(ctx, kind, color, x0, y0, x1, y1) {
    const is = (x, y) => state.terrain[idx(Math.min(W - 1, Math.max(0, x)), Math.min(H - 1, Math.max(0, y)))] === kind;
    ctx.fillStyle = ctx.strokeStyle = color;
    ctx.beginPath();
    for (let y = y0 - 1; y <= y1; y++)
      for (let x = x0 - 1; x <= x1; x++) {
        const corners = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]];
        const flags = corners.map(([cx, cy]) => is(cx, cy));
        if (!flags.includes(true)) continue;
        const pts = [];
        const at = (cx, cy) => [Math.min(W, Math.max(0, cx + .5)) * CELL, Math.min(H, Math.max(0, cy + .5)) * CELL];
        for (let i = 0; i < 4; i++) {
          const [ax, ay] = corners[i], [bx, by] = corners[(i + 1) % 4];
          if (flags[i]) pts.push(at(ax, ay));
          if (flags[i] !== flags[(i + 1) % 4]) pts.push(at((ax + bx) / 2, (ay + by) / 2));
        }
        ctx.moveTo(...pts[0]);
        for (const p of pts.slice(1)) ctx.lineTo(...p);
        ctx.closePath();
      }
    ctx.fill();
    ctx.lineWidth = .6; // a szomszédos sokszögek közti hajszálrés eltüntetése
    ctx.stroke();
  }

  function draw(ctx, view, width, height, dpr, preview) {
    const z = view.zoom;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#dfe1e5';
    ctx.fillRect(0, 0, width, height);
    ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * (width / 2 - view.x * z), dpr * (height / 2 - view.y * z));
    ctx.fillStyle = '#f5f3ef';
    ctx.fillRect(0, 0, W * CELL, H * CELL);

    const x0 = Math.max(0, Math.floor((view.x - width / 2 / z) / CELL) - 1);
    const y0 = Math.max(0, Math.floor((view.y - height / 2 / z) / CELL) - 1);
    const x1 = Math.min(W - 1, Math.ceil((view.x + width / 2 / z) / CELL) + 1);
    const y1 = Math.min(H - 1, Math.ceil((view.y + height / 2 / z) / CELL) + 1);

    for (const [kind, color] of [[TERRAIN.PARK, '#c8e6c0'], [TERRAIN.WATER, '#a5d4f5']]) {
      terrain(ctx, kind, color, x0, y0, x1, y1);
    }

    if (z > 1.4) {
      ctx.strokeStyle = 'rgba(95,99,104,.08)';
      ctx.lineWidth = 1 / z;
      ctx.beginPath();
      for (let x = x0; x <= x1 + 1; x++) { ctx.moveTo(x * CELL, y0 * CELL); ctx.lineTo(x * CELL, (y1 + 1) * CELL); }
      for (let y = y0; y <= y1 + 1; y++) { ctx.moveTo(x0 * CELL, y * CELL); ctx.lineTo((x1 + 1) * CELL, y * CELL); }
      ctx.stroke();
    }

    const { developed } = City.derived();
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = idx(x, y), type = state.zones.get(i);
        if (!type) continue;
        rect(ctx, x * CELL, y * CELL, CELL + .3, CELL + .3, ZONES[type].tint);
        if (developed.has(i)) building(ctx, i, type, x * CELL, y * CELL, z > .7);
        else rect(ctx, x * CELL + 9, y * CELL + 9, 6, 6, ZONES[type].edge);
      }

    const { roads, paths } = runs();
    stroke(ctx, paths, 7, '#b6bcc4');
    stroke(ctx, paths, 5, '#eceef1');
    stroke(ctx, paths, 1.4, '#80868b', [2, 4], 'butt');

    // előbb minden szegély, utána minden burkolat: így folytonosak a kereszteződések
    for (const t of ROAD_KEYS) stroke(ctx, roads[t], ROADS[t].width + 3, ROADS[t].casing);
    for (const t of ROAD_KEYS) stroke(ctx, roads[t], ROADS[t].width, ROADS[t].fill);

    if (z > .55) {
      stroke(ctx, roads.big, .9, '#dadce0', [7, 6], 'butt');
      stroke(ctx, roads.main, 1.2, '#f2b63c', null, 'butt');
      stroke(ctx, roads.multilane, 11, '#ffffff', [6, 6], 'butt');
      stroke(ctx, roads.multilane, 9, ROADS.multilane.fill, null, 'butt');
      stroke(ctx, roads.multilane, 1.8, '#d18e0b', null, 'butt');
      // autópálya: elválasztó sáv a két irány között
      stroke(ctx, roads.highway, 5, '#fff4e5', null, 'butt');
      stroke(ctx, roads.highway, 2.2, '#5f9e6e', null, 'butt');
      if (z > 1) roads.highway.forEach(r => arrows(ctx, r));
    }

    if (z > .75) labels(ctx, roads);
    if (preview) drawPreview(ctx, preview, z);

    ctx.strokeStyle = '#bdc1c6';
    ctx.lineWidth = 2 / z;
    ctx.strokeRect(0, 0, W * CELL, H * CELL);
  }

  // Jobbra tartás: a menetirány szerinti jobb oldalon haladnak a járművek.
  function arrows(ctx, r) {
    const len = Math.hypot(r.x2 - r.x1, r.y2 - r.y1), ux = (r.x2 - r.x1) / len, uy = (r.y2 - r.y1) / len;
    ctx.strokeStyle = '#8a4310'; ctx.lineWidth = 1.1; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let s = CELL; s < len; s += CELL * 3)
      for (const side of [1, -1]) {
        const px = r.x1 + ux * s - uy * side * 7.3, py = r.y1 + uy * s + ux * side * 7.3;
        const ax = ux * side, ay = uy * side;
        ctx.moveTo(px - ax * 2.5 - ay * 2.5, py - ay * 2.5 + ax * 2.5);
        ctx.lineTo(px + ax * 1.5, py + ay * 1.5);
        ctx.lineTo(px - ax * 2.5 + ay * 2.5, py - ay * 2.5 - ax * 2.5);
      }
    ctx.stroke();
  }

  // Kereszteződik-e a szakaszt más irányú út a megadott mezőnél?
  function crossed(x, y, d) {
    for (let o = 0; o < 4; o++) {
      if (o === d) continue;
      const [dx, dy] = DIRS[o];
      if (inside(x, y) && state.roads.has(edgeKey(x, y, o))) return true;
      if (inside(x - dx, y - dy) && state.roads.has(edgeKey(x - dx, y - dy, o))) return true;
    }
    return false;
  }

  // A felirat helye: a középhez legközelebbi, kereszteződéstől mentes rész.
  function freeSpot(r, textWidth) {
    const [dx, dy] = DIRS[r.d], step = CELL * Math.hypot(dx, dy);
    const x = (r.key >> 2) % W, y = (r.key >> 2) / W | 0;
    const half = textWidth / 2 / step, mid = r.n / 2;
    for (let off = 0; off <= mid; off += .5)
      for (const t of off ? [mid - off, mid + off] : [mid]) {
        if (t - half < 0 || t + half > r.n) continue;
        let free = true;
        for (let k = Math.ceil(t - half - .4); k <= Math.floor(t + half + .4) && free; k++)
          free = !crossed(x + dx * k, y + dy * k, r.d);
        if (free) return t / r.n;
      }
    return null;
  }

  function labels(ctx, roads) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const t of ROAD_KEYS)
      for (const r of roads[t]) {
        const x = (r.key >> 2) % W, y = (r.key >> 2) / W | 0;
        // a név a vonal helyétől függ, így a szakasz hosszabbításakor megmarad
        const line = [y, x - y, x, x + y][r.d];
        const highway = t === 'highway';
        ctx.font = highway ? 'bold 9px Roboto, Arial, sans-serif' : `500 ${t === 'street' ? 7 : 8.5}px Roboto, Arial, sans-serif`;
        const name = highway
          ? 'M' + (1 + Math.floor(hash(line, 9) * 7))
          : STREET_NAMES[Math.floor(hash(line, r.d + 11) * STREET_NAMES.length)] + ' ' + SUFFIX[t];
        const at = freeSpot(r, highway ? 20 : ctx.measureText(name).width);
        if (at === null) continue;
        ctx.save();
        ctx.translate(r.x1 + (r.x2 - r.x1) * at, r.y1 + (r.y2 - r.y1) * at);
        if (highway) {
          rect(ctx, -10, -7, 20, 14, '#1a73e8', '#fff');
          ctx.fillStyle = '#fff';
        } else {
          let a = Math.atan2(r.y2 - r.y1, r.x2 - r.x1);
          if (a > Math.PI / 2 + .01) a -= Math.PI;
          ctx.rotate(a);
          ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5;
          ctx.strokeText(name, 0, .5);
          ctx.fillStyle = '#5f6368';
        }
        ctx.fillText(name, 0, .5);
        ctx.restore();
      }
  }

  function drawPreview(ctx, p, z) {
    ctx.save();
    ctx.globalAlpha = .65;
    if (p.kind === 'line') {
      ctx.beginPath();
      ctx.moveTo((p.a.x + .5) * CELL, (p.a.y + .5) * CELL);
      for (const [x, y] of City.line(p.a, p.b)) ctx.lineTo((x + .5) * CELL, (y + .5) * CELL);
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.lineWidth = p.width;
      ctx.strokeStyle = '#1a73e8';
      ctx.stroke();
    } else {
      const x = Math.min(p.a.x, p.b.x) * CELL, y = Math.min(p.a.y, p.b.y) * CELL;
      const w = (Math.abs(p.a.x - p.b.x) + 1) * CELL, h = (Math.abs(p.a.y - p.b.y) + 1) * CELL;
      rect(ctx, x, y, w, h, p.color);
      ctx.strokeStyle = '#1a73e8';
      ctx.lineWidth = 2 / z;
      ctx.strokeRect(x, y, w, h);
    }
    ctx.restore();
  }

  return { draw };
})();
