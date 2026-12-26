'use strict';
/* Oktató mód: lépésről lépésre, minden lépés magától továbblép, ha teljesült. */
const Tutorial = (() => {
  const { state } = City;
  const KEY = 'citysimulator-tutorial';
  const $ = id => document.getElementById(id);
  const has = (...kinds) => [...state.structures.values()].some(s => kinds.includes(s.kind));
  const zones = type => [...state.lots.values()].filter(l => l.type === type).length;
  const own = () => [...state.roads.keys()].filter(k => !state.fixed.has(k)).length;

  // [azonosító, teljesült-e, kiemelendő elemek]
  const STEPS = [
    ['tutRoad', () => own() >= 8, ['[data-tab="roads"]', '[data-tool="side"]']],
    ['tutRes', () => zones('res') >= 4, ['[data-tab="zones"]', '[data-tool="res"]']],
    ['tutJobs', () => zones('com') >= 1 && zones('ind') >= 1, ['[data-tab="zones"]', '[data-tool="com"]', '[data-tool="ind"]']],
    ['tutPower', () => has('solar', 'wind', 'gas', 'coal', 'hydro', 'nuclear'), ['[data-tab="services"]', '[data-group="powerGroup"]', '[data-tool="gas"]']],
    ['tutWater', () => has('pumpGround', 'pumpRiver') && has('tower') && has('treatment', 'treatmentRiver'), ['[data-tab="services"]', '[data-group="waterGroup"]']],
    ['tutTrash', () => has('wasteDepot') && has('landfill', 'recycling'), ['[data-tab="services"]', '[data-group="wasteGroup"]']],
    ['tutBudget', () => $('budgetDialog').open || flags.budget, ['#statMoney']],
    ['tutLayers', () => flags.layers, ['#layersBtn']],
  ];
  let step = -1, flags = {}, timer = null;

  const store = value => { try { localStorage.setItem(KEY, value); } catch (e) { /* privát mód */ } };
  const seen = () => { try { return !!localStorage.getItem(KEY); } catch (e) { return false; } };

  const unmark = () => document.querySelectorAll('.pulse').forEach(e => e.classList.remove('pulse'));
  function render() {
    unmark();
    $('tutorial').hidden = step < 0;
    if (step < 0) return;
    const finished = step >= STEPS.length;
    $('tutStep').textContent = finished ? '🎉' : `🎓 ${step + 1}/${STEPS.length}`;
    $('tutText').textContent = I18N.t(finished ? 'tutDone' : STEPS[step][0]);
    $('tutSkip').textContent = I18N.t(finished ? 'ok' : 'tutQuit');
    if (!finished) for (const selector of STEPS[step][2]) document.querySelector(selector)?.classList.add('pulse');
  }
  function check() {
    if (step < 0 || step >= STEPS.length) return;
    let moved = false;
    while (step < STEPS.length && STEPS[step][1]()) { step++; moved = true; }
    if (moved) { if (step >= STEPS.length) store('done'); render(); Sound.play('goal'); }
    else for (const selector of STEPS[step][2]) document.querySelector(selector)?.classList.add('pulse');
  }
  function start() {
    step = 0;
    flags = {};
    clearInterval(timer);
    timer = setInterval(check, 700);
    render();
  }
  function stop() {
    if (step >= 0) store('done');
    step = -1;
    clearInterval(timer);
    render();
  }
  $('tutSkip').addEventListener('click', stop);
  // a koppintással teljesülő lépések
  document.addEventListener('click', e => {
    if (e.target.closest('#statMoney')) flags.budget = true;
    if (e.target.closest('#layersBtn')) flags.layers = true;
  });

  return { start, stop, render, seen, get step() { return step; } };
})();
