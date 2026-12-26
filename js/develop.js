'use strict';
/* Városfejlődés: lefedettség, szennyezés, telekérték, épületenkénti elégedettség,
   épületszintek, elköltözés és a térképrétegek adatai. */
const Develop = (() => {
  const { CELL, state, DIRS } = City;
  const MONTH = 240;
  const COVER = {
    police: { policeSmall: 18, policeBig: 32 },
    fire: { fireSmall: 18, fireBig: 32 },
    health: { clinic: 14, hospitalSmall: 24, hospitalBig: 40 },
    school: { school: 18 },
    highSchool: { highSchool: 26 },
    university: { university: 40 },
    green: { garden: 9, playground: 6, fountain: 7, zoo: 10, grove: 26, boatPark: 14, camping: 8 },
    rail: { trainStation: 16, metro: 14, ferry: 10 },
    social: { socialCentre: 24 },
    post: { postOffice: 20, parcelHub: 40 },
    culture: { museum: 18, church: 14, stadium: 30, zoo: 24, library: 12, townHall: 16, opera: 28, concertPark: 18 },
    sport: { tennis: 12, gridiron: 20, soccer: 22, baseball: 20, athletics: 24, runTrack: 14, pool: 12, rollerPark: 12, bmx: 12, motocross: 14, ridingCamp: 14, stadium: 22 },
    fun: { funfair: 28, lido: 24, pool: 12, riverBeach: 18, restaurant: 9, nightclub: 12, fishingPier: 9, boatPark: 16, camping: 10 },
  };
  // szennyező és zajos források: fajta -> [erősség, sugár]
  const DIRTY = { coal: [30, 30], gas: [14, 10], landfill: [22, 12], recycling: [8, 6], crematorium: [8, 5], depot: [6, 5], parcelHub: [5, 6], cargoTerminal: [14, 9], fuel: [6, 4], stadium: [10, 8], airportSmall: [14, 11], airport: [26, 19], port: [6, 6], cargoPort: [15, 10],
    mine: [14, 9], foodPlant: [5, 5], sawmill: [6, 5], steelworks: [18, 11], furnitureFactory: [5, 5], machineFactory: [9, 7], warehouse: [4, 4],
    nightclub: [7, 5], funfair: [6, 7], concertPark: [6, 7], motocross: [10, 9], gridiron: [4, 6], soccer: [4, 6], baseball: [4, 6] };
  const DENSE_DIRT = [0, .6, 1, 1.5];
  const HAPPY_FOR = [0, 58, 72];          // ennyi elégedettség kell a 2. és 3. szinthez
  const VALUE_FOR = [0, 20, 45];          // és ennyi telekérték
  const BUILD_TIME = 8, ROUND = 3;

  let grids = null, gridKey = '', gridAt = -10, tick = 0, traffic = new Map(), trafficTick = 0, average = null, levelRev = 0;
  const upgrading = new Map();            // épület mezője -> átépülő épület

  const { levelOf, levelCap } = City;

  /* --- rácsok --- */
  function stamp(grid, cx, cy, radius, value, combine) {
    const W = City.W, H = City.H;
    for (let y = Math.max(0, Math.floor(cy - radius)); y < Math.min(H, Math.ceil(cy + radius)); y++)
      for (let x = Math.max(0, Math.floor(cx - radius)); x < Math.min(W, Math.ceil(cx + radius)); x++) {
        const d = Math.hypot(x + .5 - cx, y + .5 - cy);
        if (d < radius) combine(grid, y * W + x, value * (1 - d / radius), value);
      }
  }
  const flat = (g, i, v, full) => { g[i] = full; };
  const add = (g, i, v) => { g[i] = Math.min(60, g[i] + v); };

  function compute() {
    const n = City.W * City.H, out = {};
    for (const name of Object.keys(COVER)) out[name] = new Uint8Array(n);
    out.pollution = new Float32Array(n);
    out.holes = new Uint8Array(n);
    for (const [key, s] of state.structures) {
      const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
      for (const [name, kinds] of Object.entries(COVER)) if (City.linked(key) && kinds[s.kind]) stamp(out[name], cx, cy, kinds[s.kind], 1, flat);
      if (DIRTY[s.kind]) stamp(out.pollution, cx, cy, DIRTY[s.kind][1], DIRTY[s.kind][0], add);
    }
    for (const [key, lot] of state.lots) {
      if (lot.type !== 'ind') continue;
      const level = levelOf(key);
      stamp(out.pollution, lot.x + lot.w / 2, lot.y + lot.h / 2, 7, [9, 7, 2][level - 1] * (Council.on('clean', key) ? .6 : 1) * DENSE_DIRT[City.densityOf(key)], add);   // a high-tech ipar tiszta
    }
    for (const [key, type] of state.roads) {
      if (type !== 'highway') continue;
      const i = key >> 2;
      stamp(out.pollution, i % City.W + .5, (i / City.W | 0) + .5, 3, 3, add);
    }
    for (const key of state.potholes) {
      const i = key >> 2;
      stamp(out.holes, i % City.W + .5, (i / City.W | 0) + .5, 3, 1, flat);
    }
    return out;
  }
  function fields() {
    const key = `${state.version} ${state.potholes.size} ${City.W} ${levelRev} ${Council.rev}`;
    if (!grids || (state.potholes.size && Sim.now - gridAt > 10) || (key !== gridKey && Sim.now - gridAt > .5) || grids.pollution.length !== City.W * City.H) {
      grids = compute();
      gridKey = key;
      gridAt = Sim.now;
    }
    return grids;
  }

  const centre = lot => City.idx(Math.min(City.W - 1, lot.x + (lot.w >> 1)), Math.min(City.H - 1, lot.y + (lot.h >> 1)));
  const nearWater = i => City.nearWater(i % City.W, i / City.W | 0, 6);

  // Telekérték 0..100 egy mezőn.
  function value(i, type) {
    const g = fields();
    let v = 12 * (g.police[i] + g.fire[i] + g.health[i]) + 14 * g.school[i] + 6 * g.highSchool[i] + 10 * g.university[i] + 25 * g.green[i] + 8 * g.rail[i] + 10 * g.culture[i] + 5 * g.sport[i] + 6 * g.fun[i] + (nearWater(i) ? 10 : 0) + Math.min(8, 2 * state.height[i]);   // a domboldal kilátása
    if (type !== 'ind') v -= g.pollution[i];
    return Math.round(Math.max(0, Math.min(100, v)));
  }

  // Egy épület elégedettsége, tételesen: [fordítási kulcs, pont].
  function factors(key, b) {
    const g = fields(), i = centre(b.lot), type = b.type;
    const list = [['fBase', 50]];
    const push = (name, v) => v && list.push([name, Math.round(v)]);
    for (const p of b.problems || []) push({ power: 'fNoPower', water: 'fNoWater', trash: 'fTrash', flood: 'fFlood' }[p], -10);
    push('orderGroup', 8 * g.police[i]);
    push('disasterGroup', 8 * g.fire[i]);
    push('healthGroup', 8 * g.health[i]);
    if (type === 'res') { push('school', 8 * g.school[i]); push('highSchool', 4 * g.highSchool[i]); push('fCrowded', Education.crowded(key) ? -5 : 0); push('university', 4 * g.university[i]); push('garden', 10 * g.green[i]); push('fSocial', 4 * g.social[i]); if (Council.on('quiet', key)) push('fQuiet', 3); if (Council.on('checkup', key)) push('fCheckup', 2); push('fFares', Council.fareMood()); for (const [name, v] of People.factors(key)) push(name, v); }
    else { push('university', (type === 'ind' ? 8 : 4) * g.university[i]); push('garden', 3 * g.green[i]); }
    push('fRail', (type === 'res' ? 5 : 3) * g.rail[i]);
    push('fCulture', (type === 'res' ? 6 : 3) * g.culture[i]);
    push('fSport', (type === 'res' ? 5 : 2) * g.sport[i]);
    push('fFun', (type === 'res' ? 5 : 2) * g.fun[i]);
    if (type !== 'ind') push('fPollution', -Math.min(25, g.pollution[i]));
    push('fTax', -3 * (Council.tax(type, key) - 9));
    if (state.bikeways.size && type !== 'ind') { const n = Sim.accessNode(key); if (n !== null && City.armsAt(n).some(a => state.bikeways.has(a.key))) push('fBike', 3); }
    if (g.post[i]) push(Post.late(b) ? 'fPostLate' : 'postGroup', Post.late(b) ? -4 : 4);
    if (type === 'res') push('fParking', -.7 * Council.parking);
    push('fPotholes', -8 * g.holes[i]);
    if (type === 'res') { const d = City.densityOf(key); if (d !== 2) push(d === 1 ? 'fSuburb' : 'fDense', d === 1 ? 5 : -5); }
    if (b.alert) push('fAlert', -10);
    return list;
  }
  const happiness = (key, b) => Math.max(0, Math.min(100, factors(key, b).reduce((s, [, v]) => s + v, 0)));

  // A városi átlag a lakott házakból; ezt használja a gazdaság.
  function cityAverage() {
    if (average !== null) return average;
    let sum = 0, n = 0;
    for (const [key, b] of Sim.buildings) {
      if (b.structure || !b.done || b.type !== 'res' || !b.occupied) continue;
      sum += b.happy ?? happiness(key, b);
      n++;
    }
    return (average = n ? sum / n : 60 - 3 * (Economy.tax.res - 9));
  }
  const welcomes = (key, b) => happiness(key, b) >= 20;

  // Mi hiányzik a következő szinthez? (fordítási kulcsok)
  function missing(key, b) {
    const level = levelOf(key);
    if (level >= levelCap(key)) return [];
    const i = centre(b.lot), g = fields(), out = [];
    if (b.type === 'res' && !b.occupied) out.push('needResidents');
    if (b.problems?.length) out.push('needSupplies');
    if (happiness(key, b) < HAPPY_FOR[level]) out.push('needHappiness');
    if (value(i, b.type) < VALUE_FOR[level]) out.push('needValue');
    if (level === 2 && b.type === 'ind' && !g.university[i]) out.push('needUniversity');
    if (level === 2 && b.type === 'res' && !g.school[i]) out.push('needSchool');
    if (!Economy.allows(b.type, key)) out.push('needDemand');
    return out;
  }

  // Egy teljes kör 3 másodperc; a munka egyenletesen oszlik el a lépések között.
  let round = null;
  function assess(step, share = 1) {
    if (!round) {
      const list = [...Sim.buildings].filter(([, b]) => !b.structure && b.done);
      round = { list, start: list.length ? Math.random() * list.length | 0 : 0, at: 0, upgrades: 3 };
    }
    const { list, start } = round, end = Math.min(list.length, round.at + Math.ceil(list.length * share));
    for (let n = round.at; n < end; n++) {
      const [key, b] = list[(start + n) % list.length];
      if (Sim.buildings.get(key) !== b) continue;      // közben lebontották
      b.happy = happiness(key, b);
      if (b.upgrade) continue;
      b.since ??= Sim.now - Math.random() * 30;
      // tartósan elégedetlen: visszaesik egy szintet, a lakók elköltöznek
      const bad = b.happy < (levelOf(key) > 1 ? 30 : 15);
      b.unhappy = bad ? (b.unhappy || 0) + step : 0;
      if (b.unhappy > MONTH) {
        if (levelOf(key) > 1) {
          if (levelOf(key) === 2) state.levels.delete(key); else state.levels.set(key, 2);
          b.unhappy = 0;
          levelRev++;
        } else if (b.type === 'res' && b.occupied && People.leave(key)) b.unhappy = 0;
        continue;
      }
      if (round.upgrades > 0 && Sim.now - b.since > 45 && Math.random() < .25 && levelOf(key) < levelCap(key) && !missing(key, b).length) {
        round.upgrades--;
        upgrading.set(key, b);
        b.upgrade = { start: Sim.now, until: Sim.now + BUILD_TIME };
        Economy.started();
      }
    }
    round.at = end;
    if (end < list.length) return false;
    round = null;
    average = null;
    return true;
  }

  function update(dt) {
    for (const [key, b] of upgrading) {
      if (Sim.buildings.get(key) !== b) { upgrading.delete(key); continue; }
      if (Sim.now < b.upgrade.until) continue;
      upgrading.delete(key);
      b.upgrade = null;
      b.since = Sim.now;
      state.levels.set(key, Math.min(3, levelOf(key) + 1));
      levelRev++;
    }
    // forgalmi terhelés útszakaszonként, lecsengő átlaggal
    if ((trafficTick += dt) >= .5) {
      trafficTick = 0;
      for (const [k, v] of traffic) if (v < .05) traffic.delete(k); else traffic.set(k, v * .93);
      for (const m of Sim.movers) {
        const edge = m.pts[m.seg]?.edge;
        if (edge !== undefined && m.kind !== 'walk' && m.kind !== 'bike') traffic.set(edge, (traffic.get(edge) || 0) + .5);
      }
    }
    tick += dt;
    if (!round && tick < .5) return;                   // kis szünet két kör között
    if (assess(ROUND, dt / (ROUND - .5))) tick = 0;
  }
  function reset() {
    grids = null;
    gridAt = -10;
    traffic = new Map();
    average = null;
    tick = 0;
    round = null;
    upgrading.clear();
  }

  Sim.extensions.push({ update, reset });

  return {
    levelOf, fields, value, factors, happiness, cityAverage, welcomes, missing, centre,
    get traffic() { return traffic; },
    // teszteléshez
    assess: () => { round = null; return assess(3); },
  };
})();
