// Status report body: front above back, muscles lit by how much work they did. Original drawing.
(function (root) {
  const MIRROR = 'transform="translate(200,0) scale(-1,1)"';
  const HEAD = 'M100 8 C115 8 123 20 123 36 C123 52 115 64 100 66 C85 64 77 52 77 36 C77 20 85 8 100 8Z';
  const SIL = 'M100 60 L90 60 L88 74 C80 77 70 80 60 84 C46 88 38 98 36 112 C35 124 36 132 34 146 C33 156 33 164 31 172 ' +
    'C27 184 24 200 24 214 C24 222 25 230 26 236 C21 244 18 254 21 264 C25 270 32 270 35 262 C37 254 37 246 38 238 ' +
    'C42 222 47 204 51 188 C53 180 55 172 56 166 C59 154 61 140 62 128 C63 140 64 156 65 172 C66 184 68 196 67 208 ' +
    'C63 220 58 240 56 262 C55 280 58 298 62 312 C59 324 58 340 60 356 C62 372 66 386 67 398 C62 404 58 410 62 414 ' +
    'C70 418 82 417 88 413 C90 408 89 400 88 394 C87 380 86 364 87 348 C88 334 90 322 92 312 C93 296 95 276 97 256 L100 242 Z';

  const HIP = 215, STRETCH = 0.24;
  const sy = y => (y > HIP ? y + (y - HIP) * STRETCH : y);
  function stretch(d) {
    const t = d.match(/[A-Za-z]|-?\d*\.?\d+/g); let out = [], cmd = '', i = 0, n = 0;
    while (i < t.length) {
      const x = t[i];
      if (/[A-Za-z]/.test(x)) { cmd = x; out.push(x); i++; n = 0; continue; }
      if (cmd === 'H' || cmd === 'h') { out.push(x); i++; continue; }
      if (cmd === 'V') { out.push(+sy(+x).toFixed(1)); i++; continue; }
      if (cmd === 'v') { out.push(x); i++; continue; }
      // pairs for M L C Q
      out.push(x, +sy(+t[i + 1]).toFixed(1)); i += 2;
    }
    return out.join(' ');
  }
  const F = [
    ['traps', 'M89 75 C82 78 76 80 70 82 C78 85 86 87 93 88 C91 84 90 80 89 75Z'],
    ['shoulders', 'M68 84 C54 86 43 94 39 108 C37 120 38 130 40 138 C45 128 50 120 56 112 C61 104 67 98 74 94 C74 90 72 86 68 84Z'],
    ['chest', 'M76 94 C84 90 92 89 99 91 L99 126 C90 132 79 131 70 126 C64 122 60 116 59 110 C62 102 68 97 76 94Z'],
    ['biceps', 'M41 142 C38 154 39 166 43 174 C49 170 54 160 57 148 C59 140 60 132 59 126 C52 128 45 134 41 142Z'],
    ['forearms', 'M38 178 C32 192 28 206 28 222 C28 228 30 232 33 232 C38 216 44 200 50 186 C52 180 52 176 50 174 C46 172 41 174 38 178Z'],
    ['obliques', 'M62 130 C66 134 70 136 74 137 L75 150 C70 150 66 147 63 143Z'],
    ['obliques', 'M64 150 C69 154 75 155 79 155 L80 202 C76 208 71 206 68 200 C67 182 66 164 64 150Z'],
    ['abs', 'M83 132 C90 130 95 130 99.2 131 L99.2 222 C92 224 86 216 84 206 C83 182 82 156 83 132Z'],
    ['quads', 'M63 222 C58 244 57 268 60 292 C62 302 66 308 71 308 C73 284 73 258 72 236 C70 228 67 223 63 222Z'],
    ['quads', 'M73 226 C78 220 84 222 87 230 C89 258 87 282 84 298 C80 306 75 306 72 302 C74 276 75 250 73 226Z'],
    ['quads', 'M87 276 C92 282 93 294 91 304 C88 310 82 311 78 309 C83 300 86 290 87 276Z'],
    ['adductors', 'M89 232 C94 236 97 242 98 250 C97 264 94 276 90 284 C90 266 90 248 89 232Z'],
    ['calves', 'M65 326 C70 322 75 326 77 334 C77 356 74 376 71 390 C66 374 62 356 62 340 C62 334 63 329 65 326Z'],
    ['calves', 'M83 328 C88 334 89 348 88 364 C85 366 83 360 82 350 C81 342 82 334 83 328Z']
  ];
  const B = [
    ['traps', 'M100 64 C94 68 90 72 87 75 C80 78 72 81 64 84 C76 92 84 104 88 116 C92 130 96 142 99.2 154 L99.2 64Z'],
    ['reardelts', 'M62 86 C50 88 42 96 39 108 C37 120 38 130 40 138 C45 128 51 118 57 110 C61 104 65 99 69 95 C67 91 65 88 62 86Z'],
    ['upperback', 'M70 97 C78 101 84 108 87 118 C85 126 80 131 75 133 C68 129 62 124 59 117 C61 108 65 101 70 97Z'],
    ['lats', 'M60 122 C66 130 74 135 82 137 C88 140 91 148 92 158 L90 186 C86 196 80 201 74 203 C69 196 67 184 66 172 C65 154 63 138 60 122Z'],
    ['lowerback', 'M93 160 C96 158 98 158 99.2 159 L99.2 214 C96 216 92 214 90 210 C90 192 91 176 93 160Z'],
    ['triceps', 'M41 138 C36 150 36 162 39 172 C44 174 48 170 50 164 C51 152 51 142 50 132 C46 131 43 133 41 138Z'],
    ['triceps', 'M51 131 C56 131 59 136 59 144 C58 156 55 166 51 170 C52 158 52 144 51 131Z'],
    ['forearms', 'M38 178 C32 192 28 206 28 222 C28 228 30 232 33 232 C38 216 44 200 50 186 C52 180 52 176 50 174 C46 172 41 174 38 178Z'],
    ['abductors', 'M67 206 C72 202 78 202 84 205 C78 210 72 216 68 222 C65 216 65 210 67 206Z'],
    ['glutes', 'M69 224 C73 212 81 207 90 207 C95 208 98 210 99.2 214 L99.2 250 C92 258 82 258 75 254 C68 246 67 234 69 224Z'],
    ['hamstrings', 'M62 262 C68 258 76 259 80 264 C81 282 78 298 73 310 C66 304 61 292 60 280 C60 272 61 266 62 262Z'],
    ['hamstrings', 'M81 264 C87 259 93 259 96 264 C96 282 92 298 87 308 C82 306 78 300 78 294 C80 284 81 274 81 264Z'],
    ['calves', 'M64 322 C69 317 75 319 78 326 C79 342 77 354 72 364 C66 358 62 346 62 336 C62 330 63 325 64 322Z'],
    ['calves', 'M79 326 C83 319 88 320 90 326 C90 342 88 354 84 362 C81 358 79 350 78 342Z'],
    ['calves', 'M67 364 C73 368 80 368 86 364 C85 376 81 388 76 396 C71 388 68 376 67 364Z']
  ];
  const SEAM_F = 'M99.6 91 V126 M83 152 H116.4 M83 172 H116.4 M84 192 H116 M99.6 130 V222';
  F.forEach(p => { p[1] = stretch(p[1]); }); B.forEach(p => { p[1] = stretch(p[1]); });
  const SILS = stretch(SIL);
  const ANCH = {
    front: { traps: [82, 82], shoulders: [50, 108], chest: [80, 110], biceps: [49, 152], forearms: [40, 200], obliques: [72, 175], abs: [91, 170], quads: [70, 265], adductors: [93, 258], calves: [70, 350] },
    back: { traps: [88, 100], reardelts: [50, 110], upperback: [73, 115], lats: [76, 165], lowerback: [96, 185], triceps: [48, 152], forearms: [40, 200], abductors: [74, 210], glutes: [84, 232], hamstrings: [72, 284], calves: [72, 340] }
  };
  const NAMES = { chest: 'Chest', shoulders: 'Shoulders', reardelts: 'Rear delts', biceps: 'Biceps', triceps: 'Triceps', forearms: 'Forearms', traps: 'Traps', lats: 'Lats', upperback: 'Upper back', lowerback: 'Lower back', abs: 'Abs', obliques: 'Obliques', glutes: 'Glutes', abductors: 'Outer hips', adductors: 'Inner thighs', quads: 'Quads', hamstrings: 'Hamstrings', calves: 'Calves' };
  let uid = 0;
  function level(score, max) { if (!score) return 0; const r = score / max; return r > 0.66 ? 3 : r > 0.33 ? 2 : 1; }
  function fmtSets(n) { return (n % 1 ? n.toFixed(1) : n) + (n === 1 ? ' SET' : ' SETS'); }

  // side: 'left' puts callouts on the left (front view), 'right' on the right (back view)
  function view(parts, seam, anchors, scores, max, label, side) {
    const id = 'v' + (++uid), W = 360, H = 480, OX = 80; // body shifted right by OX inside a 260-wide box
    const c = k => 'm l' + level((scores[k] || {}).score || 0, max);
    const out = SILS.replace(/^M 100 60 L 90 60/, 'M 90 60').replace(/ L 100 [\d.]+ Z$/, '');
    let g = '<defs><filter id="' + id + 'g" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
      '<pattern id="' + id + 's" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="1.2" fill="#8f9dff" opacity=".07"/></pattern>' +
      '<linearGradient id="' + id + 'w" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#8fc7ff" stop-opacity="0"/><stop offset="1" stop-color="#8fc7ff" stop-opacity=".22"/></linearGradient></defs>';
    // frame: grid, ticks, corner brackets
    g += '<path class="grid" d="M0 120 H' + W + ' M0 240 H' + W + ' M0 360 H' + W + ' M' + (OX + 100) + ' 0 V' + H + '"/>';
    g += '<path class="tick" d="M6 6 h14 M6 6 v14 M' + (W - 6) + ' 6 h-14 M' + (W - 6) + ' 6 v14 M6 ' + (H - 6) + ' h14 M6 ' + (H - 6) + ' v-14 M' + (W - 6) + ' ' + (H - 6) + ' h-14 M' + (W - 6) + ' ' + (H - 6) + ' v-14"/>';
    g += '<g transform="translate(' + OX + ',0)">';
    g += '<path class="body" d="' + HEAD + '"/><path class="bodyfill" d="' + SILS + '"/><path class="bodyfill" ' + MIRROR + ' d="' + SILS + '"/>' +
      '<path class="bodyline" d="' + out + '"/><path class="bodyline" ' + MIRROR + ' d="' + out + '"/>';
    parts.forEach(([k, d]) => {
      const cls = c(k), glow = cls !== 'm l0' ? ' filter="url(#' + id + 'g)"' : '';
      g += '<path class="' + cls + '"' + glow + ' d="' + d + '"/><path class="' + cls + '"' + glow + ' ' + MIRROR + ' d="' + d + '"/>';
    });
    if (seam) g += '<path class="seam" d="' + seam + '"/>';
    g += '</g>';
    // callouts for the most worked muscles shown in this view
    const keys = Object.keys(anchors).filter(k => scores[k] && scores[k].score).sort((a, b) => scores[b].score - scores[a].score).slice(0, 4);
    // alternate callouts left and right, most worked first
    const items = keys.map((k, i) => { const [x, y0] = anchors[k], y = sy(y0), left = i % 2 === 0; return { k, left, x: left ? x + OX : 200 - x + OX, y }; });
    ['L', 'R'].forEach(sd => { let prev = -99; items.filter(it => (sd === 'L') === it.left).sort((a, b) => a.y - b.y).forEach(it => { it.ly = Math.max(it.y, prev + 32); prev = it.ly; }); });
    items.forEach(it => { const side = it.left ? 'left' : 'right';
      const ly = it.ly || it.y, lv = level(scores[it.k].score, max);
      const lx = side === 'left' ? 4 : W - 4, ex = side === 'left' ? 78 : W - 78, anchor = side === 'left' ? 'start' : 'end';
      g += '<path class="lead c' + lv + '" d="M' + it.x + ' ' + it.y + ' L' + (ex + (side === 'left' ? 8 : -8)) + ' ' + ly + ' H' + (side === 'left' ? 4 : W - 4) + '"/>' +
        '<circle class="dot c' + lv + '" cx="' + it.x + '" cy="' + it.y + '" r="2.4"/>' +
        '<text class="lbl c' + lv + '" x="' + lx + '" y="' + (ly - 4) + '" text-anchor="' + anchor + '">' + NAMES[it.k].toUpperCase() + '</text>' +
        '<text class="sub" x="' + lx + '" y="' + (ly + 10) + '" text-anchor="' + anchor + '">' + fmtSets(scores[it.k].sets || scores[it.k].score) + '</text>';
    });
    // scan lines and sweep
    g += '<rect width="' + W + '" height="' + H + '" fill="url(#' + id + 's)"/><rect class="sweep" width="' + W + '" height="40" fill="url(#' + id + 'w)"/>';
    g += '<rect class="scan" x="0" y="0" width="' + W + '" height="3"/>';
    return '<figure class="hull"><svg viewBox="0 0 ' + W + ' ' + H + '">' + g + '</svg><figcaption>' + label + '</figcaption></figure>';
  }
  function bodySvg(scores) {
    const max = Math.max(1, ...Object.values(scores).map(x => x.score));
    return '<div class="ship vertical">' + view(F, stretch(SEAM_F), ANCH.front, scores, max, 'Front', 'left') + view(B, '', ANCH.back, scores, max, 'Back', 'right') + '</div>';
  }
  root.Report = { bodySvg, level };
})(typeof window !== "undefined" ? window : globalThis);
