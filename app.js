(function () {
  'use strict';
  const VERSION = '2.0';
  const $app = document.getElementById('app');
  const MAIN = ['Upper A', 'Upper B', 'Lower A', 'Lower B'];

  // ---------- Storage ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem('wt.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('wt.' + k, JSON.stringify(v)); } catch (e) { toast('Phone storage is full'); } }
  };
  let cfg = Object.assign({ url: '', token: '', mute: false, gear: ['Dumbbells', 'Bench', 'Bodyweight'], dbMax: 22.5 }, store.get('cfg', {}));
  let data = store.get('data', null);
  let queue = store.get('queue', {});          // sets waiting to sync
  let wqueue = store.get('wqueue', {});        // body weight entries waiting to sync
  let session = store.get('session', null);
  let view = session ? 'session' : 'home';
  let awayPick = { day: 'Upper A' };
  let syncing = false, lastError = '';
  Sound.setMuted(cfg.mute);

  const save = () => { store.set('queue', queue); store.set('wqueue', wqueue); store.set('session', session); };
  const saveData = () => store.set('data', data);
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const pad = n => String(n).padStart(2, '0');
  const today = d => { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const nowTime = () => { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const num = v => { const x = parseFloat(String(v).replace(',', '.')); return isFinite(x) ? x : 0; };
  const parseD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const fmtDate = s => (s ? parseD(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '');
  const fmtDay = s => (s ? parseD(s).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : '');
  const fmtN = n => Math.round(n).toLocaleString('en-GB');
  const logCode = date => 'Log ' + date.slice(2, 4) + date.slice(5, 7) + '.' + date.slice(8, 10);
  const mmss = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + pad(s % 60); };

  function toast(msg) {
    document.querySelectorAll('.toast').forEach(x => x.remove());
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 2600);
  }

  // ---------- Sync ----------
  async function download() {
    if (!cfg.url || !cfg.token) throw new Error('Add the script link and password in Setup');
    const res = await fetch(cfg.url + (cfg.url.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(cfg.token));
    const j = await res.json();
    if (!j.ok) throw new Error(j.error || 'The sheet said no');
    data = j.data; data.fetchedAt = new Date().toISOString();
    saveData();
  }

  async function upload() {
    const sets = Object.values(queue), weights = Object.values(wqueue);
    const exSettings = store.get('exSettings', {}), newEx = store.get('newExercises', []);
    if (!sets.length && !weights.length && !Object.keys(exSettings).length && !newEx.length) return;
    if (!cfg.url || !navigator.onLine) return;
    const res = await fetch(cfg.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ token: cfg.token, sets: sets.slice(0, 300), weights, exerciseSettings: exSettings, newExercises: newEx }) });
    const j = await res.json();
    if (!j.ok) throw new Error(j.error || 'The sheet said no');
    const v = {}; sets.forEach(x => { v[x.id] = x._v; });
    (j.saved || []).forEach(id => { if (queue[id] && queue[id]._v === v[id]) delete queue[id]; });
    (j.savedWeights || []).forEach(id => { delete wqueue[id]; });
    store.set('exSettings', {}); store.set('newExercises', []);
    save();
  }

  async function sync(opts) {
    if (syncing) return; syncing = true; lastError = '';
    try { await upload(); if (opts && opts.download && !session) await download(); }
    catch (e) { lastError = e.message || String(e); }
    syncing = false; if (!document.querySelector('.sheet-bg')) render(); else updatePill();
  }

  function queueSet(s, deleted, ctx) {
    ctx = ctx || session;
    const prev = queue[s.id];
    queue[s.id] = { id: s.id, date: ctx.date, time: s.time || nowTime(), day: ctx.day, exercise: s.exercise, set: s.setNo,
      reps: s.reps, rl: s.rl, weight: s.weight, load: s.load, warm: !!s.warm, dur: s.dur, dist: s.dist, incline: s.incline,
      flag: !!s.flag, away: !!ctx.away, deleted: !!deleted, _v: ((prev && prev._v) || 0) + 1 };
    save(); sync();
  }

  // ---------- Week, streak, plan ----------
  function routineDays() {
    const days = [];
    (data ? data.routine : []).slice().forEach(r => { if (!days.includes(r.day)) days.push(r.day); });
    return days;
  }
  const groupOf = day => day.split(' ')[0];
  const isShort = day => groupOf(day) === 'Full';
  const isBonus = day => groupOf(day) === 'Bonus';
  function weekStart(date) { const d = date ? parseD(date) : new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return today(d); }
  function workouts() { return (data.sessions || []).filter(s => s.day !== 'Swim' && s.day !== 'Walk'); }

  function weekStats() {
    const ws = weekStart(), byWeek = {};
    workouts().forEach(s => { const k = weekStart(s.date); const w = byWeek[k] || (byWeek[k] = { n: 0, main: new Set() }); w.n++; if (MAIN.includes(s.day)) w.main.add(s.day); });
    const full = w => w && MAIN.every(d => w.main.has(d));
    const cur = byWeek[ws] || { n: 0, main: new Set() };
    let streak = 0; const d = parseD(ws);
    if (cur.n < 2) d.setDate(d.getDate() - 7);
    for (;;) { const w = byWeek[today(d)]; if (!w || w.n < 2) break; streak++; d.setDate(d.getDate() - 7); }
    const fullWeeks = Object.values(byWeek).filter(full).length;
    const pips = [];
    for (let i = 3; i >= 0; i--) { const x = parseD(ws); x.setDate(x.getDate() - 7 * i); const w = byWeek[today(x)]; pips.push(full(w) ? 'gold' : i === 0 ? 'ring' : 'empty'); }
    return { cur, streak, fullWeeks, pips, ws };
  }

  function lastDoneOf(day) {
    let best = '';
    (data.sessions || []).forEach(s => { if (s.day === day && s.date > best) best = s.date; });
    return best;
  }

  function nextUp() {
    const ws = weekStart(), done = new Set(workouts().filter(s => s.date >= ws).map(s => s.day));
    const main = routineDays().filter(d => MAIN.includes(d) && !done.has(d));
    if (main.length) {
      const last = workouts().find(s => MAIN.includes(s.day));
      const lastGroup = last ? groupOf(last.day) : '';
      return main.find(d => groupOf(d) !== lastGroup) || main[0];
    }
    return routineDays().find(d => isBonus(d) && !done.has(d)) || '';
  }

  function needsBackFlag(name) {
    const m = Muscles.musclesFor(name);
    return m.primary.includes('lowerback') || m.secondary.includes('lowerback') || /deadlift|squat|split|leg press|good morning|hip thrust|row/i.test(name);
  }

  function buildExercise(name, day, row, opts) {
    opts = opts || {};
    const info = data.exercises[name] || {};
    const p = Plan.planExercise(name, day, data, row, today());
    const ex = { name, kind: p.kind, load: info.load != null && info.load !== 0 ? info.load : (row && row.load) || (p.kind === 'weighted' ? 1 : 0),
      step: Plan.stepFor(info, data.settings), reason: p.reason, last: p.last, lastVol: p.lastVol, warn: p.warn,
      target: p.target, ss: (row && row.superset) || '', from: opts.from || null, sets: [] };
    p.sets.forEach(t => {
      if (opts.dbMax && info.equipment === 'Dumbbell' && t.weight > opts.dbMax) t.weight = opts.dbMax;
      ex.sets.push(newSet(ex, t, false));
    });
    return ex;
  }

  function newSet(ex, t, warm) {
    return { id: uid(), exercise: ex.name, warm, done: false, rl: null, flag: false, reps: t.reps || 0, weight: t.weight || 0,
      dur: t.dur || 0, dist: t.dist || 0, incline: t.incline || 0, load: ex.load };
  }

  function startSession(day, opts) {
    opts = opts || {};
    let exercises;
    if (opts.away) {
      exercises = opts.list.filter(x => x.name).map(x => buildExercise(x.name, 'Away · ' + day, x.row, { from: x.from, dbMax: opts.dbMax }));
    } else {
      exercises = data.routine.filter(r => r.day === day).sort((a, b) => a.order - b.order).map(r => buildExercise(r.exercise, day, r));
    }
    session = { id: uid(), day: opts.away ? 'Away · ' + day : day, away: !!opts.away, date: today(), started: new Date().toISOString(), exercises, rest: null, timer: null };
    save(); view = 'session'; render(); window.scrollTo(0, 0);
  }

  function engage(day, opts) {
    Sound.engage();
    const o = document.createElement('div'); o.className = 'engaging';
    o.innerHTML = '<div class="sweepbar"></div><div class="eng-t">Engaging</div><div class="eng-d">' + esc(opts && opts.away ? 'Away · ' + day : day) + '</div>';
    document.body.appendChild(o);
    setTimeout(() => { startSession(day, opts); setTimeout(() => o.remove(), 250); }, 950);
  }

  // ---------- Finishing and the report ----------
  function buildReport() {
    const sets = [], progress = [];
    session.exercises.forEach(ex => {
      const done = ex.sets.filter(s => s.done);
      done.forEach(s => sets.push({ exercise: ex.name, reps: s.reps, weight: s.weight, load: ex.load, warm: s.warm }));
      if (!done.filter(s => !s.warm).length) return;
      const vol = Plan.volume(done.map(s => ({ r: s.reps, w: s.weight, d: s.dur, wu: s.warm })), ex.kind, ex.load);
      const cmp = session.away ? null : Plan.compare(vol, ex.lastVol);
      progress.push({ name: ex.name, kind: ex.kind, vol, last: ex.lastVol, cmp });
    });
    const work = sets.filter(s => !s.warm);
    const vol = work.reduce((a, s) => a + s.reps * s.weight * (s.load || 0), 0);
    const mins = Math.max(1, Math.round((Date.now() - new Date(session.started).getTime()) / 60000));
    return { day: session.day, date: session.date, away: session.away, sets: work.length, vol: Math.round(vol), mins, progress, muscles: Muscles.tally(sets) };
  }

  function finishSession() {
    const report = buildReport();
    store.set('lastReport', report);
    session.exercises.forEach(ex => {
      const done = ex.sets.filter(s => s.done);
      if (!done.length) return;
      const list = data.history[ex.name] || (data.history[ex.name] = []);
      list.unshift({ key: session.date + ' app', date: session.date, day: session.day,
        sets: done.map((s, i) => ({ n: i + 1, r: s.reps, w: s.weight, rl: s.rl, wu: s.warm, d: s.dur, m: s.dist, inc: s.incline, flag: s.flag })) });
      if (list.length > 3) list.length = 3;
    });
    (data.sessions || (data.sessions = [])).unshift({ date: session.date, day: session.day });
    saveData();
    clearRest();
    session = null; save(); view = 'report'; render(); window.scrollTo(0, 0);
    sync();
  }

  // ---------- Header, pills, rail ----------
  function header(title, back, right) {
    return '<header><div class="elbow"></div><div class="topbar">' + (back ? '<button class="back" data-a="' + back + '">‹</button>' : '') +
      '<h1>' + esc(title) + '</h1>' + (right || '') + '</div></header>';
  }
  function syncPill() {
    const waiting = Object.keys(queue).length + Object.keys(wqueue).length;
    let cls = 'ok', txt = navigator.onLine ? 'Synced' : 'Offline';
    if (syncing) { cls = ''; txt = 'Syncing'; }
    else if (!cfg.url) { cls = 'warn'; txt = 'Not connected'; }
    else if (lastError && navigator.onLine) { cls = 'warn'; txt = 'Sync failed'; }
    else if (waiting) { cls = 'warn'; txt = waiting + ' waiting'; }
    return '<span class="pill ' + cls + '" id="syncpill">' + txt + '</span>';
  }
  function updatePill() { const p = document.getElementById('syncpill'); if (p) p.outerHTML = syncPill(); }
  function pipsHtml(p) { return '<span class="pips">' + p.map(x => '<i class="' + x + '"></i>').join('') + '</span>'; }

  function render() {
    if (view === 'settings') renderSettings();
    else if (view === 'session' && session) renderSession();
    else if (view === 'report') renderReport(store.get('lastReport', null));
    else if (view === 'away' && data) renderAway();
    else if (view === 'weight' && data) renderWeight();
    else { view = 'home'; renderHome(); }
    renderRest();
  }

  // ---------- Home ----------
  function dayButton(d, cls, meta, tag) {
    return '<button class="pillbtn ' + cls + '" data-a="start" data-day="' + esc(d) + '"><span class="lbl">' + esc(d) + '</span>' +
      '<span class="meta">' + esc(meta) + '</span>' + (tag ? '<span class="tag">' + tag + '</span>' : '') + '</button>';
  }
  function estMinutes(day) {
    const rows = data.routine.filter(r => r.day === day);
    const sets = rows.reduce((a, r) => a + (r.sets || 3), 0);
    return Math.round(sets * (0.75 + (data.settings.rest || 60) / 60) / 5) * 5;
  }

  function renderHome() {
    const gear = '<button class="gear" data-a="settings">Setup</button>';
    if (!data) {
      $app.innerHTML = header('Workout', '', gear) + '<main><section><h2 class="sec c3">Standby</h2><p class="muted">Connect your sheet to load your routine.</p>' +
        '<button class="pillbtn c1" data-a="settings"><span class="lbl">Open setup</span></button></section></main>';
      return;
    }
    const st = weekStats(), ws = st.ws, days = routineDays(), next = nextUp();
    const doneWk = {};
    (data.sessions || []).forEach(s => { if (s.date >= ws && (!doneWk[s.day] || s.date > doneWk[s.day])) doneWk[s.day] = s.date; });
    const n = st.cur.n, fullNow = MAIN.every(d => st.cur.main.has(d));
    let html = header('Workout', '', syncPill() + gear) + '<main>';
    if (lastError && navigator.onLine) html += '<p class="alert">' + esc(lastError) + '</p>';
    html += '<section><div class="streak"><div class="stat c1"><b>' + st.streak + '</b><span>week streak</span></div><div class="stat c4 withpips">' + pipsHtml(st.pips) + '<b>' + st.fullWeeks + '</b><span>full weeks</span></div></div>' +
      '<div class="wk">' + [0, 1, 2, 3].map(i => '<i class="' + (i < Math.min(n, 4) ? (fullNow ? 'goal' : 'on') : '') + '"></i>').join('') + '</div>' +
      '<div class="wkl"><span>This week ' + Math.min(n, 4) + ' / 4</span><span>' + (n >= 2 ? 'Streak safe' : (2 - n) + ' to keep the streak') + (fullNow ? ' · full week' : n >= 2 ? ' · ' + (MAIN.length - st.cur.main.size) + ' to a full week' : '') + '</span></div></section>';
    if (session) html += '<section><button class="pillbtn c5 big" data-a="resume"><span class="lbl">Continue ' + esc(session.day) + '</span><span class="meta">Workout in progress</span></button></section>';
    else if (next) html += '<section><h2 class="sec c1">Next: ' + esc(next) + '</h2><button class="pillbtn c5 engage" data-a="engage" data-day="' + esc(next) + '"><span class="lbl">Engage</span><span class="meta">' +
      data.routine.filter(r => r.day === next).length + ' exercises · about ' + estMinutes(next) + ' min</span></button></section>';
    const main = days.filter(d => !isShort(d)), short = days.filter(isShort);
    html += '<section><h2 class="sec c3"><span class="count">' + st.cur.main.size + ' / 4</span>This week</h2>' + main.map((d, i) => {
      const cnt = data.routine.filter(r => r.day === d).length, ld = lastDoneOf(d);
      if (doneWk[d]) return dayButton(d, 'done', 'Done ' + fmtDay(doneWk[d]), '✓');
      return dayButton(d, d === next ? 'next' : ['c2', 'c4', 'c6', 'c7', 'c3'][i % 5], cnt + ' exercises' + (ld ? ' · last ' + fmtDate(ld) : ''), d === next ? 'Next' : '');
    }).join('') + '</section>';
    if (short.length) html += '<section><h2 class="sec c4">Short week</h2><p class="muted">For weeks when you can only train twice.</p>' +
      short.map(d => doneWk[d] ? dayButton(d, 'done', 'Done ' + fmtDay(doneWk[d]), '✓') : dayButton(d, 'c6', lastDoneOf(d) ? 'Last ' + fmtDate(lastDoneOf(d)) : '', '')).join('') + '</section>';
    html += '<section><h2 class="sec c7">Away</h2><button class="pillbtn c7" data-a="away"><span class="lbl">Build away session</span><span class="meta">From the equipment you have</span></button></section>';
    html += '<section><h2 class="sec c2">Cardio</h2><div class="pair"><button class="pillbtn c3" data-a="swim"><span class="lbl">Log swim</span></button><button class="pillbtn c2" data-a="walk"><span class="lbl">Log walk</span></button></div></section>';
    html += weightSection();
    if (store.get('lastReport', null)) html += '<button class="ghost" data-a="report" style="float:right">Last status report ›</button><div style="clear:both"></div>';
    html += '<p class="foot-note">Plan from sheet ' + (data.fetchedAt ? new Date(data.fetchedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–') + ' · v' + VERSION + '</p></main>';
    $app.innerHTML = html;
  }

  // ---------- Body weight ----------
  function weightList() {
    const all = (data.weights || []).concat(Object.values(wqueue).filter(w => !w.deleted && !(data.weights || []).some(x => x.id === w.id)));
    const del = new Set(Object.values(wqueue).filter(w => w.deleted).map(w => w.id));
    return all.filter(w => !del.has(w.id)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  }
  function weightSection() {
    const list = weightList(), last = list[list.length - 1];
    let stats = '<p class="muted">No entries yet.</p>';
    if (last) {
      const ref = parseD(last.date); ref.setDate(ref.getDate() - 30);
      const old = list.filter(w => w.date <= today(ref)).pop() || list[0];
      const d = Math.round((last.kg - old.kg) * 10) / 10;
      stats = '<div class="stats"><div class="stat c2"><b>' + last.kg.toFixed(1) + '</b><span>kg now</span></div><div class="stat c4"><b>' + (d > 0 ? '+' : '') + d.toFixed(1) + '</b><span>kg in 30 days</span></div></div>';
    }
    return '<section><h2 class="sec c6">' + (last ? '<span class="count">' + fmtDate(last.date) + '</span>' : '') + 'Body weight</h2>' + stats +
      '<div class="pair" style="margin-top:8px"><button class="pillbtn c1" data-a="logweight"><span class="lbl">Log weight</span></button><button class="pillbtn c6" data-a="weightview"><span class="lbl">History</span></button></div></section>';
  }
  function weightSheet() {
    const list = weightList(), last = list[list.length - 1];
    const bg = sheet('<h3>Log weight</h3><p>' + (last ? 'Last: ' + last.kg.toFixed(1) + ' kg on ' + fmtDate(last.date) : 'First entry') + '</p>' +
      '<label>Weight</label>' + miniStepper('wkg', last ? last.kg.toFixed(1) : 80, 'kg', 0.1) +
      '<label>Date</label><input class="field" type="date" id="wdate" value="' + today() + '">' +
      '<button class="pillbtn c1 big" id="savew" style="margin-top:18px"><span class="lbl">Save weight</span></button>');
    wireSteppers(bg);
    bg.querySelector('#savew').addEventListener('click', () => {
      const w = { id: uid(), date: bg.querySelector('#wdate').value || today(), time: nowTime(), kg: Math.round(num(bg.querySelector('#wkg').value) * 10) / 10 };
      if (!w.kg) return;
      wqueue[w.id] = w; save(); closeSheet(); render(); toast('Weight saved'); sync();
    });
  }
  function renderWeight() {
    const list = weightList(), recent = list.filter(w => w.date >= (() => { const d = new Date(); d.setDate(d.getDate() - 60); return today(d); })());
    let chart = '<p class="muted">Log a few entries to see a trend.</p>';
    if (recent.length >= 2) {
      const W = 300, H = 150, P = 26, xs = recent.map(w => parseD(w.date).getTime()), ys = recent.map(w => w.kg);
      const lo = Math.floor(Math.min(...ys) - 0.5), hi = Math.ceil(Math.max(...ys) + 0.5), x0 = Math.min(...xs), x1 = Math.max(...xs) || x0 + 1;
      const X = x => P + (x - x0) / Math.max(1, x1 - x0) * (W - P - 8), Y = y => 8 + (hi - y) / Math.max(0.1, hi - lo) * (H - 30);
      const ticks = [lo, Math.round((lo + hi) / 2), hi].map(v => '<line class="gl" x1="' + P + '" x2="' + W + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text class="ax" x="' + (P - 4) + '" y="' + (Y(v) + 3) + '" text-anchor="end">' + v + '</text>').join('');
      chart = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="wchart">' + ticks + '<text class="ax" x="' + P + '" y="' + (H - 6) + '">' + fmtDate(recent[0].date) + '</text><text class="ax" x="' + W + '" y="' + (H - 6) + '" text-anchor="end">' + fmtDate(recent[recent.length - 1].date) + '</text>' +
        '<polyline class="wl" points="' + recent.map((w, i) => X(xs[i]).toFixed(1) + ',' + Y(w.kg).toFixed(1)).join(' ') + '"/><circle class="wd" r="4" cx="' + X(xs[xs.length - 1]) + '" cy="' + Y(ys[ys.length - 1]) + '"/></svg>';
    }
    const rows = list.slice().reverse().slice(0, 40).map(w => '<div class="wrow"><span>' + fmtDay(w.date) + '</span><b>' + w.kg.toFixed(1) + ' kg</b><button class="x" data-a="delweight" data-id="' + esc(w.id) + '">×</button></div>').join('');
    $app.innerHTML = header('Body weight', 'home', '') + '<main><section><h2 class="sec c6"><span class="count">Last 60 days</span>Trend</h2><div class="chartbox">' + chart + '</div></section>' +
      '<section><h2 class="sec c4">Entries</h2>' + (rows || '<p class="muted">No entries yet.</p>') + '</section></main>' +
      '<div class="foot"><button class="pillbtn c1 big" data-a="logweight"><span class="lbl">Log weight</span></button></div>';
  }

  // ---------- Session ----------
  function blocks() {
    const out = [], seen = {};
    session.exercises.forEach((ex, ei) => {
      if (!ex.ss) { out.push({ eis: [ei] }); return; }
      if (seen[ex.ss] != null) { out[seen[ex.ss]].eis.push(ei); return; }
      seen[ex.ss] = out.length; out.push({ ss: ex.ss, eis: [ei] });
    });
    return out;
  }
  // The order sets are meant to be done in: straight through, or round by round in a superset.
  function setOrder() {
    const order = [];
    blocks().forEach(b => {
      if (b.eis.length === 1) session.exercises[b.eis[0]].sets.forEach((s, si) => order.push([b.eis[0], si]));
      else {
        const rounds = Math.max(...b.eis.map(ei => session.exercises[ei].sets.length));
        for (let r = 0; r < rounds; r++) b.eis.forEach(ei => { if (session.exercises[ei].sets[r]) order.push([ei, r]); });
      }
    });
    return order;
  }
  function nextKey() { const n = setOrder().find(([ei, si]) => !session.exercises[ei].sets[si].done); return n ? n.join(':') : ''; }

  function stepper(field, value, unit, step, ei, si) {
    return '<div class="stepper"><button data-a="dec" data-f="' + field + '" data-e="' + ei + '" data-s="' + si + '" data-step="' + step + '">−</button>' +
      '<input inputmode="decimal" value="' + esc(value) + '" data-a="inp" data-f="' + field + '" data-e="' + ei + '" data-s="' + si + '"><small>' + unit + '</small>' +
      '<button data-a="inc" data-f="' + field + '" data-e="' + ei + '" data-s="' + si + '" data-step="' + step + '">+</button></div>';
  }

  function volumeBox(ex) {
    if (ex.kind === 'cardio') return '';
    const conv = s => ({ r: s.reps, w: s.weight, d: s.dur, wu: s.warm });
    const planned = Plan.volume(ex.sets.map(conv), ex.kind, ex.load);
    const doneSets = ex.sets.filter(s => s.done && !s.warm), allSets = ex.sets.filter(s => !s.warm);
    const done = Plan.volume(ex.sets.filter(s => s.done).map(conv), ex.kind, ex.load);
    const unit = ex.kind === 'weighted' ? ' kg' : ex.kind === 'timed' ? ' s' : ' reps';
    const last = ex.lastVol, finished = doneSets.length === allSets.length && allSets.length > 0;
    const top = Math.max(planned, last || 0, done) || 1;
    const pct = v => Math.min(100, Math.round(v / top * 100));
    const badge = c => !c ? '' : c.dir === 'up' ? '<span class="badge up">▲ +' + c.pct + '%</span>' : c.dir === 'down' ? '<span class="badge down">▼ ' + c.pct + '%</span>' : '<span class="badge same">= Same</span>';
    let label, val, b;
    if (!doneSets.length) { label = 'Planned'; val = planned; b = badge(Plan.compare(planned, last)); }
    else if (!finished) { label = 'Done'; val = done; b = '<span class="badge same">' + doneSets.length + ' of ' + allSets.length + ' sets</span>'; }
    else { label = 'Done'; val = done; b = badge(Plan.compare(done, last)); }
    return '<div class="vol"><div class="t">' + label + '<b>' + fmtN(val) + unit + '</b>' + b + '</div><div class="meter"><span class="plan" style="width:' + pct(planned) + '%"></span>' +
      '<span class="done" style="width:' + pct(done) + '%"></span>' + (last ? '<span class="mark" style="left:' + pct(last) + '%"></span>' : '') + '</div>' +
      '<div class="k"><span>' + (last ? 'Last time ' + fmtN(last) + unit : 'No earlier session') + '</span><span>' + (doneSets.length && !finished ? 'Planned ' + fmtN(planned) : '') + '</span></div></div>';
  }

  function tags(ex) {
    const s = ((data.exercises[ex.name] || {}).settings || '').split(',').map(x => x.trim()).filter(Boolean);
    let h = '';
    if (ex.warn === 'flag') h += '<span class="ialert"><i></i>Integrity alert last time · weight held</span>';
    if (ex.from) h += '<span class="swaptag">Stand-in for ' + esc(ex.from) + '</span>';
    if (s.length) h += '<div class="settings">' + s.map(x => '<span>' + esc(x) + '</span>').join('') + '</div>';
    return h;
  }

  function setRow(ex, ei, si, code, nk) {
    const s = ex.sets[si], key = ei + ':' + si;
    let cls = 'set' + (s.done ? ' done' : '') + (s.warm ? ' warm' : '') + (ex.kind === 'cardio' ? ' wide' : '') + (key === nk ? ' next' : '');
    let h = '<div class="' + cls + '"><span class="n' + (code ? ' code ' + code.c : '') + '">' + (code ? code.t : s.warm ? 'W' : si + 1) + '</span>';
    const t = session.timer;
    if (ex.kind === 'timed' && !s.done) {
      if (t && t.ei === ei && t.si === si) {
        const el = timerElapsed(t), left = Math.max(0, s.dur - el);
        h += '<div class="trun"><span class="fill" id="tfill" style="width:' + Math.min(100, el / s.dur * 100) + '%"></span><b id="tleft">' + mmss(left) + '</b><small>of ' + mmss(s.dur) + '</small>' +
          '<button class="mini" data-a="tpause">' + (t.paused ? 'Go' : 'Pause') + '</button></div>';
      } else h += '<button class="tbtn" data-a="tstart" data-e="' + ei + '" data-s="' + si + '"><span class="tri"></span>Start ' + s.dur + 's</button>';
    } else if (ex.kind === 'timed') h += stepper('dur', s.dur, 's', 5, ei, si);
    else if (ex.kind === 'cardio') h += stepper('dur', Math.round(s.dur / 60), 'min', 1, ei, si) + stepper('dist', s.dist, 'm', 50, ei, si) + stepper('incline', s.incline, '%', 0.5, ei, si);
    else { if (ex.kind === 'weighted') h += stepper('weight', s.weight, 'kg', ex.step, ei, si); h += stepper('reps', s.reps, 'reps', 1, ei, si); }
    h += '<button class="check" data-a="check" data-e="' + ei + '" data-s="' + si + '">✓' + (s.done && s.rl != null ? '<small>' + (s.rl >= 4 ? '4+' : s.rl) + ' left</small>' : '') + (s.done && s.flag ? '<small class="fl">⚠</small>' : '') + '</button></div>';
    return h;
  }
  const cols = ex => ex.kind === 'weighted' ? '<div class="cols"><span>kg</span><span>reps</span></div>' : ex.kind === 'bodyweight' ? '<div class="cols"><span>reps</span></div>' : '';

  function renderSession() {
    const nk = nextKey(), codes = ['c2', 'c7', 'c6', 'c3'];
    let html = header(session.day, 'home', syncPill()) + '<main><p class="logcode">' + logCode(session.date) + ' · ' + esc(session.day) + '</p>';
    blocks().forEach(b => {
      if (b.eis.length === 1) {
        const ei = b.eis[0], ex = session.exercises[ei];
        html += '<section class="ex k' + (ei % 5) + '"><div class="head"><div class="grow"><h2>' + esc(ex.name) + '</h2>' +
          (ex.last ? '<div class="sub">Last: ' + esc(ex.last) + '</div>' : '') + '<div class="why' + (ex.warn ? ' warnwhy' : '') + '">' + esc(ex.reason) + '</div>' + tags(ex) + '</div>' +
          '<button class="more" data-a="exmenu" data-e="' + ei + '">•••</button></div>' + volumeBox(ex) + cols(ex);
        ex.sets.forEach((s, si) => { html += setRow(ex, ei, si, null, nk); });
        html += '<div class="row"><button class="ghost" data-a="addset" data-e="' + ei + '">+ Set</button>' + (ex.kind === 'weighted' ? '<button class="ghost" data-a="addwarm" data-e="' + ei + '">+ Warm-up</button>' : '') + '</div></section>';
      } else {
        const L = b.ss, three = b.eis.length > 2;
        html += '<section class="ss"><div class="bar' + (three ? ' circ' : '') + '"><span class="where">' + (three ? 'One station' : 'Same station') + '</span>' + (three ? 'Circuit ' : 'Superset ') + esc(L) + '</div>';
        b.eis.forEach((ei, k) => {
          const ex = session.exercises[ei];
          html += '<div class="exh"><span class="code ' + codes[k % 4] + '">' + esc(L) + (k + 1) + '</span><div class="grow"><h2>' + esc(ex.name) + '</h2>' + (ex.last ? '<div class="sub">Last: ' + esc(ex.last) + '</div>' : '') +
            '<div class="why' + (ex.warn ? ' warnwhy' : '') + '">' + esc(ex.reason) + '</div>' + tags(ex) + volumeBox(ex) + '</div><button class="more" data-a="exmenu" data-e="' + ei + '">•••</button></div>';
        });
        const first = session.exercises[b.eis[0]];
        html += cols(first).replace('class="cols"', 'class="cols" style="padding-left:42px"');
        const rounds = Math.max(...b.eis.map(ei => session.exercises[ei].sets.length));
        for (let r = 0; r < rounds; r++) {
          html += '<div class="round">Round ' + (r + 1) + ' of ' + rounds + '</div>';
          b.eis.forEach((ei, k) => { const ex = session.exercises[ei]; if (ex.sets[r]) html += setRow(ex, ei, r, { t: L + (k + 1), c: codes[k % 4] }, nk); });
        }
        html += '<div class="row"><button class="ghost" data-a="addround" data-g="' + esc(L) + '">+ Round</button></div></section>';
      }
    });
    html += '<section><button class="pillbtn c4" data-a="addex"><span class="lbl">Add exercise</span></button></section></main>';
    html += '<div class="foot"><button class="pillbtn c1 big" data-a="finish"><span class="lbl">Finish workout</span></button></div>';
    $app.innerHTML = html;
  }

  // ---------- Rest timer and alert mode ----------
  function startRest() {
    const secs = (data.settings && data.settings.rest) || 60;
    session.rest = { until: Date.now() + secs * 1000, total: secs, alerted: false }; save(); renderRest();
  }
  function clearRest() { if (session) session.rest = null; document.body.classList.remove('redalert'); const r = document.getElementById('restbar'); if (r) r.remove(); save(); }
  function renderRest() {
    let el = document.getElementById('restbar');
    if (!session || !session.rest || view !== 'session') { if (el) el.remove(); document.body.classList.remove('redalert'); return; }
    if (!el) { el = document.createElement('div'); el.id = 'restbar'; document.body.appendChild(el); }
    const left = (session.rest.until - Date.now()) / 1000, over = left <= 0;
    el.className = 'rest' + (over ? ' over' : '');
    el.innerHTML = over
      ? '<div class="top"><span class="lab">Rest over</span><b>+' + mmss(-left) + '</b><button class="r skip" data-r="go">Go</button></div><div class="pb"><i style="width:100%"></i></div>'
      : '<div class="top"><span class="lab">Rest</span><b>' + mmss(left) + '</b><button class="r" data-r="-15">−15</button><button class="r" data-r="15">+15</button><button class="r skip" data-r="go">Skip</button></div>' +
        '<div class="pb"><i style="width:' + Math.min(100, (1 - left / session.rest.total) * 100) + '%"></i></div>';
    document.body.classList.toggle('redalert', over);
    if (over && !session.rest.alerted) { session.rest.alerted = true; save(); Sound.restEnd(); }
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-r]'); if (!b || !session || !session.rest) return;
    Sound.tap();
    if (b.dataset.r === 'go') clearRest();
    else { session.rest.until += Number(b.dataset.r) * 1000; session.rest.total += Number(b.dataset.r); session.rest.alerted = false; save(); renderRest(); }
  });

  // ---------- Exercise timer ----------
  function timerElapsed(t) { return (t.paused ? t.pausedAt - t.start : Date.now() - t.start) / 1000; }
  function tick() {
    if (session && session.timer && view === 'session') {
      const t = session.timer, ex = session.exercises[t.ei], s = ex && ex.sets[t.si];
      if (!s) { session.timer = null; }
      else {
        const el = timerElapsed(t);
        if (el >= s.dur && !t.paused) { session.timer = null; Sound.timerEnd(); flash(); completeSet(t.ei, t.si); }
        else { const a = document.getElementById('tleft'), f = document.getElementById('tfill'); if (a) a.textContent = mmss(s.dur - el); if (f) f.style.width = Math.min(100, el / s.dur * 100) + '%'; }
      }
    }
    if (session && session.rest && view === 'session') renderRest();
  }
  setInterval(tick, 250);
  function flash() { const f = document.createElement('div'); f.className = 'flash'; document.body.appendChild(f); setTimeout(() => f.remove(), 700); }

  // ---------- Sets ----------
  function inGroupRoundOpen(ei, si) {
    const ex = session.exercises[ei]; if (!ex.ss) return false;
    return session.exercises.some((o, oi) => o.ss === ex.ss && oi !== ei && o.sets[si] && !o.sets[si].done);
  }
  function completeSet(ei, si) {
    const ex = session.exercises[ei], s = ex.sets[si];
    s.done = true; s.time = s.time || nowTime(); s.setNo = si + 1;
    queueSet(s); Sound.done();
    const anyLeft = session.exercises.some(x => x.sets.some(y => !y.done));
    if (!s.warm && anyLeft && !inGroupRoundOpen(ei, si)) startRest(); else if (inGroupRoundOpen(ei, si)) clearRest();
    render();
  }

  function askRepsLeft(ei, si) {
    const ex = session.exercises[ei], s = ex.sets[si];
    const showFlag = needsBackFlag(ex.name);
    const bg = sheet('<h3>Reps left?</h3><p>How many more reps could you have done with good form?</p><div class="rl-grid">' +
      [0, 1, 2, 3, 4].map(n => '<button data-rl="' + n + '">' + (n === 4 ? '4+' : n) + '</button>').join('') + '</div>' +
      (showFlag ? '<button class="sia' + (s.flag ? ' on' : '') + '" id="sia"><div class="haz"></div><div class="siabody"><b>Structural integrity warning</b><span>Lower back · weight holds next session</span></div><span class="tog"></span></button>' : '') +
      '<div class="row" style="justify-content:center"><button class="ghost" data-rl="skip">Skip</button></div>');
    if (showFlag) bg.querySelector('#sia').addEventListener('click', () => { s.flag = !s.flag; bg.querySelector('#sia').classList.toggle('on', s.flag); if (s.flag) Sound.alert(); });
    bg.querySelectorAll('[data-rl]').forEach(b => b.addEventListener('click', () => {
      s.rl = b.dataset.rl === 'skip' ? null : Number(b.dataset.rl);
      closeSheet(); completeSet(ei, si);
    }));
  }

  function exerciseMenu(ei) {
    const ex = session.exercises[ei];
    const alts = Library.alternatives(data, ex.name, { otherGear: true, limit: 5 });
    const canSwap = !ex.sets.some(s => s.done);
    const bg = sheet('<h3>' + esc(ex.name) + '</h3>' +
      (alts.length ? '<p>Machine out of order? Pick a stand-in. It is logged as its own exercise.</p>' + alts.map(a => '<button class="swap" data-alt="' + esc(a.name) + '"><b>' + esc(a.name) + '</b><span>' + esc(a.muscle) + ' · ' + esc(a.needs.join(', ').toLowerCase()) + ' · ' + esc(a.line) + '</span><span class="tagx">' + (canSwap ? 'use' : 'add') + '</span></button>').join('') : '') +
      '<div class="list" style="margin-top:8px"><button data-m="settings">Machine settings</button>' + (ei > 0 ? '<button data-m="up">Move up</button>' : '') + (ei < session.exercises.length - 1 ? '<button data-m="down">Move down</button>' : '') +
      '<button data-m="removeset">Remove last set</button><button class="danger" data-m="remove">Remove from this workout</button></div>');
    bg.querySelectorAll('[data-alt]').forEach(b => b.addEventListener('click', () => {
      const row = data.routine.find(r => r.day === session.day && r.exercise === ex.name) || { sets: ex.sets.length, target: ex.target };
      const nx = buildExercise(b.dataset.alt, session.day, Object.assign({}, row, { exercise: b.dataset.alt, weight: 0, superset: ex.ss }), { from: ex.name });
      if (canSwap) session.exercises[ei] = nx; else session.exercises.splice(ei + 1, 0, nx);
      save(); closeSheet(); render();
    }));
    bg.querySelectorAll('[data-m]').forEach(b => b.addEventListener('click', () => {
      const m = b.dataset.m, list = session.exercises;
      if (m === 'settings') { closeSheet(); settingsSheet(ex.name); return; }
      if (m === 'up') [list[ei - 1], list[ei]] = [list[ei], list[ei - 1]];
      if (m === 'down') [list[ei + 1], list[ei]] = [list[ei], list[ei + 1]];
      if (m === 'removeset') { const s = ex.sets.pop(); if (s && s.done) queueSet(s, true); }
      if (m === 'remove') { ex.sets.filter(s => s.done).forEach(s => queueSet(s, true)); list.splice(ei, 1); }
      save(); closeSheet(); render();
    }));
  }

  function settingsSheet(name) {
    const info = data.exercises[name] || (data.exercises[name] = {});
    const bg = sheet('<h3>Machine settings</h3><p>' + esc(name) + '. Separate with commas, for example: Seat 4, Pin 6, Rope.</p>' +
      '<input class="field" id="mset" autocomplete="off" value="' + esc(info.settings || '') + '"><button class="pillbtn c1 big" id="saveset" style="margin-top:14px"><span class="lbl">Save</span></button>');
    bg.querySelector('#saveset').addEventListener('click', () => {
      info.settings = bg.querySelector('#mset').value.trim(); saveData();
      const q = store.get('exSettings', {}); q[name] = info.settings; store.set('exSettings', q);
      closeSheet(); render(); sync();
    });
  }

  function addExerciseSheet() {
    const names = Object.keys(data.exercises).sort();
    const eqs = Object.keys(data.settings.equipment || {});
    const bg = sheet('<h3>Add exercise</h3><input class="field" id="q" placeholder="Search or type a new name" autocomplete="off">' +
      '<div class="list" id="res"></div><div id="newbox" style="display:none"><label>Equipment for the new exercise</label><select class="field" id="eq">' +
      eqs.map(e => '<option' + (e === 'Cable' ? ' selected' : '') + '>' + esc(e) + '</option>').join('') + '</select>' +
      '<div class="row"><button class="primary" id="addnew">Add new exercise</button></div></div>');
    const q = bg.querySelector('#q'), res = bg.querySelector('#res'), newbox = bg.querySelector('#newbox');
    const add = name => { session.exercises.push(buildExercise(name, session.day, null)); save(); closeSheet(); render(); window.scrollTo(0, document.body.scrollHeight); };
    const draw = () => {
      const t = q.value.trim().toLowerCase();
      res.innerHTML = names.filter(n => !t || n.toLowerCase().includes(t)).slice(0, 30).map(n => '<button data-n="' + esc(n) + '">' + esc(n) + '</button>').join('');
      newbox.style.display = t && !names.some(n => n.toLowerCase() === t) ? 'block' : 'none';
      res.querySelectorAll('[data-n]').forEach(b => b.addEventListener('click', () => add(b.dataset.n)));
    };
    bg.querySelector('#addnew').addEventListener('click', () => {
      const name = q.value.trim(), eq = bg.querySelector('#eq').value;
      const type = ['Bodyweight', 'Timed', 'Cardio'].includes(eq) ? eq : 'Weighted';
      const load = type === 'Weighted' || type === 'Bodyweight' ? 1 : 0;
      data.exercises[name] = { type, load, equipment: eq, inc: null, settings: '' }; saveData();
      const ne = store.get('newExercises', []); ne.push({ name, type, load, equipment: eq }); store.set('newExercises', ne);
      add(name);
    });
    q.addEventListener('input', draw); draw();
  }

  // ---------- Away builder ----------
  function renderAway() {
    const days = routineDays().filter(d => !isBonus(d));
    if (!days.includes(awayPick.day)) awayPick.day = days[0];
    const list = Library.buildAway(data, awayPick.day, cfg.gear, cfg.dbMax);
    const kept = list.filter(x => x.name);
    let html = header('Away', 'home', '') + '<main><section><h2 class="sec c7">Away session</h2>' +
      '<div class="sub2">Train</div><div class="chips">' + days.map(d => '<button class="chip' + (d === awayPick.day ? ' on' : '') + '" data-a="aday" data-day="' + esc(d) + '">' + esc(d) + '</button>').join('') + '</div>' +
      '<div class="sub2">Equipment here</div><div class="chips">' + Library.GEAR.map(g => '<button class="chip' + (cfg.gear.includes(g) ? ' on' : '') + '" data-a="agear" data-g="' + esc(g) + '">' + esc(g) + '</button>').join('') + '</div>' +
      (cfg.gear.includes('Dumbbells') ? '<div class="sub2">Dumbbells up to</div>' + miniStepper('dbmax', cfg.dbMax, 'kg', 2.5) : '') + '</section>' +
      '<section><h2 class="sec c4"><span class="count">' + kept.length + ' exercises</span>Built for you</h2>' +
      list.map(x => x.name ? '<div class="swap"><b>' + esc(x.name) + '</b><span>' + (x.from ? 'for ' + esc(x.from) + ' · ' + esc(x.muscle || '') : 'as planned') + '</span><span class="tagx' + (x.from ? '' : ' same') + '">' + (x.from ? 'swap' : 'same') + '</span></div>'
        : '<div class="swap dim"><b>' + esc(x.from) + '</b><span>no stand-in with this equipment</span><span class="tagx">skip</span></div>').join('') + '</section></main>' +
      '<div class="foot"><button class="pillbtn c5 big" data-a="awayengage"' + (kept.length ? '' : ' disabled') + '><span class="lbl">Engage</span><span class="meta">Logged as away · progression paused</span></button></div>';
    $app.innerHTML = html;
    const inp = document.getElementById('dbmax');
    if (inp) {
      const upd = () => { cfg.dbMax = num(inp.value); store.set('cfg', cfg); };
      inp.addEventListener('change', () => { upd(); render(); });
      document.querySelectorAll('[data-d="dbmax"]').forEach(b => b.addEventListener('click', () => { inp.value = Math.max(0, num(inp.value) + Number(b.dataset.step)); upd(); render(); }));
    }
  }

  // ---------- Report ----------
  function renderReport(r) {
    if (!r) { view = 'home'; return renderHome(); }
    const rows = Object.entries(r.muscles).sort((a, b) => b[1].score - a[1].score);
    const max = Math.max(1, ...rows.map(x => x[1].score));
    const prog = r.progress || [];
    const cnt = d => prog.filter(p => p.cmp && p.cmp.dir === d).length;
    const unit = k => (k === 'weighted' ? ' kg' : k === 'timed' || k === 'cardio' ? ' s' : ' reps');
    const badge = c => !c ? '<span class="badge same">new</span>' : c.dir === 'up' ? '<span class="badge up">▲ +' + c.pct + '%</span>' : c.dir === 'down' ? '<span class="badge down">▼ ' + c.pct + '%</span>' : '<span class="badge same">= Same</span>';
    let html = header('Status report', 'home', '') + '<main><p class="logcode">' + logCode(r.date) + ' · ' + esc(r.day) + '</p>';
    html += '<section><h2 class="sec c1"><span class="count">' + esc(fmtDate(r.date)) + '</span>' + esc(r.day) + ' complete</h2>' +
      '<div class="stats"><div class="stat c2"><b>' + fmtN(r.vol) + '</b><span>kg volume</span></div><div class="stat c3"><b>' + r.sets + '</b><span>working sets</span></div>' +
      '<div class="stat c4"><b>' + r.mins + '</b><span>minutes</span></div><div class="stat c7"><b>' + (r.away ? 'Away' : cnt('up') + ' ▲') + '</b><span>' + (r.away ? 'progression paused' : 'exercises up') + '</span></div></div></section>';
    html += '<section><h2 class="sec c3">Hull status</h2><div class="hullbox compiling">' + Report.bodySvg(r.muscles) +
      '<div class="legend"><span><i class="l1"></i>Light</span><span><i class="l2"></i>Worked</span><span><i class="l3"></i>Full load</span></div></div></section>';
    if (prog.length && !r.away) html += '<section><h2 class="sec c4">Progress by exercise</h2><div class="tri3"><div class="stat c7"><b>' + cnt('up') + '</b><span>up</span></div><div class="stat c2"><b>' + cnt('same') + '</b><span>same</span></div><div class="stat c5"><b>' + cnt('down') + '</b><span>down</span></div></div>' +
      prog.map(p => '<div class="prog"><span class="nm">' + esc(p.name) + '</span>' + badge(p.cmp) + '<span class="sub">' + fmtN(p.vol) + unit(p.kind) + (p.last ? ' vs ' + fmtN(p.last) : '') + '</span></div>').join('') +
      '<p class="muted">Weighted: kg lifted. Bodyweight: total reps. Timed: total seconds. Compared with the last time you did that exercise on the same day.</p></section>';
    html += '<section><h2 class="sec c4">Systems engaged</h2>' + (rows.length ? rows.map(([k, v]) => {
      const lv = Report.level(v.score, max);
      return '<div class="sys"><span class="nm">' + esc(Muscles.NAMES[k] || k) + '</span><span class="track"><i class="l' + lv + '" style="width:' + Math.round(v.score / max * 100) + '%"></i></span>' +
        '<span class="val">' + (v.sets % 1 ? v.sets.toFixed(1) : v.sets) + (v.sets === 1 ? ' set' : ' sets') + (v.vol ? ' · ' + fmtN(v.vol) + ' kg' : '') + '</span></div>';
    }).join('') : '<p class="muted">No strength sets logged.</p>') + '<p class="muted">Main muscle counts a full set, helper muscles half a set.</p></section>';
    html += '</main><div class="foot"><button class="pillbtn c1 big" data-a="home"><span class="lbl">Done</span></button></div>';
    $app.innerHTML = html;
  }

  // ---------- Setup ----------
  function renderSettings() {
    const waiting = Object.keys(queue).length + Object.keys(wqueue).length;
    $app.innerHTML = header('Setup', 'home', '') + '<main><section><h2 class="sec c3">Sheet link</h2>' +
      '<label>Script link (from Apps Script, ends in /exec)</label><input class="field" id="url" autocapitalize="off" autocorrect="off" value="' + esc(cfg.url) + '">' +
      '<label>Password (the TOKEN in the script)</label><input class="field" id="token" autocapitalize="off" autocorrect="off" value="' + esc(cfg.token) + '">' +
      '<div class="row" style="margin-top:14px"><button class="pillbtn c1" data-a="savecfg"><span class="lbl">Save and load plan</span></button></div></section>' +
      '<section><h2 class="sec c4">Sync</h2><div class="muted">' + waiting + ' entries waiting to sync.' + (lastError ? '<br>Last error: ' + esc(lastError) : '') + '</div>' +
      '<div class="pair"><button class="pillbtn c2" data-a="syncnow"><span class="lbl">Sync now</span></button><button class="pillbtn c6" data-a="reload"' + (session ? ' disabled' : '') + '><span class="lbl">Reload plan</span></button></div>' +
      (session ? '<p class="muted">Finish the current workout to reload the plan.</p>' : '') + '</section>' +
      '<section><h2 class="sec c7">Sound</h2><button class="pillbtn ' + (cfg.mute ? 'done' : 'c7') + '" data-a="mute"><span class="lbl">' + (cfg.mute ? 'Sound off' : 'Sound on') + '</span><span class="meta">Tap to switch</span></button></section>' +
      '<p class="foot-note">Version ' + VERSION + '</p></main>';
  }

  // ---------- Panels ----------
  function sheet(inner) {
    closeSheet();
    const bg = document.createElement('div'); bg.className = 'sheet-bg'; bg.id = 'sheet';
    bg.innerHTML = '<div class="sheet">' + inner + '</div>';
    bg.addEventListener('click', e => { if (e.target === bg) closeSheet(); });
    document.body.appendChild(bg);
    return bg;
  }
  function closeSheet() { const s = document.getElementById('sheet'); if (s) s.remove(); }
  function confirmSheet(msg, yes, label) {
    const bg = sheet('<h3>' + esc(msg) + '</h3><div class="pair"><button class="pillbtn c5" id="yes"><span class="lbl">' + (label || 'Yes') + '</span></button><button class="pillbtn c4" id="no"><span class="lbl">Cancel</span></button></div>');
    bg.querySelector('#yes').addEventListener('click', () => { closeSheet(); yes(); });
    bg.querySelector('#no').addEventListener('click', closeSheet);
  }
  function miniStepper(id, value, unit, step) {
    return '<div class="stepper"><button data-d="' + id + '" data-step="' + (-step) + '">−</button><input inputmode="decimal" id="' + id + '" value="' + esc(value) +
      '"><small>' + unit + '</small><button data-d="' + id + '" data-step="' + step + '">+</button></div>';
  }
  function wireSteppers(bg) {
    bg.addEventListener('click', e => {
      const b = e.target.closest('[data-d]'); if (!b) return;
      const inp = bg.querySelector('#' + b.dataset.d);
      inp.value = Math.max(0, Math.round((num(inp.value) + Number(b.dataset.step)) * 100) / 100);
    });
  }

  // ---------- Cardio logs ----------
  const SWIM_STYLES = ['Freestyle', 'Breaststroke', 'Backstroke', 'Butterfly', 'Mixed'];
  const WALK = 'Walking - Treadmill';
  function ensureExercise(name, type, equipment) {
    if (data.exercises[name]) return;
    data.exercises[name] = { type, load: 0, equipment, inc: null, settings: '' }; saveData();
    const ne = store.get('newExercises', []); ne.push({ name, type, load: 0, equipment }); store.set('newExercises', ne);
  }
  function logCardio(day, rows) {
    const ctx = { date: today(), day }, time = nowTime();
    rows.forEach((r, i) => {
      const s = Object.assign({ id: uid(), time, setNo: i + 1, rl: null, weight: 0, load: 0, warm: false, reps: 0, dur: 0, dist: 0, incline: 0 }, r);
      queueSet(s, false, ctx);
      const list = data.history[s.exercise] || (data.history[s.exercise] = []);
      list.unshift({ key: ctx.date + ' ' + time, date: ctx.date, day, sets: [{ n: 1, r: s.reps, w: 0, rl: null, wu: false, d: s.dur, m: s.dist, inc: s.incline }] });
    });
    (data.sessions || (data.sessions = [])).unshift({ date: ctx.date, day }); saveData(); render();
  }
  function swimSheet() {
    let rows = 1;
    const rowHtml = i => '<div class="swimrow"><select class="field" id="st' + i + '">' + SWIM_STYLES.map(x => '<option>' + x + '</option>').join('') + '</select>' + miniStepper('lp' + i, 20, 'laps', 1) + '</div>';
    const bg = sheet('<h3>Log swim</h3><div id="swimrows">' + rowHtml(0) + '</div><button class="ghost" id="addstyle">+ Another style</button>' +
      '<button class="pillbtn c1 big" id="saveswim"><span class="lbl">Save swim</span></button>');
    wireSteppers(bg);
    bg.querySelector('#addstyle').addEventListener('click', () => { bg.querySelector('#swimrows').insertAdjacentHTML('beforeend', rowHtml(rows++)); });
    bg.querySelector('#saveswim').addEventListener('click', () => {
      const out = [];
      for (let i = 0; i < rows; i++) {
        const style = bg.querySelector('#st' + i).value, laps = Math.round(num(bg.querySelector('#lp' + i).value));
        if (!laps) continue;
        ensureExercise('Swim: ' + style, 'Cardio', 'Cardio'); out.push({ exercise: 'Swim: ' + style, reps: laps });
      }
      closeSheet(); if (out.length) { logCardio('Swim', out); toast('Swim saved'); }
    });
  }
  function walkSheet() {
    const last = ((data.history[WALK] || [])[0] || { sets: [{}] }).sets[0];
    const bg = sheet('<h3>Log walk</h3><p>Incline treadmill</p><label>Time</label>' + miniStepper('wt', last.d ? Math.round(last.d / 60) : 30, 'min', 1) +
      '<label>Distance</label>' + miniStepper('wd', last.m || 2000, 'm', 50) + '<label>Incline</label>' + miniStepper('wi', last.inc || 6, '%', 0.5) +
      '<button class="pillbtn c1 big" id="savewalk" style="margin-top:18px"><span class="lbl">Save walk</span></button>');
    wireSteppers(bg);
    bg.querySelector('#savewalk').addEventListener('click', () => {
      ensureExercise(WALK, 'Cardio', 'Cardio');
      logCardio('Walk', [{ exercise: WALK, dur: Math.round(num(bg.querySelector('#wt').value) * 60), dist: num(bg.querySelector('#wd').value), incline: num(bg.querySelector('#wi').value) }]);
      closeSheet(); toast('Walk saved');
    });
  }

  // ---------- Events ----------
  function setField(ex, s, f, v) {
    if (f === 'dur' && ex.kind === 'cardio') v = v * 60;
    const old = s[f];
    s[f] = Math.max(0, Math.round(v * 100) / 100);
    // A new weight carries down to the sets not done yet that were at the same weight.
    if (f === 'weight' && !s.warm) ex.sets.slice(ex.sets.indexOf(s) + 1).forEach(x => { if (!x.done && !x.warm && x.weight === old) x.weight = s[f]; });
    if (s.done) queueSet(s);
    save();
  }

  $app.addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
    Sound.unlock();
    const a = b.dataset.a, ei = Number(b.dataset.e), si = Number(b.dataset.s);
    const ex = session && session.exercises[ei], s = ex && ex.sets[si];
    if (!['check', 'inc', 'dec', 'inp'].includes(a)) Sound.tap();
    if (a === 'settings') { view = 'settings'; render(); }
    else if (a === 'home') { view = view === 'settings' && session ? 'session' : 'home'; render(); window.scrollTo(0, 0); }
    else if (a === 'resume') { view = 'session'; render(); }
    else if (a === 'report') { view = 'report'; render(); window.scrollTo(0, 0); }
    else if (a === 'engage' || a === 'start') {
      if (session) { toast('Finish ' + session.day + ' first'); view = 'session'; render(); return; }
      engage(b.dataset.day);
    }
    else if (a === 'away') { awayPick.day = nextUp() || awayPick.day; view = 'away'; render(); window.scrollTo(0, 0); }
    else if (a === 'aday') { awayPick.day = b.dataset.day; render(); }
    else if (a === 'agear') { const g = b.dataset.g; cfg.gear = cfg.gear.includes(g) ? cfg.gear.filter(x => x !== g) : cfg.gear.concat(g); store.set('cfg', cfg); render(); }
    else if (a === 'awayengage') {
      if (session) { toast('Finish ' + session.day + ' first'); return; }
      engage(awayPick.day, { away: true, list: Library.buildAway(data, awayPick.day, cfg.gear, cfg.dbMax), dbMax: cfg.gear.includes('Dumbbells') ? cfg.dbMax : null });
    }
    else if (a === 'swim') swimSheet();
    else if (a === 'walk') walkSheet();
    else if (a === 'logweight') weightSheet();
    else if (a === 'weightview') { view = 'weight'; render(); window.scrollTo(0, 0); }
    else if (a === 'delweight') { const id = b.dataset.id, w = weightList().find(x => x.id === id); confirmSheet('Delete ' + (w ? w.kg.toFixed(1) + ' kg on ' + fmtDate(w.date) : 'this entry') + '?', () => { wqueue[id] = Object.assign({}, w, { deleted: true }); data.weights = (data.weights || []).filter(x => x.id !== id); saveData(); save(); render(); sync(); }, 'Delete'); }
    else if (a === 'inc' || a === 'dec') {
      const step = Number(b.dataset.step) * (a === 'inc' ? 1 : -1);
      const cur = b.dataset.f === 'dur' && ex.kind === 'cardio' ? Math.round(s.dur / 60) : s[b.dataset.f];
      setField(ex, s, b.dataset.f, cur + step); render();
    }
    else if (a === 'check') {
      if (s.done) { s.done = false; s.rl = null; s.flag = false; queueSet(s, true); s.id = uid(); s.time = null; render(); return; }
      if (session.timer && session.timer.ei === ei && session.timer.si === si) session.timer = null;
      if ((ex.kind === 'weighted' || ex.kind === 'bodyweight') && !s.warm) askRepsLeft(ei, si); else completeSet(ei, si);
    }
    else if (a === 'tstart') { clearRest(); session.timer = { ei, si, start: Date.now(), paused: false }; save(); Sound.done(); render(); }
    else if (a === 'tpause') {
      const t = session.timer; if (!t) return;
      if (t.paused) { t.start += Date.now() - t.pausedAt; t.paused = false; } else { t.paused = true; t.pausedAt = Date.now(); }
      save(); render();
    }
    else if (a === 'addset') { const src = ex.sets.filter(x => !x.warm).slice(-1)[0] || {}; ex.sets.push(newSet(ex, { reps: src.reps, weight: src.weight, dur: src.dur, dist: src.dist, incline: src.incline }, false)); save(); render(); }
    else if (a === 'addround') { session.exercises.forEach(x => { if (x.ss === b.dataset.g) { const src = x.sets.slice(-1)[0] || {}; x.sets.push(newSet(x, { reps: src.reps, weight: src.weight, dur: src.dur }, false)); } }); save(); render(); }
    else if (a === 'addwarm') { const w = (ex.sets.find(x => !x.warm) || {}).weight || 0; ex.sets.unshift(newSet(ex, { reps: 8, weight: Math.round(w * 0.5 / ex.step) * ex.step || 0 }, true)); save(); render(); }
    else if (a === 'exmenu') exerciseMenu(ei);
    else if (a === 'addex') addExerciseSheet();
    else if (a === 'finish') {
      const any = session.exercises.some(x => x.sets.some(y => y.done));
      if (!any) confirmSheet('No sets logged. Leave this workout?', () => { clearRest(); session = null; save(); view = 'home'; render(); }, 'Leave');
      else finishSession();
    }
    else if (a === 'savecfg') {
      cfg.url = document.getElementById('url').value.trim(); cfg.token = document.getElementById('token').value.trim(); store.set('cfg', cfg);
      toast('Loading plan…');
      download().then(() => { lastError = ''; view = session ? 'session' : 'home'; render(); toast('Plan loaded'); sync(); }).catch(err => { lastError = err.message; render(); toast(err.message); });
    }
    else if (a === 'syncnow') sync().then(() => toast(Object.keys(queue).length + Object.keys(wqueue).length ? 'Some entries still waiting' : 'All synced'));
    else if (a === 'reload') { toast('Loading plan…'); download().then(() => { lastError = ''; render(); toast('Plan loaded'); }).catch(err => { lastError = err.message; render(); toast(err.message); }); }
    else if (a === 'mute') { cfg.mute = !cfg.mute; store.set('cfg', cfg); Sound.setMuted(cfg.mute); render(); }
  });

  $app.addEventListener('change', e => {
    const el = e.target; if (el.dataset.a !== 'inp' || !session) return;
    const ex = session.exercises[Number(el.dataset.e)], s = ex.sets[Number(el.dataset.s)];
    setField(ex, s, el.dataset.f, num(el.value)); render();
  });
  $app.addEventListener('focusin', e => { if (e.target.dataset && e.target.dataset.a === 'inp') e.target.select(); });

  // ---------- Live readouts in the side rail ----------
  setInterval(() => {
    document.querySelectorAll('.rail i').forEach((el, i) => {
      if (Math.random() < 0.35) el.textContent = i === 2 ? '' : String(Math.floor(Math.random() * (i === 3 ? 900 : 99)) + (i === 3 ? 100 : 1)).padStart(2, '0');
    });
  }, 2200);

  window.addEventListener('online', () => sync({ download: true }));
  window.addEventListener('offline', updatePill);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { sync(); render(); } });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');

  render();
  sync({ download: true });
})();
