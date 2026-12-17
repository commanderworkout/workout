// Exercise library built from your own history: equipment needed, stand-ins for broken machines, away sessions.
(function (root) {
  const M = root.Muscles || (typeof require !== 'undefined' ? require('./muscles.js') : null);
  const GEAR = ['Dumbbells', 'Bench', 'Bodyweight', 'Bands', 'Pull-up bar', 'Cables', 'Machines', 'Barbell', 'Kettlebell'];
  const CAT = root.Catalog || (typeof require !== 'undefined' ? require('./catalog.js') : { list: [], get: () => null });

  // What an exercise needs, as a list of GEAR names.
  function needs(name, info) {
    const eq = (info && info.equipment) || '', l = name.toLowerCase(), out = [];
    if (eq === 'Dumbbell') out.push('Dumbbells');
    else if (eq === 'Cable') out.push('Cables');
    else if (eq === 'Kettlebell') out.push('Kettlebell');
    else if (eq === 'Machine' || eq === 'Plates (per side)' || eq === 'Assisted machine' || eq === 'Cardio') out.push('Machines');
    else if (eq === 'Plates (total)') out.push(/smith|leg press|hip thrust|calf press|back extension/.test(l) ? 'Machines' : /ez-bar|curl|plate neck/.test(l) ? 'Barbell' : 'Barbell');
    else if (/\bband\b/.test(l)) out.push('Bands');
    else if (/pull.?up|chin.?up|hanging|scapular|dead hang|dip\b/.test(l)) out.push('Pull-up bar');
    else out.push('Bodyweight');
    if (out[0] === 'Dumbbells' && /bench|incline|seated|kelso|skullcrusher|pullover|wrist curl|fly/.test(l)) out.push('Bench');
    if (out[0] === 'Barbell' && /bench|skullcrusher/.test(l)) out.push('Bench');
    return out;
  }

  const primary = name => (M.musclesFor(name).primary[0] || null);
  const usable = info => info && (info.type === 'Weighted' || info.type === 'Bodyweight');

  function lastDate(data, name) { const h = data.history[name]; return h && h[0] ? h[0].date : ''; }
  function lastLine(data, name) {
    const h = data.history[name]; if (!h || !h[0]) return 'no history';
    const w = h[0].sets.filter(s => !s.wu);
    const kind = (data.exercises[name] || {}).type === 'Bodyweight' ? 'bodyweight' : 'weighted';
    return 'last ' + root.Plan.summary(w, kind);
  }

  // Stand-ins that work the same main muscle. `exclude` is gear that is out (e.g. the machine is broken).
  function alternatives(data, name, opts) {
    opts = opts || {};
    const target = primary(name);
    if (!target) return [];
    const info = n => data.exercises[n] || CAT.get(n);
    const myNeeds = needs(name, info(name));
    const pool = Object.keys(data.exercises).concat(CAT.list.map(c => c.name).filter(n => !data.exercises[n]));
    const all = pool.filter(n => n !== name && usable(info(n)) && primary(n) === target)
      .map(n => ({ name: n, needs: needs(n, info(n)), last: lastDate(data, n), isNew: !data.exercises[n] || !lastDate(data, n), spine: !!(CAT.get(n) || {}).spine }))
      .filter(x => !opts.allowed || x.needs.every(g => opts.allowed.includes(g)))
      .filter(x => !opts.otherGear || x.needs[0] !== myNeeds[0] || x.needs[0] === 'Cables');
    // Your own exercises first (most recently done first), then catalogue ones, marked new.
    const own = all.filter(x => !x.isNew).sort((a, b) => b.last.localeCompare(a.last)).slice(0, opts.limit || 6);
    const fresh = all.filter(x => x.isNew).sort((a, b) => a.name.localeCompare(b.name)).slice(0, opts.newLimit == null ? 4 : opts.newLimit);
    return own.concat(fresh).map(x => Object.assign(x, { muscle: M.NAMES[target], line: x.isNew ? 'new' : lastLine(data, x.name) }));
  }

  // Away session: keep what the gear allows, swap the rest for a same-muscle exercise that fits.
  function buildAway(data, day, allowed, dbMax) {
    const rows = data.routine.filter(r => r.day === day).sort((a, b) => a.order - b.order);
    const fits = n => needs(n, data.exercises[n] || CAT.get(n)).every(g => allowed.includes(g));
    const used = new Set(rows.filter(r => fits(r.exercise)).map(r => r.exercise));
    return rows.map(r => {
      if (fits(r.exercise)) return { name: r.exercise, from: null, row: r };
      const alt = alternatives(data, r.exercise, { allowed, limit: 20, newLimit: 20 }).find(x => !used.has(x.name));
      if (alt) used.add(alt.name);
      return alt ? { name: alt.name, isNew: alt.isNew, from: r.exercise, row: Object.assign({}, r, { exercise: alt.name, target: r.target, weight: 0 }), muscle: alt.muscle }
        : { name: null, from: r.exercise };
    }).map(x => Object.assign(x, { dbMax }));
  }

  root.Library = { GEAR, needs, alternatives, buildAway, catalog: CAT, lastDate, primary };
  if (typeof module !== 'undefined') module.exports = root.Library;
})(typeof window !== 'undefined' ? window : globalThis);
