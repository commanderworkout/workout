// Built-in exercise catalogue: common gym exercises beyond your own history.
// Cable, machines, dumbbells, kettlebells, bands, bodyweight and the Smith machine.
// No heavy barbell work (curls and EZ-bar moves only) and no CrossFit-style moves.
// Fields: name, equipment (as on the Settings tab), type, load factor, spine (loads the lower back).
(function (root) {
  const C = 'Cable', M = 'Machine', D = 'Dumbbell', K = 'Kettlebell', B = 'Bodyweight', S = 'Plates (total)', H = 'Plates (per side)', T = 'Timed';
  const W = 'Weighted', BW = 'Bodyweight', TI = 'Timed';
  const L = [
    // Chest
    ['Cable Chest Press', C, W, 1], ['Cable Crossover Fly', C, W, 1], ['Low Cable Chest Fly', C, W, 1], ['High Cable Chest Fly', C, W, 1],
    ['Single Arm Cable Chest Press', C, W, 1], ['Chest Press Machine', M, W, 1], ['Incline Chest Press Machine', M, W, 1], ['Pec Deck Fly', M, W, 1],
    ['Hammerstrength Chest Press', H, W, 2], ['Hammerstrength Incline Chest Press', H, W, 2], ['Dumbbell Bench Press', D, W, 2],
    ['Dumbbell Incline Bench Press', D, W, 2], ['Dumbbell Fly', D, W, 2], ['Dumbbell Incline Fly', D, W, 2], ['Dumbbell Squeeze Press', D, W, 2],
    ['Smith Machine Incline Bench Press', S, W, 1], ['Smith Machine Bench Press', S, W, 1], ['Push Up', B, BW, 1], ['Incline Push Up', B, BW, 1],
    ['Band Chest Press', B, BW, 1], ['Band Push Up', B, BW, 1],
    // Back
    ['Lat Pulldown', C, W, 1], ['Wide Grip Lat Pulldown', C, W, 1], ['Close Grip Lat Pulldown', C, W, 1], ['Single Arm Lat Pulldown', C, W, 1],
    ['Straight-Arm Pulldown', C, W, 1], ['Seated Cable Row', C, W, 1], ['Wide Grip Cable Row', C, W, 1], ['Single Arm Cable Row', C, W, 1],
    ['Cable Face Pull', C, W, 1], ['Seated Row Machine', M, W, 1], ['Chest Supported Row Machine', M, W, 1], ['Assisted Pull Up', 'Assisted machine', W, 1],
    ['Hammerstrength Iso Row', H, W, 2], ['Hammerstrength High Row', H, W, 2], ['Hammerstrength Low Row', H, W, 2],
    ['Dumbbell Row', D, W, 1], ['Chest Supported Dumbbell Row', D, W, 2], ['Dumbbell Pullover', D, W, 1], ['Kettlebell Row', K, W, 1],
    ['Pull Up', B, BW, 1], ['Chin Up', B, BW, 1], ['Neutral Grip Pull Up', B, BW, 1], ['Inverted Row', B, BW, 1], ['Scapular Pull Up', B, BW, 1],
    ['Band Row', B, BW, 1], ['Band Pull Apart', B, BW, 1], ['Band Lat Pulldown', B, BW, 1],
    // Shoulders
    ['Cable Lateral Raise', C, W, 1], ['Behind the Back Cable Lateral Raise', C, W, 1], ['Cable Y Raise', C, W, 1], ['Cable Front Raise', C, W, 1],
    ['Cable Rear Delt Fly', C, W, 1], ['Cable Shoulder External Rotation', C, W, 1], ['Cable Shoulder Internal Rotation', C, W, 1], ['Cable Upright Row', C, W, 1],
    ['Shoulder Press Machine', M, W, 1], ['Lateral Raise Machine', M, W, 1], ['Machine Rear Delt Fly', M, W, 1],
    ['Dumbbell Shoulder Press', D, W, 2], ['Arnold Dumbbell Press', D, W, 2], ['Dumbbell Lateral Raise', D, W, 2], ['Seated Dumbbell Lateral Raise', D, W, 2],
    ['Dumbbell Rear Delt Raise', D, W, 2], ['Dumbbell Front Raise', D, W, 2], ['Smith Machine Shoulder Press', S, W, 1],
    ['Band Lateral Raise', B, BW, 1], ['Band Face Pull', B, BW, 1], ['Band External Rotation', B, BW, 1], ['Pike Push Up', B, BW, 1],
    // Biceps and forearms
    ['Cable Bicep Curl', C, W, 1], ['Cable Rope Hammer Curls', C, W, 1], ['Cable Reverse Curl', C, W, 1], ['Behind the Back Cable Bicep Curl', C, W, 1],
    ['Overhead Cable Bicep Curl', C, W, 1], ['Single Arm Cable Bicep Curl', C, W, 1], ['Machine Bicep Curl', M, W, 1], ['Machine Preacher Curl', M, W, 1],
    ['Dumbbell Bicep Curl', D, W, 2], ['Hammer Curls', D, W, 2], ['Incline Dumbbell Curl', D, W, 2], ['Cross Body Hammer Curls', D, W, 2],
    ['Concentration Curl', D, W, 1], ['Dumbbell Preacher Curl', D, W, 1], ['EZ-Bar Curl', S, W, 1], ['Reverse Barbell Curl', S, W, 1], ['EZ-Bar Preacher Curl', S, W, 1],
    ['Palms-Up Dumbbell Wrist Curl', D, W, 2], ['Palms-Down Dumbbell Wrist Curl', D, W, 2], ['Band Bicep Curl', B, BW, 1],
    // Triceps
    ['Cable Tricep Pushdown', C, W, 1], ['Cable Rope Tricep Extension', C, W, 1], ['Cable Rope Overhead Triceps Extension', C, W, 1],
    ['Cable Underhand Tricep Pushdown', C, W, 1], ['Single Arm Cable Tricep Pushdown', C, W, 1], ['Cable Tricep Kickback', C, W, 1],
    ['Tricep Dip Machine', M, W, 1], ['Tricep Extension Machine', M, W, 1], ['Dumbbell Skullcrusher', D, W, 2], ['Dumbbell Tricep Extension', D, W, 1],
    ['Dumbbell Kickbacks', D, W, 2], ['EZ-Bar Skullcrusher', S, W, 1], ['Smith Machine Close-Grip Bench Press', S, W, 1], ['Bench Dip', B, BW, 1], ['Band Tricep Pushdown', B, BW, 1],
    // Legs: quads and glutes
    ['Leg Press', M, W, 1], ['Single Leg Leg Press', M, W, 1], ['Leg Extension', M, W, 1], ['Single Leg Leg Extension', M, W, 1], ['Hack Squat Machine', M, W, 1, true],
    ['Pendulum Squat Machine', M, W, 1, true], ['Smith Machine Split Squat', S, W, 1], ['Smith Machine Squat', S, W, 1, true],
    ['Dumbbell Bulgarian Split Squat', D, W, 2], ['Dumbbell Goblet Squat', D, W, 1], ['Dumbbell Step Up', D, W, 2], ['Dumbbell Reverse Lunge', D, W, 2],
    ['Kettlebell Goblet Squat', K, W, 1], ['Bodyweight Bulgarian Split Squat', B, BW, 1], ['Wall Sit', T, TI, 0],
    ['Barbell Hip Thrust', S, W, 1], ['Hip Thrust Machine', M, W, 1], ['Glute Kickback Machine', M, W, 1], ['Cable Hip Extension', C, W, 1],
    ['Cable Glute Kickback', C, W, 1], ['Cable Pull Through', C, W, 1, true], ['Machine Hip Abductor', M, W, 1], ['Machine Hip Adductor', M, W, 1],
    ['Cable Hip Abduction', C, W, 1], ['Cable Hip Adduction', C, W, 1], ['Dumbbell Hip Thrust', D, W, 1], ['Single Leg Glute Bridge', B, BW, 1],
    ['Band Glute Bridge', B, BW, 1], ['Band Lateral Walk', B, BW, 1], ['Band Clamshell', B, BW, 1],
    // Legs: hamstrings and calves
    ['Seated Leg Curl', M, W, 1], ['Lying Leg Curl', M, W, 1], ['Standing Leg Curl', M, W, 1], ['Cable Romanian Deadlift', C, W, 1, true],
    ['Dumbbell Romanian Deadlift', D, W, 2, true], ['Single Leg Dumbbell Romanian Deadlift', D, W, 1, true], ['Kettlebell Romanian Deadlift', K, W, 1, true],
    ['Smith Machine Romanian Deadlift', S, W, 1, true], ['Nordic Hamstring Curl', B, BW, 1], ['Band Leg Curl', B, BW, 1],
    ['Seated Machine Calf Press', M, W, 1], ['Standing Machine Calf Press', M, W, 1], ['Calf Press', M, W, 1], ['Smith Machine Calf Raise', S, W, 1],
    ['Seated Dumbbell Calf Raise', D, W, 2], ['Single Leg Standing Calf Raise', B, BW, 1],
    // Lower back
    ['Incline Back Extension', B, BW, 1, true], ['Back Extension Machine', M, W, 1, true], ['Bird Dog', B, BW, 1], ['Superman Hold', T, TI, 0],
    // Core
    ['Cable Crunch', C, W, 1], ['Cable Wood Chop (Low to High)', C, W, 1], ['Cable Wood Chop (High to Low)', C, W, 1], ['Pallof Press', C, W, 1],
    ['Ab Crunch Machine', M, W, 1], ['Dead Bug', B, BW, 1], ['Plank', T, TI, 0], ['Side Bridge', T, TI, 0], ['Hanging Knee Raise', B, BW, 1],
    ['Reverse Crunch', B, BW, 1], ['Decline Crunch', B, BW, 1], ['Band Pallof Press', B, BW, 1], ['Dumbbell Side Bend', D, W, 1],
    // Neck and grip
    ['Face Down Plate Neck Resistance', S, W, 1], ['Kelso Shrug', D, W, 2], ['Dumbbell Shrug', D, W, 2], ['Cable Shrug', C, W, 1],
    ['Smith Machine Shrug', S, W, 1], ['Farmer\'s Walk', D, W, 2], ['Dead Hang', T, TI, 0]
  ];
  const BY = {};
  L.forEach(([name, equipment, type, load, spine]) => { BY[name] = { name, equipment, type, load, spine: !!spine }; });
  root.Catalog = { list: L.map(x => BY[x[0]]), get: n => BY[n] || null };
  if (typeof module !== 'undefined') module.exports = root.Catalog;
})(typeof window !== 'undefined' ? window : globalThis);
