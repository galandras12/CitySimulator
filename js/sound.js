'use strict';
/* Hang: minden a böngészőben szintetizálódik (Web Audio), nincsenek hangfájlok. */
const Sound = (() => {
  const KEY = 'citysimulator-sound';
  let ctx = null, master, musicGain, traffic, rain, wind, timer = null, nextChord = 0, chord = 0, nextChirp = 0, nextSiren = 0;
  let settings = { effects: true, music: false };
  try { settings = { ...settings, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) { /* privát mód */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* privát mód */ } };

  function noise(type, frequency) {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) { last = (last + .06 * (Math.random() * 2 - 1)) / 1.02; data[i] = type === 'brown' ? last * 3 : Math.random() * 2 - 1; }
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = true;
    filter.type = type === 'brown' ? 'lowpass' : 'bandpass';
    filter.frequency.value = frequency;
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(master);
    source.start();
    return gain;
  }
  // A böngészők csak felhasználói művelet után engedik a hangot.
  function unlock() {
    if (!ctx) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      ctx = new Audio();
      master = ctx.createGain();
      master.gain.value = .5;
      master.connect(ctx.destination);
      musicGain = ctx.createGain();
      musicGain.gain.value = .12;
      musicGain.connect(master);
      traffic = noise('brown', 320);
      rain = noise('white', 2600);
      wind = noise('brown', 700);
      timer = setInterval(ambience, 400);
    }
    if (ctx.state === 'suspended' && !document.hidden) ctx.resume();
  }

  function tone(frequency, start, length, volume, type = 'sine', output = master) {
    const osc = ctx.createOscillator(), gain = ctx.createGain(), at = ctx.currentTime + start;
    osc.type = type;
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + Math.min(.05, length / 4));
    gain.gain.exponentialRampToValueAtTime(.0001, at + length);
    osc.connect(gain).connect(output);
    osc.start(at);
    osc.stop(at + length + .02);
  }
  const EFFECTS = {
    click: () => tone(660, 0, .07, .12, 'triangle'),
    build: () => { tone(220, 0, .12, .3, 'square'); tone(330, .08, .14, .2, 'square'); },
    error: () => { tone(180, 0, .16, .25, 'sawtooth'); tone(140, .12, .2, .25, 'sawtooth'); },
    alarm: () => { for (let i = 0; i < 4; i++) tone(i % 2 ? 494 : 392, i * .32, .34, .16, 'square'); },
    horn: () => { tone(98, 0, 1.5, .1, 'sawtooth'); tone(147, 0, 1.5, .06, 'triangle'); },
    jet: () => { for (let i = 0; i < 8; i++) tone(120 + i * 32, i * .22, .5, .035, 'sawtooth'); },
    goal: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * .11, .35, .22, 'triangle')),
  };
  function play(name) {
    if (!settings.effects || !ctx || ctx.state !== 'running') return;
    EFFECTS[name]?.();
  }

  const CHORDS = [[220, 277, 330], [196, 247, 294], [175, 220, 262], [196, 247, 330]];
  function ambience() {
    if (!ctx || ctx.state !== 'running') return;
    const set = (node, v) => node.gain.setTargetAtTime(v, ctx.currentTime, .8);
    const on = settings.effects && typeof Sim !== 'undefined';
    const night = on ? Sim.darkness() > .5 : false, weather = on ? Seasons.weather : 'clear';
    const driving = on ? Sim.movers.length : 0;
    set(traffic, on ? Math.min(.35, driving / 260) : 0);
    set(rain, on && (weather === 'rain' || weather === 'storm') ? (weather === 'storm' ? .12 : .07) : 0);
    set(wind, on && (weather === 'snow' || weather === 'storm' || Seasons.season() === 'winter') ? .12 : 0);
    const now = ctx.currentTime;
    if (on && now > nextChirp && weather === 'clear') {
      nextChirp = now + 2 + Math.random() * 5;
      const season = Seasons.season();
      if (night && season === 'summer') for (let i = 0; i < 5; i++) tone(4200, i * .09, .05, .02);      // tücsök
      else if (!night && (season === 'spring' || season === 'summer'))
        for (let i = 0; i < 3; i++) tone(2400 + Math.random() * 1200, i * .13, .1, .04);                  // madár
    }
    if (on && now > nextSiren && Sim.movers.some(m => m.siren)) {
      nextSiren = now + 2.2;
      for (let i = 0; i < 4; i++) tone(i % 2 ? 760 : 960, i * .28, .26, .035, 'triangle');
    }
    if (settings.music && now > nextChord) {
      nextChord = now + 7;
      for (const f of CHORDS[chord = (chord + 1) % CHORDS.length]) tone(f, 0, 8, .2, 'sine', musicGain);
      tone(CHORDS[chord][Math.random() * 3 | 0] * 2, 2 + Math.random() * 2, 2.5, .12, 'triangle', musicGain);
    }
  }

  document.addEventListener('pointerdown', unlock, { capture: true });
  document.addEventListener('keydown', unlock, { capture: true });
  document.addEventListener('visibilitychange', () => { if (ctx) document.hidden ? ctx.suspend() : ctx.resume(); });

  return {
    play, unlock,
    get effects() { return settings.effects; },
    get music() { return settings.music; },
    set effects(v) { settings.effects = v; save(); if (ctx) ambience(); },
    set music(v) { settings.music = v; nextChord = 0; save(); if (ctx) musicGain.gain.value = v ? .12 : 0; },
    get state() { return ctx?.state || 'none'; },
  };
})();
