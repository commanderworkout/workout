// Progression rules. Reads its numbers from the sheet's Settings and Routine tabs.
// Rule: one fixed rep target per exercise. Below target, reps-left decides how many reps to add.
// When every set hits the target, one set moves up one step per session, first set first.
(function (root) {
  const DB_SMALL = 'Dumbbell (up to 10 kg)', DB_LIMIT = 10;
  const round = x => Math.round(x * 100) / 100;
  const isAway = day => /^Away/.test(day || '');

  function kindOf(info) {
    const eq = (info && info.equipment) || '', type = (info && info.type) || 'Weighted';
    if (type === 'Timed' || eq === 'Timed') return 'timed';
    if (type === 'Cardio' || eq === 'Cardio') return 'cardio';
    if (type === 'Bodyweight' || eq === 'Bodyweight') return 'bodyweight';
    return 'weighted';
  }

  function stepFor(info, settings) {
    const eq = (info && info.equipment) || '';
    const own = info && info.inc != null && info.inc !== '' ? Number(info.inc) : null;
    const byEq = settings.equipment && settings.equipment[eq] != null ? Number(settings.equipment[eq]) : null;
    return own != null ? own : byEq != null ? byEq : 2.5;
  }

  function dbLadder(info, settings) {
    return (info && info.equipment) === 'Dumbbell' && stepFor(info, settings) === Number(settings.equipment.Dumbbell);
  }

  // Dumbbells go up to the next dumbbell you have actually used (1 kg steps up to 10 kg).
  let ladderCache = null;
  function ladder(data) {
    if (ladderCache && ladderCache.src === data) return ladderCache.list;
    const set = new Set();
    for (let k = 1; k <= DB_LIMIT; k++) set.add(k);
    if (data) Object.entries(data.history || {}).forEach(([n, list]) => {
      if (((data.exercises || {})[n] || {}).equipment !== 'Dumbbell') return;
      list.forEach(s => s.sets.forEach(x => { if (x.w > DB_LIMIT && Number.isInteger(x.w * 2)) set.add(x.w); }));
    });
    const list = [...set].sort((a, b) => a - b);
    ladderCache = { src: data, list };
    return list;
  }

  function nextWeight(w, info, settings, data) {
    const step = stepFor(info, settings);
    if ((info && info.equipment) === 'Assisted machine') return Math.max(0, round(w - step));
    if (dbLadder(info, settings)) {
      const up = ladder(data).find(x => x > w + 0.01);
      if (up != null && up - w <= Math.max(step, 2.5) + 0.01) return up;
    }
    return round(w + step);
  }

  function prevWeight(w, info, settings, data) {
    const step = stepFor(info, settings);
    if ((info && info.equipment) === 'Assisted machine') return round(w + step);
    if (dbLadder(info, settings)) {
      const down = ladder(data).filter(x => x < w - 0.01).pop();
      if (down != null && w - down <= Math.max(step, 2.5) + 0.01) return down;
    }
    return Math.max(0, round(w - step));
  }

  function daysBetween(a, b) {
    const d = s => { const [y, m, dd] = s.split('-').map(Number); return Date.UTC(y, m - 1, dd); };
    return Math.round((d(b) - d(a)) / 864e5);
  }

  // Last session to plan from: the newest one on any day. The same day wins only when the newer
  // session's day prescribes a different rep target for this exercise. Away sessions never move the home routine.
  function pickSession(sessions, day, name, routine) {
    if (!sessions || !sessions.length) return null;
    const usable = sessions.filter(s => s.sets.some(x => !x.wu) && (isAway(day) || !isAway(s.day)));
    const newest = usable[0] || null, same = usable.find(s => s.day === day) || null;
    if (!newest || !same || newest === same) return newest || same;
    const tgt = d => { const r = (routine || []).find(x => x.day === d && x.exercise === name); return r ? Number(r.target) || 0 : null; };
    const a = tgt(day), b = tgt(newest.day);
    return a != null && b != null && a !== b ? same : newest;
  }

  function fit(arr, n) {
    if (!arr.length) return arr;
    const out = arr.slice(0, n);
    while (out.length < n) out.push(out[out.length - 1]);
    return out;
  }

  // Volume of a list of sets: kg for weighted, reps for bodyweight, seconds for timed and cardio.
  function volume(sets, kind, load) {
    const work = sets.filter(s => !(s.wu || s.warm));
    if (kind === 'weighted') return work.reduce((a, s) => a + (s.r ?? s.reps) * (s.w ?? s.weight) * (load || 1), 0);
    if (kind === 'bodyweight') return work.reduce((a, s) => a + (s.r ?? s.reps), 0);
    return work.reduce((a, s) => a + (s.d ?? s.dur), 0);
  }

  // 'up' | 'same' | 'down' | null. Differences under 0.5% count as the same (pound conversions in old data).
  function compare(now, before) {
    if (before == null || !(before > 0)) return null;
    const d = (now - before) / before;
    return Math.abs(d) < 0.005 ? { dir: 'same', pct: 0 } : { dir: d > 0 ? 'up' : 'down', pct: Math.round(d * 100) };
  }

  function summary(sets, kind) {
    if (!sets.length) return '';
    if (kind === 'timed') return sets.map(s => s.d + 's').join(', ');
    if (kind === 'cardio') return Math.round(sets[0].d / 60) + ' min, ' + sets[0].m + ' m';
    const ws = [...new Set(sets.map(s => s.w))];
    const reps = sets.map(s => s.r).join(', ');
    if (kind !== 'weighted') return reps + ' reps';
    const r2 = w => Math.round(w * 100) / 100;
    return reps + ' @ ' + (ws.length === 1 ? r2(ws[0]) : sets.map(s => r2(s.w)).join('/')) + ' kg';
  }

  // Returns {kind, target, sets:[{reps, weight, dur, dist, incline}], reason, last, lastVol, warn}
  const floorOf = t => Math.max(1, Math.floor(t * 0.6 + 0.5));
  function planExercise(name, day, data, routineRow, today) {
    const settings = data.settings, info = data.exercises[name] || {};
    const kind = kindOf(info);
    const sess = pickSession(data.history[name], day, name, data.routine);
    const working = sess ? sess.sets.filter(s => !s.wu) : [];
    const r = routineRow || {};
    const n = r.sets || Math.max(working.length, 3);
    const target = r.target || null;
    const base = { kind, target, last: summary(working, kind), lastVol: working.length ? volume(working, kind, info.load) : null, lastDate: sess ? sess.date : null, warn: '' };

    if (!working.length) {
      const sets = Array.from({ length: n }, () => ({ reps: target || r.reps || 8, weight: r.weight || 0, dur: r.dur || 0, dist: r.dist || 0, incline: 0 }));
      return Object.assign(base, { sets, reason: 'No history yet' });
    }
    if (kind === 'timed' || kind === 'cardio') {
      const src = fit(working, kind === 'cardio' ? 1 : n);
      return Object.assign(base, { sets: src.map(s => ({ reps: s.r, weight: s.w, dur: s.d, dist: s.m, incline: s.inc })), reason: 'Same as last time' });
    }

    let reps = fit(working.map(s => s.r), n);
    let weights = fit(working.map(s => s.w), n);
    const out = () => reps.map((x, i) => ({ reps: x, weight: weights[i], dur: 0, dist: 0, incline: 0 }));
    // Days since this exercise was last done anywhere (away sessions count as done).
    const latest = (data.history[name] || []).find(s => s.sets.some(x => !x.wu));
    const gap = today && latest ? daysBetween(latest.date, today) : 0;

    // Back after a break: one step lighter, same reps.
    if (kind === 'weighted' && gap >= (settings.breakDays || 14) && weights.some(w => w > 0)) {
      weights = weights.map(w => prevWeight(w, info, settings, data));
      return Object.assign(base, { sets: out(), reason: 'Back after ' + gap + ' days: one step lighter, same reps', warn: 'break' });
    }

    const flagged = working.some(s => s.flag);
    const hitAll = target && reps.every(x => x >= target);
    // Rep range: the floor is 60% of the target (10 -> 6, 12 -> 7, 15 -> 9).
    const floor = target ? floorOf(target) : 0;
    if (kind === 'weighted' && floor) base.floor = floor;

    // Double progression: every set hits the top, so every set moves up one step and restarts at the floor.
    if (kind === 'weighted' && hitAll && !flagged) {
      const up = nextWeight(Math.max(...weights), info, settings, data);
      weights = weights.map(() => up);
      reps = reps.map(() => floor);
      base.stepUp = true;
      return Object.assign(base, { sets: out(), reason: 'All sets hit ' + target + ': every set moves up to ' + up + ' kg. At least ' + floor + ', more if you can, up to ' + target });
    }
    const under = kind === 'weighted' && floor ? working.findIndex(s => s.r < floor) : -1;

    const rls = working.map(s => s.rl).filter(x => x != null);
    const rl = rls.length ? Math.min(...rls) : null;
    const cap = x => (kind === 'weighted' && target ? Math.min(x, target) : x);
    const below = i => !(kind === 'weighted' && target) || reps[i] < target;
    let reason;
    if (rl === null || rl === 0) {
      let i = -1;
      reps.forEach((x, j) => { if (below(j) && (i < 0 || x < reps[i])) i = j; });
      if (i >= 0) reps[i] = cap(reps[i] + settings.add0);
      reason = (rl === null ? 'No reps left logged' : '0 left') + (i >= 0 ? ': +' + settings.add0 + ' rep on set ' + (i + 1) : ': hold');
    } else {
      const add = rl >= 3 ? settings.add3 : settings.add12;
      reps = reps.map((x, j) => (below(j) ? cap(x + add) : x));
      reason = rl + ' left: +' + add + ' rep' + (add === 1 ? '' : 's') + ' on every set' + (target && kind === 'weighted' ? ' below ' + target : '');
    }
    if (under >= 0) { reason = 'Set ' + (under + 1) + ' fell below ' + floor + ' last time: weight held. Drop a step if it happens again. ' + reason; base.warn = base.warn || 'floor'; }
    if (flagged) { reason = 'Integrity alert last time: weight held. ' + reason; base.warn = 'flag'; }
    return Object.assign(base, { sets: out(), reason });
  }

  root.Plan = { planExercise, floorOf, nextWeight, prevWeight, ladder, stepFor, kindOf, summary, volume, compare, daysBetween, isAway };
  if (typeof module !== 'undefined') module.exports = root.Plan;
})(typeof window !== 'undefined' ? window : globalThis);
