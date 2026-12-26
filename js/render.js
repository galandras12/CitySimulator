'use strict';
/* Térkép kirajzolása Google Maps-szerű stílusban. */
const Renderer = (() => {
  const { CELL, DIRS, ROADS, ROAD_KEYS, TERRAIN, state, idx, inside, edgeKey, hash } = City;
  const NAMES = {
    hu: {
      names: ['Kossuth Lajos', 'Petőfi Sándor', 'Rákóczi', 'Ady Endre', 'Jókai Mór', 'Széchenyi', 'Arany János', 'Deák Ferenc',
        'Bartók Béla', 'József Attila', 'Árpád', 'Dózsa György', 'Akácfa', 'Hársfa', 'Tölgyfa', 'Liliom', 'Vörösmarty', 'Kölcsey', 'Zrínyi', 'Bem József'],
      suffix: { street: 'utca', side: 'utca', big: 'út', main: 'út', multilane: 'körút' },
    },
    en: {
      names: ['Church', 'Station', 'Victoria', 'Baker', 'Mill', 'Park', 'King’s', 'Queen’s', 'Albert', 'Windsor',
        'Oak', 'Elm', 'Willow', 'Chestnut', 'Orchard', 'Meadow', 'Nelson', 'Wellington', 'Chapel', 'Kingsway'],
      suffix: { street: 'Close', side: 'Lane', big: 'Street', main: 'Road', multilane: 'Avenue' },
    },
  };
  let runsCache = null, runsVersion = -1;

  // [nappali, éjszakai] színpárok; a kettő között a sötétség mértéke szerint keverünk.
  const PALETTE = {
    outside: ['#dfe1e5', '#141a24'], land: ['#f5f3ef', '#242f3e'], park: ['#c8e6c0', '#263c3f'], water: ['#a5d4f5', '#17263c'],
    border: ['#bdc1c6', '#3c4657'], path: ['#eceef1', '#3a4452'], pathEdge: ['#b6bcc4', '#202836'], pathDash: ['#80868b', '#8a96a8'],
    label: ['#5f6368', '#d5b690'], halo: ['#ffffff', '#1d2530'],
    street: ['#ffffff', '#3d4757'], streetEdge: ['#cfd4da', '#1d2532'],
    side: ['#ffffff', '#414c5d'], sideEdge: ['#bdc3ca', '#1d2532'],
    big: ['#ffffff', '#475366'], bigEdge: ['#a9b0b9', '#1d2532'], bigMark: ['#dadce0', '#8791a3'],
    main: ['#feefc3', '#5d5743'], mainEdge: ['#f2b63c', '#2a2a22'], mainMark: ['#f2b63c', '#a8925a'],
    multilane: ['#fde293', '#6c5f3f'], multilaneEdge: ['#e8a317', '#2a2822'], laneMark: ['#ffffff', '#b9b29c'], laneLine: ['#d18e0b', '#c49a45'],
    highway: ['#f8a85c', '#8a6143'], highwayEdge: ['#d9731f', '#2b221d'], median: ['#fff4e5', '#b8ab9b'], green: ['#5f9e6e', '#3f6b52'], arrow: ['#8a4310', '#f0d3b0'],
    drive: ['#cfd3d8', '#3d4a5c'], walk: ['#e6dfd1', '#43506a'], parking: ['#e4e6ea', '#333e50'], stall: ['#ffffff', '#6b7890'],
    yard: ['#dcd9e3', '#35354a'], pool: ['#81d4fa', '#1f5673'], tree: ['#a5cf9c', '#2f5443'], door: ['#8d6e63', '#c59a7a'],
    stationB: ['#cfe0fb', '#34466a'], stationBE: ['#8fb0e8', '#5674a8'], depotB: ['#c9d6e8', '#38445a'], depotBE: ['#96a9c6', '#56688a'],
    fireB: ['#f5b7b1', '#6e3a3a'], fireBE: ['#d9776d', '#9a5552'],
    taxiB: ['#ffe9a8', '#6b5a26'], taxiBE: ['#e0b83c', '#a88a2e'], shadow: ['#b9b4aa', '#111722'],
    res: ['#dcefd9', '#27393a'], resEdge: ['#81b978', '#4f7a58'], com: ['#fdf0d5', '#3a3732'], comEdge: ['#e3b04b', '#8a7240'],
    ind: ['#e6e1ee', '#302f41'], indEdge: ['#9d8cbc', '#655a85'],
    resB: ['#e8e4dc', '#38465a'], resBE: ['#c9c2b4', '#55657d'], comB: ['#fbe3b5', '#4d4534'], comBE: ['#e0bd7a', '#75643f'],
    indB: ['#d7d4de', '#3f3e52'], indBE: ['#b3adc2', '#5d5a77'], indRoof: ['#c4bfd0', '#4b4962'], chimney: ['#8a8499', '#6d6885'],
  };
  const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const PARSED = Object.fromEntries(Object.entries(PALETTE).map(([k, v]) => [k, v.map(hex)]));
  let C = {}, mixedAt = '';
  // Évszakonkénti nappali színek a természetre; a hó mindent fehérbe von.
  const NATURE = {
    spring: { land: '#f2f5ea', park: '#c3ecb0', tree: '#8fd07c', res: '#d6f2cd' },
    summer: { land: '#f5f3ea', park: '#b7dc9e', tree: '#6fb36a', res: '#d3ebc4' },
    autumn: { land: '#f3efe6', park: '#ddd3a0', tree: '#d98a3d', res: '#e6e2c3' },
    winter: { land: '#eef0f2', park: '#d5dfd8', tree: '#9aa89e', res: '#dde5df' },
  };
  const SNOWY = { land: 1, park: 1, res: 1, tree: .65, yard: .8, resB: .6, comB: .45, indB: .45, stationB: .4, depotB: .4, parking: .35, drive: .35, walk: .6 };
  const blend = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  function mix(dark) {
    const season = Seasons.season(), snow = Math.round(state.snow * 20) / 20;
    const signature = `${dark.toFixed(2)} ${season} ${snow}`;
    if (signature === mixedAt) return;
    mixedAt = signature;
    for (const [k, pair] of Object.entries(PARSED)) {
      let [day, night] = pair;
      if (NATURE[season][k]) {
        day = hex(NATURE[season][k]);
        night = blend(day, [20, 28, 44], .78);
      }
      let color = blend(day, night, dark);
      if (SNOWY[k]) color = blend(color, blend([244, 248, 252], [92, 104, 128], dark), snow * SNOWY[k]);
      C[k] = `rgb(${color.join(',')})`;
    }
  }

  // Az azonos típusú, egy irányba eső éleket hosszú szakaszokká vonja össze.
  function runs() {
    if (runsVersion === state.version) return runsCache;
    const build = (has, typeOf) => {
      const out = [];
      for (const key of has.keys()) {
        const W = City.W, i = key >> 2, d = key & 3, x = i % W, y = (i / W) | 0;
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

  // [hossz, szélesség]
  const SIZES = { sedan: [9.4, 4.6], hatch: [7.8, 4.6], wagon: [10, 4.6], suv: [9.4, 5.2], pickup: [10.4, 5], taxi: [9.4, 4.6], van: [11, 5.2], truck: [15, 5.6], semi: [22, 5.6], bus: [20, 6], garbage: [14, 5.8], ambulance: [11, 5.4], police: [9.4, 4.8], firetruck: [17, 6], hearse: [11, 4.8], plow: [14, 6], repair: [11, 5.4] };
  const GLASS = '#22303a';
  function round(ctx, x, y, w, h, r, fill, edge) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fillStyle = fill; ctx.fill();
    if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = .6; ctx.stroke(); }
  }

  // Jármű felülnézetben, az orra a +x irányba néz.
  function vehicle(ctx, x, y, angle, body, color) {
    const [l, w] = SIZES[body] || SIZES.sedan, x0 = -l / 2, y0 = -w / 2, edge = 'rgba(0,0,0,.55)';
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    round(ctx, x0 + .8, y0 + .9, l, w, 1.6, 'rgba(0,0,0,.22)');
    if (body === 'semi' || body === 'truck' || body === 'garbage') {
      const cab = 4.6;
      round(ctx, x0, y0, l - cab - .6, w, body === 'garbage' ? 2.4 : .8, body === 'semi' ? '#dfe3e8' : color, edge);
      if (body === 'garbage') round(ctx, x0 + .6, y0 + 1.2, 1.6, w - 2.4, .4, '#fdd835');
      if (body === 'semi') for (let s = x0 + 4; s < l / 2 - cab - 2; s += 4) round(ctx, s, y0 + .5, .5, w - 1, .2, '#b0b8c0');
      round(ctx, l / 2 - cab, y0 + .1, cab, w - .2, 1.4, color, edge);
      round(ctx, l / 2 - 1.8, y0 + .7, 1.2, w - 1.4, .5, GLASS);
    } else if (body === 'plow') {
      round(ctx, x0, y0, l - 3.5, w, 1.2, color, edge);
      round(ctx, x0 + 1, y0 + 1, 5, w - 2, 1, '#8d6e63');                 // sószóró
      round(ctx, l / 2 - 6.5, y0 + .7, 2, w - 1.4, .4, GLASS);
      ctx.fillStyle = '#546e7a';                                          // tolólap
      ctx.beginPath(); ctx.moveTo(l / 2 - 1.6, y0 - 1.6); ctx.lineTo(l / 2 + 1, y0 - .6); ctx.lineTo(l / 2 + 1, -y0 + .6); ctx.lineTo(l / 2 - 1.6, -y0 + 1.6); ctx.fill();
    } else if (body === 'repair') {
      round(ctx, x0, y0, l, w, 1.4, color, edge);
      round(ctx, l / 2 - 3.2, y0 + .6, 1.6, w - 1.2, .4, GLASS);
      round(ctx, x0 + .7, y0 + .8, l - 5, w - 1.6, .4, '#57534e');
      for (let s = x0 + .7; s < l / 2 - 5; s += 2.4) round(ctx, s, y0 + .8, 1, .8, .1, '#fff');
    } else if (body === 'firetruck') {
      round(ctx, x0, y0, l, w, 1.2, color, edge);
      round(ctx, l / 2 - 2.2, y0 + .7, 1.4, w - 1.4, .4, GLASS);
      round(ctx, x0 + 1, -1.6, l - 7, .7, .2, '#eceff1');                 // tolólétra
      round(ctx, x0 + 1, .9, l - 7, .7, .2, '#eceff1');
      for (let s = x0 + 2; s < l / 2 - 7; s += 2) round(ctx, s, -1.2, .5, 2.4, .1, '#eceff1');
    } else if (body === 'ambulance') {
      round(ctx, x0, y0, l, w, 1.5, color, edge);
      round(ctx, l / 2 - 3, y0 + .6, 1.5, w - 1.2, .4, GLASS);
      round(ctx, x0 + .6, y0 + .5, l - 4.5, .9, .2, '#e53935');
      round(ctx, x0 + .6, -y0 - 1.4, l - 4.5, .9, .2, '#e53935');
      round(ctx, -2.6, -.6, 3.4, 1.2, .2, '#e53935');
      round(ctx, -1.5, -1.7, 1.2, 3.4, .2, '#e53935');
    } else if (body === 'police') {
      round(ctx, x0, y0, l, w, 1.6, color, edge);
      round(ctx, x0 + .4, y0 + .4, 2.6, w - .8, .8, '#1a3fa0');
      round(ctx, l / 2 - 2.8, y0 + .4, 2.4, w - .8, .8, '#1a3fa0');
      round(ctx, -2.4, y0 + .5, 4.6, w - 1, 1, GLASS);
      round(ctx, -1.5, y0 + .9, 2.8, w - 1.8, .7, color);
    } else if (body === 'hearse') {
      round(ctx, x0, y0, l, w, 1.6, color, edge);
      round(ctx, l / 2 - 4.2, y0 + .5, 1.8, w - 1, .6, '#60707c');
      round(ctx, x0 + 1, y0 + .9, l - 6.5, w - 1.8, .8, '#3b3d44');
      round(ctx, x0 + 2.5, -.3, 3.5, .6, .2, '#c9a227');
    } else if (body === 'bus') {
      round(ctx, x0, y0, l, w, 2, color, edge);
      round(ctx, x0 + 1.5, y0 + 1.1, l - 5, w - 2.2, 1, '#f5f7fa');
      round(ctx, l / 2 - 2.4, y0 + .7, 1.6, w - 1.4, .5, GLASS);
    } else {
      round(ctx, x0, y0, l, w, body === 'hatch' ? 2.3 : body === 'suv' ? 1.2 : 1.7, color, edge);
      if (body === 'van') {
        round(ctx, l / 2 - 3.2, y0 + .6, 1.6, w - 1.2, .5, GLASS);
        round(ctx, x0 + .8, y0 + .8, l - 4.8, w - 1.6, .6, 'rgba(255,255,255,.35)');
      } else if (body === 'pickup') {
        round(ctx, x0 + .7, y0 + .7, l * .38, w - 1.4, .4, 'rgba(0,0,0,.45)');   // plató
        round(ctx, -.2, y0 + .5, 3, w - 1, .8, GLASS);
        round(ctx, .4, y0 + 1, 1.6, w - 2, .5, color);
      } else {
        const rear = { sedan: -2.4, taxi: -2.4, hatch: -3, wagon: -4.2, suv: -3.6 }[body] ?? -2.4;
        round(ctx, rear, y0 + .5, 2.2 - rear, w - 1, 1, GLASS);
        round(ctx, rear + .9, y0 + .9, .5 - rear, w - 1.8, .7, color);
        if (body === 'taxi') round(ctx, -1, -1.3, 1.6, 2.6, .4, '#263238');
        if (body === 'suv') { round(ctx, rear + 1.4, y0 + 1, .6 - rear, .5, .2, '#455a64'); round(ctx, rear + 1.4, -y0 - 1.5, .6 - rear, .5, .2, '#455a64'); }
      }
    }
    ctx.restore();
  }

  // Villogó megkülönböztető jelzés a tetőn: 'redblue', 'blue' vagy 'red'.
  function siren(ctx, x, y, angle, mode) {
    if (!mode) return;
    const phase = Math.floor(performance.now() / 160) % 2;
    const colors = mode === 'amber' ? ['#ffb300', '#ffb300'] : mode === 'redblue' ? ['#1e66ff', '#ff1f1f'] : mode === 'blue' ? ['#1e66ff', '#1e66ff'] : ['#ff1f1f', '#ff1f1f'];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    for (const [n, dy] of [[0, -1.6], [1, 1.6]]) {
      const on = phase === n;
      if (on) { ctx.globalAlpha = .35; circle(ctx, 1, dy, 7, colors[n]); ctx.globalAlpha = 1; }
      circle(ctx, 1, dy, 1.3, on ? colors[n] : '#475569');
    }
    ctx.restore();
  }

  function helicopter(ctx, h) {
    const spin = performance.now() / 40;
    const body = (x, y, color, accent) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(h.angle);
      round(ctx, -16, -1, 12, 2, 1, color);
      round(ctx, -17, -4, 2, 8, 1, accent || color);
      round(ctx, -7, -5, 16, 10, 5, color);
      if (accent) { round(ctx, 3, -3.5, 5, 7, 3, GLASS); round(ctx, -4, -.8, 5, 1.6, .3, accent); round(ctx, -2.3, -2.5, 1.6, 5, .3, accent); }
      ctx.restore();
    };
    body(h.x + 14, h.y + 18, 'rgba(0,0,0,.2)');          // árnyék
    body(h.x, h.y, '#fdd835', '#c62828');
    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.rotate(spin);
    ctx.strokeStyle = 'rgba(55,65,81,.7)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-17, 0); ctx.lineTo(17, 0); ctx.moveTo(0, -17); ctx.lineTo(0, 17); ctx.stroke();
    ctx.restore();
    if (Math.floor(performance.now() / 200) % 2) circle(ctx, h.x, h.y, 2.2, '#ff1f1f');
  }

  // Lángok és füst az égő épületen; a romok helyén elszenesedett törmelék.
  function fires(ctx) {
    const t = performance.now() / 130;
    for (const inc of Emergency.incidents) {
      if (inc.type !== 'fire' || inc.over) continue;
      const l = inc.b.lot, n = 4 + Math.round(inc.heat * 10);
      for (let k = 0; k < n; k++) {
        const x = (l.x + .1 + hash(inc.key + k, 101) * (l.w - .2)) * CELL, y = (l.y + .15 + hash(inc.key + k, 102) * (l.h - .3)) * CELL;
        const r = (2 + inc.heat * 4) * (1 + .25 * Math.sin(t + k * 2.1));
        circle(ctx, x, y, r * 1.35, 'rgba(255,87,34,.75)');
        circle(ctx, x, y - r * .25, r * .8, '#ff9800');
        circle(ctx, x, y - r * .4, r * .38, '#ffeb3b');
      }
      const k = (t / 14) % 1;
      circle(ctx, (l.x + l.w / 2) * CELL + k * 22, (l.y + l.h / 2) * CELL - k * 30, 6 + k * 9, `rgba(70,70,74,${.6 * (1 - k) * inc.heat})`);
    }
  }
  function ruins(ctx) {
    for (const r of Emergency.ruins) {
      rect(ctx, r.x * CELL + 2, r.y * CELL + 2, r.w * CELL - 4, r.h * CELL - 4, 'rgba(62,48,40,.45)');
      for (let k = 0; k < r.w * r.h * 5; k++)
        rect(ctx, (r.x + hash(k + r.x, 103) * (r.w - .2)) * CELL, (r.y + hash(k + r.y, 104) * (r.h - .2)) * CELL, 3 + hash(k, 105) * 4, 2.5, '#3f3a37');
    }
  }

  const PINS = [['#4285f4', '€'], ['#f29900', '☕'], ['#1e8e3e', '✚'], ['#4285f4', 'P']];
  const STRUCTURE_PINS = {
    taxi: ['#f29900', '🚕'], depot: ['#1a73e8', '🚌'], station: ['#1a73e8', '🚏'],
    parkSmall: ['#4285f4', 'P'], parkMedium: ['#4285f4', 'P'], parkLarge: ['#4285f4', 'P'], garage: ['#3949ab', 'P'], underground: ['#3949ab', 'P'],
    solar: ['#f9ab00', '⚡'], wind: ['#f9ab00', '⚡'], gas: ['#e8710a', '⚡'], coal: ['#5f6368', '⚡'], hydro: ['#f9ab00', '⚡'], nuclear: ['#188038', '☢'],
    pumpGround: ['#039be5', '💧'], pumpRiver: ['#039be5', '💧'], tower: ['#039be5', '💧'], treatment: ['#0277bd', '💧'],
    roadDepot: ['#ef6c00', '🚜'], garden: ['#2e7d32', '🌳'], school: ['#8d6e63', '🎓'], university: ['#5e35b1', '🎓'], treatmentRiver: ['#0277bd', '💧'],
    trainStation: ['#37474f', '🚉'], cargoTerminal: ['#5d4037', '📦'],
    bakery: ['#c77700', '🥐'], cafe: ['#795548', '☕'], market: ['#1a73e8', '🛒'], fuel: ['#d32f2f', '⛽'], hotel: ['#6a1b9a', '🏨'], office: ['#455a64', '🏢'],
    playground: ['#f9a825', '🛝'], fountain: ['#0288d1', '⛲'], museum: ['#6d4c41', '🏛'], church: ['#5e35b1', '⛪'], stadium: ['#2e7d32', '🏟'], zoo: ['#558b2f', '🦒'],
    wasteDepot: ['#2e7d32', '🚛'], landfill: ['#795548', '🗑'], recycling: ['#2e7d32', '♻'],
    clinic: ['#2e7d32', '✚'], hospitalSmall: ['#e53935', 'H'], hospitalBig: ['#e53935', 'H'], policeSmall: ['#1a3fa0', '★'], policeBig: ['#1a3fa0', '★'],
    fireSmall: ['#d32f2f', '🔥'], fireBig: ['#d32f2f', '🔥'], crematorium: ['#546e7a', '⚱'], cemetery: ['#546e7a', '✝'],
  };
  const circle = (ctx, x, y, r, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); };

  const LOOKS = { trainStation: 'station', cargoTerminal: 'ind', bakery: 'com', cafe: 'com', market: 'com', fuel: 'com', hotel: 'depot', office: 'depot',
    playground: 'res', fountain: 'station', museum: 'station', church: 'res', stadium: 'depot', zoo: 'res', solar: 'depot', wind: 'station', gas: 'ind', coal: 'ind', nuclear: 'depot', hydro: 'ind', pumpGround: 'station', pumpRiver: 'station',
    tower: 'station', treatment: 'station', wasteDepot: 'ind', landfill: 'ind', recycling: 'station', garage: 'depot', underground: 'depot',
    parkSmall: 'depot', parkMedium: 'depot', parkLarge: 'depot', clinic: 'station', hospitalSmall: 'station', hospitalBig: 'station',
    policeSmall: 'depot', policeBig: 'depot', roadDepot: 'depot', treatmentRiver: 'station', garden: 'res', school: 'fire', university: 'depot', fireSmall: 'fire', fireBig: 'fire', crematorium: 'ind', cemetery: 'station' };
  function partColors(type, kind) {
    type = LOOKS[type] || type;
    return kind === 'annex' ? [C[type === 'ind' ? 'indRoof' : type + 'B'], C[type + 'BE']] : [C[type + 'B'], C[type + 'BE']];
  }

  // Felszálló füst / gőz pamacsok.
  function smoke(ctx, u, v, r) {
    for (let n = 0; n < 3; n++) {
      const k = (Sim.now * .25 + n / 3) % 1;
      circle(ctx, u + k * 12, v - k * 16, r * (.7 + k), `rgba(235,238,242,${.75 * (1 - k)})`);
    }
  }
  function utilityDeco(ctx, d) {
    if (d.kind === 'panel') {
      rect(ctx, d.u, d.v, d.w, d.h, '#1f3a68', '#9fb3d1');
      rect(ctx, d.u + d.w / 2 - .3, d.v, .6, d.h, '#9fb3d1');
    } else if (d.kind === 'turbine') {
      circle(ctx, d.u, d.v, 3.2, '#b0bec5');
      ctx.strokeStyle = '#eceff1'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
      const spin = Sim.now * (1 + 4 * Utility.output('wind') / Utility.POWER.wind);
      ctx.beginPath();
      for (let n = 0; n < 3; n++) {
        const a = spin + n * Math.PI * 2 / 3;
        ctx.moveTo(d.u, d.v); ctx.lineTo(d.u + Math.cos(a) * d.r, d.v + Math.sin(a) * d.r);
      }
      ctx.stroke();
      circle(ctx, d.u, d.v, 1.8, '#607d8b');
    } else if (d.kind === 'tank' || d.kind === 'pile') {
      circle(ctx, d.u + 1.5, d.v + 2, d.r, 'rgba(0,0,0,.18)');
      circle(ctx, d.u, d.v, d.r, d.color || '#cfd8dc');
      circle(ctx, d.u - d.r * .25, d.v - d.r * .25, d.r * .45, 'rgba(255,255,255,.3)');
    } else if (d.kind === 'cooling') {
      circle(ctx, d.u + 3, d.v + 4, d.r, 'rgba(0,0,0,.2)');
      circle(ctx, d.u, d.v, d.r, '#cfd8dc');
      circle(ctx, d.u, d.v, d.r * .62, '#78909c');
      smoke(ctx, d.u, d.v, d.r * .45);
    } else if (d.kind === 'cross') {
      circle(ctx, d.u, d.v, d.r + 2, '#fff');
      rect(ctx, d.u - d.r * .25, d.v - d.r * .75, d.r * .5, d.r * 1.5, d.color);
      rect(ctx, d.u - d.r * .75, d.v - d.r * .25, d.r * 1.5, d.r * .5, d.color);
    } else if (d.kind === 'helipad') {
      circle(ctx, d.u, d.v, d.r, '#546e7a');
      circle(ctx, d.u, d.v, d.r - 3, '#78909c');
      for (const x of [-6, 3.5]) rect(ctx, d.u + x, d.v - 8, 2.6, 16, '#fff');
      rect(ctx, d.u - 5, d.v - 1.3, 10, 2.6, '#fff');
    } else if (d.kind === 'badge') {
      circle(ctx, d.u, d.v, d.r, '#1a3fa0');
      circle(ctx, d.u, d.v, d.r * .45, '#ffd54f');
    } else if (d.kind === 'gate') rect(ctx, d.u, d.v, 14, 3, '#7f1d1d', '#fecaca');
    else if (d.kind === 'bin') rect(ctx, d.u, d.v, 11, 13, d.color, 'rgba(0,0,0,.35)');
  }

  // Kis felirat az épület alján (teljesítmény, foglaltság).
  function tag(ctx, x, y, text) {
    ctx.font = 'bold 8px Roboto, Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width + 7;
    ctx.fillStyle = 'rgba(17,24,39,.78)';
    ctx.beginPath(); ctx.roundRect(x - w / 2, y - 6, w, 12, 6); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(text, x, y + .5);
  }
  function structureLabel(ctx, b) {
    const x = (b.lot.x + b.lot.w / 2) * CELL, y = (b.lot.y + b.lot.h) * CELL - 7;
    if (b.lot.name) tag(ctx, x, y, b.lot.name);
    else if (b.type in Utility.POWER) tag(ctx, x, y, `${Utility.output(b.type)} kW`);
    else if (b.type === 'garage' || b.type === 'underground' || b.type.startsWith('park'))
      tag(ctx, x, y, `P ${b.slots.filter(s => s.car).length}/${b.slots.length}`);
  }

  // Közlekedési lámpák: minden bevezető ágon egy jelzőfej a pillanatnyi színnel.
  function lights(ctx, z, x0, y0, x1, y1) {
    for (const [node] of Sim.lightNodes) {
      const x = node % City.W, y = node / City.W | 0;
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      const [cx, cy] = Sim.center(node), green = Sim.greenGroup(node);
      for (let d = 0; d < 4; d++)
        for (const side of [1, -1]) {
          const [dx, dy] = DIRS[d], ox = side > 0 ? x : x - dx, oy = side > 0 ? y : y - dy;
          if (!inside(ox, oy) || !inside(ox + dx, oy + dy)) continue;
          const type = state.roads.get(edgeKey(ox, oy, d));
          if (!type) continue;
          const len = Math.hypot(dx, dy), ux = dx * side / len, uy = dy * side / len, off = ROADS[type].width / 2 + 2;
          // a jelzőfej az érkezők jobb oldalán, a megállási vonalnál áll
          const px = cx + ux * 9 + uy * off, py = cy + uy * 9 - ux * off;
          const open = green === Sim.groupOf(node, Math.atan2(-uy, -ux));
          circle(ctx, px, py, 2.8, '#1f2937');
          circle(ctx, px, py, 1.8, open ? '#22c55e' : green < 0 ? '#facc15' : '#ef4444');
        }
    }
  }

  // Panaszbuborék az áram, víz vagy szemétszállítás nélkül maradt épületek fölött.
  const PROBLEM = { power: '⚡', water: '💧', trash: '🗑️', fire: '🔥', patient: '🚑', mild: '🤒', crime: '🚨', death: '⚰️' };
  function bubbles(ctx, z, x0, y0, x1, y1) {
    ctx.font = '9px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const [key, b] of Sim.buildings) {
      const problems = b.alert ? [b.alert.type, ...b.problems || []] : b.problems;
      if (!problems) continue;
      const l = b.lot;
      if (l.x > x1 || l.y > y1 || l.x + l.w < x0 || l.y + l.h < y0) continue;
      const x = (l.x + l.w / 2) * CELL, y = (l.y + l.h / 2) * CELL - 6 + Math.sin(performance.now() / 350 + key) * 1.5;
      if (z < .7) { circle(ctx, x, y, 5, '#ef4444'); continue; }
      const w = problems.length * 11 + 5;
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect(x - w / 2, y - 8, w, 14, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x - 3, y + 6); ctx.lineTo(x, y + 10); ctx.lineTo(x + 3, y + 6); ctx.fillStyle = '#ef4444'; ctx.fill();
      ctx.fillStyle = '#111';
      problems.forEach((p, n) => ctx.fillText(PROBLEM[p], x - w / 2 + 8 + n * 11, y - .5));
    }
  }

  // Telek rajzolása a saját (utca felé forgatott) koordináta-rendszerében.
  function inLot(ctx, lot, fn) {
    ctx.save();
    ctx.translate((lot.x + lot.w / 2) * CELL, (lot.y + lot.h / 2) * CELL);
    ctx.rotate(Lots.ANGLE[lot.dir]);
    fn();
    ctx.restore();
  }

  // A temető sírhelyei: a foglaltak sírkővel, a többi kijelölt parcella.
  function graves(ctx, lot, d) {
    const taken = state.structures.get(lot.y * City.W + lot.x)?.graves || 0;
    let n = 0;
    for (let v = d.v; v + 7 <= d.v + d.h; v += 11)
      for (let u = d.u; u + 5 <= d.u + d.w; u += 9) {
        if (u + 5 > -6 && u < 6) continue;              // a középső sétány
        if (n++ < taken) { rect(ctx, u, v, 5, 7, '#9e9e9e', '#616161'); rect(ctx, u + 2, v + 1, 1, 4, '#fafafa'); rect(ctx, u + 1, v + 2, 3, 1, '#fafafa'); }
        else rect(ctx, u + 1, v + 2, 3, 3, 'rgba(120,120,110,.3)');
      }
  }

  // Emeletek jelzése a tetőn: a 2. szint emeletes, a 3. toronyház / high-tech.
  function storeys(ctx, plan, level, type) {
    if (level < 2) return;
    const roof = { res: ['#b08968', '#5c7ea8'], com: ['#d99a3d', '#3f8fb8'], ind: ['#8d86ab', '#3e9e8f'] }[type];
    for (const q of plan.parts) {
      if (q.w < 6 || q.h < 6) continue;
      rect(ctx, q.u + .8, q.v + .8, q.w - 1.6, q.h - 1.6, roof[0]);
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      for (let u = q.u + 2.5; u < q.u + q.w - 2.5; u += 3.4) ctx.fillRect(u, q.v + 2, 1.2, q.h - 4);
      if (level < 3) continue;
      const w = q.w * .62, h = q.h * .62, x = q.u + (q.w - w) / 2 - 1, y = q.v + (q.h - h) / 2 - 1;
      rect(ctx, x + 2.5, y + 2.5, w, h, 'rgba(0,0,0,.28)');
      rect(ctx, x, y, w, h, roof[1], 'rgba(255,255,255,.7)');
      circle(ctx, x + w / 2, y + h / 2, Math.min(w, h) * .18, 'rgba(255,255,255,.8)');
    }
  }
  // Átépítés közben állványzat veszi körül az épületet.
  function scaffold(ctx, b) {
    const l = b.lot, x = l.x * CELL + 2, y = l.y * CELL + 2, w = l.w * CELL - 4, h = l.h * CELL - 4;
    ctx.strokeStyle = '#f29900'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let s = 0; s <= w; s += 6) { ctx.moveTo(x + s, y); ctx.lineTo(x + s, y + 4); ctx.moveTo(x + s, y + h); ctx.lineTo(x + s, y + h - 4); }
    ctx.stroke();
    ctx.strokeRect(x, y, w, h);
    const done = Math.min(1, (Sim.now - b.upgrade.start) / (b.upgrade.until - b.upgrade.start));
    rect(ctx, x, y + h / 2 - 2, w, 4, 'rgba(0,0,0,.25)');
    rect(ctx, x, y + h / 2 - 2, w * done, 4, '#34a853');
  }

  /* --- térképrétegek --- */
  const scale = v => `hsla(${Math.max(0, Math.min(1, v)) * 120},75%,45%,.62)`;
  function overlay(ctx, layer, x0, y0, x1, y1, z) {
    if (!layer) return;
    const g = Develop.fields();
    rect(ctx, x0 * CELL, y0 * CELL, (x1 - x0 + 1) * CELL, (y1 - y0 + 1) * CELL, 'rgba(255,255,255,.28)');
    const cells = colorOf => {
      const step = z < .45 ? 3 : 1;
      for (let y = Math.max(0, y0 - y0 % step); y <= Math.min(City.H - 1, y1); y += step)
        for (let x = Math.max(0, x0 - x0 % step); x <= Math.min(City.W - 1, x1); x += step) {
          const color = colorOf(y * City.W + x);
          if (color) rect(ctx, x * CELL, y * CELL, CELL * step, CELL * step, color);
        }
    };
    const lots = colorOf => {
      for (const [key, b] of Sim.buildings) {
        const l = b.lot;
        if (b.structure || !b.done || l.x > x1 || l.y > y1 || l.x + l.w < x0 || l.y + l.h < y0) continue;
        const color = colorOf(key, b);
        if (color) rect(ctx, l.x * CELL + 1, l.y * CELL + 1, l.w * CELL - 2, l.h * CELL - 2, color);
      }
    };
    if (layer === 'happiness') lots((k, b) => scale((b.happy ?? Develop.happiness(k, b)) / 100));
    else if (layer === 'level') lots(k => ['rgba(148,163,184,.7)', 'rgba(245,158,11,.75)', 'rgba(124,58,237,.8)'][Develop.levelOf(k) - 1]);
    else if (layer === 'power' || layer === 'water' || layer === 'trash') lots((k, b) => b.problems?.includes(layer) ? 'rgba(220,38,38,.75)' : 'rgba(34,197,94,.55)');
    else if (layer === 'value') cells(i => scale(Develop.value(i, 'res') / 80));
    else if (layer === 'pollution') cells(i => g.pollution[i] > .5 ? `rgba(120,72,20,${Math.min(.75, g.pollution[i] / 30)})` : null);
    else if (layer === 'education') cells(i => g.university[i] ? 'rgba(124,58,237,.38)' : g.school[i] ? 'rgba(37,99,235,.38)' : null);
    else if (layer === 'traffic') {
      ctx.lineCap = 'round';
      for (const [key] of state.roads) {
        const i = key >> 2, x = i % City.W, y = i / City.W | 0;
        if (x < x0 - 1 || x > x1 || y < y0 - 1 || y > y1) continue;
        const [dx, dy] = DIRS[key & 3], load = Develop.traffic.get(key) || 0;
        ctx.strokeStyle = scale(1 - load / 6).replace('.62', '.9');
        ctx.lineWidth = Math.max(5, 3 / z);
        ctx.beginPath(); ctx.moveTo((x + .5) * CELL, (y + .5) * CELL); ctx.lineTo((x + dx + .5) * CELL, (y + dy + .5) * CELL); ctx.stroke();
      }
    } else if (g[layer]) cells(i => g[layer][i] ? 'rgba(34,197,94,.34)' : null);
  }

  // Fűtési füst a kéményekből és decemberi fényfüzér.
  function seasonal(ctx, b) {
    const key = b.lot.y * City.W + b.lot.x, q = b.plan.parts[0];
    if (!q) return;
    if (Seasons.chimney(key) && Seasons.temperature() < 10 && b.occupied) {
      const [x, y] = Lots.toWorld(b.lot, q.u + q.w * .75, q.v + q.h * .3);
      circle(ctx, x, y, 1.8, '#5d4037');
      smoke(ctx, x, y, 1.6);
    }
    if (Seasons.month() === 11 && b.occupied && hash(key, 124) < .6) {
      const colors = ['#ef4444', '#22c55e', '#facc15', '#38bdf8'], blink = Math.floor(performance.now() / 500);
      for (let u = q.u + 1.5, n = 0; u < q.u + q.w; u += 3.4, n++) {
        const [x, y] = Lots.toWorld(b.lot, u, q.v + q.h);
        circle(ctx, x, y, .9, colors[(n + blink) % 4]);
      }
    }
  }

  function building(ctx, b, detail) {
    const { plan, type, lot } = b;
    inLot(ctx, lot, () => {
      // a medencét csak nyáron töltik fel
      for (const g of plan.ground) rect(ctx, g.u, g.v, g.w, g.h, g.k === 'pool' && Seasons.season() !== 'summer' ? C.walk : C[g.k]);
      if (detail) for (const d of plan.deco) if (d.kind === 'stall') rect(ctx, d.u, d.v, .7, d.h, C.stall);
      if (detail) {
        // az árnyék mindig ugyanabba a világirányba esik, a telek elforgatásától függetlenül
        const a = Lots.ANGLE[lot.dir], sx = 2 * Math.cos(a) + 2.4 * Math.sin(a), sy = -2 * Math.sin(a) + 2.4 * Math.cos(a);
        const tall = b.structure ? 1 : [1, 2.4, 4][Develop.levelOf(lot.y * City.W + lot.x) - 1];
        for (const q of plan.parts) rect(ctx, q.u + sx * tall, q.v + sy * tall, q.w, q.h, C.shadow);
      }
      for (const q of plan.parts) {
        rect(ctx, q.u, q.v, q.w, q.h, ...partColors(type, q.k));
        if (detail && q.w > 5 && q.h > 5) rect(ctx, q.u + 1.2, q.v + 1.2, q.w - 2.4, 1.1, 'rgba(255,255,255,.28)');
      }
      if (!b.structure) storeys(ctx, plan, Develop.levelOf(lot.y * City.W + lot.x), type);
      if (plan.door) rect(ctx, plan.door.u - 1.8, plan.door.v - 1.6, 3.6, 1.8, C.door);
      if (!detail) return;
      for (const d of plan.deco) {
        if (d.kind === 'tree') tree(ctx, d.u, d.v, d.r, d.u * 7 + d.v + lot.x * 31 + lot.y);
        else if (d.kind === 'awning') rect(ctx, d.u, d.v - .5, d.w, 2.4, d.color);
        else if (d.kind === 'roof') rect(ctx, d.u, d.v, d.w, 2.5, C.indRoof);
        else if (d.kind === 'silo') { circle(ctx, d.u, d.v, d.r, C.indB); ctx.strokeStyle = C.chimney; ctx.lineWidth = 1; ctx.stroke(); }
        else if (d.kind === 'chimney') {
          circle(ctx, d.u, d.v, d.r, C.chimney);
          if (d.smoke) smoke(ctx, d.u, d.v, d.r);
        } else if (d.kind === 'graves') graves(ctx, lot, d);
        else utilityDeco(ctx, d);
      }
    });
    if (detail) {
      for (const s of b.slots) if (s.car && s.car !== 'reserved' && !s.hidden) vehicle(ctx, s.x, s.y, s.angle, s.car.body, s.car.color);
      if (b.truck && b.truck !== 'reserved') vehicle(ctx, b.dock.x, b.dock.y, b.dock.angle, b.truck.body, b.truck.color);
    }
    if (b.upgrade) scaffold(ctx, b);
    if (detail && type === 'res') seasonal(ctx, b);
    if (b.allNight && detail)
      tag(ctx, (lot.x + lot.w / 2) * CELL, (lot.y + lot.h) * CELL - 7, I18N.t('nonstop'));
    if (b.structure) {
      pin(ctx, (lot.x + lot.w / 2) * CELL, lot.y * CELL + 10, ...STRUCTURE_PINS[b.type]);
      if (detail) structureLabel(ctx, b);
    }
    if (detail && plan.pin) {
      const [x, y] = Lots.toWorld(lot, plan.pin.u, plan.pin.v);
      pin(ctx, x, y, ...PINS[plan.pin.kind]);
    }
  }

  // Építkezés: alapozás → falak emelkednek állványzattal és daruval → kész ház.
  function construction(ctx, b, p) {
    const { plan, type, lot } = b;
    const rise = Math.max(0, Math.min(1, (p - .2) / .7));
    inLot(ctx, lot, () => {
      rect(ctx, -plan.L / 2 + 1, -plan.D / 2 + 1, plan.L - 2, plan.D - 2, 'rgba(176,137,104,.45)');
      ctx.setLineDash([2, 2]);
      ctx.strokeStyle = '#8d6e63'; ctx.lineWidth = 1;
      for (const q of plan.parts) ctx.strokeRect(q.u, q.v, q.w, q.h);
      ctx.setLineDash([]);
      if (rise <= 0) return;
      for (const q of plan.parts) {
        const h = q.h * rise, top = q.v + q.h - h;
        rect(ctx, q.u, top, q.w, h, ...partColors(type, q.k));
        ctx.strokeStyle = '#f29900'; ctx.lineWidth = .7;
        ctx.beginPath();
        for (let s = 0; s <= q.w; s += 4) { ctx.moveTo(q.u + s, top - 2); ctx.lineTo(q.u + s, q.v + q.h); }
        ctx.moveTo(q.u, top); ctx.lineTo(q.u + q.w, top);
        ctx.stroke();
      }
    });
    // daru
    const swing = Math.sin(Sim.now * 1.6 + lot.x + lot.y) * 7;
    const mx = lot.x * CELL + 4, bottom = (lot.y + lot.h) * CELL - 3, top = lot.y * CELL - 3;
    ctx.strokeStyle = '#f9ab00'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(mx, bottom); ctx.lineTo(mx, top); ctx.lineTo(mx + 15, top); ctx.stroke();
    ctx.lineWidth = .6;
    ctx.beginPath(); ctx.moveTo(mx + 9 + swing * .5, top); ctx.lineTo(mx + 9 + swing * .5, top + 8 + Math.abs(swing)); ctx.stroke();
    rect(ctx, mx + 7.5 + swing * .5, top + 8 + Math.abs(swing), 3, 3, '#6d4c41');
  }

  function windows(ctx, list) {
    for (const w of list) {
      if (w.glow <= 0) continue;
      ctx.globalAlpha = w.glow * .18;
      ctx.fillStyle = '#ffc94d';
      ctx.beginPath(); ctx.arc(w.x, w.y, 3, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = w.glow;
      ctx.fillStyle = '#ffe9a3';
      ctx.fillRect(w.x - 1.1, w.y - 1.1, 2.2, 2.2);
    }
    ctx.globalAlpha = 1;
  }

  function movers(ctx, dark, followed, z, x0, y0, x1, y1) {
    for (const m of Sim.movers) {
      const cx = m.x / CELL, cy = m.y / CELL;
      if (cx < x0 - 2 || cx > x1 + 2 || cy < y0 - 2 || cy > y1 + 2) continue;
      if (m.kind === 'walk' || m.kind === 'bike') {
        if (z < .8) continue;
        const step = Math.sin((Sim.now * 9 + m.pts.length) % (Math.PI * 2)) * .7;
        ctx.save();
        ctx.translate(m.x, m.y);
        ctx.rotate(m.angle);
        if (m.kind === 'bike') {
          ctx.strokeStyle = dark > .5 ? '#cfd8dc' : '#263238'; ctx.lineWidth = .7;
          ctx.beginPath(); ctx.arc(-2.3, 0, 1.6, 0, Math.PI * 2); ctx.moveTo(3.9, 0); ctx.arc(2.3, 0, 1.6, 0, Math.PI * 2);
          ctx.moveTo(-2.3, 0); ctx.lineTo(2.3, 0); ctx.stroke();
          circle(ctx, 0, 0, 1.5, m.color);
        } else {
          circle(ctx, step, -1, .8, '#37474f');
          circle(ctx, -step, 1, .8, '#37474f');
          circle(ctx, 0, 0, 1.6, m.color);
          circle(ctx, .3, 0, .9, '#e0ac82');
        }
        ctx.restore();
      } else {
        if (dark > .35) {
          ctx.save();
          ctx.translate(m.x, m.y);
          ctx.rotate(m.angle);
          const half = (SIZES[m.body] || SIZES.sedan)[0] / 2;
          ctx.fillStyle = `rgba(255,236,160,${.2 * dark})`;
          ctx.beginPath(); ctx.moveTo(half, -1.5); ctx.lineTo(half + 13, -5); ctx.lineTo(half + 13, 5); ctx.lineTo(half, 1.5); ctx.fill();
          rect(ctx, -half - .6, -2.1, 1.2, 1.2, '#ff3d00');
          rect(ctx, -half - .6, .9, 1.2, 1.2, '#ff3d00');
          ctx.restore();
        }
        vehicle(ctx, m.x, m.y, m.angle, m.body, m.color);
        siren(ctx, m.x, m.y, m.angle, m.siren || m.beacon);
      }
      if (m === followed) {
        ctx.strokeStyle = '#1a73e8'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(m.x, m.y, 12 + Math.sin(performance.now() / 200), 0, Math.PI * 2); ctx.stroke();
      }
    }
    // helyszínen álló szolgálati járművek
    for (const u of Emergency.onScene()) {
      vehicle(ctx, u.x, u.y, u.angle, u.body, u.color);
      siren(ctx, u.x, u.y, u.angle, u.siren);
    }
    for (const u of Seasons.onScene()) {
      vehicle(ctx, u.x, u.y, u.angle, u.body, u.color);
      siren(ctx, u.x, u.y, u.angle, 'amber');
    }
    // depóban, megállóban álló buszok
    for (const b of Transit.buses)
      if (!b.mover) vehicle(ctx, b.x, b.y, b.angle, 'bus', Transit.LINE_COLORS[b.line % Transit.LINE_COLORS.length]);
  }

  // Megállók, várakozó utasok és a járatok vonala.
  function transit(ctx, z, draft, showLines) {
    const at = ref => {
      if (state.stops.has(ref)) return Sim.center(ref);
      const s = state.structures.get(ref);
      return s ? [(s.x + s.w / 2) * CELL, (s.y + s.h / 2) * CELL] : null;
    };
    const loop = (stops, color, dash, close) => {
      const pts = stops.map(at).filter(Boolean);
      if (pts.length < 2) return;
      ctx.beginPath();
      pts.forEach((p, n) => n ? ctx.lineTo(...p) : ctx.moveTo(...p));
      if (close) ctx.closePath();
      ctx.lineWidth = 3 / Math.min(1, z); ctx.strokeStyle = color; ctx.globalAlpha = .7;
      ctx.setLineDash(dash); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    };
    if (showLines) state.lines.forEach((l, n) => loop(l.stops, Transit.LINE_COLORS[n % Transit.LINE_COLORS.length], [9, 6], true));
    for (const i of state.stops) {
      const [x, y] = Sim.center(i);
      pin(ctx, x, y - 9, '#1a73e8', 'M');
      const n = Math.min(8, Transit.waitingAt(i));
      for (let k = 0; k < n; k++) circle(ctx, x - 8 + k * 2.6, y + 9, 1.2, '#37474f');
    }
    if (draft) {
      loop(draft, '#f29900', [], false);
      draft.forEach((ref, n) => { const p = at(ref); if (p) pin(ctx, p[0], p[1], '#f29900', String(n + 1)); });
    }
  }

  // A követett autó teljes útvonala, navigáció-szerűen.
  function routeLine(ctx, car) {
    ctx.beginPath();
    car.pts.forEach((p, n) => n ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(26,115,232,.75)';
    ctx.stroke();
    const end = car.pts[car.pts.length - 1];
    pin(ctx, end.x, end.y, '#ea4335', car.toType === 'home' ? '⌂' : '★');
  }

  function tree(ctx, x, y, r, seed) {
    circle(ctx, x + 1.2, y + 1.6, r, 'rgba(0,0,0,.12)');
    const season = Seasons.season();
    if (season === 'winter') {                        // kopasz ágak, rajtuk hó
      ctx.strokeStyle = '#7b6a5c'; ctx.lineWidth = .7;
      ctx.beginPath();
      for (let n = 0; n < 5; n++) { const a = n * 1.26 + seed; ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
      ctx.stroke();
      if (state.snow > .2) circle(ctx, x - r * .2, y - r * .2, r * .45, 'rgba(255,255,255,.85)');
      return;
    }
    const autumn = ['#d98a3d', '#c25b2e', '#d8b13c', '#9b6b3a'];
    circle(ctx, x, y, r, season === 'autumn' ? autumn[Math.floor(hash(seed, 120) * 4)] : C.tree);
    if (season === 'spring')
      for (let n = 0; n < 4; n++) circle(ctx, x + (hash(seed + n, 121) - .5) * r * 1.6, y + (hash(seed + n, 122) - .5) * r * 1.6, .9, hash(seed, 123) < .6 ? '#ffc1e3' : '#ffffff');
  }

  // Fák a parkokban és csillogás a vízen, mezőnként determinisztikusan.
  function scenery(ctx, x0, y0, x1, y1) {
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = idx(x, y), kind = state.terrain[i];
        if (kind === TERRAIN.PARK && hash(i, 70) < .3 && !state.zones.has(i)) {
          const cx = (x + hash(i, 71)) * CELL, cy = (y + hash(i, 72)) * CELL, r = 2.5 + hash(i, 73) * 3;
          tree(ctx, cx, cy, r, i);
        } else if (kind === TERRAIN.WATER && hash(i, 74) < .12) {
          const cx = (x + hash(i, 75)) * CELL, cy = (y + .5) * CELL;
          rect(ctx, cx + Math.sin(Sim.now + i) * 3, cy, 7, .9, 'rgba(255,255,255,.35)');
        }
      }
  }

  // Terep "marching squares" eljárással: a mezőközepek alapján egyenes és 45°-os partvonal.
  function terrain(ctx, kind, color, x0, y0, x1, y1) {
    const is = (x, y) => state.terrain[idx(Math.min(City.W - 1, Math.max(0, x)), Math.min(City.H - 1, Math.max(0, y)))] === kind;
    ctx.fillStyle = ctx.strokeStyle = color;
    ctx.beginPath();
    for (let y = y0 - 1; y <= y1; y++)
      for (let x = x0 - 1; x <= x1; x++) {
        const corners = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]];
        const flags = corners.map(([cx, cy]) => is(cx, cy));
        if (!flags.includes(true)) continue;
        const pts = [];
        const at = (cx, cy) => [Math.min(City.W, Math.max(0, cx + .5)) * CELL, Math.min(City.H, Math.max(0, cy + .5)) * CELL];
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

  function draw(ctx, view, width, height, dpr, preview, followed, lineDraft) {
    const z = view.zoom, dark = Sim.darkness();
    mix(dark);
    Sim.sync();
    const W = City.W, H = City.H;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = C.outside;
    ctx.fillRect(0, 0, width, height);
    ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * (width / 2 - view.x * z), dpr * (height / 2 - view.y * z));
    ctx.fillStyle = C.land;
    ctx.fillRect(0, 0, W * CELL, H * CELL);

    const x0 = Math.max(0, Math.floor((view.x - width / 2 / z) / CELL) - 1);
    const y0 = Math.max(0, Math.floor((view.y - height / 2 / z) / CELL) - 1);
    const x1 = Math.min(W - 1, Math.ceil((view.x + width / 2 / z) / CELL) + 1);
    const y1 = Math.min(H - 1, Math.ceil((view.y + height / 2 / z) / CELL) + 1);

    for (const [kind, color] of [[TERRAIN.PARK, C.park], [TERRAIN.WATER, C.water]]) {
      terrain(ctx, kind, color, x0, y0, x1, y1);
    }
    if (z > .7) scenery(ctx, x0, y0, x1, y1);

    if (z > 1.4) {
      ctx.strokeStyle = dark > .5 ? 'rgba(255,255,255,.05)' : 'rgba(95,99,104,.08)';
      ctx.lineWidth = 1 / z;
      ctx.beginPath();
      for (let x = x0; x <= x1 + 1; x++) { ctx.moveTo(x * CELL, y0 * CELL); ctx.lineTo(x * CELL, (y1 + 1) * CELL); }
      for (let y = y0; y <= y1 + 1; y++) { ctx.moveTo(x0 * CELL, y * CELL); ctx.lineTo((x1 + 1) * CELL, y * CELL); }
      ctx.stroke();
    }

    // zónaszínezés soronként összevont téglalapokkal
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1;) {
        const type = state.zones.get(idx(x, y));
        let n = 1;
        while (x + n <= x1 && state.zones.get(idx(x + n, y)) === type) n++;
        if (type) rect(ctx, x * CELL, y * CELL, n * CELL + .3, CELL + .3, C[type]);
        x += n;
      }
    const lit = [], far = z < .45, covered = new Set();
    for (const b of Sim.buildings.values()) {
      const l = b.lot;
      if (l.x > x1 || l.y > y1 || l.x + l.w < x0 || l.y + l.h < y0) continue;
      const p = Sim.progress(b);
      if (p <= 0) continue;
      // messziről elég telkenként egyetlen tömb
      if (far) {
        for (const c of Lots.cellsOf(l, W)) covered.add(c);
        rect(ctx, l.x * CELL + 3, l.y * CELL + 3, l.w * CELL - 6, l.h * CELL - 6, C[b.type + 'B']);
        continue;
      }
      for (const c of Lots.cellsOf(l, W)) covered.add(c);
      if (p >= 1) {
        building(ctx, b, z > .7);
        if (b.windows) lit.push(b.windows);
      } else construction(ctx, b, p);
    }
    // még be nem épített zónamezők jelölése
    if (!far)
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const i = idx(x, y), type = state.zones.get(i);
          if (type && !covered.has(i)) rect(ctx, x * CELL + 9, y * CELL + 9, 6, 6, C[type + 'Edge']);
        }
    if (z > .4) lit.forEach(list => windows(ctx, list));

    ruins(ctx);
    const { roads, paths } = runs();
    stroke(ctx, paths, 7, C.pathEdge);
    stroke(ctx, paths, 5, C.path);
    stroke(ctx, paths, 1.4, C.pathDash, [2, 4], 'butt');

    bridges(ctx);
    // előbb minden szegély, utána minden burkolat: így folytonosak a kereszteződések
    for (const t of ROAD_KEYS) stroke(ctx, roads[t], ROADS[t].width + 3, C[t + 'Edge']);
    for (const t of ROAD_KEYS) stroke(ctx, roads[t], ROADS[t].width, C[t]);

    if (z > .55) {
      stroke(ctx, roads.big, .9, C.bigMark, [7, 6], 'butt');
      stroke(ctx, roads.main, 1.2, C.mainMark, null, 'butt');
      stroke(ctx, roads.multilane, 11, C.laneMark, [6, 6], 'butt');
      stroke(ctx, roads.multilane, 9, C.multilane, null, 'butt');
      stroke(ctx, roads.multilane, 1.8, C.laneLine, null, 'butt');
      // autópálya: elválasztó sáv a két irány között
      stroke(ctx, roads.highway, 5, C.median, null, 'butt');
      stroke(ctx, roads.highway, 2.2, C.green, null, 'butt');
      if (z > 1) roads.highway.forEach(r => arrows(ctx, r));
    }

    if (z > .4) roadCondition(ctx, x0, y0, x1, y1);
    railways(ctx, z);
    if (z > .75) labels(ctx, roads);
    if (followed) routeLine(ctx, followed);
    overlay(ctx, layer, x0, y0, x1, y1, z);
    fires(ctx);
    if (z > .4) movers(ctx, dark, followed, z, x0, y0, x1, y1);
    if (z > .55) lights(ctx, z, x0, y0, x1, y1);
    trains(ctx, z, dark);
    transit(ctx, z, lineDraft, !!lineDraft);
    if (z > .35) bubbles(ctx, z, x0, y0, x1, y1);
    for (const inc of Emergency.incidents)
      if (inc.type === 'accident' && !inc.over) {
        pin(ctx, inc.x, inc.y - 12 + Math.sin(performance.now() / 250) * 1.5, '#f59e0b', '!');
        smoke(ctx, inc.x + 2, inc.y, 2);
      }
    for (const h of Emergency.helicopters) helicopter(ctx, h);
    if (preview) drawPreview(ctx, preview, z);

    ctx.strokeStyle = C.border;
    ctx.lineWidth = 2 / z;
    ctx.strokeRect(0, 0, W * CELL, H * CELL);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sky(ctx, width, height, dark);
  }

  /* --- hidak és vasút --- */
  let railCache = null, railVersion = -1;
  function railPaths() {
    if (railVersion === state.version) return railCache;
    railVersion = state.version;
    const track = new Path2D(), roadDeck = new Path2D(), railDeck = new Path2D(), piers = [];
    const segment = (path, key) => {
      const i = key >> 2, [dx, dy] = DIRS[key & 3], x = (i % City.W + .5) * CELL, y = ((i / City.W | 0) + .5) * CELL;
      path.moveTo(x, y);
      path.lineTo(x + dx * CELL, y + dy * CELL);
    };
    for (const key of state.rails) {
      segment(track, key);
      if (City.wet(key)) { segment(railDeck, key); piers.push(key); }
    }
    let wide = false;
    for (const [key, type] of state.roads)
      if (City.wet(key)) { segment(roadDeck, key); piers.push(key); wide = Math.max(wide, ROADS[type].width); }
    return (railCache = { track, roadDeck, railDeck, piers, width: wide || 8 });
  }

  function bridges(ctx) {
    const { roadDeck, railDeck, piers, width } = railPaths();
    if (!piers.length) return;
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    for (const [deck, w] of [[roadDeck, width + 9], [railDeck, 17]]) {
      ctx.save();
      ctx.translate(4, 6);
      ctx.strokeStyle = 'rgba(0,30,60,.25)'; ctx.lineWidth = w; ctx.stroke(deck);
      ctx.restore();
      ctx.strokeStyle = '#8d8f94'; ctx.lineWidth = w; ctx.stroke(deck);
      ctx.strokeStyle = '#d9dade'; ctx.lineWidth = w - 3; ctx.stroke(deck);
    }
    for (const key of piers) {
      const i = key >> 2;
      circle(ctx, (i % City.W + .5) * CELL, ((i / City.W | 0) + .5) * CELL, 3.5, '#77797f');
    }
  }

  function railways(ctx, z) {
    if (!state.rails.size) return;
    const { track } = railPaths();
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(141,125,108,.55)'; ctx.lineWidth = 10; ctx.stroke(track);
    ctx.setLineDash([2, 3.5]);
    ctx.strokeStyle = '#5d4a3a'; ctx.lineWidth = 9; ctx.stroke(track);
    ctx.setLineDash([]);
    ctx.strokeStyle = '#4b4f55'; ctx.lineWidth = z > .5 ? 6 : 4; ctx.stroke(track);
    if (z > .5) { ctx.strokeStyle = '#b9a896'; ctx.lineWidth = 3.4; ctx.stroke(track); }
    // sorompók a lezárt átjárókban
    const blink = performance.now() / 350 % 2 < 1;
    for (const n of Rail.closed) {
      const x = (n % City.W + .5) * CELL, y = ((n / City.W | 0) + .5) * CELL;
      for (const [ox, oy] of [[-9, -9], [9, 9]]) {
        rect(ctx, x + ox - 5, y + oy - 1.5, 10, 3, '#fff');
        rect(ctx, x + ox - 3, y + oy - 1.5, 3, 3, '#d32f2f');
        circle(ctx, x - ox, y + oy, 2, blink === ox < 0 ? '#ff1744' : '#5f1010');
      }
    }
  }

  function trains(ctx, z, dark) {
    for (const train of Rail.trains) {
      if (train.hidden) continue;
      for (const car of Rail.cars(train)) {
        ctx.save();
        ctx.translate(car.x, car.y);
        ctx.rotate(car.angle);
        const body = car.engine ? '#c62828' : car.cargo ? ['#8d6e63', '#546e7a', '#6d8b74'][Math.round(car.x / 7) & 0] : '#1565c0';
        rect(ctx, -10.5, -5, 21, 10, body, 'rgba(0,0,0,.35)');
        if (!car.cargo && !car.engine) for (let u = -8; u <= 5; u += 4.5) rect(ctx, u, -3, 3, 6, dark > .5 ? '#ffe9a8' : '#bbdefb');
        else if (car.engine) rect(ctx, 5, -3.5, 4, 7, dark > .5 ? '#fff59d' : '#eceff1');
        else { rect(ctx, -8, -3.5, 7, 7, '#a1887f'); rect(ctx, 1, -3.5, 7, 7, '#90a4ae'); }
        ctx.restore();
      }
    }
  }

  // Jobbra tartás: a menetirány szerinti jobb oldalon haladnak a járművek.
  function arrows(ctx, r) {
    const len = Math.hypot(r.x2 - r.x1, r.y2 - r.y1), ux = (r.x2 - r.x1) / len, uy = (r.y2 - r.y1) / len;
    ctx.strokeStyle = C.arrow; ctx.lineWidth = 1.1; ctx.lineCap = 'round';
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
    const x = (r.key >> 2) % City.W, y = (r.key >> 2) / City.W | 0;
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
    const W = City.W, street = NAMES[state.streetLang];
    for (const t of ROAD_KEYS)
      for (const r of roads[t]) {
        const x = (r.key >> 2) % W, y = (r.key >> 2) / W | 0;
        // a név a vonal helyétől függ, így a szakasz hosszabbításakor megmarad
        const line = [y, x - y, x, x + y][r.d];
        const highway = t === 'highway';
        ctx.font = highway ? 'bold 9px Roboto, Arial, sans-serif' : `500 ${t === 'street' ? 7 : 8.5}px Roboto, Arial, sans-serif`;
        const name = highway
          ? 'M' + (1 + Math.floor(hash(line, 9) * 7))
          : street.names[Math.floor(hash(line, r.d + 11) * street.names.length)] + ' ' + street.suffix[t];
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
          ctx.strokeStyle = C.halo; ctx.lineWidth = 2.5;
          ctx.strokeText(name, 0, .5);
          ctx.fillStyle = C.label;
        }
        ctx.fillText(name, 0, .5);
        ctx.restore();
      }
  }

  // Hó, jég és kátyúk a látható útszakaszokon.
  function roadCondition(ctx, x0, y0, x1, y1) {
    const snowy = state.snow > .05, icy = Seasons.ice();
    if (!snowy && !icy && !state.potholes.size) return;
    const snow = new Path2D(), ice = new Path2D();
    for (const key of snowy || icy ? state.roads.keys() : state.potholes) {
      const i = key >> 2, x = i % City.W, y = i / City.W | 0;
      if (x < x0 - 1 || x > x1 || y < y0 - 1 || y > y1) continue;
      const [dx, dy] = DIRS[key & 3], ax = (x + .5) * CELL, ay = (y + .5) * CELL, bx = ax + dx * CELL, by = ay + dy * CELL;
      const path = snowy && Seasons.snowOn(key) > .1 ? snow : icy && !Seasons.salt(key) ? ice : null;
      if (path) { path.moveTo(ax, ay); path.lineTo(bx, by); }
      if (state.potholes.has(key)) {
        for (let n = 0; n < 3; n++) {
          const t = .25 + n * .25;
          circle(ctx, ax + (bx - ax) * t + (hash(key, 130 + n) - .5) * 5, ay + (by - ay) * t + (hash(key, 133 + n) - .5) * 5, 1.4 + hash(key, 136 + n) * 1.4, 'rgba(60,52,45,.8)');
        }
      }
    }
    ctx.lineCap = 'round';
    ctx.lineWidth = 8; ctx.strokeStyle = `rgba(245,249,255,${.35 + .5 * state.snow})`; ctx.stroke(snow);
    ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(150,205,245,.45)'; ctx.stroke(ice);
  }

  // Lehulló hó, eső, levelek, szirmok és köd a képernyő koordinátáiban.
  function sky(ctx, width, height, dark) {
    const t = performance.now() / 1000, w = Seasons.weather, season = Seasons.season();
    const drift = (n, salt, speed, sway) => [
      ((hash(n, salt) * width + Math.sin(t + n) * sway + t * speed * .25) % (width + 20)) - 10,
      ((hash(n, salt + 1) * height + t * speed * (.8 + hash(n, salt + 2) * .5)) % (height + 20)) - 10,
    ];
    if (w === 'rain' || w === 'storm') {
      ctx.strokeStyle = dark > .5 ? 'rgba(160,190,230,.35)' : 'rgba(70,110,170,.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let n = 0; n < (w === 'storm' ? 260 : 150); n++) {
        const [x, y] = drift(n, 140, 620, 0);
        ctx.moveTo(x, y); ctx.lineTo(x - 3, y - 11);
      }
      ctx.stroke();
      if (w === 'storm' && t % 7 < .12) rect(ctx, 0, 0, width, height, 'rgba(255,255,255,.3)');
    } else if (w === 'snow') {
      for (let n = 0; n < 170; n++) circle(ctx, ...drift(n, 150, 45, 14), 1 + hash(n, 153) * 1.6, 'rgba(255,255,255,.9)');
    } else if (w === 'fog') rect(ctx, 0, 0, width, height, dark > .5 ? 'rgba(90,100,120,.32)' : 'rgba(225,230,236,.38)');
    else if (w === 'heat') rect(ctx, 0, 0, width, height, 'rgba(255,170,60,.07)');
    else if (w === 'cloudy') rect(ctx, 0, 0, width, height, 'rgba(90,100,120,.07)');
    if (season === 'autumn' || (season === 'spring' && w !== 'rain'))
      for (let n = 0; n < (season === 'autumn' ? 28 : 18); n++) {
        const [x, y] = drift(n, 160, 34, 30);
        ctx.fillStyle = season === 'autumn' ? ['#d98a3d', '#c25b2e', '#d8b13c'][n % 3] : n % 2 ? '#ffc1e3' : '#ffffff';
        ctx.beginPath(); ctx.ellipse(x, y, 3.2, 1.8, t * 2 + n, 0, Math.PI * 2); ctx.fill();
      }
  }

  // Lerakás előtti körvonal: zöld = lerakható, sárga = figyelmeztetés, piros = nem.
  function ghost(ctx, p, z) {
    const color = { ok: '34,197,94', warn: '245,158,11', bad: '239,68,68' }[p.status];
    const x = p.x * CELL, y = p.y * CELL, w = p.w * CELL, h = p.h * CELL;
    ctx.fillStyle = `rgba(${color},.25)`; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = `rgb(${color})`; ctx.lineWidth = 3 / z;
    ctx.setLineDash([8 / z, 5 / z]); ctx.strokeRect(x, y, w, h); ctx.setLineDash([]);
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    ctx.scale(1 / z, 1 / z);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (p.icon) { ctx.font = '24px "Segoe UI Emoji", "Noto Color Emoji", sans-serif'; ctx.fillStyle = '#000'; ctx.fillText(p.icon, 0, 0); }
    if (p.label) {
      ctx.font = 'bold 12px Roboto, Arial, sans-serif';
      const tw = ctx.measureText(p.label).width + 14, ty = -h * z / 2 - 14;
      ctx.fillStyle = `rgb(${color})`;
      ctx.beginPath(); ctx.roundRect(-tw / 2, ty - 10, tw, 20, 10); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText(p.label, 0, ty + 1);
    }
    ctx.restore();
  }

  function drawPreview(ctx, p, z) {
    if (p.kind === 'box') { ghost(ctx, p, z); return; }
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

  let layer = null;
  return { draw, vehicle, get layer() { return layer; }, set layer(v) { layer = v; } };
})();
