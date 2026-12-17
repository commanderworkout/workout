// Which muscles an exercise works, guessed from its name. Primary counts 1, secondary 0.5.
(function (root) {
  const M = {
    chest: 'Chest', shoulders: 'Shoulders', reardelts: 'Rear delts', biceps: 'Biceps', triceps: 'Triceps', forearms: 'Forearms',
    traps: 'Traps', lats: 'Lats', upperback: 'Upper back', lowerback: 'Lower back', abs: 'Abs', obliques: 'Obliques',
    glutes: 'Glutes', abductors: 'Outer hips', adductors: 'Inner thighs', quads: 'Quads', hamstrings: 'Hamstrings', calves: 'Calves'
  };
  // First match wins. [pattern, primary, secondary]
  const RULES = [
    [/stretch|cat cow|hip flow|shortfoot|circle|swing|mobility|pose|release|neck/i, [], []],
    [/walking|treadmill|running|cycling|swim|elliptical|stair|rowing$/i, [], []],
    [/pallof|wood chop|twist|side bridge|side plank|oblique|side bend|landmine core/i, ['obliques'], ['abs']],
    [/crunch|dead bug|leg raise|knee raise|plank|sit.?up|hollow|toe touch|heel touch|flutter|scissor|ab rollout|leg pull/i, ['abs'], ['obliques']],
    [/rear delt|back fly|reverse fly|face pull|pull apart|external rotation|internal rotation/i, ['reardelts'], ['upperback']],
    [/y raise/i, ['reardelts', 'traps'], ['shoulders']],
    [/leg curl|hamstring.?curl/i, ['hamstrings'], []],
    [/leg extension/i, ['quads'], []],
    [/abduct|lateral walk|clamshell/i, ['abductors'], []],
    [/adduct/i, ['adductors'], []],
    [/calf/i, ['calves'], []],
    [/back extension|superman|bird dog|good morning/i, ['lowerback'], ['glutes', 'hamstrings']],
    [/romanian|deadlift|pull through/i, ['hamstrings', 'glutes'], ['lowerback']],
    [/hip thrust|glute|hip extension|leg kickback|rear glute/i, ['glutes'], ['hamstrings']],
    [/leg press|squat|lunge|step up|bulgarian|wall sit/i, ['quads', 'glutes'], ['adductors', 'hamstrings']],
    [/wrist|farmer|dead hang/i, ['forearms'], []],
    [/hammer curl|reverse .*curl|cross body hammer|waiter/i, ['biceps', 'forearms'], []],
    [/close-grip bench|dip/i, ['triceps'], ['chest']],
    [/skullcrusher|tricep|pushdown|kickback/i, ['triceps'], []],
    [/curl|21's/i, ['biceps'], ['forearms']],
    [/shrug/i, ['traps'], ['upperback']],
    [/upright row/i, ['shoulders', 'traps'], []],
    [/pulldown|pull.?up|chin.?up|pullover|straight-arm/i, ['lats'], ['biceps', 'upperback']],
    [/row/i, ['upperback', 'lats'], ['biceps', 'reardelts']],
    [/lateral raise|front raise/i, ['shoulders'], []],
    [/shoulder press|arnold|overhead press|military|pike/i, ['shoulders'], ['triceps']],
    [/fly|crossover/i, ['chest'], ['shoulders']],
    [/bench|chest press|push.?up|squeeze press|cable press/i, ['chest'], ['shoulders', 'triceps']],
    [/around the worlds/i, ['chest'], ['shoulders']]
  ];

  function musclesFor(name) {
    for (const [re, p, s] of RULES) if (re.test(name)) return { primary: p, secondary: s };
    return { primary: [], secondary: [] };
  }

  // sets: [{exercise, reps, weight, load, warm, dur}] -> {key: {score, sets, vol}}
  function tally(sets) {
    const out = {};
    sets.filter(s => !s.warm).forEach(s => {
      const m = musclesFor(s.exercise);
      const vol = (s.reps || 0) * (s.weight || 0) * (s.load || 0);
      const add = (k, w) => {
        const t = out[k] || (out[k] = { score: 0, sets: 0, vol: 0 });
        t.score += w; t.sets += w; t.vol += vol * w;
      };
      m.primary.forEach(k => add(k, 1));
      m.secondary.forEach(k => add(k, 0.5));
    });
    return out;
  }

  root.Muscles = { NAMES: M, musclesFor, tally };
  if (typeof module !== 'undefined') module.exports = root.Muscles;
})(typeof window !== 'undefined' ? window : globalThis);
