'use strict';
/* Térkép kirajzolása Google Maps-szerű stílusban. */
const Renderer = (() => {
  const { CELL, DIRS, ROADS, ROAD_KEYS, TERRAIN, state, idx, inside, edgeKey, hash } = City;
  let runsCache = null, runsVersion = -1;

  // [nappali, éjszakai] színpárok; a kettő között a sötétség mértéke szerint keverünk.
  const PALETTE = {
    outside: ['#dfe1e5', '#141a24'], land: ['#eef0e4', '#1f2a38'], park: ['#bfe3ae', '#223a36'], water: ['#7cc4ee', '#14304d'], deep: ['#58aee3', '#0f2540'], sand: ['#f0e2bd', '#3a3f48'],
    border: ['#bdc1c6', '#3c4657'], path: ['#eceef1', '#3a4452'], pathEdge: ['#b6bcc4', '#202836'], pathDash: ['#80868b', '#8a96a8'],
    label: ['#5f6368', '#d5b690'], halo: ['#ffffff', '#1d2530'],
    street: ['#ffffff', '#3d4757'], streetEdge: ['#cfd4da', '#1d2532'],
    side: ['#ffffff', '#414c5d'], sideEdge: ['#bdc3ca', '#1d2532'],
    big: ['#ffffff', '#475366'], bigEdge: ['#a9b0b9', '#1d2532'], bigMark: ['#dadce0', '#8791a3'],
    main: ['#feefc3', '#5d5743'], mainEdge: ['#f2b63c', '#2a2a22'], mainMark: ['#f2b63c', '#a8925a'],
    multilane: ['#fde293', '#6c5f3f'], multilaneEdge: ['#e8a317', '#2a2822'], laneMark: ['#ffffff', '#b9b29c'], laneLine: ['#d18e0b', '#c49a45'],
    highway: ['#f8a85c', '#8a6143'], highwayEdge: ['#d9731f', '#2b221d'], median: ['#fff4e5', '#b8ab9b'], green: ['#5f9e6e', '#3f6b52'], arrow: ['#8a4310', '#f0d3b0'],
    busLane: ['#e0917c', '#74443a'], bikeway: ['#58b98a', '#2c6f50'], laneEdge: ['#ffffff', '#a7b0be'],
    drive: ['#cfd3d8', '#3d4a5c'], walk: ['#e6dfd1', '#43506a'], parking: ['#e4e6ea', '#333e50'], stall: ['#ffffff', '#6b7890'],
    apron: ['#c9ced6', '#3a4353'], quay: ['#cfcabf', '#3f4552'],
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
  let C = {}, mixedAt = '', darkNow = 0;
  const tones = new Map();
  // Évszakonkénti nappali színek a természetre; a hó mindent fehérbe von.
  const NATURE = {
    spring: { land: '#e9f1dc', park: '#b4e59c', tree: '#7cc765', res: '#cdebbf' },
    summer: { land: '#edf0dc', park: '#a4d488', tree: '#549f52', res: '#c6e4b2' },
    autumn: { land: '#f0e9d8', park: '#d9cb8f', tree: '#d98a3d', res: '#e2dbb3' },
    winter: { land: '#eef0f2', park: '#d5dfd8', tree: '#9aa89e', res: '#dde5df' },
  };
  const SNOWY = { land: 1, park: 1, res: 1, tree: .65, yard: .8, resB: .6, comB: .45, indB: .45, stationB: .4, depotB: .4, parking: .35, drive: .35, walk: .6 };
  const blend = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  function mix(dark) {
    dark = Math.round(dark * 10) / 10;      // lépcsőzve, hogy alkonyatkor se kelljen folyton újrafesteni
    darkNow = dark;
    const season = Seasons.season(), snow = Math.round(state.snow * 20) / 20;
    const signature = `${dark.toFixed(2)} ${season} ${snow}`;
    if (signature === mixedAt) return;
    mixedAt = signature;
    tones.clear();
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

  // Tetszőleges nappali szín a mostani fényviszonyokhoz és hóhoz igazítva.
  function tone(color, snowy = 0, light = 0) {
    const id = color + snowy + '|' + light;
    let out = tones.get(id);
    if (!out) {
      let c = hex(color);
      if (light) c = blend(c, light > 0 ? [255, 255, 255] : [0, 0, 0], Math.abs(light));
      c = blend(c, blend(c, [22, 30, 52], .74), darkNow);
      if (snowy) c = blend(c, blend([247, 250, 254], [104, 118, 146], darkNow), Math.min(1, state.snow) * snowy);
      tones.set(id, out = `rgb(${c.join(',')})`);
    }
    return out;
  }

  // Az azonos típusú, egy irányba eső éleket hosszú szakaszokká vonja össze.
  function runs() {
    if (runsVersion === state.version) return runsCache;
    const build = (has, typeOf, net) => {
      const out = [];
      for (const key of has.keys()) {
        if (net.arc(key)) continue;
        const W = City.W, i = key >> 2, d = key & 3, x = i % W, y = (i / W) | 0;
        const [dx, dy] = DIRS[d], type = typeOf(key);
        const same = (nx, ny) => inside(nx, ny) && has.has(edgeKey(nx, ny, d)) && typeOf(edgeKey(nx, ny, d)) === type && !net.arc(edgeKey(nx, ny, d));
        if (same(x - dx, y - dy)) continue;
        let n = 1;
        while (same(x + dx * n, y + dy * n)) n++;
        out.push({ type, key, d, n, x1: (x + .5) * CELL, y1: (y + .5) * CELL, x2: (x + dx * n + .5) * CELL, y2: (y + dy * n + .5) * CELL });
      }
      return out.concat(net.chains(typeOf));        // az íves részek: { pts }
    };
    const roads = {};
    for (const t of ROAD_KEYS) roads[t] = [];
    for (const r of build(state.roads, k => state.roads.get(k), Curves)) roads[r.type].push(r);
    runsCache = { roads, paths: build(state.paths, () => 'walk', Curves.walks), lanes: lanes() };
    runsVersion = state.version;
    return runsCache;
  }

  // Buszsávos és kerékpárutas szakaszok szélesség szerint csoportosítva.
  function lanes() {
    const groups = new Map();
    for (const key of new Set([...state.busLanes, ...state.bikeways])) {
      const type = state.roads.get(key), bus = state.busLanes.has(key), bike = state.bikeways.has(key), id = `${type} ${bus} ${bike}`;
      if (!groups.has(id)) groups.set(id, { type, bus, total: City.widthOf(key), carriage: City.widthOf(key) - (bike ? 4 : 0), inner: bus ? (type === 'multilane' ? 11 : ROADS[type].width - 3) : ROADS[type].width, bike, path: new Path2D() });
      Curves.trace(groups.get(id).path, key);
    }
    return [...groups.values()];
  }

  function stroke(ctx, list, width, color, dash, cap = 'round') {
    if (!list.length) return;
    ctx.beginPath();
    for (const r of list) {
      if (r.pts) r.pts.forEach(([x, y], n) => n ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      else { ctx.moveTo(r.x1, r.y1); ctx.lineTo(r.x2, r.y2); }
    }
    ctx.lineJoin = 'round';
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
  const SIZES = { sedan: [9.4, 4.6], hatch: [7.8, 4.6], wagon: [10, 4.6], suv: [9.4, 5.2], pickup: [10.4, 5], taxi: [9.4, 4.6], van: [11, 5.2], post: [11, 5.2], truck: [15, 5.6], semi: [22, 5.6], bus: [20, 6], garbage: [14, 5.8], ambulance: [11, 5.4], police: [9.4, 4.8], firetruck: [17, 6], hearse: [11, 4.8], plow: [14, 6], repair: [11, 5.4], tram: [30, 5.6] };
  const GLASS = '#22303a';
  function round(ctx, x, y, w, h, r, fill, edge) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fillStyle = fill; ctx.fill();
    if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = .6; ctx.stroke(); }
  }

  // A járműveket típusonként és színenként egyszer rajzoljuk meg, utána csak bélyegezzük.
  let spriteScale = 2;
  const sprites = new Map();
  function sprite(id, w, h, scale, paint) {
    const key = `${id}@${scale}`;
    let c = sprites.get(key);
    if (!c) {
      if (sprites.size > 260) sprites.clear();
      c = document.createElement('canvas');
      c.width = Math.ceil(w * scale); c.height = Math.ceil(h * scale);
      const x = c.getContext('2d');
      x.scale(scale, scale);
      x.translate(w / 2, h / 2);
      paint(x);
      sprites.set(key, c);
    }
    return c;
  }
  function vehicle(ctx, x, y, angle, body, color) {
    const c = sprite(`${body}|${color}`, 30, 14, spriteScale, q => drawVehicle(q, 0, 0, 0, body, color));
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.drawImage(c, -15, -7, 30, 14);
    ctx.restore();
  }
  // Puha fényfolt; additív keveréssel lámpákhoz, ablakokhoz.
  function glow(ctx, x, y, r, color) {
    const c = sprite('glow' + color, 2, 2, 32, q => {
      const g = q.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, `rgba(${color},.95)`); g.addColorStop(.35, `rgba(${color},.35)`); g.addColorStop(1, `rgba(${color},0)`);
      q.fillStyle = g; q.fillRect(-1, -1, 2, 2);
    });
    ctx.drawImage(c, x - r, y - r, r * 2, r * 2);
  }
  function beam(ctx, x, y, angle, half) {
    const c = sprite('beam', 30, 20, 3, q => {
      const g = q.createRadialGradient(-15, 0, 0, -15, 0, 29);
      g.addColorStop(0, 'rgba(255,240,190,.85)'); g.addColorStop(1, 'rgba(255,240,190,0)');
      q.fillStyle = g;
      q.beginPath(); q.moveTo(-15, -1.6); q.lineTo(14, -8); q.lineTo(14, 8); q.lineTo(-15, 1.6); q.fill();
    });
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.drawImage(c, half, -10, 30, 20);
    ctx.restore();
  }

  // Jármű felülnézetben, az orra a +x irányba néz.
  function drawVehicle(ctx, x, y, angle, body, color) {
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
      if (body === 'post') {
        round(ctx, l / 2 - 3.2, y0 + .6, 1.6, w - 1.2, .5, GLASS);
        round(ctx, x0 + 1.2, y0 + 1, 5, w - 2, .4, '#fffbeb', 'rgba(120,53,15,.8)');
        ctx.beginPath(); ctx.moveTo(x0 + 1.2, y0 + 1); ctx.lineTo(x0 + 3.7, .4); ctx.lineTo(x0 + 6.2, y0 + 1); ctx.stroke();
      } else if (body === 'van') {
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
    tennis: ['#65a30d', '🎾'], gridiron: ['#9a3412', '🏈'], soccer: ['#15803d', '⚽'], baseball: ['#b45309', '⚾'], athletics: ['#be123c', '🏃'], runTrack: ['#c2410c', '👟'], pool: ['#0284c7', '🏊'], lido: ['#0284c7', '🌊'], riverBeach: ['#ca8a04', '🏖'], funfair: ['#db2777', '🎡'], rollerPark: ['#7c3aed', '🛼'], bmx: ['#ea580c', '🚲'], motocross: ['#7c2d12', '🏍'], grove: ['#166534', '🌳'], ridingCamp: ['#854d0e', '🐎'], camping: ['#3f6212', '⛺'], concertPark: ['#7e22ce', '🎵'], opera: ['#9f1239', '🎭'], restaurant: ['#b91c1c', '🍽'], boatPark: ['#0e7490', '🚣'], fishingPier: ['#155e75', '🎣'], nightclub: ['#a21caf', '🪩'],
    taxi: ['#f29900', '🚕'], depot: ['#1a73e8', '🚌'], station: ['#1a73e8', '🚏'],
    parkSmall: ['#4285f4', 'P'], parkMedium: ['#4285f4', 'P'], parkLarge: ['#4285f4', 'P'], garage: ['#3949ab', 'P'], underground: ['#3949ab', 'P'],
    solar: ['#f9ab00', '⚡'], wind: ['#f9ab00', '⚡'], gas: ['#e8710a', '⚡'], coal: ['#5f6368', '⚡'], hydro: ['#f9ab00', '⚡'], nuclear: ['#188038', '☢'],
    pumpGround: ['#039be5', '💧'], pumpRiver: ['#039be5', '💧'], tower: ['#039be5', '💧'], treatment: ['#0277bd', '💧'],
    roadDepot: ['#ef6c00', '🚜'], garden: ['#2e7d32', '🌳'], school: ['#8d6e63', '🎓'], university: ['#5e35b1', '🎓'], treatmentRiver: ['#0277bd', '💧'],
    tramDepot: ['#be123c', '🚋'], metro: ['#1d4ed8', 'M'], kindergarten: ['#f59e0b', '🧸'], highSchool: ['#0f766e', '🎓'], library: ['#6d4c41', '📚'],
    airportSmall: ['#0369a1', '✈'], airport: ['#0369a1', '✈'], port: ['#0e7490', '⚓'], cargoPort: ['#0e7490', '⚓'], ferry: ['#0e7490', '⛴'], postOffice: ['#b45309', '✉'], parcelHub: ['#b45309', '📦'], parcelLocker: ['#b45309', '📦'],
    creche: ['#db2777', '👶'], dayClub: ['#b45309', '☕'], elderHome: ['#0d9488', '👵'], socialCentre: ['#0d9488', '🤝'],
    townHall: ['#1e3a8a', '⚖'],
    stormCentre: ['#b91c1c', '📡'], floodPump: ['#0369a1', '🌊'], battery: ['#0f766e', '🔋'],
    farm: ['#a16207', '🌾'], forestry: ['#15803d', '🌲'], mine: ['#57534e', '⛏'], foodPlant: ['#c2410c', '🥫'], sawmill: ['#92400e', '🪵'], steelworks: ['#475569', '🔩'], furnitureFactory: ['#9a3412', '🪑'], machineFactory: ['#334155', '⚙'], warehouse: ['#1d4ed8', '📦'],
    trainStation: ['#37474f', '🚉'], cargoTerminal: ['#5d4037', '📦'],
    bakery: ['#c77700', '🥐'], cafe: ['#795548', '☕'], market: ['#1a73e8', '🛒'], fuel: ['#d32f2f', '⛽'], hotel: ['#6a1b9a', '🏨'], office: ['#455a64', '🏢'],
    playground: ['#f9a825', '🛝'], fountain: ['#0288d1', '⛲'], museum: ['#6d4c41', '🏛'], church: ['#5e35b1', '⛪'], stadium: ['#2e7d32', '🏟'], zoo: ['#558b2f', '🦒'],
    wasteDepot: ['#2e7d32', '🚛'], landfill: ['#795548', '🗑'], recycling: ['#2e7d32', '♻'],
    clinic: ['#2e7d32', '✚'], hospitalSmall: ['#e53935', 'H'], hospitalBig: ['#e53935', 'H'], policeSmall: ['#1a3fa0', '★'], policeBig: ['#1a3fa0', '★'],
    fireSmall: ['#d32f2f', '🔥'], fireBig: ['#d32f2f', '🔥'], crematorium: ['#546e7a', '⚱'], cemetery: ['#546e7a', '✝'],
  };
  const circle = (ctx, x, y, r, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); };

  const LOOKS = { tennis: 'station', gridiron: 'depot', soccer: 'depot', baseball: 'depot', athletics: 'depot', pool: 'station', lido: 'station', riverBeach: 'com', funfair: 'com', motocross: 'depot', ridingCamp: 'fire', camping: 'com', concertPark: 'depot', opera: 'com', restaurant: 'com', boatPark: 'com', fishingPier: 'com', nightclub: 'ind',
    postOffice: 'fire', parcelHub: 'depot', parcelLocker: 'com', stormCentre: 'station', floodPump: 'station', battery: 'depot', farm: 'fire', forestry: 'com', mine: 'ind', foodPlant: 'com', sawmill: 'com', steelworks: 'ind', furnitureFactory: 'depot', machineFactory: 'ind', warehouse: 'depot', townHall: 'station', creche: 'com', dayClub: 'res', elderHome: 'station', socialCentre: 'depot', airportSmall: 'depot', airport: 'station', port: 'station', cargoPort: 'ind', ferry: 'station', tramDepot: 'ind', metro: 'station', kindergarten: 'com', highSchool: 'station', library: 'com', trainStation: 'station', cargoTerminal: 'ind', bakery: 'com', cafe: 'com', market: 'com', fuel: 'com', hotel: 'depot', office: 'depot',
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
    if (d.kind === 'field') {
      // szántó: évszakonként más színű, barázdákkal
      const color = { spring: '#a9cf7f', summer: '#e6c95f', autumn: '#b08a5b', winter: '#8f7c66' }[Seasons.season()];
      rect(ctx, d.u, d.v, d.w, d.h, tone(color, .8));
      const line = tone(color, .6, -.14);
      for (let v = d.v + 2; v < d.v + d.h - 1; v += 4) rect(ctx, d.u + 1, v, d.w - 2, 1, line);
    } else if (d.kind === 'panel') {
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
    else if (d.kind === 'runway') {
      rect(ctx, d.u, d.v, d.w, d.h, '#4b5563');
      const mid = d.v + d.h / 2;
      for (let u = d.u + 30; u < d.u + d.w - 34; u += 14) rect(ctx, u, mid - .6, 8, 1.2, '#f8fafc');
      for (const u of [d.u + 4, d.u + d.w - 16]) for (let v = d.v + 2.5; v < d.v + d.h - 2; v += 3.4) rect(ctx, u, v, 12, 1.7, '#f8fafc');
      for (const v of [d.v + .8, d.v + d.h - 1.6]) rect(ctx, d.u + 2, v, d.w - 4, .8, '#e5e7eb');
      if (darkNow > .3) for (let u = d.u + 6; u < d.u + d.w; u += 16) for (const v of [d.v - .5, d.v + d.h + .5]) circle(ctx, u, v, 1.1, '#fde68a');
    } else if (d.kind === 'taxiway') {
      rect(ctx, d.u, d.v - .4, d.w, .8, '#facc15');
      for (const u of d.stands) rect(ctx, u - .4, d.v, .8, d.to - d.v + 12, '#facc15');
    } else if (d.kind === 'box') { rect(ctx, d.u + 1.5, d.v + 2, d.w, d.h, 'rgba(20,24,48,.22)'); rect(ctx, d.u, d.v, d.w, d.h, d.color, 'rgba(0,0,0,.3)'); for (let u = 2.5; u < d.w; u += 2.5) rect(ctx, d.u + u, d.v + .8, .5, d.h - 1.6, 'rgba(255,255,255,.28)'); }
    else if (d.kind === 'crane') {
      rect(ctx, d.u - 9, d.v - 1, 22, 16, 'rgba(20,24,48,.16)');
      for (const u of [-10, 8]) rect(ctx, d.u + u, d.v - 5, 2.4, 18, '#f59e0b', 'rgba(0,0,0,.35)');
      rect(ctx, d.u - 2, d.v - 26, 4, 40, '#fbbf24', 'rgba(0,0,0,.4)');      // a gém a víz fölé nyúlik
      rect(ctx, d.u - 3.5, d.v - 14, 7, 5, '#b45309');
    }
    else if (d.kind === 'envelope') {
      const x = d.u - d.w / 2, y = d.v - d.h / 2;
      rect(ctx, x, y, d.w, d.h, '#fffbeb', 'rgba(120,53,15,.8)');
      ctx.strokeStyle = 'rgba(120,53,15,.8)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(d.u, d.v + d.h * .1); ctx.lineTo(x + d.w, y); ctx.stroke();
    } else if (d.kind === 'lockers') for (let k = 0; k < 5; k++) rect(ctx, d.u + k * d.w / 5 + .4, d.v, d.w / 5 - .8, 3, ['#f59e0b', '#fde68a'][k % 2]);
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
  function leisureTag(b) {
    const key = b.lot.y * City.W + b.lot.x, event = Leisure.event;
    if (event?.key === key) return `🎉 ${I18N.t(event.name)} · 👥 ${Leisure.guests(key)}`;
    return Leisure.closedAt(b) ? `🔒 ${I18N.t('leisureClosed')}` : `👥 ${Leisure.guests(key)}/${Leisure.KINDS[b.type].cap}`;
  }
  function structureLabel(ctx, b) {
    const x = (b.lot.x + b.lot.w / 2) * CELL, y = (b.lot.y + b.lot.h) * CELL - 7;
    if (b.lot.name) tag(ctx, x, y, b.lot.name);
    else if (Education.LEVELS[b.type]) { const q = Education.seats(b.lot.y * City.W + b.lot.x); tag(ctx, x, y, `🎓 ${q.used}/${q.total}`); }
    else if (People.CARE[b.type]) { const q = People.seats(b.lot.y * City.W + b.lot.x); tag(ctx, x, y, `${b.type === 'creche' ? '👶' : '👵'} ${q.used}/${q.total}`); }
    else if (Leisure.KINDS[b.type]) tag(ctx, x, y, leisureTag(b));
    else if (Goods.KINDS[b.type]) tag(ctx, x, y, Goods.label(b.lot.y * City.W + b.lot.x));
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
          if (!type || !City.allows(edgeKey(ox, oy, d), side > 0 ? idx(ox + dx, oy + dy) : idx(ox, oy))) continue;   // innen nem érkezhet jármű
          const len = Math.hypot(dx, dy), ux = dx * side / len, uy = dy * side / len, off = City.widthOf(edgeKey(ox, oy, d)) / 2 + 2;
          // a jelzőfej az érkezők jobb oldalán, a megállási vonalnál áll
          const px = cx + ux * 9 + uy * off, py = cy + uy * 9 - ux * off;
          const open = green === Sim.groupOf(node, Math.atan2(-uy, -ux));
          circle(ctx, px, py, 2.8, '#1f2937');
          circle(ctx, px, py, 1.8, open ? '#22c55e' : green < 0 ? '#facc15' : '#ef4444');
        }
    }
  }

  // Panaszbuborék az áram, víz vagy szemétszállítás nélkül maradt épületek fölött.
  const PROBLEM = { power: '⚡', water: '💧', trash: '🗑️', fire: '🔥', patient: '🚑', mild: '🤒', crime: '🚨', death: '⚰️', flood: '🌊', road: '🛣️' };
  function bubbles(ctx, z, x0, y0, x1, y1) {
    ctx.font = '9px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const loose = City.unlinked();
    for (const [key, b] of Sim.buildings) {
      const own = b.structure && loose.has(key) ? ['road', ...b.problems || []] : b.problems;
      const problems = b.alert ? [b.alert.type, ...own || []] : own;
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

  /* --- térhatású épületek ---
     A tető a magasság arányában feljebb tolódik, alatta látszik a déli homlokzat az ablakokkal. */
  const HEIGHTS = { res: [6, 11, 17], com: [7, 12, 18], ind: [8, 10, 13] };
  const TALL = { tennis: 4, gridiron: 8, soccer: 8, baseball: 6, athletics: 8, pool: 5, lido: 6, riverBeach: 4, funfair: 5, motocross: 6, ridingCamp: 6, camping: 5, concertPark: 9, opera: 15, restaurant: 7, boatPark: 5, fishingPier: 4, nightclub: 8,
    postOffice: 8, parcelHub: 10, parcelLocker: 3, stormCentre: 11, floodPump: 7, battery: 5, farm: 8, forestry: 6, mine: 9, foodPlant: 9, sawmill: 7, steelworks: 13, furnitureFactory: 9, machineFactory: 11, warehouse: 9, townHall: 13, creche: 6, dayClub: 6, elderHome: 11, socialCentre: 8, airportSmall: 7, airport: 12, port: 8, cargoPort: 9, ferry: 6, tramDepot: 8, metro: 6, kindergarten: 6, highSchool: 11, library: 9, garage: 14, underground: 4, office: 18, hotel: 14, church: 12, stadium: 9, museum: 9, hospitalSmall: 11, hospitalBig: 15, policeBig: 11, policeSmall: 8,
    fireBig: 11, university: 11, school: 9, nuclear: 12, coal: 12, gas: 10, trainStation: 9, bakery: 6, cafe: 6, fuel: 5, zoo: 5 };
  const WALLS = {
    res: [['#f6ead6', '#f3dcc3', '#ece8e1', '#f8e2cd', '#dfe9ea', '#f2e3a9'], ['#cf9775', '#dfbd95', '#b9c6cc', '#d9a99a'], ['#7ea9c9', '#8cb7b2', '#a2aecb']],
    com: [['#fdf0d3', '#f4e3e0', '#e4eef2'], ['#ead6b2', '#d6dde3'], ['#5c9fd6', '#4fa3a5', '#6f86c9']],
    ind: [['#cfcbd9', '#c9d0d3'], ['#c2c9d6', '#d2c6bb'], ['#7fc4b4', '#8fb6d9']],
  };
  const ROOFS = {
    res: [['#c8694a', '#b9553d', '#a9604b', '#8f5f4d', '#6e7f8d', '#a87452'], ['#b9b0a2', '#a89e94', '#9aa3a8'], ['#dfe6ec', '#d3dce0']],
    com: [['#eab755', '#df8d5b', '#78b5a6', '#d77a7a'], ['#cdb07f', '#aeb8c2'], ['#d3e6f4', '#d5ecec']],
    ind: [['#aaa4bd', '#9db0b8', '#b9a998'], ['#98a4b8', '#b0a295'], ['#e0f1ec', '#dfeaf5']],
  };
  const keyOf = b => b.lot.y * City.W + b.lot.x;

  // Az épületrészek világkoordinátás téglalapjai (délről takarnak északi irányba).
  // Átlós út által levágott sarok: a látható tömb (a megemelt tetővel együtt) az út szélén belül marad.
  function trim(o, cuts) {
    for (const c of cuts) {
      const a = c.sx < 0 ? o.x - c.x : c.x - o.x - o.w, b = c.sy < 0 ? o.y - o.H - c.y : c.y - o.y - o.h;
      let need = c.leg - a - b;
      if (need <= 0) continue;
      const tw = Math.min(need * .5, Math.max(0, o.w - 7)), th = Math.min(need - tw, Math.max(0, o.h - 7));
      const rest = Math.min(need - tw - th, Math.max(0, o.w - tw - 6));
      o.w -= tw + rest;
      o.h -= th;
      if (c.sx < 0) o.x += tw + rest;
      if (c.sy < 0) { o.y += th; o.H -= Math.min(Math.max(0, o.H - 4), need - tw - th - rest); }
    }
    return o;
  }
  // A telek körvonala a levágott sarkok nélkül.
  function lotOutline(ctx, b, inset = 0) {
    const { x, y, w, h } = b.lot, l = x * CELL + inset, t = y * CELL + inset, r = (x + w) * CELL - inset, u = (y + h) * CELL - inset;
    ctx.beginPath();
    for (const [px, py, sx, sy] of [[l, t, -1, -1], [r, t, 1, -1], [r, u, 1, 1], [l, u, -1, 1]]) {
      const c = b.cuts?.find(q => q.sx === sx && q.sy === sy), leg = c ? Math.max(0, c.leg - 2 * inset) : 0;
      if (sx * sy > 0) { ctx.lineTo(px, py - sy * leg); ctx.lineTo(px - sx * leg, py); } else { ctx.lineTo(px - sx * leg, py); ctx.lineTo(px, py - sy * leg); }
    }
    ctx.closePath();
  }
  const cutOff = (b, x, y, room) => !!b.cuts && b.cuts.some(c => (x - c.x) * -c.sx + (y - c.y) * -c.sy < c.leg + room);

  function solids(b) {
    const level = b.structure ? 1 : Develop.levelOf(keyOf(b));
    const dense = b.structure ? 2 : City.densityOf(keyOf(b)), tall = [0, .85, 1, 1.55][dense];
    if (b.solids && b.solids.level === level && b.solids.dense === dense) return b.solids;
    const base = b.structure ? TALL[b.type] ?? 8 : HEIGHTS[b.type][level - 1] * tall, key = keyOf(b);
    const list = b.plan.parts.map((q, n) => {
      const [ax, ay] = Lots.toWorld(b.lot, q.u, q.v), [bx, by] = Lots.toWorld(b.lot, q.u + q.w, q.v + q.h);
      let x = Math.min(ax, bx), y = Math.min(ay, by), w = Math.abs(ax - bx), h = Math.abs(ay - by);
      const small = q.k === 'annex' || w < 6 || h < 6;
      let H = Math.min(b.type === 'cargoTerminal' && small ? 5 : small ? base * .6 : base, dense === 3 ? 24 : 18);
      if (b.cuts) ({ x, y, w, h, H } = trim({ x, y, w, h, H }, b.cuts));
      const cells = [];
      if (w > 5) {
        const rows = Math.max(1, Math.floor((H - 1) / 4.6)), cols = Math.max(1, Math.floor((w - 1.5) / 4.6)), gap = w / cols;
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++)
          cells.push({ x: x + gap * (c + .5) - 1.1, y: y + h - H + 1.5 + r * (H - 1) / rows, n: r * 7 + c * 3 + n });
      }
      return { q, n, x, y, w, h, H, small, cells };
    }).sort((a, c) => a.y + a.h - c.y - c.h);
    const pickOf = (table, salt) => { const l = table[b.type][level - 1]; return l[Math.floor(hash(key, salt) * l.length)]; };
    list.level = level;
    list.dense = dense;
    list.wall = b.structure ? null : pickOf(WALLS, 201);
    list.roof = b.structure ? null : pickOf(ROOFS, 202);
    return (b.solids = list);
  }

  function castShadow(ctx, list, grow = 1) {
    ctx.fillStyle = darkNow > .5 ? 'rgba(4,8,20,.34)' : 'rgba(52,58,82,.24)';
    ctx.beginPath();
    for (const o of list) {
      const d = o.H * .62 * grow, e = o.H * .3 * grow, { x, y, w, h } = o;
      ctx.moveTo(x, y + h); ctx.lineTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w + d, y + e);
      ctx.lineTo(x + w + d, y + h + e); ctx.lineTo(x + d, y + h + e); ctx.closePath();
    }
    ctx.fill();
  }

  function solid(ctx, b, list, o, detail, grow = 1) {
    const { x, y, w, h, small } = o, H = o.H * grow, level = list.level;
    let wall, roof, edge;
    if (b.structure) {
      const [a, c] = partColors(b.type, o.q.k);
      roof = a; wall = c; edge = 'rgba(255,255,255,.4)';
    } else {
      wall = tone(list.wall, .25, small ? -.05 : 0);
      roof = tone(list.roof, .85);
      edge = 'rgba(255,255,255,.4)';
    }
    ctx.fillStyle = wall;
    ctx.fillRect(x, y + h - H, w, H);
    ctx.fillStyle = 'rgba(20,24,48,.13)';
    ctx.fillRect(x, y + h - H, w, H);
    if (detail && grow === 1) {
      ctx.fillStyle = darkNow > .5 ? '#1b2436' : level === 3 ? '#d9f0ff' : '#7fa4bd';
      for (const c of o.cells) ctx.fillRect(c.x, c.y, 2.2, 2.6);
    }
    const ry = y - H;
    ctx.fillStyle = roof;
    ctx.fillRect(x, ry, w, h);
    if (!detail) return;
    if (b.type === 'res' && level === 1 && !small) {
      // nyeregtető: világos és árnyékos sík, gerinc és cserépsorok
      const wide = w >= h;
      ctx.fillStyle = 'rgba(255,255,255,.17)';
      if (wide) ctx.fillRect(x, ry, w, h / 2); else ctx.fillRect(x, ry, w / 2, h);
      ctx.fillStyle = 'rgba(30,10,20,.14)';
      if (wide) ctx.fillRect(x, ry + h / 2, w, h / 2); else ctx.fillRect(x + w / 2, ry, w / 2, h);
      ctx.strokeStyle = 'rgba(40,20,20,.13)'; ctx.lineWidth = .35;
      ctx.beginPath();
      if (wide) for (let t = 2; t < h; t += 2) { ctx.moveTo(x, ry + t); ctx.lineTo(x + w, ry + t); }
      else for (let t = 2; t < w; t += 2) { ctx.moveTo(x + t, ry); ctx.lineTo(x + t, ry + h); }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = .7;
      ctx.beginPath();
      if (wide) { ctx.moveTo(x, ry + h / 2); ctx.lineTo(x + w, ry + h / 2); } else { ctx.moveTo(x + w / 2, ry); ctx.lineTo(x + w / 2, ry + h); }
      ctx.stroke();
      return;
    }
    if (b.type === 'ind' && level < 3 && !small) {
      // fűrészfogas csarnoktető felülvilágítókkal
      for (let t = 0; t + 5 <= w; t += 6) {
        ctx.fillStyle = 'rgba(255,255,255,.2)'; ctx.fillRect(x + t, ry, 2.6, h);
        ctx.fillStyle = 'rgba(20,24,48,.12)'; ctx.fillRect(x + t + 4.2, ry, 1.6, h);
      }
    } else if (w > 9 && h > 9) {
      // lapostető: attika, gépészet, a toronyházakon napelem vagy tetőkert
      ctx.strokeStyle = 'rgba(20,24,48,.16)'; ctx.lineWidth = 1.1;
      ctx.strokeRect(x + 1.4, ry + 1.4, w - 2.8, h - 2.8);
      const r = hash(keyOf(b) + o.n, 203);
      ctx.fillStyle = 'rgba(20,24,48,.2)'; ctx.fillRect(x + w * .2 + .8, ry + h * .25 + .9, 4, 3.2);
      ctx.fillStyle = tone('#eceff2', .6); ctx.fillRect(x + w * .2, ry + h * .25, 4, 3.2);
      if (level === 3 && r < .5) { ctx.fillStyle = tone('#5cae62', .8); ctx.fillRect(x + w * .5, ry + h * .3, w * .32, h * .42); }
      else if (level >= 2 && r < .85) for (let n = 0; n < 3; n++) { ctx.fillStyle = tone('#27518c', .7); ctx.fillRect(x + w * .48, ry + h * .24 + n * h * .19, w * .34, h * .13); }
    }
    ctx.strokeStyle = edge; ctx.lineWidth = .7;
    ctx.beginPath(); ctx.moveTo(x, ry + h); ctx.lineTo(x, ry); ctx.lineTo(x + w, ry); ctx.stroke();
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
  /* --- kerületek --- */
  const tint = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;
  function districts(ctx, x0, y0, x1, y1, z) {
    const W = City.W, H = City.H, wards = state.wards;
    for (const d of Council.districts) {
      const color = Council.COLORS[d.color], edge = new Path2D();
      ctx.fillStyle = tint(color, .3);
      for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++)
        for (let x = Math.max(0, x0), from = -1; x <= Math.min(W, x1 + 1); x++) {
          const i = y * W + x, mine = x < W && x <= x1 && wards[i] === d.id;
          if (mine && from < 0) from = x;
          if (!mine && from >= 0) { ctx.fillRect(from * CELL, y * CELL, (x - from) * CELL, CELL); from = -1; }
          if (!mine) continue;
          const px = x * CELL, py = y * CELL;
          if (!y || wards[i - W] !== d.id) { edge.moveTo(px, py); edge.lineTo(px + CELL, py); }
          if (y === H - 1 || wards[i + W] !== d.id) { edge.moveTo(px, py + CELL); edge.lineTo(px + CELL, py + CELL); }
          if (!x || wards[i - 1] !== d.id) { edge.moveTo(px, py); edge.lineTo(px, py + CELL); }
          if (x === W - 1 || wards[i + 1] !== d.id) { edge.moveTo(px + CELL, py); edge.lineTo(px + CELL, py + CELL); }
        }
      ctx.strokeStyle = color; ctx.lineWidth = Math.max(2, 2.5 / z); ctx.lineCap = 'square';
      ctx.stroke(edge);
    }
  }
  // A kerület neve a súlypontjához legközelebbi saját mezőn; csak átrajzoláskor számolja újra.
  let spots = new Map(), spotsAt = '';
  function districtNames(ctx, z, strong) {
    if (!Council.districts.length || (!strong && (z > 1.1 || !Council.active))) return;
    const key = `${state.version} ${Council.rev}`;
    if (key !== spotsAt) {
      spotsAt = key;
      spots = new Map();
      const sums = new Map(Council.districts.map(d => [d.id, [0, 0, 0]])), W = City.W;
      state.wards.forEach((id, i) => { const s = sums.get(id); if (s) { s[0] += i % W; s[1] += i / W | 0; s[2]++; } });
      for (const s of sums.values()) if (s[2]) { s[0] /= s[2]; s[1] /= s[2]; }
      state.wards.forEach((id, i) => {
        const s = sums.get(id);
        if (!s) return;
        const x = i % W, y = i / W | 0, far = (x - s[0]) ** 2 + (y - s[1]) ** 2, best = spots.get(id);
        if (!best || far < best.far) spots.set(id, { x: (x + .5) * CELL, y: (y + .5) * CELL, far });
      });
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.font = `700 ${14 / z}px Inter, Roboto, Arial, sans-serif`;
    for (const d of Council.districts) {
      const s = spots.get(d.id);
      if (!s) continue;
      const text = (d.name || I18N.t('districtN', { n: d.id })).toUpperCase();
      ctx.strokeStyle = C.halo; ctx.lineWidth = 4 / z;
      ctx.strokeText(text, s.x, s.y);
      ctx.fillStyle = C.label;
      ctx.fillText(text, s.x, s.y);
    }
  }

  const PACE = ['#16a34a', '#f59e0b', '#dc2626', '#7f1d1d'];   // szabad, lassú, torlódás, dugó
  function overlay(ctx, layer, x0, y0, x1, y1, z) {
    if (layer === 'district' || wards) { districts(ctx, x0, y0, x1, y1, z); return; }
    if (aid) layer = aid;
    if (resources) layer = 'resources';                // termelő épület lerakásakor magától látszik
    if (!layer || layer === 'metro') return;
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
    else if (layer === 'post') { cells(i => g.post[i] ? 'rgba(245,158,11,.16)' : null); lots((k, b) => !g.post[Develop.centre(b.lot)] ? 'rgba(148,163,184,.6)' : Post.late(b) ? 'rgba(220,38,38,.75)' : b.mail >= 1 ? 'rgba(245,158,11,.75)' : 'rgba(34,197,94,.55)'); }
    else if (layer === 'leisure') cells(i => { const n = g.sport[i] + g.fun[i] + g.culture[i]; return n ? ['', 'rgba(250,204,21,.32)', 'rgba(132,204,22,.38)', 'rgba(22,163,74,.45)'][n] : null; });
    else if (layer === 'density') cells(i => state.zones.has(i) ? ['', 'rgba(132,204,22,.5)', 'rgba(148,163,184,.55)', 'rgba(124,58,237,.6)'][City.densityOf(i)] : null);
    else if (layer === 'resources') {
      const m = Goods.fields();
      cells(i => {
        const [v, rgb] = [[m.soil[i], '202,138,4'], [m.forest[i], '21,128,61'], [m.ore[i], '71,85,105']].reduce((a, c) => c[0] > a[0] ? c : a);
        return v > 8 ? `rgba(${rgb},${(.12 + v / 100 * .5).toFixed(2)})` : null;
      });
    }
    else if (layer === 'height') cells(i => state.terrain[i] === TERRAIN.WATER ? null : ['rgba(134,197,94,.35)', 'rgba(190,205,90,.5)', 'rgba(234,200,80,.55)', 'rgba(240,170,70,.6)', 'rgba(230,135,60,.65)', 'rgba(205,100,55,.65)', 'rgba(170,75,55,.7)', 'rgba(130,60,60,.7)', 'rgba(95,55,75,.75)'][state.height[i]]);
    else if (layer === 'flood') cells(i => [null, 'rgba(147,197,253,.55)', 'rgba(59,130,246,.55)', 'rgba(30,64,175,.6)'][Disasters.risk(i)]);
    else if (layer === 'value') cells(i => scale(Develop.value(i, 'res') / 80));
    else if (layer === 'pollution') cells(i => g.pollution[i] > .5 ? `rgba(120,72,20,${Math.min(.75, g.pollution[i] / 30)})` : null);
    else if (layer === 'education') lots((k, b) => b.type === 'res' && b.occupied ? scale(Education.of(k) / 90) : null);
    // kék: fiatal, narancs: idős háztartás
    else if (layer === 'age') lots((k, b) => {
      const ages = b.type === 'res' && b.occupied && state.people.get(k)?.ages;
      if (!ages?.length) return null;
      const v = Math.max(-1, Math.min(1, (ages.reduce((s, a) => s + a, 0) / ages.length - 38) / 26));
      return v < 0 ? `hsla(217,${Math.round(-v * 85)}%,52%,.72)` : `hsla(24,${Math.round(v * 90)}%,50%,.72)`;
    });
    else if (layer === 'traffic') {
      // menetirányonként külön vonal; a lassabb szakasz vastagabb is, nem csak más színű
      const both = z > .5, paths = PACE.map(() => new Path2D()), quiet = new Path2D(), W = City.W;
      for (const key of state.roads.keys()) {
        const i = key >> 2, x = i % W, y = i / W | 0;
        if (x < x0 - 1 || x > x1 || y < y0 - 1 || y > y1) continue;
        const a = Sim.pace(key, 0), b = Sim.pace(key, 1), used = a || b || Develop.traffic.get(key) > .05;
        if (!used) { Curves.trace(quiet, key); continue; }
        if (!both) { Curves.trace(paths[Math.max(a, b)], key); continue; }
        const [dx, dy] = DIRS[key & 3], j = i + dx + dy * W, off = City.widthOf(key) / 4, way = state.oneway.get(key);
        if (way !== undefined) { Curves.trace(paths[way ? b : a], key); continue; }
        for (const [from, p] of [[i, a], [j, b]]) Curves.lane(key, from, off, 0, 0).forEach(([px, py], n) => n ? paths[p].lineTo(px, py) : paths[p].moveTo(px, py));
      }
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(2.5, 1.5 / z); ctx.strokeStyle = 'rgba(100,116,139,.55)'; ctx.stroke(quiet);
      PACE.forEach((color, p) => { ctx.lineWidth = Math.max(3.4 + p * .9, (2.4 + p * .7) / z); ctx.strokeStyle = color; ctx.stroke(paths[p]); });
    } else if (g[layer]) cells(i => g[layer][i] ? 'rgba(34,197,94,.34)' : null);
  }

  // Fűtési füst a kéményekből és decemberi fényfüzér.
  const roofOf = b => solids(b).find(o => o.n === 0)?.H || 0;
  function seasonal(ctx, b) {
    const key = b.lot.y * City.W + b.lot.x, q = b.plan.parts[0];
    if (!q) return;
    if (Seasons.chimney(key) && Seasons.temperature() < 10 && b.occupied) {
      const [x, y0] = Lots.toWorld(b.lot, q.u + q.w * .75, q.v + q.h * .3), y = y0 - roofOf(b);
      circle(ctx, x, y, 1.8, '#5d4037');
      smoke(ctx, x, y, 1.6);
    }
    if (Seasons.month() === 11 && b.occupied && hash(key, 124) < .6) {
      const colors = ['#ef4444', '#22c55e', '#facc15', '#38bdf8'], blink = Math.floor(performance.now() / 500);
      for (let u = q.u + 1.5, n = 0; u < q.u + q.w; u += 3.4, n++) {
        const [x, y0] = Lots.toWorld(b.lot, u, q.v + q.h), y = y0 - roofOf(b);
        circle(ctx, x, y, .9, colors[(n + blink) % 4]);
      }
    }
  }

  // Élő díszek: ezek minden képkockában mozognak, ezért nem kerülnek az alaprétegbe.
  const look = { get C() { return C; }, tone };
  const alive = d => d.kind === 'act' || d.kind === 'turbine' || d.kind === 'cooling' || (d.kind === 'chimney' && d.smoke);

  // Egy dísz kirajzolása; ami tetőn van, a tetővel együtt feljebb kerül.
  function decoration(ctx, b, d) {
    const { lot } = b, a = Lots.ANGLE[lot.dir];
    if (b.cuts) {
      const w = d.w || 0, h = d.h || 0, m = d.r || 1;
      if ([[0, 0], [w, 0], [0, h], [w, h]].some(([p, q]) => cutOff(b, ...Lots.toWorld(lot, d.u + p, d.v + q), m + 1))) return;
    }
    const roof = d.kind === 'awning' || (d.kind === 'act' && !d.up) ? null : solids(b).find(({ q }) => d.u >= q.u && d.u <= q.u + q.w && d.v >= q.v && d.v <= q.v + q.h);
    ctx.save();
    if (roof) ctx.translate(-roof.H * Math.sin(a), -roof.H * Math.cos(a));
    if (d.kind === 'tree') tree(ctx, d.u, d.v, d.r, d.u * 7 + d.v + lot.x * 31 + lot.y);
    else if (d.kind === 'act') Venues.perform(ctx, d, b, a, darkNow);
    else if (d.kind === 'awning') rect(ctx, d.u, d.v - .5, d.w, 2.4, d.color);
    else if (d.kind === 'roof') rect(ctx, d.u, d.v, d.w, 2.5, C.indRoof);
    else if (d.kind === 'silo') { circle(ctx, d.u + 2.5, d.v + 2, d.r, 'rgba(20,24,48,.2)'); circle(ctx, d.u, d.v, d.r, C.indB); circle(ctx, d.u - d.r * .25, d.v - d.r * .25, d.r * .5, 'rgba(255,255,255,.35)'); ctx.strokeStyle = C.chimney; ctx.lineWidth = .8; ctx.beginPath(); ctx.arc(d.u, d.v, d.r, 0, 7); ctx.stroke(); }
    else if (d.kind === 'chimney') {
      circle(ctx, d.u + 2, d.v + 2, d.r, 'rgba(20,24,48,.25)');
      circle(ctx, d.u, d.v, d.r, C.chimney);
      circle(ctx, d.u, d.v, d.r * .55, '#3b3a48');
      if (d.smoke) smoke(ctx, d.u, d.v, d.r);
    } else if (d.kind === 'graves') graves(ctx, lot, d);
    else if (d.kind !== 'stall') utilityDeco(ctx, d);
    ctx.restore();
  }

  function building(ctx, b, detail) {
    const { plan, lot } = b, list = solids(b);
    if (b.cuts) { ctx.save(); lotOutline(ctx, b); ctx.clip(); }
    inLot(ctx, lot, () => {
      // a medencét csak nyáron töltik fel
      for (const g of plan.ground) rect(ctx, g.u, g.v, g.w, g.h, g.k === 'pool' && Seasons.season() !== 'summer' ? C.walk : C[g.k]);
      if (b.structure) for (const d of plan.deco) if (d.kind === 'venue') Venues.draw(ctx, d, look, detail);
      if (detail) for (const d of plan.deco) if (d.kind === 'stall') rect(ctx, d.u, d.v, .7, d.h, C.stall);
      if (!detail) for (const d of plan.deco) if (d.kind === 'runway' || d.kind === 'field') utilityDeco(ctx, d);
    });
    castShadow(ctx, list);
    if (b.cuts) ctx.restore();
    for (const o of list) solid(ctx, b, list, o, detail);
    if (!detail) return;
    inLot(ctx, lot, () => {
      if (plan.door && !b.cuts) rect(ctx, plan.door.u - 1.8, plan.door.v - 1.6, 3.6, 1.8, C.door);
      for (const d of plan.deco) if (d.kind !== 'venue' && !alive(d)) decoration(ctx, b, d);
    });
    if (b.structure) pin(ctx, (lot.x + lot.w / 2) * CELL, lot.y * CELL + 8, ...STRUCTURE_PINS[b.type]);
    if (plan.pin) {
      const [x, y] = Lots.toWorld(lot, plan.pin.u, plan.pin.v);
      pin(ctx, x, y - (list[0]?.H || 0), ...PINS[plan.pin.kind]);
    }
  }

  // Az épület mozgó részei: parkoló autók, füst, turbina, felirat, átépítés, égő ablakok.
  function living(ctx, b, detail, dark) {
    const { plan, type, lot } = b;
    if (detail) {
      for (const s of b.slots) if (s.car && s.car !== 'reserved' && !s.hidden) vehicle(ctx, s.x, s.y, s.angle, s.car.body, s.car.color);
      if (b.truck && b.truck !== 'reserved') vehicle(ctx, b.dock.x, b.dock.y, b.dock.angle, b.truck.body, b.truck.color);
      if (plan.deco.some(alive)) inLot(ctx, lot, () => { for (const d of plan.deco) if (alive(d)) decoration(ctx, b, d); });
      if (type === 'res') seasonal(ctx, b);
    }
    if (b.upgrade) scaffold(ctx, b);
    if (dark > .15) windows(ctx, b, dark, detail);
    if (!detail) return;
    if (b.allNight && !b.structure) tag(ctx, (lot.x + lot.w / 2) * CELL, (lot.y + lot.h) * CELL - 7, I18N.t('nonstop'));
    if (b.structure) structureLabel(ctx, b);
  }

  // Építkezés: alapozás → a falak emelkednek állványzattal és daruval → kész ház.
  function construction(ctx, b, p) {
    const { plan, lot } = b, list = solids(b);
    const rise = Math.max(0, Math.min(1, (p - .2) / .7));
    if (b.cuts) { ctx.save(); lotOutline(ctx, b, 1); ctx.clip(); }
    inLot(ctx, lot, () => {
      rect(ctx, -plan.L / 2 + 1, -plan.D / 2 + 1, plan.L - 2, plan.D - 2, 'rgba(176,137,104,.55)');
      ctx.setLineDash([2, 2]);
      ctx.strokeStyle = '#8d6e63'; ctx.lineWidth = 1;
      for (const q of plan.parts) ctx.strokeRect(q.u, q.v, q.w, q.h);
      ctx.setLineDash([]);
    });
    if (b.cuts) ctx.restore();
    if (rise > 0) {
      castShadow(ctx, list, rise);
      for (const o of list) {
        solid(ctx, b, list, o, false, rise);
        const top = o.y + o.h - o.H * rise;
        ctx.strokeStyle = '#f29900'; ctx.lineWidth = .6;
        ctx.beginPath();
        for (let t = 0; t <= o.w; t += 4) { ctx.moveTo(o.x + t, top - 1.5); ctx.lineTo(o.x + t, o.y + o.h); }
        ctx.moveTo(o.x, top); ctx.lineTo(o.x + o.w, top);
        ctx.stroke();
        ctx.strokeRect(o.x, o.y - o.H * rise, o.w, o.h);
      }
    }
    // toronydaru forgó gémmel
    const mx = lot.x * CELL + 5, my = (lot.y + lot.h) * CELL - 5, top = my - 26, a = Math.sin(Sim.now * .7 + lot.x + lot.y) * .9 - .5;
    const ex = mx + Math.cos(a) * 24, ey = top + Math.sin(a) * 10;
    ctx.strokeStyle = 'rgba(30,30,50,.2)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx + 14, my + 6); ctx.stroke();
    ctx.strokeStyle = '#f9ab00'; ctx.lineWidth = 1.7;
    ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx, top); ctx.moveTo(mx - Math.cos(a) * 7, top - Math.sin(a) * 3); ctx.lineTo(ex, ey); ctx.stroke();
    const hx = mx + (ex - mx) * .75, hy = top + (ey - top) * .75;
    ctx.strokeStyle = '#5f6368'; ctx.lineWidth = .5;
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx, hy + 9); ctx.stroke();
    rect(ctx, hx - 1.6, hy + 9, 3.2, 2.6, '#6d4c41');
  }

  // Égő ablakok a homlokzaton: lakásoknál a lakók szerint, máshol nyitvatartás szerint.
  function windows(ctx, b, dark, detail) {
    const list = solids(b);
    for (const o of list) for (const c of o.cells) {
      let on;
      if (b.windows) on = b.windows.length ? b.windows[c.n % b.windows.length].glow : 0;
      else on = b.power === false ? 0 : (b.allNight || b.type in Emergency.BASES ? .9 : hash(keyOf(b) + c.n, 210) < .12 ? .7 : 0) * dark;
      if (on <= .02) continue;
      ctx.globalAlpha = on;
      ctx.fillStyle = c.n % 5 === 1 ? '#fff3d6' : '#ffd76a';
      ctx.fillRect(c.x, c.y, 2.2, 2.6);
      if (detail) { ctx.globalAlpha = on * .3; glow(ctx, c.x + 1.1, c.y + 2, 6, '255,200,90'); }
    }
    ctx.globalAlpha = 1;
  }

  // pick: melyik mozgók kerüljenek sorra (felüljárónál előbb az alsó, majd a felső szint)
  function movers(ctx, dark, followed, z, x0, y0, x1, y1, pick) {
    for (const m of Sim.movers) {
      if (pick && !pick(m)) continue;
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
          if (m.body === 'bike') rect(ctx, -3.6, -1.3, 2.4, 2.6, '#d97706', 'rgba(0,0,0,.4)');   // futárdoboz
        } else {
          circle(ctx, step, -1, .8, '#37474f');
          circle(ctx, -step, 1, .8, '#37474f');
          circle(ctx, 0, 0, 1.6, m.color);
          circle(ctx, .3, 0, .9, '#e0ac82');
        }
        ctx.restore();
      } else if (m.kind !== 'tram') {
        if (dark > .35) {
          const half = (SIZES[m.body] || SIZES.sedan)[0] / 2, ux = Math.cos(m.angle), uy = Math.sin(m.angle);
          ctx.globalAlpha = dark * .6;
          beam(ctx, m.x, m.y, m.angle, half - 1);
          glow(ctx, m.x - ux * half, m.y - uy * half, 3.6, '255,50,30');
          ctx.globalAlpha = 1;
        }
        vehicle(ctx, m.x, m.y, m.angle, m.body, m.color);
        siren(ctx, m.x, m.y, m.angle, m.siren || m.beacon);
      }
      if (m === followed) {
        ctx.strokeStyle = '#1a73e8'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(m.x, m.y, m.kind === 'tram' ? 20 : 12 + Math.sin(performance.now() / 200), 0, Math.PI * 2); ctx.stroke();
      }
    }
  }
  // helyszínen álló szolgálati járművek
  function parkedUnits(ctx) {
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
      if (state.stops.has(ref)) return Curves.at(ref);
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
      const [x, y] = Curves.at(i);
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
    ctx.fillStyle = 'rgba(30,45,40,.2)';
    ctx.beginPath(); ctx.ellipse(x + r * .55, y + r * .45, r * 1.05, r * .8, .5, 0, 7); ctx.fill();
    const season = Seasons.season();
    if (season === 'winter') {                        // kopasz ágak, rajtuk hó
      ctx.strokeStyle = '#7b6a5c'; ctx.lineWidth = .7;
      ctx.beginPath();
      for (let n = 0; n < 7; n++) { const a = n * .9 + seed; ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
      ctx.stroke();
      if (state.snow > .2) circle(ctx, x - r * .2, y - r * .25, r * .5, 'rgba(255,255,255,.85)');
      return;
    }
    const autumn = ['#d98a3d', '#c25b2e', '#d8b13c', '#9b6b3a'];
    const color = season === 'autumn' ? tone(autumn[Math.floor(hash(seed, 120) * 4)]) : C.tree;
    circle(ctx, x, y, r, color);
    circle(ctx, x, y, r, 'rgba(15,40,30,.2)');
    circle(ctx, x - r * .14, y - r * .16, r * .8, color);
    circle(ctx, x - r * .28, y - r * .32, r * .45, 'rgba(255,255,255,.22)');
    if (season === 'spring')
      for (let n = 0; n < 4; n++) circle(ctx, x + (hash(seed + n, 121) - .5) * r * 1.6, y + (hash(seed + n, 122) - .5) * r * 1.6, .9, hash(seed, 123) < .6 ? '#ffc1e3' : '#ffffff');
  }

  // Beépített vagy úttal, sínnel fedett mezők: ide nem kerül vadon nőtt fa.
  let usedCache = null, usedVersion = -1;
  function used() {
    if (usedVersion === state.version) return usedCache;
    usedVersion = state.version;
    usedCache = new Set(state.zones.keys());
    for (const set of [state.roads.keys(), state.paths, state.rails])
      for (const key of set) { const i = key >> 2, [dx, dy] = DIRS[key & 3]; usedCache.add(i); usedCache.add(i + dx + dy * City.W); }
    for (const l of state.structures.values()) for (const c of Lots.cellsOf(l, City.W)) usedCache.add(c);
    for (const c of City.rampCells()) usedCache.add(c);
    return usedCache;
  }

  // Fák a parkokban, elszórt fák és fűcsomók a mezőn, mezőnként determinisztikusan.
  function scenery(ctx, x0, y0, x1, y1, z) {
    const taken = used();
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = idx(x, y), kind = state.terrain[i];
        if (kind === TERRAIN.WATER || taken.has(i)) continue;
        const h = hash(i, 70), park = kind === TERRAIN.PARK;
        if (h < (park ? .42 : .035)) tree(ctx, (x + hash(i, 71)) * CELL, (y + hash(i, 72)) * CELL, 3 + hash(i, 73) * 3.4, i);
        else if (z > 1 && h > .8) {
          const cx = (x + hash(i, 76)) * CELL, cy = (y + hash(i, 77)) * CELL;
          ctx.strokeStyle = darkNow > .5 ? 'rgba(130,160,150,.16)' : 'rgba(80,120,60,.22)'; ctx.lineWidth = .7;
          ctx.beginPath(); ctx.moveTo(cx - 1.5, cy); ctx.lineTo(cx - 2, cy - 2.4); ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - 3); ctx.moveTo(cx + 1.5, cy); ctx.lineTo(cx + 2.2, cy - 2.2); ctx.stroke();
        }
      }
  }
  // Csillogó hullámok a vízen.
  function ripples(ctx, x0, y0, x1, y1) {
    ctx.strokeStyle = `rgba(255,255,255,${darkNow > .5 ? .16 : .42})`; ctx.lineWidth = .9; ctx.lineCap = 'round';
    ctx.beginPath();
    const covered = City.structureMask();
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = idx(x, y);
        if (state.terrain[i] !== TERRAIN.WATER || covered[i] || hash(i, 74) > .2) continue;
        const cx = (x + hash(i, 75) * .5) * CELL + Math.sin(Sim.now * .8 + i) * 3, cy = (y + .5) * CELL;
        ctx.moveTo(cx, cy); ctx.quadraticCurveTo(cx + 2.5, cy - 1.8, cx + 5, cy); ctx.quadraticCurveTo(cx + 7.5, cy + 1.8, cx + 10, cy);
      }
    ctx.stroke();
  }

  // Zebrák a kereszteződések ágain és utcai lámpák.
  let nodesCache = null, nodesVersion = -1;
  function streetNodes() {
    if (nodesVersion === state.version) return nodesCache;
    nodesVersion = state.version;
    const arms = new Map(), lamps = [], W = City.W;
    for (const [key, type] of state.roads) {
      const i = key >> 2, d = key & 3, [dx, dy] = DIRS[d], len = Math.hypot(dx, dy);
      for (const [node, sx, sy] of [[i, dx, dy], [i + dx + dy * W, -dx, -dy]]) {
        if (!arms.has(node)) arms.set(node, []);
        arms.get(node).push([sx / len, sy / len, type, key]);
      }
      const x = i % W, y = i / W | 0;
      if (type === 'walk' || (x + y * (d === 2 ? 1 : 0)) % 3) continue;
      const side = (x + y) % 2 ? 1 : -1, off = City.widthOf(key) / 2 + 2.5, p = Curves.point(key, .5);
      lamps.push([p.x - p.uy * off * side, p.y + p.ux * off * side]);
    }
    return (nodesCache = { arms, junctions: [...arms].filter(([n, a]) => a.length > 2 && !state.overpasses.has(n) && !Curves.bent(n) && !a.some(q => q[2] === 'highway')), lamps });
  }
  function zebras(ctx, x0, y0, x1, y1) {
    ctx.beginPath();
    for (const [node, arms] of streetNodes().junctions) {
      const x = node % City.W, y = node / City.W | 0;
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      const wide = state.roundabouts.has(node) ? 28 : Math.max(...arms.map(a => City.widthOf(a[3])));
      for (const [ux, uy, , key] of arms) {
        if (ux && uy) continue;
        const w = City.widthOf(key), at = wide / 2 + 3.4, cx = (x + .5) * CELL + ux * at, cy = (y + .5) * CELL + uy * at;
        for (let t = -w / 2 + 1.1; t <= w / 2 - .9; t += 2) { ctx.moveTo(cx - uy * t - ux * 1.5, cy + ux * t - uy * 1.5); ctx.lineTo(cx - uy * t + ux * 1.5, cy + ux * t + uy * 1.5); }
      }
    }
    ctx.lineCap = 'butt'; ctx.lineWidth = 1; ctx.strokeStyle = darkNow > .5 ? 'rgba(215,225,240,.4)' : 'rgba(120,128,140,.55)';
    ctx.stroke();
  }
  function lamps(ctx, x0, y0, x1, y1, z) {
    ctx.save();
    if (darkNow > .25) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = .42 * darkNow;
      for (const [x, y] of streetNodes().lamps) if (x > x0 * CELL && x < (x1 + 1) * CELL && y > y0 * CELL && y < (y1 + 1) * CELL) glow(ctx, x, y, 27, '255,176,84');
    }
    ctx.restore();
    if (z > 1) for (const [x, y] of streetNodes().lamps) if (x > x0 * CELL && x < (x1 + 1) * CELL && y > y0 * CELL && y < (y1 + 1) * CELL) circle(ctx, x, y, 1.1, darkNow > .25 ? '#ffe7b0' : '#7b8490');
  }

  // Terepmaszk egy mezőnyi kerettel (a térkép széle ismétlődik); inner: csak a parttól beljebb eső mezők.
  const terrainMasks = new Map();
  let maskedTerrain = null, maskedVersion = -1;
  function terrainMask(kind, inner) {
    if (maskedTerrain !== state.terrain || maskedVersion !== state.version) { terrainMasks.clear(); maskedTerrain = state.terrain; maskedVersion = state.version; }
    const id = kind * 2 + (inner ? 1 : 0);
    if (terrainMasks.has(id)) return terrainMasks.get(id);
    const W = City.W, H = City.H, S = W + 2, src = state.terrain;
    let mask = new Uint8Array(S * (H + 2)), any = false;
    for (let y = -1; y <= H; y++) for (let x = -1; x <= W; x++)
      if (src[Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))] === kind) { mask[(y + 1) * S + x + 1] = 1; any = true; }
    if (inner && any) {
      const full = mask;
      mask = new Uint8Array(full.length);
      const at = (x, y) => full[Math.min(H + 1, Math.max(0, y)) * S + Math.min(W + 1, Math.max(0, x))];
      for (let y = 0; y < H + 2; y++) for (let x = 0; x < S; x++) mask[y * S + x] = at(x, y) & at(x - 1, y) & at(x + 1, y) & at(x, y - 1) & at(x, y + 1);
    }
    const out = any ? { mask, S } : null;
    terrainMasks.set(id, out);
    return out;
  }
  // Terep "marching squares" eljárással: a mezőközepek alapján egyenes és 45°-os partvonal.
  function terrain(ctx, kind, color, x0, y0, x1, y1, border = .6, inner = 0) {
    const found = terrainMask(kind, inner);
    if (found) shape(ctx, found, color, x0, y0, x1, y1, border);
  }
  function shape(ctx, found, color, x0, y0, x1, y1, border = .6) {
    const { mask, S } = found, W = City.W, H = City.H;
    const X = x => Math.min(W, Math.max(0, x + .5)) * CELL, Y = y => Math.min(H, Math.max(0, y + .5)) * CELL;
    ctx.fillStyle = ctx.strokeStyle = color;
    ctx.beginPath();
    for (let y = y0 - 1; y <= y1; y++)
      for (let x = x0 - 1; x <= x1; x++) {
        const i = (y + 1) * S + x + 1;
        if (mask[i] + mask[i + 1] + mask[i + S] + mask[i + S + 1] === 4) {
          // csupa azonos mező: egyetlen széles téglalap
          let n = x + 1;
          while (n <= x1 && mask[(y + 1) * S + n + 2] && mask[(y + 2) * S + n + 2]) n++;
          ctx.rect(X(x), Y(y), X(n) - X(x), Y(y + 1) - Y(y));
          x = n - 1;
          continue;
        }
        const flags = [mask[i], mask[i + 1], mask[i + S + 1], mask[i + S]];
        if (!(flags[0] | flags[1] | flags[2] | flags[3])) continue;
        const corners = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]];
        let first = true;
        const point = (cx, cy) => { if (first) ctx.moveTo(X(cx), Y(cy)); else ctx.lineTo(X(cx), Y(cy)); first = false; };
        for (let k = 0; k < 4; k++) {
          const [ax, ay] = corners[k], [bx, by] = corners[(k + 1) % 4];
          if (flags[k]) point(ax, ay);
          if (flags[k] !== flags[(k + 1) % 4]) point((ax + bx) / 2, (ay + by) / 2);
        }
        ctx.closePath();
      }
    ctx.fill();
    ctx.lineJoin = 'round';
    ctx.lineWidth = border; // a szomszédos sokszögek közti hajszálrés eltüntetése
    ctx.stroke();
  }

  /* --- domborzat: árnyékolás és szintvonalak --- */
  const HILL_TINT = [[205, 220, 170], [214, 214, 160], [222, 204, 150], [212, 184, 134], [196, 162, 120], [178, 148, 120], [172, 160, 148], [205, 203, 200], [246, 247, 249]];
  let hills = null, hillsRev = -1, hilly = false;
  function relief() {
    if (hillsRev === state.heightRev) return hilly ? hills : null;
    hillsRev = state.heightRev;
    const W = City.W, H = City.H, src = state.height;
    hilly = src.some(v => v);
    if (!hilly) return null;
    // simított magasság, hogy a lépcsők lejtőnek látszódjanak
    let soft = Float32Array.from(src);
    for (let pass = 0; pass < 2; pass++) {
     const from = soft;
     soft = new Float32Array(W * H);
     for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++)
        sum += from[Math.min(H - 1, Math.max(0, y + dy)) * W + Math.min(W - 1, Math.max(0, x + dx))] * (dx || dy ? 1 : 2);
      soft[y * W + x] = sum / 10;
     }
    }
    const k = W * H > 60000 ? 2 : 4, w = W * k, h = H * k, field = new Float32Array(w * h);
    for (let py = 0; py < h; py++) {
      const v = Math.min(H - 1, Math.max(0, (py + .5) / k - .5)), y = Math.min(H - 2, v | 0), fy = v - y;
      for (let px = 0; px < w; px++) {
        const u = Math.min(W - 1, Math.max(0, (px + .5) / k - .5)), x = Math.min(W - 2, u | 0), fx = u - x, i = y * W + x;
        field[py * w + px] = (soft[i] * (1 - fx) + soft[i + 1] * fx) * (1 - fy) + (soft[i + W] * (1 - fx) + soft[i + W + 1] * fx) * fy;
      }
    }
    hills = surface(hills, w, h);
    const q = hills.getContext('2d'), image = q.createImageData(w, h), d = image.data;
    for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
      const i = py * w + px, v = field[i];
      const gx = field[py * w + Math.min(w - 1, px + 1)] - field[py * w + Math.max(0, px - 1)], gy = field[Math.min(h - 1, py + 1) * w + px] - field[Math.max(0, py - 1) * w + px];
      if (v < .02 && !gx && !gy) continue;
      const s = Math.max(-.42, Math.min(.42, (gx + gy) * k * .16));      // északnyugati fény
      const n = Math.min(7, v | 0), f = v - n, base = Math.min(.8, v * .45), a = Math.abs(s), white = s > 0 ? 255 : 30, alpha = base + (1 - base) * a;
      for (let c = 0; c < 3; c++) {
        const tint = HILL_TINT[n][c] * (1 - f) + HILL_TINT[n + 1][c] * f;
        d[i * 4 + c] = (tint * base * (1 - a) + white * a) / (base * (1 - a) + a);
      }
      d[i * 4 + 3] = alpha * 255;
    }
    q.putImageData(image, 0, 0);
    return hills;
  }
  function drawRelief(ctx) {
    const image = relief();
    if (!image) return;
    ctx.globalAlpha = 1 - .72 * darkNow;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(image, 0, 0, City.W * CELL, City.H * CELL);
    ctx.globalAlpha = 1;
  }
  function contours(ctx, x0, y0, x1, y1, z) {
    if (!relief()) return;
    const W = City.W, src = state.height;
    ctx.strokeStyle = darkNow > .5 ? 'rgba(190,175,140,.22)' : 'rgba(120,84,40,.34)';
    ctx.lineWidth = Math.max(.8, 1 / z); ctx.lineCap = 'round';
    ctx.beginPath();
    for (let y = Math.max(0, y0 - 1); y <= Math.min(City.H - 2, y1); y++) for (let x = Math.max(0, x0 - 1); x <= Math.min(W - 2, x1); x++) {
      const i = y * W + x, v = [src[i], src[i + 1], src[i + W + 1], src[i + W]];
      if (v[0] === v[1] && v[1] === v[2] && v[2] === v[3]) continue;
      for (let level = Math.min(...v) + 1; level <= Math.max(...v); level++) {
        const cut = [];
        for (let e = 0; e < 4; e++) {
          const a = v[e], b = v[(e + 1) % 4];
          if (a >= level === b >= level) continue;
          const f = (level - .5 - a) / (b - a), [ax, ay] = [[0, 0], [1, 0], [1, 1], [0, 1]][e], [bx, by] = [[1, 0], [1, 1], [0, 1], [0, 0]][e];
          cut.push([(x + .5 + ax + (bx - ax) * f) * CELL, (y + .5 + ay + (by - ay) * f) * CELL]);
        }
        for (let n = 0; n + 1 < cut.length; n += 2) { ctx.moveTo(...cut[n]); ctx.lineTo(...cut[n + 1]); }
      }
    }
    ctx.stroke();
  }
  // Gátak: a szomszédos mezőket összekötő töltés.
  function levees(ctx) {
    if (!state.levees.size) return;
    const path = new Path2D(), W = City.W;
    for (const i of state.levees) {
      const x = i % W, y = i / W | 0, cx = (x + .5) * CELL, cy = (y + .5) * CELL;
      path.moveTo(cx, cy); path.lineTo(cx + .01, cy);
      for (const [dx, dy] of DIRS) if (inside(x + dx, y + dy) && state.levees.has(i + dx + dy * W)) { path.moveTo(cx, cy); path.lineTo(cx + dx * CELL, cy + dy * CELL); }
    }
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const [w, color] of darkNow > .5 ? [[17, '#2b2a22'], [13, '#4b4636'], [5, '#777058']] : [[17, 'rgba(60,45,20,.35)'], [13, '#8a9a5b'], [5, '#d9c9a0']]) { ctx.lineWidth = w; ctx.strokeStyle = color; ctx.stroke(path); }
  }
  // Árvíz: áttetsző, hullámzó vízfelület a házak körül.
  function flood(ctx, x0, y0, x1, y1) {
    const found = Disasters.mask;
    if (!found) return;
    shape(ctx, found, darkNow > .5 ? 'rgba(40,90,140,.5)' : 'rgba(74,134,186,.5)', x0, y0, x1, y1, .01);
    ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.lineWidth = 1; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = idx(x, y);
      if (!found.mask[(y + 1) * found.S + x + 1] || hash(i, 230) > .3) continue;
      const cx = (x + .2) * CELL + Math.sin(Sim.now * 1.3 + i) * 5, cy = (y + hash(i, 231)) * CELL;
      ctx.moveTo(cx, cy); ctx.quadraticCurveTo(cx + 4, cy - 3, cx + 8, cy); ctx.quadraticCurveTo(cx + 12, cy + 3, cx + 16, cy);
    }
    ctx.stroke();
  }

  const range = (view, width, height, z) => {
    const W = City.W, H = City.H;
    return [
      Math.max(0, Math.floor((view.x - width / 2 / z) / CELL) - 1), Math.max(0, Math.floor((view.y - height / 2 / z) / CELL) - 1),
      Math.min(W - 1, Math.ceil((view.x + width / 2 / z) / CELL) + 1), Math.min(H - 1, Math.ceil((view.y + height / 2 / z) / CELL) + 1),
    ];
  };

  /* --- alapréteg ---
     Minden, ami nem mozog. Külön vászonra kerül a képernyőnél nagyobb területtel, és csak változáskor festjük újra. */
  const base = { canvas: null, back: null, view: null, z: 0, signature: '', version: -1, painted: new Map(), list: [], checked: 0, slow: '', zoomAt: 0, lastZoom: 0, job: null };
  const levelOf = b => b.structure ? 1 : Develop.levelOf(keyOf(b));

  // Lassan változó, az egész képet érintő állapot (sírok, kátyúk, romok, hó az utakon).
  function slowState() {
    let graves = 0;
    for (const q of state.structures.values()) graves += q.graves || 0;
    const roads = state.snow > .05 || Seasons.ice() ? Math.floor(performance.now() / 4000) : 0;
    return [graves, state.potholes.size, Emergency.ruins.length, roads].join();
  }
  const visible = ([x0, y0, x1, y1]) => {
    const out = [];
    for (const b of Sim.buildings.values()) {
      const l = b.lot;
      if (l.x <= x1 && l.y <= y1 && l.x + l.w >= x0 && l.y + l.h >= y0) out.push(b);
    }
    return out.sort((a, b) => a.lot.y + a.lot.h - b.lot.y - b.lot.h);
  };

  function paintBase(ctx, z, x0, y0, x1, y1) {
    const W = City.W, H = City.H;
    ctx.fillStyle = C.land;
    ctx.fillRect(0, 0, W * CELL, H * CELL);
    // foltos fű: nagy, halvány árnyalatok
    if (z > .6) {
      ctx.fillStyle = darkNow > .5 ? 'rgba(120,160,150,.035)' : 'rgba(110,150,70,.06)';
      ctx.beginPath();
      for (let y = y0 - y0 % 4; y <= y1; y += 4) for (let x = x0 - x0 % 4; x <= x1; x += 4) {
        const i = idx(x, y);
        if (hash(i, 78) > .55) continue;
        const cx = (x + hash(i, 79) * 4) * CELL, cy = (y + hash(i, 80) * 4) * CELL, r = (1 + hash(i, 81) * 2.2) * CELL;
        ctx.moveTo(cx + r, cy); ctx.ellipse(cx, cy, r, r * .7, hash(i, 82) * 3, 0, 7);
      }
      ctx.fill();
    }
    const seam = Math.max(.6, 1.2 / z);      // kizoomolva is fedje el a sorok közti réseket
    terrain(ctx, TERRAIN.PARK, C.park, x0, y0, x1, y1, seam);
    drawRelief(ctx);
    terrain(ctx, TERRAIN.WATER, C.sand, x0, y0, x1, y1, 9);
    terrain(ctx, TERRAIN.WATER, C.water, x0, y0, x1, y1, seam);
    terrain(ctx, TERRAIN.WATER, C.deep, x0, y0, x1, y1, seam, 1);
    if (z > 1.4) {
      ctx.strokeStyle = darkNow > .5 ? 'rgba(255,255,255,.04)' : 'rgba(95,99,104,.06)';
      ctx.lineWidth = 1 / z;
      ctx.beginPath();
      for (let x = x0; x <= x1 + 1; x++) { ctx.moveTo(x * CELL, y0 * CELL); ctx.lineTo(x * CELL, (y1 + 1) * CELL); }
      for (let y = y0; y <= y1 + 1; y++) { ctx.moveTo(x0 * CELL, y * CELL); ctx.lineTo((x1 + 1) * CELL, y * CELL); }
      ctx.stroke();
    }
    // zónaszínezés soronként összevont téglalapokkal
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1;) {
        const type = state.zones.get(idx(x, y)), dense = type && state.density.get(idx(x, y));
        let n = 1;
        while (x + n <= x1 && state.zones.get(idx(x + n, y)) === type && (!type || state.density.get(idx(x + n, y)) === dense)) n++;
        if (type) rect(ctx, x * CELL, y * CELL, n * CELL + .3, CELL + .3, C[type]);
        // a sűrű övezet kissé sötétebb, a kertvárosi világosabb
        if (dense) rect(ctx, x * CELL, y * CELL, n * CELL + .3, CELL + .3, dense === 3 ? 'rgba(76,50,110,.13)' : 'rgba(255,255,255,.3)');
        x += n;
      }

    if (z > .45) contours(ctx, x0, y0, x1, y1, z);
    levees(ctx);
    const { roads, paths, lanes: strips } = runs(), list = visible([x0, y0, x1, y1]);
    stroke(ctx, paths, 7, C.pathEdge);
    stroke(ctx, paths, 5, C.path);
    stroke(ctx, paths, 1.4, C.pathDash, [2, 4], 'butt');
    bridges(ctx);
    // ahol az ív távolabb kerül a teleknél, a kocsibejáró kinyúlik az útig
    if (z > .45) {
      ctx.beginPath();
      for (const b of list) {
        const n = Sim.accessNode(keyOf(b));
        if (n !== null && Curves.bent(n)) { ctx.moveTo(...b.mouth); ctx.lineTo(...Curves.at(n)); }
      }
      ctx.lineCap = 'butt'; ctx.lineWidth = 6; ctx.strokeStyle = C.drive; ctx.stroke();
    }
    clovers(ctx, x0, y0, x1, y1);
    // előbb minden szegély, utána minden burkolat: így folytonosak a kereszteződések
    for (const t of ROAD_KEYS) stroke(ctx, roads[t], ROADS[t].width + 3, C[t + 'Edge']);
    const strip = (g, width, color) => { ctx.lineWidth = width; ctx.strokeStyle = color; ctx.stroke(g.path); };
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const g of strips) strip(g, g.total + 3, C[g.type + 'Edge']);
    for (const g of strips) if (g.bike) strip(g, g.total, C.bikeway);
    for (const t of ROAD_KEYS) {
      stroke(ctx, roads[t], ROADS[t].width, C[t]);
      ctx.lineCap = ctx.lineJoin = 'round';
      for (const g of strips) if (g.type === t) {
        if (g.bike) strip(g, g.carriage + 1, C.laneEdge);
        strip(g, g.carriage, g.bus ? C.busLane : C[t]);
        if (g.bus) { strip(g, g.inner + 1, C.laneEdge); strip(g, g.inner, C[t]); }
      }
    }
    if (z > .55) {
      stroke(ctx, roads.side, .5, C.bigMark, [4, 6], 'butt');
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
    if (z > .55) oneWays(ctx, z, x0, y0, x1, y1);
    if (z > .9) zebras(ctx, x0, y0, x1, y1);
    if (z > .4) roadCondition(ctx, x0, y0, x1, y1);
    roundabouts(ctx, z);
    tramTracks(ctx, z);
    railways(ctx, z);
    for (const node of state.overpasses.keys()) { const x = node % W, y = node / W | 0; if (x >= x0 - 1 && x <= x1 + 1 && y >= y0 - 1 && y <= y1 + 1) overpass(ctx, z, node); }
    if (z > .7) scenery(ctx, x0, y0, x1, y1, z);
    ruins(ctx);

    const far = z < .45, covered = new Set();
    if (far) {
      // messziről telkenként egy tömb, éjjel fénypontokkal
      ctx.fillStyle = 'rgba(40,48,72,.2)';
      for (const { lot: l, cuts } of list) if (!cuts) ctx.fillRect(l.x * CELL + 7, l.y * CELL + 7, l.w * CELL - 6, l.h * CELL - 6);
    }
    for (const b of list) {
      const l = b.lot, p = Sim.progress(b);
      if (p > 0) for (const c of Lots.cellsOf(l, W)) covered.add(c);
      if (far) {
        if (p <= 0) continue;
        if (Ports.KINDS.has(b.type)) { building(ctx, b, false); base.painted.set(b, levelOf(b)); continue; }
        ctx.fillStyle = b.structure ? partColors(b.type)[0] : tone(solids(b).roof, .85);
        if (b.cuts) { lotOutline(ctx, b, 3); ctx.fill(); } else ctx.fillRect(l.x * CELL + 3, l.y * CELL + 3, l.w * CELL - 6, l.h * CELL - 6);
        base.painted.set(b, levelOf(b));
        if (darkNow > .4 && p >= 1 && (b.type !== 'res' || b.occupied) && hash(keyOf(b), 211) < .7) {
          ctx.globalAlpha = darkNow;
          rect(ctx, (l.x + l.w * .4) * CELL, (l.y + l.h * .5) * CELL, 7, 7, '#ffd98a');
          ctx.globalAlpha = 1;
        }
      } else if (p >= 1) { building(ctx, b, z > .7); base.painted.set(b, levelOf(b)); }
    }
    // még be nem épített zónamezők jelölése
    if (!far)
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const i = idx(x, y), type = state.zones.get(i);
          if (type && !covered.has(i)) { ctx.globalAlpha = .55; rect(ctx, x * CELL + 9.5, y * CELL + 9.5, 5, 5, C[type + 'Edge']); ctx.globalAlpha = 1; }
        }
    if (z > .45) lamps(ctx, x0, y0, x1, y1, z);
    if (z > .75) labels(ctx, x0, y0, x1, y1);
    ctx.strokeStyle = C.border;
    ctx.lineWidth = 2 / z;
    ctx.strokeRect(0, 0, W * CELL, H * CELL);
  }

  const MARGIN = .22, SLICES = 8;
  // A kép egy téglalapját festi újra (eszközpixelben); a ráadás mezők miatt az átlógó tetők is teljesek.
  function paintRegion(canvas, view, z, dpr, rx, ry, rw, rh) {
    const q = canvas.getContext('2d', { alpha: false }), k = z * dpr, cw = canvas.width, ch = canvas.height;
    q.save();
    q.setTransform(1, 0, 0, 1, 0, 0);
    q.beginPath(); q.rect(rx, ry, rw, rh); q.clip();
    q.fillStyle = C.outside;
    q.fillRect(rx, ry, rw, rh);
    q.setTransform(k, 0, 0, k, cw / 2 - view.x * k, ch / 2 - view.y * k);
    const cell = (px, size, center, max) => Math.max(0, Math.min(max - 1, Math.floor(((px - size / 2) / k + center) / CELL)));
    paintBase(q, z, cell(rx - 2 * CELL * k, cw, view.x, City.W), cell(ry - 2 * CELL * k, ch, view.y, City.H),
      cell(rx + rw + 2 * CELL * k, cw, view.x, City.W), cell(ry + rh + 3 * CELL * k, ch, view.y, City.H));
    q.restore();
  }
  const surface = (canvas, w, h) => {
    canvas = canvas || document.createElement('canvas');
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    return canvas;
  };

  // Igaz, ha a gyorsítótárazott kép még nem végleges (nagyítás vagy szeletelt frissítés közben), tehát kell még képkocka.
  function layBase(ctx, view, width, height, dpr) {
    const now = performance.now(), z = view.zoom, k = z * dpr;
    if (z !== base.lastZoom) { base.lastZoom = z; base.zoomAt = now; }
    const mw = width * MARGIN, mh = height * MARGIN;
    const cw = Math.round((width + 2 * mw) * dpr), ch = Math.round((height + 2 * mh) * dpr);
    const check = now - base.checked > 350;
    if (check) { base.checked = now; base.slow = slowState(); }
    const signature = [mixedAt, base.slow].join('|'), ratio = z / (base.z || z);
    const full = !base.canvas || base.version !== state.version || base.canvas.width !== cw || base.canvas.height !== ch
      || (ratio !== 1 && (now - base.zoomAt > 130 || ratio > 1.7 || ratio < .8));
    const area = v => range(v, width + 2 * mw, height + 2 * mh, z);
    if (full) {
      base.canvas = surface(base.canvas, cw, ch);
      Object.assign(base, { version: state.version, signature, z, view: { x: view.x, y: view.y }, job: null });
      base.painted.clear();
      paintRegion(base.canvas, base.view, z, dpr, 0, 0, cw, ch);
      base.list = visible(area(base.view));
    } else if (ratio === 1) {
      const dx = (view.x - base.view.x) * z, dy = (view.y - base.view.y) * z;
      if (Math.abs(dx) > mw * .85 || Math.abs(dy) > mh * .85) {
        // pásztázás: a meglévő képet eltoljuk, és csak a feltáruló sávokat festjük meg
        const sx = Math.round(dx * dpr), sy = Math.round(dy * dpr);
        const moved = { x: base.view.x + sx / k, y: base.view.y + sy / k };
        const next = surface(base.back, cw, ch), q = next.getContext('2d', { alpha: false });
        base.job = null;
        q.setTransform(1, 0, 0, 1, 0, 0);
        q.drawImage(base.canvas, -sx, -sy);
        if (Math.abs(sx) >= cw || Math.abs(sy) >= ch) paintRegion(next, moved, z, dpr, 0, 0, cw, ch);
        else {
          if (sx) paintRegion(next, moved, z, dpr, sx > 0 ? cw - sx : 0, 0, Math.abs(sx), ch);
          if (sy) paintRegion(next, moved, z, dpr, 0, sy > 0 ? ch - sy : 0, cw, Math.abs(sy));
        }
        base.back = base.canvas;
        base.canvas = next;
        base.view = moved;
        base.list = visible(area(moved));
      } else if (check && !base.job) {
        // elkészült vagy szintet lépett épületek: csak a környéküket festjük újra
        let patches = 0;
        for (const b of base.list) {
          if (!b.done || base.painted.get(b) === levelOf(b)) continue;
          const l = b.lot, px = v => (v * CELL - base.view.x) * k + cw / 2, py = v => (v * CELL - base.view.y) * k + ch / 2;
          paintRegion(base.canvas, base.view, z, dpr, Math.floor(px(l.x - .8)), Math.floor(py(l.y - .8)), Math.ceil((l.w + 1.6) * CELL * k), Math.ceil((l.h + 1.6) * CELL * k));
          base.painted.set(b, levelOf(b));
          if (++patches >= 5) break;
        }
      }
      if (base.signature !== signature && !base.job) base.job = { signature, slice: 0 };
      if (base.job) {
        // fényváltozás, hó: a hátsó képet szeletenként festjük meg, és készen cseréljük ki
        const job = base.job, h = Math.ceil(ch / SLICES);
        base.back = surface(base.back, cw, ch);
        paintRegion(base.back, base.view, z, dpr, 0, job.slice * h, cw, h);
        if (++job.slice >= SLICES) {
          [base.canvas, base.back] = [base.back, base.canvas];
          base.signature = job.signature;
          base.job = null;
        }
      }
    }
    const f = z / base.z, w = cw * f, h = ch * f;
    const ox = width * dpr / 2 - w / 2 + (base.view.x - view.x) * k, oy = height * dpr / 2 - h / 2 + (base.view.y - view.y) * k;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (ox > 0 || oy > 0 || ox + w < width * dpr || oy + h < height * dpr) { ctx.fillStyle = C.outside; ctx.fillRect(0, 0, width * dpr, height * dpr); }
    base.blit = f === 1 ? [Math.round(ox), Math.round(oy), cw, ch] : [ox, oy, w, h];
    ctx.drawImage(base.canvas, ...base.blit);
    return f !== 1 || !!base.job;
  }

  let effects = true;
  // A visszatérési érték igaz, ha szünetben is kell még egy képkocka.
  function draw(ctx, view, width, height, dpr, preview, followed, lineDraft) {
    const z = view.zoom, dark = Sim.darkness();
    Sim.sync();
    mix(dark);
    spriteScale = Math.min(6, Math.max(1, Math.ceil(z * dpr)));
    const unsettled = layBase(ctx, view, width, height, dpr);
    ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * (width / 2 - view.x * z), dpr * (height / 2 - view.y * z));
    const [x0, y0, x1, y1] = range(view, width, height, z);

    if (z > .7) ripples(ctx, x0, y0, x1, y1);
    seen = [view.x - width / 2 / z, view.y - height / 2 / z, view.x + width / 2 / z, view.y + height / 2 / z];
    ships(ctx, z, dark);
    if (z >= .45)
      for (const b of base.list) {
        const l = b.lot;
        if (l.x > x1 || l.y > y1 || l.x + l.w < x0 || l.y + l.h < y0) continue;
        const p = Sim.progress(b);
        if (p <= 0) continue;
        if (p < 1) { construction(ctx, b, p); continue; }
        if (!base.painted.has(b)) building(ctx, b, z > .7);
        living(ctx, b, z > .7, dark);
      }
    if (z > .5) barriers(ctx);
    flood(ctx, x0, y0, x1, y1);
    if (followed) routeLine(ctx, followed);
    overlay(ctx, layer, x0, y0, x1, y1, z);
    fires(ctx);
    const decks = state.overpasses.size && z > .4 ? decksIn(x0, y0, x1, y1) : [];
    if (decks.length) {
      const upper = m => isUpper(m, decks), lower = m => !upper(m);
      movers(ctx, dark, followed, z, x0, y0, x1, y1, lower);
      trams(ctx, z, dark, x0, y0, x1, y1, lower);
      trains(ctx, z, dark);
      coverDecks(ctx, decks, followed);
      movers(ctx, dark, followed, z, x0, y0, x1, y1, upper);
      trams(ctx, z, dark, x0, y0, x1, y1, upper);
    } else if (z > .4) movers(ctx, dark, followed, z, x0, y0, x1, y1);
    if (z > .4) parkedUnits(ctx);
    if (z > .55) lights(ctx, z, x0, y0, x1, y1);
    if (!decks.length) {
      trams(ctx, z, dark, x0, y0, x1, y1);
      trains(ctx, z, dark);
    }
    if (z > .3) tramStops(ctx);
    transit(ctx, z, lineDraft, !!lineDraft);
    if (layer === 'metro' || deep) underground(ctx, z, x0, y0, x1, y1);
    else if (z > .35) bubbles(ctx, z, x0, y0, x1, y1);
    for (const inc of Emergency.incidents)
      if (inc.type === 'accident' && !inc.over) {
        pin(ctx, inc.x, inc.y - 12 + Math.sin(performance.now() / 250) * 1.5, '#f59e0b', '!');
        smoke(ctx, inc.x + 2, inc.y, 2);
      }
    districtNames(ctx, z, wards || layer === 'district');
    for (const h of Emergency.helicopters) helicopter(ctx, h);
    planes(ctx, z, dark);
    if (effects && dark < .5) clouds(ctx, view, width, height, z);
    if (preview) drawPreview(ctx, preview, z);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sky(ctx, width, height, dark);
    if (effects) horizon(ctx, width, height, dark);
    return unsettled;
  }

  // A felhők lassan vonuló árnyéka a tájon.
  function clouds(ctx, view, width, height, z) {
    const weather = Seasons.weather;
    if (weather === 'fog' || weather === 'heat') return;
    const size = 900, drift = Sim.now * 9;
    const c = sprite('cloud', 100, 100, 1.6, q => {
      for (const [x, y, r] of [[-14, 4, 26], [10, -4, 30], [26, 8, 20], [-30, 10, 16]]) {
        const g = q.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(30,40,70,.5)'); g.addColorStop(1, 'rgba(30,40,70,0)');
        q.fillStyle = g; q.fillRect(-50, -50, 100, 100);
      }
    });
    ctx.globalAlpha = weather === 'clear' ? .22 : .3;
    const left = view.x - width / 2 / z, top = view.y - height / 2 / z;
    for (let gx = Math.floor((left - drift) / size) - 1; gx <= (left + width / z - drift) / size; gx++)
      for (let gy = Math.floor(top / size) - 1; gy <= (top + height / z) / size; gy++) {
        const n = gx * 73 + gy * 151;
        if (hash(n, 220) > .6) continue;
        const w = 420 + hash(n, 221) * 420;
        ctx.drawImage(c, gx * size + drift + hash(n, 222) * 400, gy * size + hash(n, 223) * 400, w, w * .7);
      }
    ctx.globalAlpha = 1;
  }

  // Aranyló fény napkeltekor és alkonyatkor, éjjel finom sötétedés a széleken.
  function horizon(ctx, width, height, dark) {
    const gold = 1 - Math.abs(dark - .45) / .45;
    if (gold > 0) {
      const g = ctx.createLinearGradient(0, 0, width, height);
      g.addColorStop(0, `rgba(255,150,70,${.26 * gold})`); g.addColorStop(.6, `rgba(255,110,120,${.12 * gold})`); g.addColorStop(1, `rgba(90,70,190,${.18 * gold})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, width, height);
    }
    if (dark > .5) {
      const g = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * .35, width / 2, height / 2, Math.hypot(width, height) * .6);
      g.addColorStop(0, 'rgba(4,8,24,0)'); g.addColorStop(1, `rgba(4,8,24,${.42 * dark})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, width, height);
    }
  }

  /* --- körforgalom --- */
  function roundabouts(ctx, z) {
    for (const node of state.roundabouts) {
      const [x, y] = Sim.center(node);
      let type = 'street';
      for (const [, , t] of streetNodes().arms.get(node) || []) if (t !== 'highway' && ROAD_KEYS.indexOf(t) > ROAD_KEYS.indexOf(type)) type = t;
      circle(ctx, x, y, 17, C[type + 'Edge']);
      circle(ctx, x, y, 15.6, C[type]);
      if (state.snow > .05) circle(ctx, x, y, 15.6, `rgba(245,249,255,${.5 * state.snow})`);
      circle(ctx, x, y, 6.2, C[type + 'Edge']);
      circle(ctx, x, y, 5.2, C.park);
      if (z < .7) continue;
      ctx.strokeStyle = C.arrow; ctx.lineWidth = .9; ctx.lineCap = 'round';
      ctx.beginPath();
      for (let n = 0; n < 3; n++) {                   // az óramutató járásával ellentétes nyilak
        const a = n * Math.PI * 2 / 3 + .5, tip = a - .5;
        ctx.moveTo(x + Math.cos(a) * 10.8, y + Math.sin(a) * 10.8);
        ctx.arc(x, y, 10.8, a, tip, true);
        const px = x + Math.cos(tip) * 10.8, py = y + Math.sin(tip) * 10.8, back = tip + Math.PI / 2;
        for (const s of [-.6, .6]) { ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(back + s) * 2.4, py + Math.sin(back + s) * 2.4); }
      }
      ctx.stroke();
      if (tramPaths().nodes.has(node)) continue;       // a villamos átvág a szigeten
      const flower = { winter: null, autumn: '#e08a3c' }[Seasons.season()];
      if (flower !== null) for (let n = 0; n < 7; n++) circle(ctx, x + Math.cos(n * .9) * 3.9, y + Math.sin(n * .9) * 3.9, .8, flower || ['#ef4444', '#facc15', '#ec4899'][n % 3]);
      tree(ctx, x, y, 2.9, node);
    }
  }

  /* --- egyirányú utak --- */
  // A középvonal eltűnik, helyette minden második mezőn nyíl mutatja a menetirányt.
  function oneWays(ctx, z, x0, y0, x1, y1) {
    if (!state.oneway.size) return;
    const covers = new Map(), head = new Path2D();
    for (const [key, way] of state.oneway) {
      const i = key >> 2, x = i % City.W, y = i / City.W | 0;
      if (x < x0 - 1 || x > x1 + 1 || y < y0 - 1 || y > y1 + 1) continue;
      const type = state.roads.get(key), { x: mx, y: my, ux, uy } = Curves.point(key, .5);
      if (type !== 'street') {
        if (!covers.has(type)) covers.set(type, new Path2D());
        Curves.trace(covers.get(type), key);
      }
      if (((key & 3) === 2 ? y : x) % 2) continue;
      const s = way ? -1 : 1, vx = ux * s, vy = uy * s;
      head.moveTo(mx - vx * 4.5, my - vy * 4.5); head.lineTo(mx + vx * 3.5, my + vy * 3.5);
      head.moveTo(mx + vx * .8 - vy * 2.4, my + vy * .8 + vx * 2.4); head.lineTo(mx + vx * 3.6, my + vy * 3.6); head.lineTo(mx + vx * .8 + vy * 2.4, my + vy * .8 - vx * 2.4);
    }
    ctx.lineCap = 'butt'; ctx.lineJoin = 'round'; ctx.lineWidth = 3;
    for (const [type, path] of covers) { ctx.strokeStyle = C[type]; ctx.stroke(path); }
    if (z < .8) return;
    ctx.lineCap = 'round'; ctx.lineWidth = 1.25; ctx.strokeStyle = darkNow > .5 ? '#c9d2e0' : '#64748b';
    ctx.stroke(head);
  }

  /* --- autópálya-csomópont --- */
  // A nyolc rámpa az utak alá kerül, így a végük beleolvad a pályába.
  function clovers(ctx, x0, y0, x1, y1) {
    if (!state.interchanges.size) return;
    const path = new Path2D();
    for (const node of state.interchanges) {
      const x = node % City.W, y = node / City.W | 0;
      if (x < x0 - 3 || x > x1 + 3 || y < y0 - 3 || y > y1 + 3) continue;
      const [cx, cy] = Sim.center(node), arms = City.armsAt(node), half = d => Math.max(...arms.filter(a => a.d === d).map(a => City.widthOf(a.key))) / 2 - 3;
      for (const h of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const left of [false, true]) {
        const own = half(h[1] ? 2 : 0), other = half(h[1] ? 0 : 2);
        Curves.ramp(h, left, own, other, left ? 0 : Curves.RAMP, left ? 0 : Curves.RAMP).pts.forEach(([u, v], n) => n ? path.lineTo(cx + u, cy + v) : path.moveTo(cx + u, cy + v));
      }
    }
    ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
    ctx.lineWidth = 7; ctx.strokeStyle = C.highwayEdge; ctx.stroke(path);
    ctx.lineWidth = 5; ctx.strokeStyle = C.highway; ctx.stroke(path);
    if (state.snow > .05) { ctx.strokeStyle = `rgba(245,249,255,${.5 * state.snow})`; ctx.stroke(path); }
  }

  /* --- felüljárók --- */
  // A felső út iránya, a két oldali szakasza és a pályalemez fél hossza.
  function deckOf(node) {
    const axis = state.overpasses.get(node), arms = City.armsAt(node), upper = arms.filter(a => a.d === axis), widthOf = a => a.type === 'rail' ? 11 : City.widthOf(a.key);
    const under = Math.max(...arms.filter(a => a.d !== axis).map(widthOf)), [x, y] = Sim.center(node);
    return { x, y, axis, upper, half: under / 2 + 6, width: Math.max(...upper.map(widthOf)) };
  }
  const seesDeck = (m, d) => Math.abs(m.x - d.x) < 40 && Math.abs(m.y - d.y) < 40;
  function overpass(ctx, z, node) {
    const d = deckOf(node), { half, width } = d, w = width / 2;
    ctx.save();
    ctx.translate(d.x, d.y);
    if (d.axis === 2) ctx.rotate(Math.PI / 2);             // innentől a felső út vízszintes (+x)
    // árnyék az alsó úton
    ctx.save();
    if (d.axis === 2) ctx.translate(3, -3.5); else ctx.translate(3, 3.5);
    ctx.fillStyle = 'rgba(15,23,42,.3)'; ctx.fillRect(-half, -w - 2.4, half * 2, width + 4.8);
    ctx.restore();
    rect(ctx, -half, -w - 2.4, half * 2, width + 4.8, tone('#9aa0aa'));
    d.upper.sort((a, b) => a.key - b.key).forEach((arm, n) => {     // a két oldal eltérő típusú is lehet
      const t = arm.type, from = n ? 0 : -half, full = City.widthOf(arm.key), way = state.oneway.get(arm.key), bus = state.busLanes.has(arm.key), bike = state.bikeways.has(arm.key);
      const slab = (w, color) => rect(ctx, from - n * .5, -w / 2, half + n * .5, w, color);   // kis átfedés, hogy ne látsszon illesztés
      if (bike) slab(full, C.bikeway);
      slab(full - (bike ? 4 : 0), bus ? C.busLane : C[t]);
      if (bus) slab(t === 'multilane' ? 11 : ROADS[t].width - 3, C[t]);
      if (state.snow > .05) rect(ctx, from, -full / 2, half, full, `rgba(245,249,255,${.5 * state.snow})`);
      const line = (v, lw, color, dash) => { ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'butt'; ctx.setLineDash(dash || []); ctx.beginPath(); ctx.moveTo(from, v); ctx.lineTo(from + half, v); ctx.stroke(); ctx.setLineDash([]); };
      if (z > .55) {
        if (t === 'highway') { line(0, 5, C.median); line(0, 2.2, C.green); }
        if (t === 'multilane') for (const v of [-5, 5]) line(v, 1, C.laneMark, [6, 6]);
        if (way === undefined) {
          if (t === 'multilane') line(0, 1.8, C.laneLine);
          if (t === 'main') line(0, 1.2, C.mainMark);
          if (t === 'big') line(0, .9, C.bigMark, [7, 6]);
          if (t === 'side') line(0, .5, C.bigMark, [4, 6]);
        }
      }
      if (state.trams.has(arm.key)) for (const v of [Sim.LANES[t][0], -Sim.LANES[t][0]]) {
        line(v, 2.6, darkNow > .5 ? 'rgba(170,184,204,.55)' : 'rgba(84,94,110,.75)');
        line(v, 1.5, darkNow > .5 ? '#3a4454' : '#dfe3e8');
      }
    });
    // korlát és hídfők
    for (const s of [-1, 1]) {
      rect(ctx, -half, s * (w + 1.7) - .7, half * 2, 1.4, tone('#e2e5ea'));
      if (z > .8) for (let u = -half + 1; u < half; u += 4) rect(ctx, u, s * (w + 1.7) - .7, .7, 1.4, tone('#6b7280'));
      rect(ctx, s * half - .8, -w - 2.4, 1.6, width + 4.8, 'rgba(30,41,59,.28)');
    }
    ctx.restore();
  }
  // Felül halad-e a mozgó egy felüljárón? (ott nem lehet kanyarodni, az iránya elárulja a szintet)
  function decksIn(x0, y0, x1, y1) {
    const out = [];
    for (const node of state.overpasses.keys()) {
      const x = node % City.W, y = node / City.W | 0;
      if (x >= x0 - 2 && x <= x1 + 2 && y >= y0 - 2 && y <= y1 + 2) out.push(deckOf(node));
    }
    return out;
  }
  const isUpper = (m, decks) => decks.some(d => seesDeck(m, d) && (Math.abs(Math.cos(m.angle)) > .7) === (d.axis === 0));
  // Az alsó forgalom fölé visszakerül a pályalemezek alaprétegbe festett képe.
  function coverDecks(ctx, decks, followed) {
    if (!base.blit) return;
    const clip = new Path2D();
    for (const d of decks) {
      const u = d.half + .8, v = d.width / 2 + 2.4;
      if (d.axis === 0) clip.rect(d.x - u, d.y - v, u * 2, v * 2); else clip.rect(d.x - v, d.y - u, v * 2, u * 2);
    }
    ctx.save();
    ctx.clip(clip);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(base.canvas, ...base.blit);
    ctx.restore();
    const over = followed && followed.pts.some((p, n) => {
      const q = followed.pts[n + 1];
      return q && decks.some(d => Math.hypot(q.x - d.x, q.y - d.y) < 26 && Math.hypot(p.x - d.x, p.y - d.y) < 30 && (Math.abs(q.x - p.x) > Math.abs(q.y - p.y)) === (d.axis === 0));
    });
    if (over) routeLine(ctx, followed);
    ctx.restore();
  }

  /* --- villamos és metró --- */
  let tramCache = null, tramVersion = -1;
  function tramPaths() {
    if (tramVersion === state.version) return tramCache;
    tramVersion = state.version;
    const path = new Path2D(), arms = new Map(), W = City.W;
    for (const key of state.trams) {
      const a = key >> 2, [dx, dy] = DIRS[key & 3], b = a + dx + dy * W, type = state.roads.get(key);
      if (!type) continue;
      const off = Sim.LANES[type][0];
      const trims = new Map([a, b].map(n => [n, Curves.bent(n) ? 0 : 7]));   // az íven a sín megszakítás nélkül fut
      for (const n of [a, b]) {
        if (!arms.has(n)) arms.set(n, []);
        // out: a csomópontból kifelé, in: befelé vezető vágány
        arms.get(n).push({ out: Curves.lane(key, n, off, trims.get(n))[0], in: Curves.lane(key, n, -off, trims.get(n))[0] });
      }
      for (const s of [off, -off]) Curves.lane(key, a, s, trims.get(a), trims.get(b)).forEach(([x, y], n) => n ? path.lineTo(x, y) : path.moveTo(x, y));
    }
    for (const list of arms.values())
      for (const p of list) for (const q of list) if (p !== q || list.length === 1) { path.moveTo(...p.in); path.lineTo(...q.out); }
    return (tramCache = { path, nodes: new Set(arms.keys()) });
  }
  function tramTracks(ctx, z) {
    if (!state.trams.size) return;
    const { path } = tramPaths();
    ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
    ctx.strokeStyle = darkNow > .5 ? 'rgba(170,184,204,.55)' : 'rgba(84,94,110,.75)';
    ctx.lineWidth = z > .8 ? 2.6 : 2; ctx.stroke(path);
    if (z <= .8) return;
    ctx.strokeStyle = darkNow > .5 ? '#3a4454' : '#dfe3e8'; ctx.lineWidth = 1.5; ctx.stroke(path);
  }
  function trams(ctx, z, dark, x0, y0, x1, y1, pick) {
    for (const v of Lines.trams) {
      if (v.inDepot || (pick && !pick(v.mover || v))) continue;
      const p = v.mover || v, cx = p.x / CELL, cy = p.y / CELL;
      if (cx < x0 - 2 || cx > x1 + 2 || cy < y0 - 2 || cy > y1 + 2) continue;
      if (z < .4) { circle(ctx, p.x, p.y, 7, v.color); continue; }
      const list = Lines.tramSections(v);
      ctx.strokeStyle = '#334155'; ctx.lineWidth = 4;     // harmonika a kocsik között
      ctx.beginPath(); list.forEach((s, n) => n ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y)); ctx.stroke();
      if (dark > .35) {
        ctx.globalAlpha = dark * .6;
        beam(ctx, list[0].x, list[0].y, list[0].angle, 4);
        ctx.globalAlpha = 1;
      }
      for (const s of list) {
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.angle);
        round(ctx, -4, -2, 9.4, 5.6, 1, 'rgba(0,0,0,.2)');
        round(ctx, -4.7, -2.7, 9.4, 5.4, s.front || s.back ? 1.9 : .8, v.color, 'rgba(0,0,0,.45)');
        round(ctx, -3.6, -1.6, 7.2, 3.2, .7, '#f8fafc');
        for (let u = -3; u < 3; u += 2.2) round(ctx, u, -1.1, 1.5, 2.2, .3, dark > .5 ? '#ffe9a8' : '#9cc9e8');
        if (s.front) round(ctx, 3.1, -1.9, 1.1, 3.8, .5, GLASS);
        if (s.back) round(ctx, -4.2, -1.9, 1.1, 3.8, .5, GLASS);
        ctx.restore();
      }
    }
  }
  function tramStops(ctx) {
    for (const i of state.tramStops) {
      const [x, y] = Curves.at(i);
      pin(ctx, x, y - 9, '#be123c', 'V');
      const n = Math.min(8, Lines.waitingAt(i));
      for (let k = 0; k < n; k++) circle(ctx, x - 8 + k * 2.6, y + 9, 1.2, '#37474f');
    }
  }
  // Felszín alatti nézet: elsötétített város, alagutak, állomások és a mozgó szerelvények.
  function underground(ctx, z, x0, y0, x1, y1) {
    rect(ctx, x0 * CELL, y0 * CELL, (x1 - x0 + 1) * CELL, (y1 - y0 + 1) * CELL, 'rgba(12,18,34,.62)');
    const line = Math.max(9, 5 / z);
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const [w, color] of [[line + 5, 'rgba(255,255,255,.85)'], [line, '#1d4ed8']]) {
      ctx.beginPath();
      for (const key of state.tunnels) {
        const i = key >> 2, [dx, dy] = DIRS[key & 3], x = (i % City.W + .5) * CELL, y = ((i / City.W | 0) + .5) * CELL;
        ctx.moveTo(x, y); ctx.lineTo(x + dx * CELL, y + dy * CELL);
      }
      ctx.lineWidth = w; ctx.strokeStyle = color; ctx.stroke();
    }
    for (const [key, s] of state.structures) {
      if (s.kind !== 'metro') continue;
      const x = (s.x + s.w / 2) * CELL, y = (s.y + s.h / 2) * CELL, r = Math.max(15, 9 / z);
      circle(ctx, x, y, r, '#fff'); circle(ctx, x, y, r * .8, '#1d4ed8');
      ctx.fillStyle = '#fff'; ctx.font = `bold ${r}px Roboto, Arial, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('M', x, y + r * .06);
      const n = Lines.waitingAt(key);
      if (n && z > .5) tag(ctx, x, y + r + 9, `👥 ${n}`);
    }
    for (const v of Lines.metros)
      for (const c of Lines.metroCars(v)) {
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.angle);
        round(ctx, -9.5, -4.5, 19, 9, 2, '#f8fafc', '#0f172a');
        for (let u = -7; u <= 4; u += 4) round(ctx, u, -2.6, 3, 5.2, .6, '#fbbf24');
        ctx.restore();
      }
  }

  /* --- repülők és hajók --- */
  let seen = [0, 0, 0, 0];       // a képernyőn látható terület világkoordinátákban
  const sees = (x, y, m = 0) => x > seen[0] - m && y > seen[1] - m && x < seen[2] + m && y < seen[3] + m;

  function planeShape(ctx, big, color, shadow) {
    const k = big ? 1 : .56, body = shadow || '#f8fafc', wing = shadow || '#dbe3ec', edge = shadow || 'rgba(30,41,59,.55)';
    ctx.scale(k, k);
    ctx.lineWidth = .8;
    ctx.lineJoin = 'round';
    const shape = (pts, fill) => {
      ctx.beginPath();
      pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.closePath();
      ctx.fillStyle = fill; ctx.fill();
      if (!shadow) { ctx.strokeStyle = edge; ctx.stroke(); }
    };
    for (const s of [1, -1]) {
      shape([[6, 2 * s], [-7, 23 * s], [-12, 23 * s], [-5, 2 * s]], wing);
      shape([[-17, 1.5 * s], [-22, 8 * s], [-25, 8 * s], [-22, 1.5 * s]], shadow || color);
      round(ctx, -3, 9 * s - 1.8, 8, 3.6, 1.6, shadow || '#64748b');
    }
    round(ctx, -23, -3.1, 46, 6.2, 3.1, body, shadow ? null : edge);
    if (shadow) return;
    round(ctx, 16.5, -2, 3.2, 4, 1.4, GLASS);
    rect(ctx, -25, -.8, 9, 1.6, color);
    for (let u = -13; u < 14; u += 3) for (const v of [-2.3, 1.5]) rect(ctx, u, v, 1.3, .8, '#64748b');
  }
  function planes(ctx, z, dark) {
    const blink = performance.now() % 1200 < 140;
    for (const p of Ports.planes) {
      const alt = p.alt || 0, up = alt * .55;            // a magasság felfelé tolja a képet, az árnyék a földön marad
      if (!sees(p.x, p.y, 60 + up)) continue;
      const grow = 1 + alt / 700;
      ctx.save();
      ctx.globalAlpha = .26 * (1 - Math.min(.6, alt / 800));
      ctx.translate(p.x + 2 + alt * .35, p.y + 3 + alt * .25);
      ctx.rotate(p.angle);
      planeShape(ctx, p.big, null, '#0f172a');
      ctx.restore();
      ctx.save();
      ctx.translate(p.x, p.y - up);
      ctx.scale(grow, grow);
      ctx.rotate(p.angle);
      if (dark > .35 && p.phase !== 'parked') { ctx.globalAlpha = dark * .7; beam(ctx, 6, 0, 0, 6); ctx.globalAlpha = 1; }
      planeShape(ctx, p.big, p.color);
      if (dark > .3 || p.phase !== 'parked') {
        circle(ctx, -10, 23, 1.2, '#22c55e'); circle(ctx, -10, -23, 1.2, '#ef4444');
        if (blink) circle(ctx, -4, 0, 2, '#fff');
      }
      ctx.restore();
    }
  }

  function shipShape(ctx, s, dark) {
    const L = s.cargo ? 84 : 66, B = s.cargo ? 17 : 15;
    const hull = (grow, fill) => {
      const l = L / 2 + grow, b = B / 2 + grow;
      ctx.beginPath();
      ctx.moveTo(l, 0); ctx.quadraticCurveTo(l - 7, -b, l - 18, -b); ctx.lineTo(-l + 3, -b); ctx.quadraticCurveTo(-l, -b, -l, -b + 3);
      ctx.lineTo(-l, b - 3); ctx.quadraticCurveTo(-l, b, -l + 3, b); ctx.lineTo(l - 18, b); ctx.quadraticCurveTo(l - 7, b, l, 0);
      ctx.fillStyle = fill; ctx.fill();
    };
    hull(0, s.cargo ? '#7f1d1d' : s.color);
    hull(-1.8, s.cargo ? '#9ca3af' : '#f8fafc');
    if (s.cargo) {
      const colors = ['#1d4ed8', '#dc2626', '#0f766e', '#d97706', '#7c3aed', '#e5e7eb'];
      for (let c = 0; c < 6; c++) for (let r = 0; r < 3; r++) rect(ctx, -22 + c * 8.4, -6.3 + r * 4.3, 7.8, 3.9, colors[(s.seed + c * 5 + r * 3) % 6], 'rgba(0,0,0,.3)');
      round(ctx, -37, -6, 11, 12, 1.5, '#f8fafc', 'rgba(0,0,0,.35)');
      rect(ctx, -28.5, -5, 1.8, 10, dark > .4 ? '#ffe9a8' : GLASS);
    } else {
      round(ctx, -25, -5, 40, 10, 3, '#e2e8f0', 'rgba(0,0,0,.25)');
      round(ctx, -19, -3.4, 26, 6.8, 2, '#fff', 'rgba(0,0,0,.2)');
      for (let u = -23; u < 12; u += 3.4) for (const v of [-4.5, 3.2]) rect(ctx, u, v, 2, 1.3, dark > .4 ? '#ffe9a8' : '#7dd3fc');
      rect(ctx, 11, -3.5, 2, 7, GLASS);
      circle(ctx, -11, 0, 2.6, s.color);
    }
  }
  function ships(ctx, z, dark) {
    const near = Ports.ships.concat(Ferry.boats).filter(s => sees(s.x, s.y, 110));
    if (!near.length) return;
    for (const s of near) {
      const moving = s.phase !== 'docked';
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      if (s.ferry) ctx.scale(.52, .62);
      if (moving && z > .4) {                         // hullámzó nyomdokvíz
        ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
        ctx.beginPath();
        for (const side of [1, -1]) {
          ctx.moveTo(26, 8 * side); ctx.lineTo(-34, 17 * side);
          for (let n = 0; n < 3; n++) { const u = -46 - ((performance.now() / 45 + n * 14) % 42); ctx.moveTo(u, 2 * side); ctx.lineTo(u - 6, 7 * side); }
        }
        ctx.stroke();
      }
      ctx.save(); if (!s.ferry) { ctx.rotate(-s.angle); ctx.translate(3, 4); ctx.rotate(s.angle); } else ctx.translate(2, 3); ctx.globalAlpha = .22; round(ctx, -38, -8, 74, 16, 7, '#0b2545'); ctx.restore();
      shipShape(ctx, s, dark);
      ctx.restore();
    }
    // a hajók a hidak alatt haladnak: a közeli hídszakaszok az alapréteg képével kerülnek föléjük
    const clip = new Path2D();
    let any = false;
    for (const [x, y, ux, uy, len, w] of railPaths().decks) {
      if (!near.some(s => Math.abs(s.x - x) < 95 && Math.abs(s.y - y) < 95)) continue;
      const nx = -uy * w, ny = ux * w, ex = x + ux * len, ey = y + uy * len, o = 1.5;
      clip.moveTo(x - ux * o + nx, y - uy * o + ny); clip.lineTo(ex + ux * o + nx, ey + uy * o + ny); clip.lineTo(ex + ux * o - nx, ey + uy * o - ny); clip.lineTo(x - ux * o - nx, y - uy * o - ny);
      clip.closePath();
      any = true;
    }
    if (!any || !base.blit) return;
    ctx.save();
    ctx.clip(clip);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(base.canvas, ...base.blit);
    ctx.restore();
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
    for (const key of state.roads.keys())
      if (City.wet(key)) { Curves.trace(roadDeck, key); piers.push(key); wide = Math.max(wide, City.widthOf(key)); }
    // hídszakaszok a hajók fölé rajzoláshoz: kezdőpont, irány, hossz, fél szélesség
    const decks = [], deck = (key, w) => {
      const i = key >> 2, [dx, dy] = DIRS[key & 3], len = Math.hypot(dx, dy);
      decks.push([(i % City.W + .5) * CELL, ((i / City.W | 0) + .5) * CELL, dx / len, dy / len, len * CELL, w / 2]);
    };
    for (const key of state.rails) if (City.wet(key)) deck(key, 17);
    for (const key of state.paths) if (City.wet(key)) deck(key, 7);
    for (const key of state.roads.keys()) if (City.wet(key)) deck(key, (wide || 8) + (Curves.arc(key) ? 19 : 7));
    return (railCache = { track, roadDeck, railDeck, decks, piers, width: wide || 8 });
  }

  function bridges(ctx) {
    const { roadDeck, railDeck, piers, width } = railPaths();
    if (!piers.length) return;
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    for (const [deck, w] of [[roadDeck, width + 7], [railDeck, 17]]) {
      ctx.save();
      ctx.translate(4, 6);
      ctx.strokeStyle = 'rgba(0,30,60,.25)'; ctx.lineWidth = w; ctx.stroke(deck);
      ctx.restore();
      ctx.strokeStyle = tone('#8d8f94'); ctx.lineWidth = w; ctx.stroke(deck);
      ctx.strokeStyle = tone('#cfd2d8', .6); ctx.lineWidth = w - 3; ctx.stroke(deck);
    }
    for (const key of piers) {
      const i = key >> 2;
      circle(ctx, (i % City.W + .5) * CELL, ((i / City.W | 0) + .5) * CELL, 3.5, tone('#77797f'));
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
  }
  // Sorompók a lezárt átjárókban.
  function barriers(ctx) {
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
    if (r.pts) {                                     // ívenként két nyíl, a sáv ívén
      ctx.strokeStyle = C.arrow; ctx.lineWidth = 1.1; ctx.lineCap = 'round';
      ctx.beginPath();
      r.keys.forEach((key, n) => {
        if (n % 2) return;
        const { x, y, ux, uy } = Curves.point(key, .5);
        for (const s of [1, -1]) {
          const px = x - uy * s * 7.3, py = y + ux * s * 7.3, ax = ux * s, ay = uy * s;
          ctx.moveTo(px - ax * 2.5 - ay * 2.5, py - ay * 2.5 + ax * 2.5); ctx.lineTo(px + ax * 1.5, py + ay * 1.5); ctx.lineTo(px - ax * 2.5 + ay * 2.5, py - ay * 2.5 - ax * 2.5);
        }
      });
      ctx.stroke();
      return;
    }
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
        // a körforgalom és a felüljáró szélesebb, a felirat azt is kerülje el
        if (state.roundabouts.size || state.overpasses.size) for (let k = Math.ceil(t - half - 1); k <= Math.floor(t + half + 1) && free; k++) { const n = idx(x + dx * k, y + dy * k); free = !state.roundabouts.has(n) && !state.overpasses.has(n); }
        if (free) return t / r.n;
      }
    return null;
  }

  // A feliratok helye; ugyanaz a név egy utcán csak kellő távolságban ismétlődik.
  const LABEL_GAP = CELL * 16;
  let labelCache = null, labelRuns = null;
  const labelFont = t => t === 'highway' ? 'bold 9px Roboto, Arial, sans-serif' : `500 ${t === 'street' ? 7 : 8.5}px Roboto, Arial, sans-serif`;
  function labelSpots(ctx) {
    const { roads } = runs();
    if (labelRuns === roads) return labelCache;
    labelRuns = roads;
    labelCache = [];
    const placed = new Map();
    for (const r of ROAD_KEYS.flatMap(t => roads[t].filter(r => !r.pts)).sort((a, b) => b.n - a.n || a.key - b.key)) {
      const highway = r.type === 'highway', name = Streets.nameOf(r.key), id = Streets.idOf(r.key);
      ctx.font = labelFont(r.type);
      const at = freeSpot(r, highway ? 20 : ctx.measureText(name).width);
      if (at === null) continue;
      const x = r.x1 + (r.x2 - r.x1) * at, y = r.y1 + (r.y2 - r.y1) * at, mine = placed.get(id) || [];
      if (mine.some(([px, py]) => Math.hypot(px - x, py - y) < LABEL_GAP)) continue;
      mine.push([x, y]);
      placed.set(id, mine);
      let a = highway ? 0 : Math.atan2(r.y2 - r.y1, r.x2 - r.x1);
      if (a > Math.PI / 2 + .01) a -= Math.PI;
      labelCache.push({ x, y, a, name, type: r.type });
    }
    for (const r of ROAD_KEYS.flatMap(t => roads[t].filter(r => r.pts))) bowed(ctx, r, placed);
    return labelCache;
  }
  // Íven a betűk egyenként követik az út vonalát.
  function bowed(ctx, r, placed) {
    const key = r.keys[r.keys.length >> 1], name = Streets.nameOf(key), id = Streets.idOf(key), highway = r.type === 'highway';
    let pts = r.pts;
    if (pts[0][0] > pts[pts.length - 1][0] + .01) pts = [...pts].reverse();
    const cum = [0];
    for (let n = 1; n < pts.length; n++) cum.push(cum[n - 1] + Math.hypot(pts[n][0] - pts[n - 1][0], pts[n][1] - pts[n - 1][1]));
    ctx.font = labelFont(r.type);
    const total = cum[cum.length - 1], width = highway ? 20 : ctx.measureText(name).width;
    if (total < width + 16) return;
    let n = 1;
    const spot = s => {
      while (n < pts.length - 1 && cum[n] < s) n++;
      const [ax, ay] = pts[n - 1], [bx, by] = pts[n], t = (s - cum[n - 1]) / (cum[n] - cum[n - 1]);
      return { x: ax + (bx - ax) * t, y: ay + (by - ay) * t, a: Math.atan2(by - ay, bx - ax) };
    };
    const chars = highway ? null : [...name].map((c, k) => { const w = ctx.measureText(name.slice(0, k)).width; return { c, ...spot((total - width) / 2 + w + ctx.measureText(c).width / 2) }; });
    n = 1;
    const middle = spot(total / 2), mine = placed.get(id) || [];
    if (mine.some(([px, py]) => Math.hypot(px - middle.x, py - middle.y) < LABEL_GAP)) return;
    placed.set(id, [...mine, [middle.x, middle.y]]);
    labelCache.push({ x: middle.x, y: middle.y, a: 0, name, type: r.type, chars });
  }
  function labels(ctx, x0, y0, x1, y1) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const { x, y, a, name, type, chars } of labelSpots(ctx)) {
      if (x < (x0 - 6) * CELL || y < (y0 - 6) * CELL || x > (x1 + 7) * CELL || y > (y1 + 7) * CELL) continue;
      ctx.font = labelFont(type);
      if (chars) {
        ctx.strokeStyle = C.halo; ctx.lineWidth = 2.5; ctx.fillStyle = C.label;
        for (const draw of ['strokeText', 'fillText']) for (const q of chars) { ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.a); ctx[draw](q.c, 0, .5); ctx.restore(); }
        continue;
      }
      ctx.save();
      ctx.translate(x, y);
      if (type === 'highway') {
        rect(ctx, -10, -7, 20, 14, '#1a73e8', '#fff');
        ctx.fillStyle = '#fff';
      } else {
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
      const path = snowy && Seasons.snowOn(key) > .1 ? snow : icy && !Seasons.salt(key) ? ice : null;
      if (path) Curves.trace(path, key);
      if (state.potholes.has(key)) {
        for (let n = 0; n < 3; n++) {
          const p = Curves.point(key, .25 + n * .25);
          circle(ctx, p.x + (hash(key, 130 + n) - .5) * 5, p.y + (hash(key, 133 + n) - .5) * 5, 1.4 + hash(key, 136 + n) * 1.4, 'rgba(60,52,45,.8)');
        }
      }
    }
    ctx.lineCap = 'round';
    ctx.lineWidth = 8; ctx.strokeStyle = `rgba(245,249,255,${.35 + .5 * state.snow})`; ctx.stroke(snow);
    ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(150,205,245,.45)'; ctx.stroke(ice);
  }

  const calmSky = matchMedia('(prefers-reduced-motion: reduce)').matches;   // villanás nélkül
  // Lehulló hó, eső, levelek, szirmok és köd a képernyő koordinátáiban.
  function sky(ctx, width, height, dark) {
    const t = performance.now() / 1000, w = Seasons.weather, season = Seasons.season(), gale = Disasters.storm;
    if (gale) rect(ctx, 0, 0, width, height, 'rgba(25,32,52,.28)');
    const drift = (n, salt, speed, sway) => [
      ((hash(n, salt) * width + Math.sin(t + n) * sway + t * speed * .25) % (width + 20)) - 10,
      ((hash(n, salt + 1) * height + t * speed * (.8 + hash(n, salt + 2) * .5)) % (height + 20)) - 10,
    ];
    if (w === 'rain' || w === 'storm') {
      ctx.strokeStyle = dark > .5 ? 'rgba(160,190,230,.35)' : 'rgba(70,110,170,.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let n = 0; n < (gale ? 420 : w === 'storm' ? 260 : 150); n++) {
        const [x, y] = drift(n, 140, 620, 0);
        ctx.moveTo(x, y); ctx.lineTo(x - (gale ? 12 : 3), y - 11);
      }
      ctx.stroke();
      if (w === 'storm' && !calmSky && t % (gale ? 4.5 : 7) < .12) rect(ctx, 0, 0, width, height, 'rgba(255,255,255,.3)');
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
    const color = p.rgb || { ok: '34,197,94', warn: '245,158,11', bad: '239,68,68' }[p.status];
    const x = p.x * CELL, y = p.y * CELL, w = p.w * CELL, h = p.h * CELL;
    ctx.fillStyle = `rgba(${color},.25)`; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = `rgb(${color})`; ctx.lineWidth = 3 / z;
    ctx.setLineDash([8 / z, 5 / z]); ctx.strokeRect(x, y, w, h); ctx.setLineDash([]);
    if (p.unlinked) {                                      // nyíl mutatja, merre néz a bejárat
      const [fx, fy] = Lots.FRONT[p.dir], cx = x + w / 2 + fx * w / 2, cy = y + h / 2 + fy * h / 2, r = Math.max(8, 9 / z);
      ctx.beginPath(); ctx.moveTo(cx + fx * r * 1.3, cy + fy * r * 1.3); ctx.lineTo(cx + fy * r, cy + fx * r); ctx.lineTo(cx - fy * r, cy - fx * r); ctx.closePath();
      ctx.fillStyle = `rgb(${color})`; ctx.fill();
    }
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
      const pts = p.points || City.line(p.a, p.b);
      ctx.beginPath();
      for (const [x, y] of Curves.smooth(pts)) ctx.lineTo(x, y);
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.lineWidth = p.width;
      ctx.strokeStyle = p.color || '#1a73e8';
      ctx.stroke();
      if (p.arrows && pts.length > 1) {                 // egyirányúsítás: fehér nyilak a húzás irányába
        ctx.globalAlpha = 1; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let n = 1; n < pts.length; n++) {
          const [ax, ay] = pts[n - 1], [bx, by] = pts[n], len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len;
          const mx = ((ax + bx) / 2 + .5) * CELL, my = ((ay + by) / 2 + .5) * CELL;
          ctx.moveTo(mx - ux * 2 - uy * 3, my - uy * 2 + ux * 3); ctx.lineTo(mx + ux * 2, my + uy * 2); ctx.lineTo(mx - ux * 2 + uy * 3, my - uy * 2 - ux * 3);
        }
        ctx.stroke();
      }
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

  let aid = null;                      // domborzateszközökhöz: magasság vagy árvízveszély
  let resources = false;               // farm, erdészet, bánya lerakásakor a természeti kincsek látszanak
  let wards = false;                   // kerület-eszköz: a kerületek mindig látszanak
  let layer = null, deep = false;      // deep: metróépítés közben is a felszín alatti nézet látszik
  return { draw, sees, set aid(v) { aid = v; }, set wards(v) { wards = v; }, set resources(v) { resources = v; }, set deep(v) { deep = v; }, get deep() { return deep || layer === 'metro'; }, vehicle: drawVehicle, set effects(v) { effects = v; }, invalidate() { base.version = -1; }, get layer() { return layer; }, set layer(v) { layer = v; } };
})();
