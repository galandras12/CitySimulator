'use strict';
/* Hibajelentés: műveletnapló, hibafigyelés és előre kitöltött GitHub Issue.
   A repó publikus: városnév, fájlnév és helyi elérési út nem kerülhet a jelentésbe. */
const Report = (() => {
  const REPO = 'https://github.com/galandras12/CitySimulator';
  const LOG_KEY = 'citysimulator-log';
  const MAX_ENTRIES = 80, MAX_ERRORS = 10;
  const MAX_URL = 7500;           // e fölött a GitHub elutasíthatja a kérést

  let entries = [], errors = [];
  try {
    const saved = JSON.parse(localStorage.getItem(LOG_KEY));
    if (Array.isArray(saved.entries)) entries = saved.entries;
    if (Array.isArray(saved.errors)) errors = saved.errors;
  } catch (e) { /* még nincs napló */ }

  function persist() {
    try { localStorage.setItem(LOG_KEY, JSON.stringify({ entries, errors })); } catch (e) { /* privát mód / betelt tár */ }
  }
  const stamp = () => new Date().toISOString().slice(5, 19).replace('T', ' ');

  // merge: az azonos, egymás utáni műveletek (nagyítás, mozgatás) egy bejegyzésbe olvadnak
  function log(action, detail = '', merge = false) {
    const last = entries[entries.length - 1];
    if (merge && last && last.a === action) Object.assign(last, { t: stamp(), d: detail, n: (last.n || 1) + 1 });
    else entries.push({ t: stamp(), a: action, d: detail });
    if (entries.length > MAX_ENTRIES) entries.splice(0, entries.length - MAX_ENTRIES);
    persist();
  }

  // A helyi elérési utak (felhasználónév!) kiszűrése a hibaüzenetekből.
  const clean = text => String(text).replace(/(file|https?):\/\/\S*?\/(js|css)\//g, '$2/').replace(/(file:\/\/)\S+/g, '$1…').slice(0, 700);

  function error(message, stack) {
    const item = { t: stamp(), v: APP_VERSION, m: clean(message), s: clean(stack || '').split('\n').slice(0, 6).join('\n') };
    const same = errors.find(e => e.m === item.m && e.s === item.s);
    if (same) { same.n = (same.n || 1) + 1; same.t = item.t; persist(); return; }
    errors.push(item);
    if (errors.length > MAX_ERRORS) errors.shift();
    log('ERROR', item.m);
  }
  window.addEventListener('error', e => error(e.message, e.error && e.error.stack || `${e.filename}:${e.lineno}:${e.colno}`));
  window.addEventListener('unhandledrejection', e => error('Unhandled rejection: ' + (e.reason && e.reason.message || e.reason), e.reason && e.reason.stack));

  const logLine = e => `${e.t}  ${e.a}${e.n > 1 ? ` ×${e.n}` : ''}${e.d ? '  ' + e.d : ''}`;

  // state: a játék aktuális adatai; limit nélkül a teljes napló kerül bele
  function compose(description, state, logCount = entries.length) {
    const fence = '```';
    const table = obj => Object.entries(obj).map(([k, v]) => `- **${k}:** ${typeof v === 'object' ? JSON.stringify(v) : v}`).join('\n');
    const errorText = errors.length
      ? errors.map(e => `${e.t} (v${e.v})${e.n > 1 ? ` ×${e.n}` : ''} ${e.m}\n${e.s}`).join('\n\n')
      : 'none captured';
    const shown = entries.slice(-logCount);
    return [
      '## Leírás / Description',
      description.trim() || '_(nincs leírás / no description)_',
      '## Verzió / Version', table(state.version),
      '## Környezet / Environment', table(state.env),
      '## Játékállapot / Game state', table(state.game),
      '## JavaScript hibák / errors', fence + 'text', errorText.replaceAll(fence, "'''"), fence,
      `## Utolsó lépések / Last actions (UTC, ${shown.length}/${entries.length}, newest last)`,
      fence + 'text', shown.map(logLine).join('\n').replaceAll(fence, "'''"), fence,
      '',
      '_Cell coordinates are map grid squares (x,y). Attach the save file (.citysim.json) to reproduce._',
    ].join('\n');
  }

  // A link hossza korlátos: ha kell, a legrégebbi lépések maradnak le.
  function issueUrl(description, state) {
    const line = description.trim().split('\n')[0].slice(0, 70);
    const title = `[Bug v${APP_VERSION}] ${line}`;
    const make = body => `${REPO}/issues/new?labels=bug&title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
    let count = entries.length, url = make(compose(description, state, count));
    while (url.length > MAX_URL && count > 1) {
      count = Math.floor(count * .85);
      url = make(compose(description, state, count));
    }
    // végső esetben a leírás rövidül (a teljes szöveg a "másolás" gombbal küldhető)
    for (let text = description; url.length > MAX_URL && text.length > 50;) {
      text = text.slice(0, Math.floor(text.length * .85));
      url = make(compose(text + '…', state, 1));
    }
    return url;
  }

  return { log, compose, issueUrl };
})();
