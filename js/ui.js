'use strict';
/* Kezelőfelület: eszköztár, egér/érintés, menü, mentés. */
(() => {
  const { W, H, CELL, ROADS, ZONES, state } = City;
  const AUTOSAVE_KEY = 'citysimulator-autosave';
  const SEEN_KEY = 'citysimulator-seen-version';
  const $ = id => document.getElementById(id);
  const canvas = $('map'), ctx = canvas.getContext('2d'), toolbar = $('toolbar');

  const TOOLS = [
    { id: 'pan', key: '0', label: 'Mozgatás', icon: '✋', hint: 'Húzd a térképet' },
    null,
    { id: 'street', key: '1', road: true },
    { id: 'side', key: '2', road: true },
    { id: 'big', key: '3', road: true },
    { id: 'main', key: '4', road: true },
    { id: 'multilane', key: '5', road: true },
    { id: 'highway', key: '6', road: true },
    { id: 'walk', key: '7', label: 'Járda', road: true },
    null,
    { id: 'res', key: '8', zone: true, label: 'Lakó' },
    { id: 'com', key: '9', zone: true, label: 'Üzleti' },
    { id: 'ind', key: 'r', zone: true, label: 'Gyár' },
    null,
    { id: 'erase', key: 'e', label: 'Bontás', icon: '🧹', hint: 'Húzd végig a bontandó elemeken' },
  ].map(t => t && Object.assign(t, {
    label: t.label || ROADS[t.id].name,
    hint: t.hint || (t.road ? 'Húzd a térképen a vonal megrajzolásához' : 'Húzz téglalapot a zóna kijelöléséhez'),
  }));

  const view = { x: W * CELL / 2, y: H * CELL / 2, zoom: 1.2 };
  let width = 0, height = 0, dpr = 1;
  let tool = TOOLS.find(t => t && t.id === 'side');
  let drag = null;            // folyamatban lévő egy-mutatós művelet
  let pinch = null;
  let spaceDown = false;
  let paused = false, speed = 1;
  let followed = null;        // követett autó
  const pointers = new Map();

  /* --- kirajzolás és animációs ciklus --- */
  let dirty = true;
  function redraw() { dirty = true; }

  let last = null, hudTimer = 0, saveTimer = 0;
  function frame(t) {
    requestAnimationFrame(frame);
    const dt = last === null ? 0 : Math.min(.1, (t - last) / 1000);
    last = t;
    if (!paused) Sim.update(dt * speed);
    state.time = Sim.minutes;
    if (followed) updateFollow();
    if ((hudTimer += dt) > .25) { hudTimer = 0; updateHud(); }
    if ((saveTimer += dt) > 10) { saveTimer = 0; autosave(); }
    if (paused && !dirty && !followed) return;
    dirty = false;
    let preview = null;
    if (drag && drag.kind === 'line') preview = { kind: 'line', a: drag.a, b: drag.b, width: tool.id === 'walk' ? 6 : ROADS[tool.id].width };
    if (drag && drag.kind === 'rect') preview = { kind: 'rect', a: drag.a, b: drag.b, color: ZONES[tool.id].edge };
    Renderer.draw(ctx, view, width, height, dpr, preview, followed);
    updateScale();
  }

  const setText = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };
  function updateHud() {
    Sim.sync();
    const d = Sim.stats(), fmt = n => n.toLocaleString('hu-HU');
    setText('statPop', fmt(d.population));
    setText('statJobs', fmt(d.jobs));
    setText('statCars', fmt(d.cars));
    setText('statRoad', (d.meters / 1000).toLocaleString('hu-HU', { maximumFractionDigits: 1 }) + ' km');
    const m = Math.floor(Sim.minutes), night = Sim.darkness() > .5;
    setText('time', String(m / 60 | 0).padStart(2, '0') + ':' + String(m % 60 - m % 5).padStart(2, '0'));
    setText('dayNight', night ? '🌙' : '☀️');
    document.body.classList.toggle('night', night);
  }

  /* --- autó követése --- */
  const PLACE = { home: 'Otthonról', work: 'Munkahelyről', shop: 'Üzletből' };
  function describe(car) {
    const b = Sim.buildings.get(car.dest);
    const to = car.toType === 'home' ? 'haza' : b && b.type === 'ind' ? 'a gyárba' : b && car.toType === 'shop' ? 'vásárolni' : 'az üzletbe';
    return `🚗 ${PLACE[car.fromType]} ${to}`;
  }
  function follow(car) {
    followed = car;
    view.zoom = Math.max(view.zoom, 2);
    $('followText').textContent = describe(car);
    $('follow').hidden = false;
    redraw();
  }
  function stopFollow() {
    followed = null;
    $('follow').hidden = true;
    redraw();
  }
  function updateFollow() {
    if (followed.done) { stopFollow(); hint('Az autó megérkezett'); return; }
    view.x = followed.x;
    view.y = followed.y;
  }
  $('followStop').addEventListener('click', stopFollow);
  $('followCar').addEventListener('click', () => {
    if (!Sim.cars.length) { hint('Most nincs autó az úton. Kell lakózóna, üzleti vagy gyárzóna és összekötő út.', 4000); return; }
    // a leghosszabb hátralévő úttal rendelkezők közül választ, hogy legyen mit követni
    const best = [...Sim.cars].filter(c => c !== followed).sort((a, b) => (b.pts.length - b.seg) - (a.pts.length - a.seg)).slice(0, 5);
    follow(best[Math.random() * best.length | 0] || followed);
  });
  function carAt(px, py) {
    const p = toWorld(px, py), limit = Math.max(8, 16 / view.zoom);
    let found = null, best = limit;
    for (const car of Sim.cars) {
      const d = Math.hypot(car.x - p.x, car.y - p.y);
      if (d < best) { found = car; best = d; }
    }
    return found;
  }

  /* --- idő --- */
  $('pause').addEventListener('click', () => {
    paused = !paused;
    $('pause').setAttribute('aria-pressed', String(paused));
    $('pause').textContent = paused ? '▶' : '⏸';
    redraw();
  });
  $('speed').addEventListener('click', () => {
    speed = speed === 4 ? 1 : speed * 2;
    $('speed').textContent = speed + '×';
  });
  $('dayNight').addEventListener('click', () => {
    Sim.setTime(Sim.darkness() > .5 ? 390 : 1100);
    state.time = Sim.minutes;
    updateHud();
    redraw();
  });

  function updateScale() {
    const perMeter = CELL * view.zoom / City.METERS_PER_CELL;
    const meters = [20, 50, 100, 200, 500, 1000].find(m => m * perMeter >= 50) || 1000;
    const span = $('scale').firstElementChild;
    span.style.width = meters * perMeter + 'px';
    span.textContent = meters >= 1000 ? meters / 1000 + ' km' : meters + ' m';
  }

  let autosaveTimer = null;
  function changed() {
    $('undo').disabled = !City.canUndo();
    $('redo').disabled = !City.canRedo();
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(autosave, 500);
    updateHud();
    redraw();
  }
  function autosave() {
    try { localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(City.serialize())); } catch (e) { /* privát mód / betelt tár */ }
  }

  let hintTimer = null;
  function hint(text, ms = 2500) {
    const el = $('hint');
    el.textContent = text;
    el.classList.remove('off');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => el.classList.add('off'), ms);
  }

  /* --- eszköztár --- */
  function icon(t) {
    const c = document.createElement('canvas');
    c.width = 80; c.height = 64;
    const g = c.getContext('2d');
    g.scale(2, 2);
    const seg = (w, color, dash) => {
      g.beginPath(); g.moveTo(5, 27); g.lineTo(35, 5);
      g.lineWidth = w; g.strokeStyle = color; g.lineCap = dash ? 'butt' : 'round';
      g.setLineDash(dash || []); g.stroke(); g.setLineDash([]);
    };
    if (t.id === 'walk') {
      seg(8, '#b6bcc4'); seg(6, '#eceef1'); seg(1.5, '#80868b', [2, 4]);
    } else if (t.road) {
      const r = ROADS[t.id], w = r.width * .75;
      seg(w + 3, r.casing); seg(w, r.fill);
      if (t.id === 'big') seg(1, '#dadce0', [5, 4]);
      if (t.id === 'main') seg(1.2, '#f2b63c');
      if (t.id === 'multilane') { seg(9, '#fff', [4, 4]); seg(7, r.fill); seg(1.5, '#d18e0b'); }
      if (t.id === 'highway') { seg(4, '#fff4e5'); seg(2, '#5f9e6e'); }
    } else if (t.zone) {
      const z = ZONES[t.id];
      g.fillStyle = z.tint; g.strokeStyle = z.edge; g.lineWidth = 2;
      g.setLineDash([4, 3]); g.fillRect(4, 3, 32, 26); g.strokeRect(4, 3, 32, 26); g.setLineDash([]);
      g.font = '17px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#000';
      g.fillText({ res: '🏠', com: '🏬', ind: '🏭' }[t.id], 20, 17);
    } else {
      g.font = '22px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(t.icon, 20, 17);
    }
    return c;
  }

  for (const t of TOOLS) {
    if (!t) { toolbar.appendChild(Object.assign(document.createElement('div'), { className: 'sep' })); continue; }
    const b = document.createElement('button');
    b.className = 'tool';
    b.dataset.tool = t.id;
    b.title = `${t.label} (${t.key.toUpperCase()})`;
    const label = document.createElement('span');
    label.textContent = t.label;
    b.append(icon(t), label);
    b.addEventListener('click', () => select(t));
    toolbar.appendChild(b);
  }

  function select(t) {
    cancelDrag();
    tool = t;
    for (const b of toolbar.querySelectorAll('.tool')) b.setAttribute('aria-pressed', b.dataset.tool === t.id);
    toolbar.querySelector(`[data-tool="${t.id}"]`).scrollIntoView({ block: 'nearest', inline: 'nearest' });
    canvas.style.cursor = t.id === 'pan' ? 'grab' : 'crosshair';
    hint(`${t.label}: ${t.hint}`);
  }
  toolbar.addEventListener('wheel', e => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { toolbar.scrollLeft += e.deltaY; e.preventDefault(); }
  }, { passive: false });

  /* --- nézet --- */
  const toWorld = (px, py) => ({ x: view.x + (px - width / 2) / view.zoom, y: view.y + (py - height / 2) / view.zoom });
  const toCell = e => {
    const p = toWorld(e.clientX, e.clientY);
    return {
      x: Math.min(W - 1, Math.max(0, Math.floor(p.x / CELL))),
      y: Math.min(H - 1, Math.max(0, Math.floor(p.y / CELL))),
    };
  };
  function clampView() {
    view.x = Math.min(W * CELL, Math.max(0, view.x));
    view.y = Math.min(H * CELL, Math.max(0, view.y));
  }
  function zoomAt(px, py, factor) {
    if (followed) { px = width / 2; py = height / 2; }
    const before = toWorld(px, py);
    view.zoom = Math.min(4, Math.max(.25, view.zoom * factor));
    const after = toWorld(px, py);
    view.x += before.x - after.x;
    view.y += before.y - after.y;
    clampView();
    redraw();
  }

  function resize() {
    dpr = window.devicePixelRatio || 1;
    width = window.innerWidth; height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    redraw();
  }

  /* --- mutató-események --- */
  function cancelDrag() {
    if (drag && drag.kind === 'erase') { City.cancel(); changed(); }
    drag = null;
    redraw();
  }

  canvas.addEventListener('pointerdown', e => {
    e.preventDefault();
    closeMenu();
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {       // második ujj: rajzolás helyett csippentés
      cancelDrag();
      pinch = pinchInfo();
      return;
    }
    if (pointers.size > 2) return;
    const car = tool.id !== 'erase' && e.button === 0 ? carAt(e.clientX, e.clientY) : null;
    if (car) { follow(car); return; }
    if (e.button === 1 || e.button === 2 || spaceDown || tool.id === 'pan') {
      drag = { kind: 'pan', id: e.pointerId, x: e.clientX, y: e.clientY };
    } else if (e.button === 0) {
      const c = toCell(e);
      if (tool.id === 'erase') {
        City.begin();
        City.erase(c.x, c.y);
        drag = { kind: 'erase', id: e.pointerId, a: c, b: c };
        changed();
      } else {
        drag = { kind: tool.zone ? 'rect' : 'line', id: e.pointerId, a: c, b: c };
        redraw();
      }
    }
  });

  function pinchInfo() {
    const [a, b] = [...pointers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, dist: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
  }

  canvas.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size >= 2) {
      const now = pinchInfo();
      view.x -= (now.x - pinch.x) / view.zoom;
      view.y -= (now.y - pinch.y) / view.zoom;
      zoomAt(now.x, now.y, now.dist / pinch.dist);
      pinch = now;
      return;
    }
    if (!drag || drag.id !== e.pointerId) return;
    if (drag.kind === 'pan') {
      if (followed && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 2) stopFollow();
      view.x -= (e.clientX - drag.x) / view.zoom;
      view.y -= (e.clientY - drag.y) / view.zoom;
      drag.x = e.clientX; drag.y = e.clientY;
      clampView();
    } else {
      const c = toCell(e);
      if (drag.kind === 'erase') {
        for (const [x, y] of City.line(drag.b, c)) City.erase(x, y);
        changed();
      }
      drag.b = c;
    }
    redraw();
  });

  function pointerEnd(e) {
    if (!pointers.delete(e.pointerId)) return;
    if (pointers.size < 2) pinch = null;
    if (!drag || drag.id !== e.pointerId) return;
    const d = drag;
    drag = null;
    if (e.type === 'pointercancel') { drag = d; cancelDrag(); return; }
    if (d.kind === 'line') {
      City.begin();
      City.addPath(City.line(d.a, d.b), tool.id);
      City.commit();
      changed();
    } else if (d.kind === 'rect') {
      City.begin();
      City.addZone(d.a, d.b, tool.id);
      City.commit();
      changed();
    } else if (d.kind === 'erase') {
      City.commit();
      changed();
    }
  }
  canvas.addEventListener('pointerup', pointerEnd);
  canvas.addEventListener('pointercancel', pointerEnd);
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.deltaMode ? .05 : .0015)));
  }, { passive: false });

  $('zoomIn').addEventListener('click', () => zoomAt(width / 2, height / 2, 1.3));
  $('zoomOut').addEventListener('click', () => zoomAt(width / 2, height / 2, 1 / 1.3));
  const history = fn => { cancelDrag(); fn(); changed(); };
  $('undo').addEventListener('click', () => history(City.undo));
  $('redo').addEventListener('click', () => history(City.redo));

  /* --- menü, mentés, betöltés --- */
  const menu = $('menu'), menuBtn = $('menuBtn');
  function closeMenu() { menu.hidden = true; menuBtn.setAttribute('aria-expanded', 'false'); }
  menuBtn.addEventListener('click', () => {
    menu.hidden = !menu.hidden;
    menuBtn.setAttribute('aria-expanded', String(!menu.hidden));
  });
  menu.addEventListener('click', e => {
    const action = e.target.dataset.action;
    if (!action) return;
    closeMenu();
    cancelDrag();
    if (action === 'new') { $('newDialog').returnValue = ''; $('newDialog').showModal(); }
    if (action === 'save') save();
    if (action === 'load') $('fileInput').click();
    if (action === 'help') $('helpDialog').showModal();
    if (action === 'changelog') showChangelog();
  });

  /* --- változásnapló --- */
  CHANGELOG.forEach((release, n) => {
    const section = document.createElement('section');
    const title = document.createElement('h3');
    title.textContent = `${release.version} verzió` + (n === 0 ? ' (aktuális)' : '');
    const list = document.createElement('ul');
    for (const text of release.changes) list.appendChild(Object.assign(document.createElement('li'), { textContent: text }));
    section.append(title, list);
    $('changelogList').appendChild(section);
  });
  function showChangelog() {
    $('changelogDialog').showModal();
    $('changelogList').scrollTop = 0;
  }
  // Bármilyen bezárás (gomb vagy Esc) után ez a verzió látottnak számít.
  $('changelogDialog').addEventListener('close', () => {
    try { localStorage.setItem(SEEN_KEY, APP_VERSION); } catch (e) { /* privát mód */ }
  });
  function showChangelogIfNew() {
    let seen = null;
    try { seen = localStorage.getItem(SEEN_KEY); } catch (e) { /* privát mód */ }
    if (seen !== APP_VERSION) showChangelog();
  }

  // A 0.2 előtti mentések még nem tárolták a verziót: azok 0.1-esek.
  function warnIfOtherVersion(saved) {
    const version = typeof saved === 'string' ? saved.slice(0, 20) : '0.1';
    if (version === APP_VERSION) return;
    $('versionText').textContent = `Ez a mentés a(z) ${version} verzióval készült, a játék jelenlegi verziója ${APP_VERSION}.`;
    $('versionDialog').returnValue = '';
    $('versionDialog').showModal();
  }
  $('versionDialog').addEventListener('close', () => {
    if ($('versionDialog').returnValue === 'changelog') showChangelog();
  });

  $('newDialog').addEventListener('close', () => {
    const dlg = $('newDialog');
    if (dlg.returnValue !== 'ok') return;
    const form = dlg.querySelector('form');
    City.reset(form.elements.city.value.trim(), form.elements.terrain.value);
    afterReplace('Új játék indult');
  });

  function afterReplace(message) {
    stopFollow();
    Sim.reset();
    $('cityName').value = state.name;
    view.x = W * CELL / 2; view.y = H * CELL / 2;
    changed();
    hint(message);
  }

  function save() {
    const blob = new Blob([JSON.stringify(City.serialize())], { type: 'application/json' });
    const a = document.createElement('a');
    const safe = state.name.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'varos';
    a.href = URL.createObjectURL(blob);
    a.download = `${safe}-${new Date().toISOString().slice(0, 10)}.citysim.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    hint(`Mentés elkészült: ${a.download}`, 4000);
  }

  $('fileInput').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = ''; // ugyanaz a fájl újra kiválasztható legyen
    if (!file) return;
    try {
      if (file.size > 5e6) throw new Error('Túl nagy fájl.');
      const data = JSON.parse(await file.text());
      City.load(data);
      afterReplace(`Betöltve: ${state.name}`);
      warnIfOtherVersion(data.appVersion);
    } catch (err) {
      hint('Nem sikerült betölteni: ' + (err instanceof SyntaxError ? 'a fájl nem érvényes JSON.' : err.message), 5000);
    }
  });

  $('cityName').addEventListener('input', e => { state.name = e.target.value; clearTimeout(autosaveTimer); autosaveTimer = setTimeout(autosave, 500); });

  /* --- billentyűzet --- */
  window.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || document.querySelector('dialog[open]')) return;
    const k = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (k === 'z') { e.preventDefault(); history(e.shiftKey ? City.redo : City.undo); }
      if (k === 'y') { e.preventDefault(); history(City.redo); }
      if (k === 's') { e.preventDefault(); save(); }
      return;
    }
    if (k === ' ') { if (e.target.tagName !== 'BUTTON') { spaceDown = true; e.preventDefault(); } return; }
    if (k === 'escape') { cancelDrag(); closeMenu(); stopFollow(); return; }
    if (k === 'p') { $('pause').click(); return; }
    const t = TOOLS.find(t => t && t.key === k);
    if (t) select(t);
  });
  window.addEventListener('keyup', e => { if (e.key === ' ') spaceDown = false; });
  window.addEventListener('blur', () => { spaceDown = false; });
  window.addEventListener('pagehide', autosave);
  window.addEventListener('resize', resize);

  /* --- indulás --- */
  let restored = false;
  try {
    const saved = localStorage.getItem(AUTOSAVE_KEY);
    if (saved) { City.load(JSON.parse(saved)); restored = true; }
  } catch (e) { console.warn('Az automatikus mentés nem olvasható:', e); }
  if (!restored) City.reset('Új Város', 'river');
  $('cityName').value = state.name;
  Sim.reset();
  resize();
  changed();
  select(tool);
  if (restored) hint('A legutóbbi városod visszaállítva');
  requestAnimationFrame(frame);
  showChangelogIfNew();
})();
