(function () {
  'use strict';
  const VERSION = '2.19';
  const $app = document.getElementById('app');
  // The planned days of the week: every routine day that isn't a short-week day (Full …) or Bonus. Set from the Routine tab on each render.
  let MAIN = ['Upper A', 'Upper B', 'Lower A', 'Lower B'];

  // ---------- Storage ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem('wt.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('wt.' + k, JSON.stringify(v)); } catch (e) { toast('Phone storage is full'); } }
  };
  let cfg = Object.assign({ url: '', token: '', mute: false, gear: ['Dumbbells', 'Bench', 'Bodyweight'], dbMax: 22.5 }, store.get('cfg', {}));
  let data = store.get('data', null);
  let queue = store.get('queue', {});          // sets waiting to sync
  let bqueue = store.get('bqueue', {});        // body scans waiting to sync
  let session = store.get('session', null);
  let view = session ? 'session' : 'home';
  let awayPick = { day: 'Upper A' };
  let syncing = false, lastError = '';
  Sound.setMuted(cfg.mute);

  const save = () => { store.set('queue', queue); store.set('bqueue', bqueue); store.set('session', session); };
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
    const sets = Object.values(queue), body = Object.values(bqueue), edits = Object.values(equeue);
    const exSettings = store.get('exSettings', {}), newEx = store.get('newExercises', []);
    if (!sets.length && !body.length && !edits.length && !Object.keys(exSettings).length && !newEx.length) return;
    if (!cfg.url || !navigator.onLine) return;
    const res = await fetch(cfg.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ token: cfg.token, sets: sets.slice(0, 300), body, edits, exerciseSettings: exSettings, newExercises: newEx }) });
    const j = await res.json();
    if (!j.ok) throw new Error(j.error || 'The sheet said no');
    const v = {}; sets.forEach(x => { v[x.id] = x._v; });
    (j.saved || []).forEach(id => { if (queue[id] && queue[id]._v === v[id]) delete queue[id]; });
    // A saved scan moves into the local copy of the Body tab, so it stays on screen after sync.
    (j.savedBody || []).forEach(id => {
      const e = bqueue[id]; delete bqueue[id];
      if (!e || !data) return;
      data.body = (data.body || []).filter(x => x.id !== id);
      if (!e.deleted) data.body.push(e);
    });
    if (data && (j.savedBody || []).length) saveData();
    (j.edited || []).forEach(id => { delete equeue[id]; }); store.set('equeue', equeue);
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
      flag: !!s.flag, note: s.note || '', hr: s.hr || 0, away: !!ctx.away, deleted: !!deleted, _v: ((prev && prev._v) || 0) + 1 };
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
  function workouts() { return (data.sessions || []).filter(s => s.day !== 'Swim' && s.day !== 'Walk' && s.day !== 'Run'); }

  function weekStats() {
    const ws = weekStart(), byWeek = {};
    workouts().forEach(s => { const k = weekStart(s.date); const w = byWeek[k] || (byWeek[k] = { n: 0, main: new Set(), list: [], k }); w.n++; w.list.push(s); if (MAIN.includes(s.day)) w.main.add(s.day); });
    const full = w => !!w && isFullWeek(w.k, w.list);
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
      target: p.target, floor: p.floor || 0, stepUp: !!p.stepUp, ss: (row && row.superset) || '', from: opts.from || null, sets: [] };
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

  // ---------- Drafts: a planned mission you can edit before engaging ----------
  const drafts = () => store.get('drafts', {});
  const planSig = day => JSON.stringify(data.routine.filter(r => r.day === day).sort((a, b) => a.order - b.order).map(r => { try { return Plan.planExercise(r.exercise, day, data, r, today()).sets; } catch (e) { return []; } }));
  const CUSTOM = '§custom';
  function parkDraft() {
    const d = drafts();
    if (session.custom) {
      const keep = session.exercises.length;
      if (keep) d[CUSTOM] = { name: session.day, exercises: session.exercises, made: session.made }; else delete d[CUSTOM];
      store.set('drafts', d); session = null; save();
      if (keep) setTimeout(() => {
        const bg = sheet('<h3>Keep this custom mission for later?</h3><div class="pair"><button class="pillbtn c3" id="yes"><span class="lbl">Keep</span></button><button class="pillbtn c5" id="no"><span class="lbl">Discard</span></button></div>');
        bg.querySelector('#yes').addEventListener('click', () => { closeSheet(); render(); });
        bg.querySelector('#no').addEventListener('click', () => { closeSheet(); dropDraft(CUSTOM); render(); toast('Custom mission discarded'); });
      }, 30);
      return;
    }
    d[session.day] = { exercises: session.exercises, made: session.made, sig: session.sig }; store.set('drafts', d);
    session = null; save();
  }
  function openCustom(name) {
    const d = drafts()[CUSTOM];
    session = { id: uid(), day: d ? d.name : name, draft: true, custom: true, made: d ? d.made : today(), date: today(), started: new Date().toISOString(), exercises: d ? d.exercises : [], rest: null, timer: null };
    save(); view = 'session'; render(); window.scrollTo(0, 0);
  }
  function engageCustom() {
    Sound.engage();
    const o = document.createElement('div'); o.className = 'engaging';
    o.innerHTML = '<div class="sweepbar"></div><div class="eng-t">Engaging</div><div class="eng-d">' + esc(session.day) + '</div>' + checkList(session.exercises);
    document.body.appendChild(o);
    setTimeout(() => {
      session.draft = false; session.custom = false; session.date = today(); session.started = new Date().toISOString();
      session.exercises.forEach(ex => ex.sets.forEach(s => { s.done = false; }));
      dropDraft(CUSTOM); save(); render(); window.scrollTo(0, 0); setTimeout(() => o.remove(), 250);
    }, ENGAGE_MS);
  }
  function openDraft(day) {
    const d = drafts()[day];
    const exercises = d ? d.exercises : data.routine.filter(r => r.day === day).sort((a, b) => a.order - b.order).map(r => buildExercise(r.exercise, day, r));
    session = { id: uid(), day, draft: true, made: d ? d.made : today(), sig: d ? d.sig : planSig(day), date: today(), started: new Date().toISOString(), exercises, rest: null, timer: null };
    save(); view = 'session'; render(); window.scrollTo(0, 0);
  }
  function dropDraft(day) { const d = drafts(); delete d[day]; store.set('drafts', d); }
  function startSession(day, opts) {
    opts = opts || {};
    let exercises;
    if (opts.blank) exercises = [];
    else if (opts.away) {
      exercises = opts.list.filter(x => x.name).map(x => buildExercise(x.name, 'Away · ' + day, x.row, { from: x.from, dbMax: opts.dbMax }));
    } else {
      const dr = drafts()[day];
      exercises = dr ? dr.exercises.map(ex => Object.assign({}, ex, { sets: ex.sets.map(s => Object.assign({}, s, { id: uid(), done: false })) }))
        : data.routine.filter(r => r.day === day).sort((a, b) => a.order - b.order).map(r => buildExercise(r.exercise, day, r));
      if (dr) dropDraft(day);
    }
    session = { id: uid(), day: opts.away ? 'Away · ' + day : day, away: !!opts.away, date: today(), started: new Date().toISOString(), exercises, rest: null, timer: null };
    save(); view = 'session'; render(); window.scrollTo(0, 0);
  }

  // Pre-flight check: the plan you are about to start, one line per exercise.
  // list: exercises with their sets, as a mission or a draft holds them.
  const ENGAGE_MS = 2000;
  function checkList(list) {
    const gap = Math.min(150, Math.round(1650 / Math.max(1, list.length)));
    return '<div class="chk" style="--gap:' + gap + 'ms">' + list.map((x, i) => {
      const s = x.sets.filter(y => !y.warm), w = Math.max(0, ...s.map(y => y.weight || 0));
      const v = !s.length ? '' : x.kind === 'timed' ? s.length + ' × ' + s[0].dur + ' s' : x.kind === 'cardio' ? Math.round((s[0].dur || 0) / 60) + ' min' : s.length + ' × ' + (w ? kgs(w) + ' kg' : Math.max(...s.map(y => y.reps || 0)) + ' reps');
      return '<i style="--i:' + i + '"><u>' + esc(x.name) + '</u><b>' + v + '</b></i>';
    }).join('') + '</div>';
  }
  // What a start would hold, worked out the same way as startSession does.
  function plannedList(day, opts) {
    try {
      if (opts && opts.away) return opts.list.filter(x => x.name).map(x => buildExercise(x.name, 'Away · ' + day, x.row, { from: x.from, dbMax: opts.dbMax }));
      const dr = drafts()[day];
      return dr ? dr.exercises : data.routine.filter(r => r.day === day).sort((a, b) => a.order - b.order).map(r => buildExercise(r.exercise, day, r));
    } catch (e) { return []; } // the check is only for show: never let it stop a start
  }
  function engage(day, opts) {
    Sound.engage();
    const o = document.createElement('div'); o.className = 'engaging';
    o.innerHTML = '<div class="sweepbar"></div><div class="eng-t">Engaging</div><div class="eng-d">' + esc(opts && opts.away ? 'Away · ' + day : day) + '</div>' + checkList(plannedList(day, opts));
    document.body.appendChild(o);
    setTimeout(() => { startSession(day, opts); setTimeout(() => o.remove(), 250); }, ENGAGE_MS);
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
    const vol = work.reduce((a, s) => a + setKg(s.reps, s.weight, s.load, kindFor(s.exercise), s.exercise), 0);
    const mins = Math.max(1, Math.round((Date.now() - new Date(session.started).getTime()) / 60000));
    const ids = [], recs = session.away ? [] : liveCommendations();
    session.exercises.forEach(ex => ex.sets.forEach(s => { if (s.done) ids.push(s.id); }));
    const lines = [], flags = [];
    session.exercises.forEach(ex => {
      const done = ex.sets.filter(s => s.done);
      if (!done.length || ex.kind === 'cardio') return;
      const ms = done.map((s, i) => ({ ex: ex.name, n: i + 1, r: s.reps, w: s.weight, wu: s.warm, d: s.dur || 0, load: ex.load, flag: !!s.flag, note: s.note || '' }));
      lines.push({ name: ex.name, text: setText(ms, ex.kind), notes: ms.filter(x => x.note).map(x => x.note).join(' · '), flag: ms.some(x => x.flag) });
      const fl = ms.filter(x => x.flag).map(x => x.n);
      if (fl.length) flags.push({ name: ex.name, sets: fl });
    });
    return { day: session.day, date: session.date, away: session.away, sets: work.length, vol: Math.round(vol), mins, progress, muscles: Muscles.tally(sets), ids, recs, lines, flags, deleted: false };
  }

  function finishSession() {
    const report = buildReport();
    store.set('lastReport', report);
    session.exercises.forEach(ex => {
      const done = ex.sets.filter(s => s.done);
      if (!done.length) return;
      const list = data.history[ex.name] || (data.history[ex.name] = []);
      list.unshift({ key: session.date + ' app', date: session.date, day: session.day,
        sets: done.map((s, i) => ({ n: i + 1, r: s.reps, w: s.weight, rl: s.rl, wu: s.warm, d: s.dur, m: s.dist, inc: s.incline, flag: s.flag, note: s.note || '', id: s.id })) });
      if (list.length > 3) list.length = 3;
    });
    (data.sessions || (data.sessions = [])).unshift({ date: session.date, day: session.day });
    const mset = [];
    session.exercises.filter(ex => ex.kind !== 'cardio').forEach(ex => ex.sets.filter(s => s.done).forEach((s, i) =>
      mset.push({ ex: ex.name, n: i + 1, r: s.reps, w: s.weight, load: ex.load, wu: !!s.warm, d: s.dur || 0, flag: !!s.flag, note: s.note || '',
        rec: !!s.rec, pw: s.pw, pr: s.pr, id: s.id })));
    if (mset.length) (data.missions || (data.missions = [])).unshift({ date: session.date, day: session.day, time: nowTime(), end: nowTime(),
      mins: report.mins, away: !!session.away, sets: mset });
    session.exercises.filter(ex => ex.kind === 'cardio').forEach(ex => ex.sets.filter(s => s.done).forEach(s => {
      (data.cardio || (data.cardio = [])).unshift({ date: session.date, time: s.time, day: session.day, exercise: ex.name, reps: s.reps, dur: s.dur, dist: s.dist, inc: s.incline, id: s.id });
    }));
    saveData();
    clearRest();
    session = null; save(); view = 'report'; render(); window.scrollTo(0, 0);
    sync();
  }

  // ---------- Header, pills, rail ----------
  // sub: a line under the title that stays with it when the page scrolls.
  function header(title, back, right, sub) {
    return '<header' + (sub ? ' class="hs"' : '') + '>' + (back ? '<button class="elbow eb" data-a="' + back + '" aria-label="Back"><span>‹</span></button>' : '<div class="elbow"></div>') + '<div class="topbar">' +
      '<h1>' + esc(title) + '</h1>' + (right || '') + '</div>' + (sub ? '<p class="greet hsub">' + sub + '</p>' : '') + '</header>';
  }
  function syncPill() {
    const waiting = Object.keys(queue).length + Object.keys(bqueue).length;
    let cls = 'ok', txt = navigator.onLine ? 'Synced' : 'Offline';
    if (syncing) { cls = ''; txt = 'Syncing'; }
    else if (!cfg.url) { cls = 'warn'; txt = 'Not connected'; }
    else if (lastError && navigator.onLine) { cls = 'warn'; txt = 'Sync failed'; }
    else if (waiting) { cls = 'warn'; txt = waiting + ' waiting'; }
    return '<span class="pill ' + cls + '" id="syncpill">' + txt + '</span>';
  }
  function updatePill() {
    const p = document.getElementById('syncpill'); if (p) p.outerHTML = syncPill();
    const st = syncState(), d = document.getElementById('syncdot'); if (d) d.className = 'cap sync ' + st.c;
    const tl = document.getElementById('tfsync'); if (tl) tl.className = 'tfsync ' + st.c;
    const r = document.getElementById('syncrow'); if (r) r.textContent = st.t + (data && data.fetchedAt ? ' · plan ' + new Date(data.fetchedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
    const g = document.getElementById('greetsys'); if (g) { g.textContent = st.line; g.className = 'gsys ' + st.c; }
  }
  function pipsHtml(p) { return '<span class="pips">' + p.map(x => '<i class="' + x + '"></i>').join('') + '</span>'; }
  // Rank for a week: a solid pip per planned day (Upper/Lower A/B), a hollow pip per other mission,
  // no empty slots (canon shows only what is earned), and the admiral's bar when a bonus mission tops a full week. Cardio days sit below as bars.
  function rankHtml(list, cardio, full) {
    const solid = list.filter(s => MAIN.includes(s.day)).length;
    const bonus = full && list.some(s => isBonus(s.day));
    const hollow = list.length - solid - (bonus ? list.filter(s => isBonus(s.day)).length : 0);
    const p = Array(solid).fill('gold').concat(Array(hollow).fill('half'));
    return '<span class="rank"><span class="pips' + (bonus ? ' adm' : '') + '">' + p.map(x => '<i class="' + x + '"></i>').join('') + '</span>' +
      '</span>';
  }
  // Rank from a week's pips: a solid pip is a full step, a hollow pip a half step. A bonus on a full week flies the admiral's bar.
  function rankOf(list, full) {
    const solid = list.filter(s => MAIN.includes(s.day)).length, hollow = list.length - solid;
    if (full && list.some(s => isBonus(s.day))) return 'Admiral';
    const p = Math.min(4, solid + hollow * 0.5);
    return p >= 4 ? 'Captain' : p >= 3 ? 'Commander' : p >= 2.5 ? 'Lt Commander' : p >= 2 ? 'Lieutenant' : p >= 1.5 ? 'Lieutenant jg' : p >= 0.5 ? 'Ensign' : 'Cadet';
  }
  // Training weeks since the start of regular training. Monday to Sunday; the week holding the start date is week 1.
  const TRAIN_START = '2026-01-02';
  function trainWeek() { return Math.round((parseD(weekStart()) - parseD(weekStart(TRAIN_START))) / 6048e5) + 1; }
  // An LCARS bracket frame: elbow top and bottom, a rail with a readout, and the content inside.
  function frame(cls, title, code, num, body, extraRail, cap) {
    return '<section><div class="lf ' + cls + '"><div class="lf-el top"></div><div class="lf-bar top"><span class="ln"></span><span class="ln k2"></span><span class="ln k4"></span>' + (cap || '<span class="cap"></span>') + '<span class="ttl">' + title + '</span></div>' +
      '<div class="lf-rail">' + (extraRail || '') + '<span>' + code + '</span><b>' + num + '</b></div><div class="lf-body">' + body + '</div>' +
      '<div class="lf-el bot"></div><div class="lf-bar bot"><span class="ln"></span><span class="cap"></span></div></div></section>';
  }
  function syncState() {
    const waiting = Object.keys(queue).length + Object.keys(bqueue).length;
    if (syncing) return { c: 'busy', t: 'Syncing', line: 'syncing' };
    if (!cfg.url) return { c: 'bad', t: 'Not connected', line: 'not connected to the sheet' };
    if (lastError && navigator.onLine) return { c: 'bad', t: 'Sync failed', line: 'sync fault' + (waiting ? ', ' + waiting + ' waiting' : '') };
    if (waiting) return { c: 'warn', t: waiting + ' waiting', line: waiting + ' entries waiting' };
    if (!navigator.onLine) return { c: 'warn', t: 'Offline', line: 'offline, logging locally' };
    return { c: 'ok', t: 'Synced', line: 'all systems nominal' };
  }
  function weekLists(wk) {
    const all = (data.sessions || []).filter(s => weekStart(s.date) === wk);
    return { list: all.filter(s => !['Swim', 'Walk', 'Run'].includes(s.day)), cardio: all.filter(s => ['Swim', 'Walk', 'Run'].includes(s.day)) };
  }

  function render() {
    if (session && session.draft && view !== 'session') parkDraft();
    if (view !== 'session') openBlk = {};
    if (view !== 'report' && view !== 'mission') Report.scanReset();
    if (data && data.routine && data.routine.length) { const d = routineDays().filter(x => !isShort(x) && !isBonus(x)); if (d.length) MAIN = d; }
    updatePill();
    if (view === 'settings') renderSettings();
    else if (view === 'session' && session) renderSession();
    else if (view === 'report') renderReport(store.get('lastReport', null));
    else if (view === 'missions' && data) renderMissions();
    else if (view === 'missions' && !data) renderHome();
    else if (view === 'exhist' && data) renderHistory();
    else if (view === 'debrief' && data) renderDebrief();
    else if (view === 'mission' && openMission) renderReport(openMission);
    else if (view === 'away' && data) renderAway();
    else if (view === 'bio' && data) renderBio();
    else if (view === 'cardio' && data) renderCardio();
    else { view = 'home'; renderHome(); }
    renderRest();
  }

  // ---------- Home ----------
  // The Briefing button opens the real plan for the selected day in a floating panel.
  function briefPanel(day) {
    const rows = data.routine.filter(r => r.day === day).sort((a, b) => a.order - b.order), dft = drafts()[day];
    const items = dft ? dft.exercises.map(ex => ({ name: ex.name, ss: ex.ss, kind: ex.kind, sets: ex.sets }))
      : rows.map(r => { let pl; try { pl = Plan.planExercise(r.exercise, day, data, r, today()); } catch (e) { pl = null; } return { name: r.exercise, ss: r.superset, kind: (pl && pl.kind) || kindFor(r.exercise), sets: (pl && pl.sets) || [] }; });
    const moved = dft && dft.sig !== planSig(day);
    const list = items.map((r, i) => {
      const ps = r.sets.filter(x => !x.warm), kind = r.kind;
      const same = f => ps.every(x => x[f] === ps[0][f]);
      const nums = f => same(f) ? String(ps[0][f]) : ps.map(x => x[f]).join('/');
      const what = !ps.length ? '' : kind === 'timed' ? (same('dur') ? ps.length + ' × ' + ps[0].dur + 's' : nums('dur') + ' s')
        : kind === 'cardio' ? Math.round((ps[0].dur || 0) / 60) + ' min'
        : (same('reps') ? ps.length + ' × ' + ps[0].reps : nums('reps')) + (ps.some(x => x.weight) ? ' @ ' + nums('weight') + ' kg' : '');
      return '<div class="blr"><i>' + (r.ss ? esc(r.ss) : i + 1) + '</i><span>' + esc(r.name) + '</span><b>' + what + '</b></div>';
      }).join('');
    const bg = floatPanel('br', frame('fs', 'Briefing', 'BR', ('0' + items.length).slice(-2),
      '<div class="ov-h">' + esc(day) + ' · ~' + estMinutes(day) + ' min' + (dft ? ' · draft from ' + fmtDay(dft.made) : '') + '</div>' + (moved ? '<p class="dmoved">The plan has moved since you drafted this. Keep yours, or reset to see the new proposal.</p>' : '') +
      '<div class="ov-s bl">' + list + '</div><div class="ov-f"><button class="pillbtn c3" data-o="edit"><span class="lbl">' + (dft ? 'Edit draft' : 'Edit plan') + '</span></button>' + (dft ? '<button class="pillbtn c4" data-o="reset"><span class="lbl">Reset</span></button>' : '') + '</div>'));
    bg.querySelector('[data-o=edit]').addEventListener('click', () => { Sound.tap(); closeSheet(); openDraft(day); });
    const rs = bg.querySelector('[data-o=reset]');
    if (rs) rs.addEventListener('click', () => { Sound.tap(); confirmSheet('Throw away your edits to ' + day + ' and go back to the proposal?', () => { dropDraft(day); render(); toast('Back to the proposal'); }, 'Reset'); });
  }
  // A floating glass panel: tap outside to close.
  function floatPanel(cls, html) {
    closeSheet();
    const bg = document.createElement('div'); bg.className = 'ov-bg'; bg.id = 'sheet'; bg.innerHTML = '<div class="ov ' + cls + '">' + html + '</div>';
    document.body.appendChild(bg); requestAnimationFrame(() => bg.classList.add('in'));
    bg.addEventListener('click', e => { if (e.target === bg) closeSheet(); });
    return bg;
  }
  // The Reduced button opens a floating panel: tap a workout to select it, or tap outside to close.
  function reducedPanel() {
    const ws = weekStart(), days = routineDays().filter(isShort);
    const body = days.map(d => {
      const rows = data.routine.filter(r => r.day === d).sort((a, b) => a.order - b.order), ld = lastDoneOf(d), done = ld && ld >= ws;
      return '<button class="rdp' + (done ? ' done' : '') + (d === pickDay ? ' sel' : '') + '" data-day="' + esc(d) + '"><span class="h"><b>' + esc(d) + '</b><em>' + (done ? '✓ ' + fmtDay(ld).split(' ')[0] : ld ? 'Last ' + fmtDate(ld) : 'Not done yet') + '</em></span>' +
        '<span class="m">' + rows.length + ' exercises · ~' + estMinutes(d) + ' min</span>'+ '</button>';
    }).join('');
    const bg = floatPanel('rd', frame('ft', 'Reduced protocol', 'RP', ('0' + days.length).slice(-2), body));
    bg.querySelectorAll('.rdp').forEach(b => b.addEventListener('click', () => { Sound.tap(); pickDay = b.dataset.day; closeSheet(); render(); }));
  }
  function estMinutes(day) {
    const rows = data.routine.filter(r => r.day === day);
    const sets = rows.reduce((a, r) => a + (r.sets || 3), 0);
    return Math.round(sets * (0.75 + (data.settings.rest || 60) / 60) / 5) * 5;
  }

  // Mostly for looks: log numbers and kg of your recent missions, rolling past on the right of the home header.
  function logTicker() {
    const rows = missionList().map(m => ({ c: logCode(m.date).slice(4), v: missionStats(m).vol })).filter(x => x.v > 0).slice(0, 40);
    if (rows.length < 6) return '';
    const one = rows.map(x => '<i><u>' + x.c + '</u><b>' + fmtN(x.v) + '</b></i>').join(''), secs = rows.length * 1.6;
    // The list runs twice for a seamless loop. The delay keeps the roll going where it was when the screen redraws.
    return '<div class="ltick" aria-hidden="true"><div style="animation-duration:' + secs + 's;animation-delay:-' + (performance.now() / 1000 % secs).toFixed(2) + 's">' + one + one + '</div></div>';
  }
  let pickDay = null;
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
    const wk = weekLists(ws), fullNow2 = isFullWeek(ws, wk.list), sy = syncState();
    const surname = ((data.settings && data.settings.name) || '').trim().split(/\s+/).pop();
    let html = header('Welcome aboard', '', logTicker(), '<b>' + esc(rankOf(wk.list, fullNow2)) + (surname ? ' ' + esc(surname) : '') + '</b><br><span id="greetsys" class="gsys ' + sy.c + '">' + esc(sy.line) + '</span>') + '<main>';
    if (lastError && navigator.onLine) html += '<p class="alert">' + esc(lastError) + '</p>';
    if (!session) html += debriefCard();
    // Status report
    const last = workouts().slice().sort((a, b) => b.date.localeCompare(a.date))[0];
    const yd = new Date(); yd.setDate(yd.getDate() - 1);
    const lastWhen = last ? (last.date === today() ? 'today' : last.date === today(yd) ? 'yesterday' : fmtDay(last.date)) : '';
    let stepsRow = '';
    if ((data.steps || []).length) {
      const td = stepsDay(today()), s7 = new Date(); s7.setDate(s7.getDate() - 7);
      const wk7 = stepsDays(s7, today(yd)).filter(d => d.has), al = stepsAlert();
      const hrs = (data.steps || []).filter(x => x.date === today()).map(x => Number(x.hour));
      const at = hrs.length ? ' at ' + ('0' + Math.max(...hrs)).slice(-2) + ':00' : '';
      stepsRow = '<div class="srow' + (al && al.low ? ' low' : '') + '"><span class="k">Steps</span><span class="t1"><span style="color:var(--c2)">' + fmtN(td.total) + '</span> today' + at + '<br><span style="color:var(--muted)">' + (wk7.length ? fmtN(avgOf(wk7)) + ' a day, 7 days' : 'average from tomorrow') + (al && al.low ? ' · low' : '') + '</span></span></div>';
    }
    html += frame('fr', 'Status report', 'WK', String(trainWeek()),
      '<div class="srow"><span class="k">This week</span>' + rankHtml(wk.list, wk.cardio, fullNow2) + '<span class="t1" style="color:var(--c2)">' + (n < 2 ? (2 - n) + ' to minimum' : fullNow ? 'Minimum met<br><span style="color:var(--c7)">Full week</span>' : 'Minimum met<br><span style="color:var(--muted)">' + (MAIN.length - st.cur.main.size) + ' to go</span>') + '</span></div>' +
      (last ? '<div class="srow"><span class="k">Last mission</span><span class="t1"><span style="color:' + dayColour(last.day) + '">' + esc(last.day || 'No day') + '</span> · ' + lastWhen + '</span></div>' : '') +
      stepsRow +
      '<div class="srow two"><div><span class="k">Week streak</span><span class="n" style="color:var(--c1)">' + st.streak + '</span></div><div><span class="k">Full weeks</span><span class="n" style="color:var(--c4)">' + st.fullWeeks + '</span></div></div>',
      '', '<button class="cap sync ' + sy.c + '" id="syncdot" data-a="syncnow" aria-label="Sync now"></button>');
    // Missions
    const main = days.filter(d => !isShort(d) && !isBonus(d)), bonus = days.filter(isBonus), short = days.filter(isShort);
    const ab = d => d.split(' ').map(w => w[0]).join('').toUpperCase();
    if (pickDay && !days.includes(pickDay)) pickDay = null;
    const sel = pickDay || next;
    let mb = '<div class="strip">' + main.map((d, i) => {
      const ld = lastDoneOf(d), cls = doneWk[d] ? 'done' : d === next ? 'nx' : ['c7', 'c4', 'c6', 'c2'][i % 4];
      const sub = doneWk[d] ? '✓ ' + fmtDay(doneWk[d]).split(' ')[0] : d === next ? 'Next' : ld ? fmtDate(ld) : 'new';
      return '<button class="' + cls + (!session && d === sel ? ' sel' : '') + '" data-a="pick" data-day="' + esc(d) + '" aria-label="' + esc(d) + '"><small>' + esc(sub) + '</small>' + esc(ab(d)) + '</button>';
    }).join('') + '<span class="end"></span></div>';
    const engage = session
      ? '<button class="gl" data-a="resume"><b>Continue</b><span>' + esc(session.day) + ' · in progress</span></button>'
      : sel ? '<button class="gl" data-a="engage" data-day="' + esc(sel) + '"><b>Engage</b><span>' + esc(sel) + ' · ' + data.routine.filter(r => r.day === sel).length + ' ex · ~' + estMinutes(sel) + ' min</span></button>'
      : '<button class="gl" data-a="away"><b>Engage</b><span>Build a session</span></button>';
    const dft = sel && drafts()[sel];
    const side = !session && sel ? '<button class="brb" data-a="brief" data-day="' + esc(sel) + '"><b>Briefing</b>' + (dft ? '<em>Draft</em>' : '') + '</button>' : '';
    mb += '<div class="big">' + (side ? '<div class="side">' + side + '</div>' : '') + engage + '</div>';
    const two = (bonus.length ? '<button class="c3' + (!session && sel === bonus[0] ? ' sel' : '') + (doneWk[bonus[0]] ? ' dn' : '') + '" data-a="pick" data-day="' + esc(bonus[0]) + '"><b>' + (doneWk[bonus[0]] ? '✓ ' : '') + 'Bonus</b></button>' : '') +
      (short.length ? '<button class="c6' + (!session && sel && isShort(sel) ? ' sel' : '') + '" data-a="shortweek"><b>Reduced</b></button>' : '');
    if (two) mb += '<div class="qlog alt">' + two + '</div>';
    mb += '<div class="qlog"><button class="c6" data-a="away"><small>Build</small><b>Away</b></button><button class="c4" data-a="blank"><small>' + (drafts()[CUSTOM] ? 'Resume' : 'Build') + '</small><b>' + (drafts()[CUSTOM] ? esc(drafts()[CUSTOM].name) : 'Custom') + '</b></button></div>' +
      '<div class="qlog"><button class="c3" data-a="swim"><small>Log</small><b>Swim</b></button><button class="c2" data-a="walk"><small>Log</small><b>Walk</b></button><button class="c5" data-a="run"><small>Log</small><b>Run</b></button></div>';
    html += frame('fm', 'Missions', 'MS', ('0' + n).slice(-2), mb);
    // Systems
    const lm = missionList()[0], w = latest('kg'), alerts = balanceAlerts();
    const row = (a, c, t, v, id) => '<button data-a="' + a + '"><i class="blk ' + c + '"></i><b>' + t + '</b><span' + (id ? ' id="' + id + '"' : '') + '>' + v + '</span></button>';
    html += frame('fs', 'Systems', 'SY', '04', '<div class="sysl">' +
      row('missions', 'c4', 'Mission log', lm ? missionStats(lm).sets + ' sets · ' + esc(lm.day || 'No day') + ' ' + (lm.date === today() ? 'today' : fmtDate(lm.date)) : 'no missions yet') +
      row('cardio', 'c7', 'Cardio', (() => { const ws2 = weekStart(), sw = cardioSessions(isSwim).filter(x => x.date >= ws2).length, km = cardioSessions(isWalk).filter(x => x.date >= ws2).reduce((a, x) => a + walkDist(x), 0) / 1000; return (sw ? sw + (sw === 1 ? ' swim' : ' swims') : '0 swims') + (km ? ' · ' + km.toFixed(1) + ' km' : '') + ' this week'; })()) +
      row('bio', 'c6', 'Biometrics' + (alerts.length ? ' <i class="tdot ' + (alerts.some(x => x.level === 'red') ? 'red' : 'amber') + '"></i>' : ''), w ? w.v.toFixed(1) + ' kg · ' + fmtDate(w.date) : 'no entries yet') +
      row('syncnow', 'c2', 'Sync', esc(sy.t) + (data.fetchedAt ? ' · plan ' + new Date(data.fetchedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''), 'syncrow') +
      row('settings', 'c1', 'Setup', 'v' + VERSION) + '</div>');
    html += '</main>';
    $app.innerHTML = html;
  }

  // ---------- Biometrics (Body tab) ----------
  const BODY_FIELDS = [
    ['Body', [['kg', 'Weight', 'kg', 0.1]]],
    ['Structural mass', [['muscle', 'Muscle total', 'kg', 0.1], ['torso', 'Torso', 'kg', 0.1], ['rarm', 'Right arm', 'kg', 0.01], ['larm', 'Left arm', 'kg', 0.01], ['rleg', 'Right leg', 'kg', 0.01], ['lleg', 'Left leg', 'kg', 0.01]]],
    ['Fuel reserves', [['fatpct', 'Body fat', '%', 0.1], ['fatkg', 'Fat', 'kg', 0.1], ['visceral', 'Visceral fat', 'kg', 0.1], ['essential', 'Essential fat', 'kg', 0.1], ['reserve', 'Fat reserve', 'kg', 0.1], ['excess', 'Excess fat', 'kg', 0.1]]]
  ];
  function bodyList() {
    const base = data.body || [];
    const pending = Object.values(bqueue);
    const del = new Set(pending.filter(w => w.deleted).map(w => w.id));
    const all = base.filter(w => !pending.some(p => p.id === w.id && !p.deleted)).concat(pending.filter(w => !w.deleted));
    return all.filter(w => !del.has(w.id)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  }
  // Latest value of a field, and its change against the entry about 30 days earlier.
  function latest(key) {
    const list = bodyList().filter(w => w[key] != null && w[key] !== '');
    const last = list[list.length - 1];
    if (!last) return null;
    const ref = parseD(last.date); ref.setDate(ref.getDate() - 30);
    const old = list.filter(w => w.date <= today(ref)).pop() || list[0];
    return { v: Number(last[key]), d: Math.round((last[key] - old[key]) * 10) / 10, date: last.date, has30: old !== last };
  }
  const sign = d => (d > 0 ? '+' : '') + d.toFixed(1);
  function bioSection() {
    const w = latest('kg'), m = latest('muscle');
    const stats = w || m ? '<div class="stats">' + (w ? '<div class="stat c2"><b>' + w.v.toFixed(1) + '</b><span>kg weight' + (w.has30 ? ' · ' + sign(w.d) : '') + '</span></div>' : '') +
      (m ? '<div class="stat c4"><b>' + m.v.toFixed(1) + '</b><span>kg muscle' + (m.has30 ? ' · ' + sign(m.d) : '') + '</span></div>' : '') + '</div>' : '<p class="muted">No scans yet.</p>';
    const last = bodyList().slice(-1)[0];
    return '<section><h2 class="sec c6">' + (last ? '<span class="count">' + fmtDate(last.date) + '</span>' : '') + 'Biometrics</h2>' + stats +
      '<div class="pair" style="margin-top:8px"><button class="pillbtn c1" data-a="logscan"><span class="lbl">Log scan</span></button><button class="pillbtn c6" data-a="bio"><span class="lbl">Systems</span></button></div></section>';
  }
  function scanSheet() {
    const last = bodyList().slice(-1)[0] || {};
    let h = '<h3>Log scan</h3><p>Starts from your last scan. Switch off a field your scale did not measure.</p>';
    BODY_FIELDS.forEach(([grp, fields]) => {
      h += '<div class="grp">' + grp + '</div><div class="fl">' + fields.map(([k, label, unit, step]) => {
        const v = last[k] != null ? last[k] : (k === 'kg' ? 80 : '');
        return '<label class="fk"><input type="checkbox" data-k="' + k + '"' + (v !== '' ? ' checked' : '') + '><span>' + label + '</span></label>' + miniStepper('f_' + k, v === '' ? 0 : v, unit, step);
      }).join('') + '</div>';
    });
    h += '<label>Date</label><input class="field" type="date" id="bdate" value="' + today() + '"><button class="pillbtn c1 big" id="saveb" style="margin-top:14px"><span class="lbl">Save scan</span></button>';
    const bg = sheet(h);
    wireSteppers(bg);
    bg.querySelectorAll('.fl input[inputmode]').forEach(inp => inp.addEventListener('input', () => { const c = bg.querySelector('[data-k="' + inp.id.slice(2) + '"]'); if (c) c.checked = true; }));
    bg.querySelector('#saveb').addEventListener('click', () => {
      const e = { id: uid(), date: bg.querySelector('#bdate').value || today(), time: nowTime() };
      BODY_FIELDS.forEach(([, fields]) => fields.forEach(([k]) => {
        const on = bg.querySelector('[data-k="' + k + '"]').checked, v = num(bg.querySelector('#f_' + k).value);
        e[k] = on && v > 0 ? Math.round(v * 100) / 100 : null;
      }));
      if (e.kg == null && e.muscle == null && e.fatpct == null) { toast('Fill in at least one value'); return; }
      bqueue[e.id] = e; save(); closeSheet(); render(); toast('Scan saved'); sync();
    });
  }
  // A past scan in a floating LCARS panel: read it, edit it, or delete it.
  function scanOverlay(id, editing) {
    const all = bodyList(), i = all.findIndex(x => x.id === id), w = all[i];
    if (!w) return;
    const prev = i > 0 ? all[i - 1] : null;
    let body = '';
    BODY_FIELDS.forEach(([grp, fields]) => {
      body += '<div class="ov-g">' + grp + '</div>';
      fields.forEach(([k, label, unit, step]) => {
        const v = w[k];
        if (editing) {
          body += '<div class="ov-r ed"><label class="fk"><input type="checkbox" data-k="' + k + '"' + (v != null ? ' checked' : '') + '><span>' + label + '</span></label>' + miniStepper('o_' + k, v != null ? v : 0, unit, step) + '</div>';
        } else {
          const p = prev && prev[k] != null && v != null ? Math.round((v - prev[k]) * 100) / 100 : null;
          const dp = step < 0.1 ? 2 : 1;
          body += '<div class="ov-r"><span>' + label + '</span><b>' + (v != null ? Number(v).toFixed(dp) + ' <small>' + unit + '</small>' : '<em>not measured</em>') + '</b>' +
            '<i class="' + (p == null || p === 0 ? '' : p > 0 ? 'up' : 'dn') + '">' + (p == null ? '' : p === 0 ? '=' : (p > 0 ? '+' : '−') + Math.abs(p).toFixed(dp)) + '</i></div>';
        }
      });
    });
    if (editing) body += '<div class="ov-g">Date</div><input class="field" type="date" id="odate" value="' + esc(w.date) + '">';
    const foot = editing
      ? '<div class="ov-f"><button class="pillbtn c1" data-o="save"><span class="lbl">Save</span></button><button class="pillbtn c4" data-o="cancel"><span class="lbl">Cancel</span></button></div>'
      : '<div class="ov-f"><button class="pillbtn c3" data-o="edit"><span class="lbl">Edit</span></button><button class="pillbtn c5" data-o="del"><span class="lbl">Delete</span></button></div>';
    const sub = fmtDay(w.date) + (w.time ? ' · ' + esc(w.time) : '') + (prev && !editing ? '<br><span class="ov-vs">Change vs ' + fmtDate(prev.date) + '</span>' : '');
    closeSheet();
    const bg = document.createElement('div'); bg.className = 'ov-bg'; bg.id = 'sheet';
    bg.innerHTML = '<div class="ov">' + frame('fs', editing ? 'Edit scan' : 'Scan', 'SC', ('0' + (i + 1)).slice(-2),
      '<div class="ov-h">' + sub + '</div><div class="ov-s">' + body + '</div>' + foot) + '<button class="sx" aria-label="Close">×</button></div>';
    document.body.appendChild(bg);
    requestAnimationFrame(() => bg.classList.add('in'));
    bg.addEventListener('click', e => { if (e.target === bg) closeSheet(); });
    bg.querySelector('.sx').addEventListener('click', closeSheet);
    if (editing) {
      wireSteppers(bg);
      bg.querySelectorAll('.ov-r input[inputmode]').forEach(inp => inp.addEventListener('input', () => { const c = bg.querySelector('[data-k="' + inp.id.slice(2) + '"]'); if (c) c.checked = true; }));
    }
    bg.querySelectorAll('[data-o]').forEach(btn => btn.addEventListener('click', () => {
      const o = btn.dataset.o;
      if (o === 'edit') scanOverlay(id, true);
      else if (o === 'cancel') scanOverlay(id, false);
      else if (o === 'del') confirmSheet('Delete the scan from ' + fmtDate(w.date) + '?', () => { bqueue[id] = Object.assign({}, w, { deleted: true }); data.body = (data.body || []).filter(x => x.id !== id); saveData(); save(); render(); sync(); }, 'Delete');
      else if (o === 'save') {
        const e = Object.assign({}, w, { date: bg.querySelector('#odate').value || w.date });
        BODY_FIELDS.forEach(([, fields]) => fields.forEach(([k]) => {
          const on = bg.querySelector('[data-k="' + k + '"]').checked, v = num(bg.querySelector('#o_' + k).value);
          e[k] = on && v > 0 ? Math.round(v * 100) / 100 : null;
        }));
        if (e.kg == null && e.muscle == null && e.fatpct == null) { toast('Keep at least one value'); return; }
        bqueue[id] = e; save(); render(); toast('Scan updated'); sync(); scanOverlay(id, false);
      }
    }));
  }
  function bodyFigure(L, al) {
    const warn = {}; (al || []).forEach(a => { warn[a.key] = a.level === 'red' ? '#ff6f5e' : '#ffcc66'; });
    const v = k => (L[k] ? L[k].v.toFixed(2) + ' KG' : '–');
    const part = (k, x, y, w, h, c) => '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + Math.min(w, h) / 2.2 + '" fill="' + c + '" fill-opacity="' + (L[k] ? .42 : .06) + '" stroke="' + (warn[k] || c) + '" stroke-width="' + (warn[k] ? 3 : 1) + '"/>';
    const lab = (x1, y, x2, anchor, tx, name, k, c) => '<path d="M' + x1 + ' ' + y + ' H' + x2 + '" stroke="' + c + '" stroke-width=".9"/><text x="' + tx + '" y="' + (y - 5) + '" fill="' + c + '" text-anchor="' + anchor + '">' + name + '</text><text x="' + tx + '" y="' + (y + 9) + '" fill="#f1ede6" text-anchor="' + anchor + '">' + v(k) + '</text>';
    return '<svg viewBox="0 0 300 250" class="bodyfig"><circle cx="150" cy="26" r="16" fill="#0c0e18" stroke="#5a6396"/>' +
      part('torso', 122, 46, 56, 86, '#ff9e3d') + part('rarm', 96, 50, 20, 80, '#8f9dff') + part('larm', 184, 50, 20, 80, '#8f9dff') +
      part('rleg', 126, 138, 22, 98, '#c79cf0') + part('lleg', 152, 138, 22, 98, '#c79cf0') +
      '<g font-size="11" font-weight="700" letter-spacing=".06em">' + lab(150, 80, 240, 'end', 296, 'TORSO', 'torso', '#ff9e3d') + lab(106, 90, 60, 'start', 4, 'RIGHT ARM', 'rarm', '#8f9dff') +
      lab(194, 120, 240, 'end', 296, 'LEFT ARM', 'larm', '#8f9dff') + lab(137, 190, 60, 'start', 4, 'RIGHT LEG', 'rleg', '#c79cf0') + lab(163, 210, 240, 'end', 296, 'LEFT LEG', 'lleg', '#c79cf0') + '</g></svg>';
  }
  function trendChart(list, key, unit) {
    const d0 = new Date(); d0.setDate(d0.getDate() - 60);
    const pts = list.filter(w => w[key] != null && w.date >= today(d0));
    if (!pts.length) return '<p class="muted">No weight logged in the last 60 days.</p>';
    if (pts.length < 2) return '<p class="muted">' + Number(pts[0][key]).toFixed(1) + ' ' + unit + ' on ' + fmtDate(pts[0].date) + '. The trend line starts with your second entry.</p>';
    const W = 300, H = 140, P = 28, xs = pts.map(w => parseD(w.date).getTime()), ys = pts.map(w => Number(w[key]));
    const lo = Math.floor(Math.min(...ys) - 0.5), hi = Math.ceil(Math.max(...ys) + 0.5), x0 = Math.min(...xs), x1 = Math.max(...xs);
    const X = x => P + (x - x0) / Math.max(1, x1 - x0) * (W - P - 8), Y = y => 8 + (hi - y) / Math.max(0.1, hi - lo) * (H - 30);
    const ticks = [lo, Math.round((lo + hi) / 2), hi].map(v => '<line class="gl" x1="' + P + '" x2="' + W + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text class="ax" x="' + (P - 4) + '" y="' + (Y(v) + 3) + '" text-anchor="end">' + v + '</text>').join('');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="wchart">' + ticks + '<text class="ax" x="' + P + '" y="' + (H - 6) + '">' + fmtDate(pts[0].date) + '</text><text class="ax" x="' + W + '" y="' + (H - 6) + '" text-anchor="end">' + fmtDate(pts[pts.length - 1].date) + '</text>' +
      '<polyline class="wl" points="' + pts.map((w, i) => X(xs[i]).toFixed(1) + ',' + Y(ys[i]).toFixed(1)).join(' ') + '"/><circle class="wd" r="4" cx="' + X(xs[xs.length - 1]) + '" cy="' + Y(ys[ys.length - 1]) + '"/></svg>';
  }
  function renderBio() {
    const list = bodyList(), L = {};
    ['kg', 'muscle', 'torso', 'rarm', 'larm', 'rleg', 'lleg', 'fatpct', 'fatkg', 'visceral', 'essential', 'reserve', 'excess'].forEach(k => { L[k] = latest(k); });
    const bal = (a, b) => (L[a] && L[b] ? Math.round(Math.min(L[a].v, L[b].v) / Math.max(L[a].v, L[b].v) * 1000) / 10 + '%' : '–');
    const lastScan = list.slice(-1)[0], al = balanceAlerts();
    const d30 = (x, u, good) => x && x.has30 ? '<span style="color:' + (x.d === 0 ? 'var(--muted)' : (x.d > 0) === good ? 'var(--c7)' : 'var(--c1)') + '">' + (x.d > 0 ? '▲ ' : x.d < 0 ? '▼ ' : '= ') + Math.abs(x.d).toFixed(1) + u + '</span>' : '<span style="color:var(--muted)">no scan 30 days back</span>';
    const rowv = (k, v, c, sub) => '<div class="srow"><span class="k">' + k + '</span><span class="t1"><span class="big1" style="color:' + c + '">' + v + '</span><br>' + sub + '</span></div>';
    let html = header('Biometrics', 'home', '', '<b>Systems log</b><br>' + (lastScan ? list.length + (list.length === 1 ? ' entry' : ' entries') + ' · last ' + fmtDate(lastScan.date) : 'no entries yet')) + '<main>';
    // Hull status: the headline readouts, with the two log buttons
    html += frame('fr', 'Hull status', 'HS', ('0' + list.length).slice(-2).slice(-2),
      (L.kg ? rowv('Weight', L.kg.v.toFixed(1) + ' kg', 'var(--c2)', d30(L.kg, ' kg in 30 days', false)) : '<p class="muted">No weight logged yet.</p>') +
      (L.muscle ? rowv('Muscle', L.muscle.v.toFixed(1) + ' kg', 'var(--c3)', d30(L.muscle, ' kg in 30 days', true)) : '') +
      (L.fatpct ? rowv('Body fat', L.fatpct.v.toFixed(1) + '%', 'var(--c1)', d30(L.fatpct, ' pts in 30 days', false)) : '') +
      (al.length ? al.map(a => '<div class="srow low"><span class="k">Balance alert</span><span class="t1"><span>' + a.weak + ' ' + a.part + ' ' + a.pct + '% low</span></span></div>').join('') : '') +
      '<div class="qlog"><button class="c2" data-a="logweight"><small>Log</small><b>Weight</b></button><button class="c1" data-a="logscan"><small>Log</small><b>Scan</b></button></div>',
      '');
    // Structural mass: the figure and left-right balance
    html += frame('fm', 'Structural mass', 'SM', L.muscle ? Math.round(L.muscle.v) : '–',
      bodyFigure(L, al) + '<div class="srow"><span class="k">Left–right balance</span><span class="t1">Arms ' + bal('rarm', 'larm') + '<br>Legs ' + bal('rleg', 'lleg') + '</span></div>' +
      '');
    // Fuel reserves
    let fuel = '<div class="srow"><span class="k">Fat</span><span class="t1">' + (L.fatkg ? L.fatkg.v.toFixed(1) + ' kg' : '–') + '<br>' + d30(L.fatkg, ' kg in 30 days', false) + '</span></div>' +
      '<div class="srow"><span class="k">Visceral</span><span class="t1">' + (L.visceral ? L.visceral.v.toFixed(1) + ' kg' : '–') + '<br>' + d30(L.visceral, ' kg in 30 days', false) + '</span></div>';
    const e = L.essential, r = L.reserve, x = L.excess;
    if (e || r || x) {
      const tot = (e ? e.v : 0) + (r ? r.v : 0) + (x ? x.v : 0) || 1;
      const seg = (o, c) => (o ? '<i style="width:' + (o.v / tot * 100) + '%;background:' + c + '">' + o.v.toFixed(1) + '</i>' : '');
      fuel += '<div class="gk" style="margin-top:8px"><span>Fat breakdown</span><span>' + tot.toFixed(1) + ' kg</span></div><div class="comp">' + seg(e, 'var(--c7)') + seg(r, 'var(--c1)') + seg(x, 'var(--c5)') + '</div>' +
        '<div class="lg"><span><i style="background:var(--c7)"></i>Essential</span><span><i style="background:var(--c1)"></i>Reserve</span><span><i style="background:var(--c5)"></i>Excess</span></div>';
    }
    html += frame('ff', 'Fuel reserves', 'FR', L.fatpct ? Math.round(L.fatpct.v) + '%' : '–', fuel);
    // Sensor log: trends and the scan list
    html += frame('fs', 'Sensor log', 'SL', ('0' + list.length).slice(-2), metricChart() +
      '<div class="sysl scans">' + (list.slice().reverse().slice(0, 30).map(w => '<button class="wrow" data-a="scanview" data-id="' + esc(w.id) + '"><span>' + fmtDate(w.date) + '</span><b>' + [w.kg != null ? Number(w.kg).toFixed(1) + ' kg' : '', w.muscle != null ? 'muscle ' + Number(w.muscle).toFixed(1) : '', w.fatpct != null ? Number(w.fatpct).toFixed(1) + '% fat' : ''].filter(Boolean).join(' · ') +
      '</b><i class="go">›</i></button>').join('') || '<p class="muted">No scans yet.</p>') + '</div>');
    html += '</main>';
    $app.innerHTML = html;
  }

  // ---------- Cardio progress ----------
  let cardioTab = (store.get('cardioOpen', null) && store.get('cardioOpen', null) !== 'Steps') ? store.get('cardioOpen', null) : 'Swim';
  const isSwim = c => /^Swim/.test(c.exercise), isWalk = c => /walking/i.test(c.exercise);
  function cardioRows() {
    const del = new Set(Object.values(queue).filter(q => q.deleted).map(q => q.id));
    return (data.cardio || []).filter(c => !c.id || !del.has(c.id));
  }
  // One entry per swim or walk: rows logged together share date and time.
  function cardioSessions(filter) {
    const m = {};
    cardioRows().filter(filter).forEach(c => { const k = c.date + ' ' + c.time; (m[k] || (m[k] = { key: k, date: c.date, time: c.time, rows: [] })).rows.push(c); });
    return Object.values(m).sort((a, b) => b.key.localeCompare(a.key));
  }
  const laps = s => s.rows.reduce((a, r) => a + r.reps, 0);
  const walkDist = s => s.rows.reduce((a, r) => a + r.dist, 0), walkDur = s => s.rows.reduce((a, r) => a + r.dur, 0);
  const tooFast = s => walkDur(s) > 0 && walkDist(s) / walkDur(s) * 3.6 > 8 && !isRun(s.rows[0] || {});
  const climb = s => s.rows.reduce((a, r) => a + r.dist * r.inc / 100, 0);
  const monthKey = d => d.slice(0, 7);
  function lastMonthKey() { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return today(d).slice(0, 7); }

  function cardioHome() {
    const ws = weekStart(), weeks = [];
    for (let i = 7; i >= 0; i--) { const d = parseD(ws); d.setDate(d.getDate() - 7 * i); weeks.push(today(d)); }
    const swims = cardioSessions(isSwim), walks = cardioSessions(isWalk);
    const swimW = weeks.map(w => swims.filter(s => weekStart(s.date) === w).length);
    const foot = cardioSessions(c => isWalk(c) || isRun(c)), runs = cardioSessions(isRun);
    const walkW = weeks.map(w => foot.filter(s => weekStart(s.date) === w).reduce((a, s) => a + (tooFast(s) ? 0 : walkDist(s)), 0) / 1000);
    const bars = (vals, color) => { const mx = Math.max(1, ...vals); return '<div class="mini">' + vals.map((v, i) => '<i class="' + (i === vals.length - 1 ? 'cur' : '') + '" style="height:' + Math.max(4, v / mx * 46) + 'px' + (i === vals.length - 1 ? '' : ';background:' + color) + '"></i>').join('') + '</div>'; };
    let h = '<section><div class="pair"><button class="pillbtn c3" data-a="swim"><span class="lbl">Log swim</span></button><button class="pillbtn c2" data-a="walk"><span class="lbl">Log walk</span></button></div><button class="pillbtn c5" data-a="run" style="margin-top:0"><span class="lbl">Log run</span></button></section>' +
      '<section><h2 class="sec c7">Per week</h2><div class="panel">' +
      '<div class="mh"><b style="color:var(--c7)">Swims per week</b><span>this week ' + swimW[7] + '</span></div>' + bars(swimW, 'var(--c7)') +
      '<div class="mh" style="margin-top:12px"><b style="color:var(--c6)">Km on foot per week</b><span>this week ' + walkW[7].toFixed(1) + '</span></div>' + bars(walkW, 'var(--c6)') + '</div>' +
      '</section>';
    const longest = swims.slice().sort((a, b) => laps(b) - laps(a))[0];
    const most = walks.slice().sort((a, b) => climb(b) - climb(a))[0];
    const fast = walks.filter(s => !tooFast(s) && walkDur(s) >= 600 && walkDist(s) > 0).sort((a, b) => walkDist(b) / walkDur(b) - walkDist(a) / walkDur(a))[0];
    const rec = (t, v, sub) => '<div class="best"><b>' + t + '</b><span>' + v + '</span><small>' + sub + '</small></div>';
    const longRun = runs.slice().sort((a, b) => walkDist(b) - walkDist(a))[0];
    const nrec = [longest, most && climb(most) > 0, longRun, fast].filter(Boolean).length;
    if (nrec && !recOpen) h += '<section><h2 class="sec c1 secf" data-a="recfold"><span class="count">' + nrec + ' record' + (nrec > 1 ? 's' : '') + '</span>Records<i>▸</i></h2></section>';
    else if (nrec) h += '<section><h2 class="sec c1 secf" data-a="recfold"><span class="count">' + nrec + ' record' + (nrec > 1 ? 's' : '') + '</span>Records<i>▾</i></h2>' +
      (longest ? rec('Longest swim', laps(longest) + ' laps', fmtDate(longest.date) + ' · ' + longest.rows.map(r => r.exercise.replace('Swim: ', '').toLowerCase() + ' ' + r.reps).join(', ')) : '') +
      (most && climb(most) > 0 ? rec('Most climb in one walk', Math.round(climb(most)) + ' m', fmtDate(most.date) + ' · ' + (walkDist(most) / 1000).toFixed(1) + ' km at ' + most.rows[0].inc + '%') : '') +
      (longRun ? rec('Longest run', (walkDist(longRun) / 1000).toFixed(1) + ' km', fmtDate(longRun.date) + ' · ' + Math.round(walkDur(longRun) / 60) + ' min') : '') +
      (fast ? rec('Fastest walk', (walkDist(fast) / walkDur(fast) * 3.6).toFixed(1) + ' km/h', fmtDate(fast.date) + ' · ' + (walkDist(fast) / 1000).toFixed(1) + ' km in ' + Math.round(walkDur(fast) / 60) + ' min') : '') + '</section>';
    return h;
  }

  function renderCardio() {
    const mk = monthKey(today()), lm = lastMonthKey();
    let body = '';
    if (cardioTab === 'Swim') {
      const all = cardioSessions(isSwim), month = all.filter(s => monthKey(s.date) === mk), prev = all.filter(s => monthKey(s.date) === lm);
      const ml = month.reduce((a, s) => a + laps(s), 0), pl = prev.reduce((a, s) => a + laps(s), 0);
      const ch = pl ? Math.round((ml - pl) / pl * 100) : null;
      body += '<section><div class="tri3"><div class="stat c7"><b>' + ml + '</b><span>laps this month</span></div><div class="stat c3"><b>' + (month.length ? Math.round(ml / month.length) : '–') + '</b><span>laps per swim</span></div>' +
        '<div class="stat c2"><b>' + (ch == null ? '–' : (ch >= 0 ? '▲ ' : '▼ ') + Math.abs(ch) + '%') + '</b><span>vs last month</span></div></div></section>';
      const last10 = all.slice(0, 10).reverse();
      if (last10.length) {
        const W = 300, H = 130, mx = Math.max(10, ...last10.map(laps)), bw = Math.min(24, (W - 20) / last10.length - 6);
        let bars = '';
        last10.forEach((s, i) => {
          const x = 12 + i * ((W - 20) / last10.length), free = s.rows.filter(r => /Freestyle/.test(r.exercise)).reduce((a, r) => a + r.reps, 0), other = laps(s) - free;
          const hf = free / mx * 96, ho = other / mx * 96;
          bars += '<rect x="' + x + '" y="' + (H - 14 - hf - ho) + '" width="' + bw + '" height="' + ho + '" rx="3" fill="#c79cf0"/><rect x="' + x + '" y="' + (H - 14 - hf) + '" width="' + bw + '" height="' + hf + '" rx="3" fill="#8fc7ff"/>' +
            '<text x="' + (x + bw / 2) + '" y="' + (H - 18 - hf - ho) + '" class="ax" text-anchor="middle">' + laps(s) + '</text>';
        });
        body += '<section><h2 class="sec c3"><span class="count">Last ' + last10.length + '</span>Laps</h2><div class="panel"><svg viewBox="0 0 ' + W + ' ' + H + '" class="wchart">' + bars +
          '<line class="gl" x1="0" x2="' + W + '" y1="' + (H - 14) + '" y2="' + (H - 14) + '"/><text class="ax" x="12" y="' + (H - 2) + '">' + fmtDate(last10[0].date) + '</text><text class="ax" x="' + W + '" y="' + (H - 2) + '" text-anchor="end">' + fmtDate(last10[last10.length - 1].date) + '</text></svg>' +
          '<div class="lg"><span><i style="background:#8fc7ff"></i>Freestyle</span><span><i style="background:#c79cf0"></i>Other strokes</span></div></div></section>';
      }
      body += recentList(all.slice(0, 12), s => laps(s) + ' laps · ' + s.rows.map(r => r.exercise.replace('Swim: ', '').toLowerCase() + (s.rows.length > 1 ? ' ' + r.reps : '')).join(', '));
    } else if (cardioTab === 'Run') {
      body += runTab();
    } else {
      const all = cardioSessions(isWalk), month = all.filter(s => monthKey(s.date) === mk);
      const km = month.reduce((a, s) => a + walkDist(s), 0) / 1000, cl = month.reduce((a, s) => a + climb(s), 0), dur = month.reduce((a, s) => a + walkDur(s), 0);
      body += '<section><div class="tri3"><div class="stat c1"><b>' + km.toFixed(1) + '</b><span>km this month</span></div><div class="stat c6"><b>' + Math.round(cl) + '</b><span>m climbed</span></div>' +
        '<div class="stat c4"><b>' + (dur ? (km * 1000 / dur * 3.6).toFixed(1) : '–') + '</b><span>km/h average</span></div></div></section>';
      const last10 = all.slice(0, 10).reverse();
      if (last10.length) {
        const W = 300, H = 130, mxD = Math.max(1000, ...last10.map(walkDist)), step = (W - 30) / Math.max(1, last10.length - 1);
        const X = i => 16 + i * step, Y = d => H - 20 - d / mxD * (H - 40);
        const inc = last10.map((s, i) => '<rect x="' + (X(i) - 7) + '" y="' + (H - 20 - s.rows[0].inc * 5) + '" width="14" height="' + s.rows[0].inc * 5 + '" rx="2" fill="#d8a878" opacity=".55"/>').join('');
        const line = last10.map((s, i) => X(i).toFixed(1) + ',' + Y(walkDist(s)).toFixed(1)).join(' ');
        body += '<section><h2 class="sec c1"><span class="count">Last ' + last10.length + '</span>Walks</h2><div class="panel"><svg viewBox="0 0 ' + W + ' ' + H + '" class="wchart">' + inc +
          '<polyline points="' + line + '" fill="none" stroke="#ff9e3d" stroke-width="2.2"/>' + last10.map((s, i) => '<circle cx="' + X(i) + '" cy="' + Y(walkDist(s)) + '" r="3" fill="#ff9e3d"/>').join('') +
          '<line class="gl" x1="0" x2="' + W + '" y1="' + (H - 20) + '" y2="' + (H - 20) + '"/><text class="ax" x="16" y="' + (H - 6) + '">' + fmtDate(last10[0].date) + '</text><text class="ax" x="' + W + '" y="' + (H - 6) + '" text-anchor="end">' + fmtDate(last10[last10.length - 1].date) + '</text></svg>' +
          '<div class="lg"><span><i style="background:#ff9e3d"></i>Distance</span><span><i style="background:#d8a878"></i>Incline</span></div></div><p class="muted">Climb = distance × incline. 2 km at 7% is 140 m up.</p></section>';
      }
      body += recentList(all.slice(0, 12), s => (walkDist(s) / 1000).toFixed(1) + ' km · ' + Math.round(walkDur(s) / 60) + ' min · incline ' + s.rows[0].inc + ' · ' + Math.round(climb(s)) + ' m climb');
    }
    $app.innerHTML = header('Cardio', 'home', '') + '<main>' + cardioFrames(body) + '</main>';
  }
  // Cardio: a status frame with the log buttons, then the sensor array: one row per activity, tap to open its detail.
  let cardioOpen = store.get('cardioOpen', null);
  function stepsReadout() {
    if (!(data.steps || []).length) return '';
    const yd = new Date(); yd.setDate(yd.getDate() - 1);
    const td = stepsDay(today()), s7 = new Date(); s7.setDate(s7.getDate() - 7);
    const wk7 = stepsDays(s7, today(yd)).filter(d => d.has), al = stepsAlert();
    const hrs = (data.steps || []).filter(x => x.date === today()).map(x => Number(x.hour));
    const at = hrs.length ? ' at ' + ('0' + Math.max(...hrs)).slice(-2) + ':00' : '';
    return '<div class="srow' + (al && al.low ? ' low' : '') + '"><span class="k">Steps</span><span class="t1"><span style="color:var(--c2)">' + fmtN(td.total) + '</span> today' + at + '<br><span style="color:var(--muted)">' + (wk7.length ? fmtN(avgOf(wk7)) + ' a day, 7 days' : 'average from tomorrow') + (al && al.low ? ' · low' : '') + '</span></span></div>';
  }
  const subh = h => h.replace(/<h2 class="sec[^"]*"[^>]*>(?:<span class="count">[^<]*<\/span>)?([^<]*)(?:<i>[^<]*<\/i>)?<\/h2>/g, '<div class="subh">$1</div>').replace(/<section>|<\/section>/g, '');
  function spark(vals, col) {
    const m = Math.max(1, ...vals);
    return '<span class="spark">' + vals.map(v => '<i style="height:' + Math.max(8, v / m * 100) + '%;background:' + col + '"></i>').join('') + '</span>';
  }
  function cardioFrames(detail) {
    const ws = weekStart(), mk = monthKey(today());
    const swims = cardioSessions(isSwim), walks = cardioSessions(isWalk), runs = cardioSessions(isRun);
    const swW = swims.filter(x => x.date >= ws).length, kmW = walks.concat(runs).filter(x => x.date >= ws).reduce((a, x) => a + walkDist(x), 0) / 1000;
    let h = frame('fr', 'Cardio status', 'WK', String(trainWeek()),
      '<div class="srow"><span class="k">This week</span><span class="t1"><span style="color:var(--c3)">' + swW + (swW === 1 ? ' swim' : ' swims') + '</span> · <span style="color:var(--c2)">' + kmW.toFixed(1) + ' km</span> on foot</span></div>' +
      stepsReadout() +
      '<div class="qlog"><button class="c3" data-a="swim"><small>Log</small><b>Swim</b></button><button class="c2" data-a="walk"><small>Log</small><b>Walk</b></button><button class="c5" data-a="run"><small>Log</small><b>Run</b></button></div>');
    // Sensor array rows
    const s7 = new Date(); s7.setDate(s7.getDate() - 7); const yd = new Date(); yd.setDate(yd.getDate() - 1);
    const sdays = (data.steps || []).length ? stepsDays(s7, today(yd)) : [];
    const sm = swims.filter(x => monthKey(x.date) === mk), wm = walks.filter(x => monthKey(x.date) === mk);
    const wkm = wm.reduce((a, x) => a + walkDist(x), 0) / 1000, wdur = wm.reduce((a, x) => a + walkDur(x), 0);
    const lr = runs[0];
    const rows = [
      { t: 'Steps', col: 'var(--c2)', v: sdays.some(d => d.has) ? fmtN(avgOf(sdays.filter(d => d.has))) : '–', sub: 'a day · 7 days', sp: sdays.map(d => d.total) },
      { t: 'Swim', col: 'var(--c3)', v: String(sm.reduce((a, x) => a + laps(x), 0)), sub: 'laps this month', sp: swims.slice(0, 10).reverse().map(laps) },
      { t: 'Walk', col: 'var(--c6)', v: wkm.toFixed(1) + ' km', sub: 'this month' + (wdur ? ' · ' + (wkm * 1000 / wdur * 3.6).toFixed(1) + ' km/h' : ''), sp: walks.slice(0, 10).reverse().map(walkDist) },
      { t: 'Run', col: 'var(--c5)', v: lr ? (walkDist(lr) / 1000).toFixed(1) + ' km' : '–', sub: lr ? 'last run ' + fmtDate(lr.date) : 'no runs yet', sp: runs.slice(0, 10).reverse().map(walkDist) }];
    let sa = '';
    rows.forEach(r => {
      const open = cardioOpen === r.t;
      sa += '<button class="sa' + (open ? ' open' : '') + '" data-a="sarow" data-t="' + r.t + '"><i class="blk" style="background:' + r.col + '"></i><b style="color:' + r.col + '">' + r.t + '</b><span class="hv">' + r.v + '</span><span class="sub">' + r.sub + '</span>' + (r.sp.length ? spark(r.sp, r.col) : '<span></span>') + '</button>';
      if (open) {
        let d = '';
        if (r.t === 'Steps') { const keep = stepsOpen; stepsOpen = true; d = stepsSection().replace(/<h2[\s\S]*?<\/h2>/, '').replace(/<p class="lowline">[\s\S]*?<\/p>/, ''); stepsOpen = keep; }
        else d = detail;
        sa += '<div class="sa-det">' + subh(d) + '</div>';
      }
    });
    h += frame('fs', 'Sensor array', 'SA', '04', sa);
    return h;
  }
  function recentList(list, line) {
    if (!list.length) return '<section><h2 class="sec c4">Recent</h2><p class="muted">Nothing logged yet.</p></section>';
    return '<section><h2 class="sec c4">Recent</h2>' + list.map(s => {
      const ids = s.rows.map(r => r.id).filter(Boolean);
      return '<div class="rec"><span class="d">' + fmtDate(s.date) + '</span><span class="v">' + esc(line(s)) + '</span>' +
        (ids.length === s.rows.length ? '<button class="x" data-a="delcardio" data-key="' + esc(s.key) + '">×</button>' : '<span class="x0" title="From Fitbod: delete in the sheet">·</span>') + '</div>';
    }).join('') + '</section>';
  }
  function deleteCardio(key) {
    const s = cardioSessions(() => true).find(x => x.key === key); if (!s) return;
    s.rows.forEach(r => { queue[r.id] = { id: r.id, deleted: true, date: r.date, time: r.time, day: r.day, exercise: r.exercise, set: 1, _v: 99 }; });
    data.cardio = (data.cardio || []).filter(c => !s.rows.includes(c));
    const i = (data.sessions || []).findIndex(x => x.date === s.date && x.day === s.rows[0].day);
    if (i >= 0 && /^(Swim|Walk)$/.test(s.rows[0].day)) data.sessions.splice(i, 1);
    dropFromHistory(new Set(s.rows.map(r => r.id)), x => x.key === s.key);
    saveData(); save(); render(); toast('Deleted'); sync();
  }

  // Remove sets by id (synced history) or whole entries made in the app.
  function dropFromHistory(ids, match) {
    Object.keys(data.history).forEach(name => {
      data.history[name] = data.history[name].map(h => match(h) ? null : Object.assign({}, h, { sets: h.sets.filter(x => !x.id || !ids.has(x.id)) }))
        .filter(h => h && h.sets.length);
    });
  }

  // ---------- Mission log ----------
  let openMission = null;
  function missionList() {
    const del = new Set(Object.values(queue).filter(q => q.deleted).map(q => q.id));
    return (data.missions || []).map(m => Object.assign({}, m, { sets: m.sets.filter(x => !del.has(x.id)) }))
      .filter(m => m.sets.length).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  }
  const kindFor = name => Plan.kindOf(data.exercises[name]);
  // kg moved by one set: bodyweight sets count the latest scan weight plus anything added.
  // Hanging pull-ups and chin-ups lift your whole body, so day totals count your latest scan weight for them.
  const fullBody = name => /^(pull up|chin up|neutral grip pull up)$/i.test(String(name || '').trim());
  const bodyKg = () => { const bl = data && data.body ? bodyList().filter(w => w.kg) : []; return bl.length ? bl[bl.length - 1].kg : 0; };
  const setKg = (r, w, load, kind, name) => kind === 'bodyweight' ? (fullBody(name) ? r * (bodyKg() + (w || 0)) : 0) : r * w * (load || 0);
  function missionStats(m) {
    const work = m.sets.filter(x => !x.wu);
    const mins = m.mins || (m.end && m.time && m.end > m.time ? toMin(m.end) - toMin(m.time) : 0);
    return { sets: work.length, vol: Math.round(work.reduce((a, x) => a + setKg(x.r, x.w, x.load, kindFor(x.ex), x.ex), 0)), mins };
  }
  function missionSection() {
    const last = missionList()[0];
    return '<section><h2 class="sec c4">Mission log</h2><button class="pillbtn c7" data-a="missions"><span class="lbl">Recent missions</span><span class="meta">' +
      (last ? 'Last mission: ' + esc(last.day || 'No day') + ', ' + (last.date === today() ? 'today' : fmtDate(last.date)) + ' · ' + missionStats(last).sets + (missionStats(last).sets === 1 ? ' set' : ' sets') : 'Your missions from the last 8 weeks') + '</span></button></section>';
  }
  const DAYCOL = ['var(--c2)', 'var(--c4)', 'var(--c1)', 'var(--c7)', 'var(--c3)', 'var(--c6)', 'var(--c5)'];
  function dayColour(day) { const i = routineDays().indexOf(day); return i < 0 ? '#666' : /^Full/.test(day) ? 'var(--c6)' : DAYCOL[i % DAYCOL.length]; }
  function renderMissions() {
    const list = missionList(), weeks = [];
    list.forEach(m => { const k = weekStart(m.date); let w = weeks.find(x => x.k === k); if (!w) weeks.push(w = { k, items: [] }); w.items.push(m); });
    const mk = monthKey(today()), inMonth = workouts().filter(s => monthKey(s.date) === mk).length;
    const dom = new Date().getDate(), from = new Date(); from.setDate(from.getDate() - 365);
    const total = workouts().filter(s => s.date >= today(from)).length;
    let html = header('Mission log', 'home', '', '<b>Recent missions</b> · last 8 weeks') + '<main>';
    html += frame('fr', 'Mission status', 'MS', String(total), yearSection() +
      '<div class="srow"><span class="k">This month</span><span class="t1">' + inMonth + (inMonth === 1 ? ' mission' : ' missions') + ' · ' + (inMonth / Math.max(1, dom) * 7).toFixed(1) + ' a week</span></div>');
    let lg = '';
    if (!weeks.length) lg += '<p class="muted">No missions in the last 8 weeks. Tap Setup, then Reload plan, if you expected some.</p>';
    weeks.forEach(w => {
      lg += (w.k < weekStart() ? '<button class="wk2 wkb" data-a="wkdeb" data-w="' + w.k + '">' : '<div class="wk2">') + '<span>Week of ' + fmtDate(w.k) + '</span><span>' + w.items.length + (w.items.length === 1 ? ' mission' : ' missions') + (w.k < weekStart() ? ' ▸</span></button>' : '</span></div>');
      w.items.forEach(m => {
        const st = missionStats(m), d = parseD(m.date), col = dayColour(m.day);
        lg += '<button class="wo" data-a="mission" data-k="' + esc(m.date + '|' + m.time + '|' + m.day) + '"><span class="dt"><small>' + d.toLocaleDateString('en-GB', { weekday: 'short' }).toUpperCase() + '</small><b>' + d.getDate() + '</b></span>' +
          '<i class="bar" style="background:' + col + '"></i><span class="tx"><b style="color:' + (m.day ? col : 'var(--muted)') + '">' + esc(m.day || 'No day') + (m.away ? ' · away' : '') + '</b><span>' + st.sets + (st.sets === 1 ? ' set' : ' sets') + (st.vol ? ' · ' + fmtN(st.vol) + ' kg' : '') + (st.mins ? ' · ' + st.mins + ' min' : '') + '</span></span><span class="ch">›</span></button>';
      });
    });
    html += frame('fs', 'Mission log', 'ML', ('0' + weeks.length).slice(-2), lg);
    $app.innerHTML = html + '</main>';
  }
  // A mission report rebuilt from the logged sets, compared with the mission before it on the same day.
  function reportFromMission(m) {
    const earlier = missionList().filter(x => !x.away && (x.date + x.time) < (m.date + m.time));
    const byEx = (mm) => { const o = {}; (mm ? mm.sets : []).forEach(x => (o[x.ex] || (o[x.ex] = [])).push(x)); return o; };
    const cur = byEx(m), progress = [], lines = [], flags = [];
    // Last time this exercise was done: on the same day if possible, else on any day.
    const prevSets = name => { const has = x => x.sets.some(y => y.ex === name && !y.wu);
      const p = earlier.find(x => x.day && x.day === m.day && has(x)) || earlier.find(has); return p ? byEx(p)[name] : null; };
    Object.keys(cur).forEach(name => {
      const sets = cur[name], kind = kindFor(name), load = sets[0].load || 1, ps = prevSets(name);
      const vol = Plan.volume(sets, kind, load), last = ps ? Plan.volume(ps, kind, load) : null;
      if (sets.some(x => !x.wu)) progress.push({ name, kind, vol, last, cmp: m.away ? null : Plan.compare(vol, last) });
      lines.push({ name, text: setText(sets, kind), notes: sets.filter(x => x.note).map(x => x.note).join(' · '), flag: sets.some(x => x.flag) });
      const fl = sets.map((x, i) => (x.flag ? i + 1 : 0)).filter(Boolean);
      if (fl.length) flags.push({ name, sets: fl });
    });
    const st = missionStats(m);
    const mins = m.mins || (m.end && m.end > m.time ? Math.round((toMin(m.end) - toMin(m.time))) : null);
    return { day: m.day || 'No day', date: m.date, away: m.away, sets: st.sets, vol: st.vol, mins: mins || null, progress, lines,
      muscles: Muscles.tally(m.sets.map(x => ({ exercise: x.ex, reps: x.r, weight: x.w, load: x.load, warm: x.wu }))), ids: m.sets.map(x => x.id).filter(Boolean),
      total: m.sets.length, recs: missionCommendations(m), flags, deleted: false, fromLog: true };
  }
  const toMin = t => { const p = String(t).split(':'); return Number(p[0]) * 60 + Number(p[1] || 0); };
  function setText(sets, kind) {
    const work = sets.filter(x => !x.wu), wu = sets.length - work.length;
    const kg = w => String(Math.round(w * 100) / 100);
    const one = x => kind === 'timed' ? x.d + ' s' : kind === 'bodyweight' || !x.w ? x.r + ' reps' : x.r + ' × ' + kg(x.w) + ' kg';
    const same = work.length > 1 && work.every(x => one(x) === one(work[0]));
    return (same ? work.length + ' × ' + (kind === 'timed' ? work[0].d + ' s' : kind === 'bodyweight' || !work[0].w ? work[0].r + ' reps' : work[0].r + ' reps · ' + kg(work[0].w) + ' kg') : work.map(one).join(', ')) +
      (wu ? ' · ' + wu + ' warm-up' : '');
  }

  // ---------- Commendations ----------
  // A record is a heavier top set than ever before, or more reps at the best weight. Weighted exercises only.
  function liveCommendations() {
    const recs = data.records || (data.records = {}), out = [];
    session.exercises.forEach(ex => {
      if (ex.kind !== 'weighted') return;
      const sets = ex.sets.filter(s => s.done && !s.warm && s.weight > 0);
      if (!sets.length) return;
      const top = sets.reduce((a, s) => (s.weight > a.weight || (s.weight === a.weight && s.reps > a.reps) ? s : a));
      const b = recs[ex.name];
      if (b && (top.weight > b.w || (top.weight === b.w && top.reps > b.r))) {
        out.push({ name: ex.name, w: top.weight, r: top.reps, pw: b.w, pr: b.r });
        top.rec = true; top.pw = b.w; top.pr = b.r;
      }
      if (!b || top.weight > b.w || (top.weight === b.w && top.reps > b.r)) recs[ex.name] = { w: top.weight, r: top.reps };
    });
    return out;
  }
  function missionCommendations(m) {
    return m.sets.filter(x => x.rec).map(x => ({ name: x.ex, w: x.w, r: x.r, pw: x.pw, pr: x.pr }));
  }
  const kgs = w => String(Math.round(w * 100) / 100);
  function commendHtml(list, withDate) {
    return list.map(c => '<div class="best"><b>' + esc(c.name) + '</b><span>' + kgs(c.w) + ' kg</span><small>' + (withDate && c.date ? fmtDay(c.date) + ' · ' : '') + c.r + ' reps · ' +
      (c.w > c.pw ? 'up from ' + kgs(c.pw) + ' kg' : 'up from ' + c.pr + ' reps') + '</small></div>').join('');
  }

  // ---------- Exercise history ----------
  let exhName = '', exhRange = '1y', exhLoading = false;
  function localHistory(name) {
    const byKey = {};
    (data.history[name] || []).forEach(h => { byKey[h.date + '|' + h.day] = { date: h.date, day: h.day, sets: h.sets.map(x => Object.assign({ load: 0 }, x)) }; });
    missionList().forEach(m => {
      const sets = m.sets.filter(x => x.ex === name);
      if (sets.length) byKey[m.date + '|' + m.day] = { date: m.date, day: m.day, sets: sets.map(x => ({ n: x.n, r: x.r, w: x.w, wu: x.wu, d: x.d, load: x.load, flag: x.flag, note: x.note, id: x.id })) };
    });
    return Object.values(byKey).sort((a, b) => a.date.localeCompare(b.date));
  }
  function historyButton(name) {
    const list = (store.get('exh', {})[name] || {}).list || localHistory(name);
    const last = list[list.length - 1], work = last ? last.sets.filter(x => !x.wu) : [];
    const best = Math.max(0, ...list.flatMap(h => h.sets.filter(x => !x.wu).map(x => x.w)));
    const meta = last ? 'Last: ' + (work.length ? setText(work.map(x => Object.assign({ ex: name }, x)), kindFor(name)) : '') + ', ' + fmtDate(last.date) + (best ? ' · best ' + kgs(best) + ' kg' : '') : 'Your sessions and progress';
    return '<button class="pillbtn c1" data-a="exhist" data-n="' + esc(name) + '" style="margin:10px 0 12px"><span class="lbl">Exercise history</span><span class="meta">' + esc(meta) + '</span></button>';
  }
  async function loadHistory(name) {
    if (!cfg.url || !navigator.onLine) return;
    exhLoading = true;
    try {
      const res = await fetch(cfg.url + (cfg.url.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(cfg.token) + '&exercise=' + encodeURIComponent(name));
      const j = await res.json();
      if (j.ok) { const c = store.get('exh', {}); c[name] = { at: Date.now(), list: j.history }; store.set('exh', c); }
    } catch (e) { /* offline or blocked: keep what we have */ }
    exhLoading = false;
    if (view === 'exhist' && exhName === name) render();
  }
  function openHistory(name) {
    closeSheet(); exhName = name; exhRange = '1y'; histBack = view; view = 'exhist'; render(); window.scrollTo(0, 0); loadHistory(name);
  }
  let histBack = 'home';
  function renderHistory() {
    const name = exhName, kind = kindFor(name), cached = store.get('exh', {})[name];
    const all = (cached && cached.list) || localHistory(name);
    const days = { '3m': 92, '1y': 366, all: 1e5 }[exhRange], from = new Date(); from.setDate(from.getDate() - days);
    const list = all.filter(h => h.date >= today(from) && h.sets.some(x => !x.wu));
    const top = h => { const w = h.sets.filter(x => !x.wu); return kind === 'weighted' ? Math.max(...w.map(x => x.w)) : kind === 'timed' ? Math.max(...w.map(x => x.d)) : Math.max(...w.map(x => x.r)); };
    const vol = h => Plan.volume(h.sets, kind, (h.sets[0] && h.sets[0].load) || (data.exercises[name] || {}).load || 1);
    const unit = kind === 'weighted' ? 'kg' : kind === 'timed' ? 's' : 'reps';
    let html = header(name, 'histback', '', '<b>Exercise history</b>' + (exhLoading ? ' · loading from sheet' : cached ? '' : ' · recent only, offline')) + '<main>' +
      '<div class="chips">' + [['3m', '3 months'], ['1y', '1 year'], ['all', 'All']].map(([k, l]) => '<button class="chip' + (k === exhRange ? ' on' : '') + '" data-a="exrange" data-rg="' + k + '">' + l + '</button>').join('') + '</div>';
    if (!list.length) { $app.innerHTML = html + '<p class="muted">No sessions in this range.</p></main>'; return; }
    const bestTop = Math.max(...list.map(top)), bestVol = Math.max(...list.map(vol));
    html += '<section><div class="tri3"><div class="stat c1"><b>' + kgs(bestTop) + '</b><span>' + unit + ' best</span></div><div class="stat c4"><b>' + fmtN(bestVol) + '</b><span>best volume</span></div>' +
      '<div class="stat c3"><b>' + list.length + '</b><span>sessions</span></div></div></section>';
    // chart: top set line, volume bars, red ticks for integrity warnings, dashed line over breaks
    const W = 300, H = 150, P = 30, xs = list.map(h => parseD(h.date).getTime()), ys = list.map(top), vs = list.map(vol);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), lo = Math.min(...ys), hi = Math.max(...ys), pad = Math.max(1, (hi - lo) * 0.15);
    const X = x => P + (x1 > x0 ? (x - x0) / (x1 - x0) : 0.5) * (W - P - 8), Y = y => 10 + (hi + pad - y) / (hi - lo + 2 * pad) * (H - 40), mv = Math.max(1, ...vs);
    let g = [lo, hi].map(v => '<line class="gl" x1="' + P + '" x2="' + W + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '"/><text class="ax" x="' + (P - 4) + '" y="' + (Y(v) + 3).toFixed(1) + '" text-anchor="end">' + kgs(v) + '</text>').join('');
    g += list.map((h, i) => '<rect x="' + (X(xs[i]) - 3.5).toFixed(1) + '" y="' + (H - 26 - vs[i] / mv * 46).toFixed(1) + '" width="7" height="' + (vs[i] / mv * 46).toFixed(1) + '" rx="2" fill="#8f9dff" opacity=".45"/>').join('');
    let seg = [];
    const flush = () => { if (seg.length > 1) g += '<polyline points="' + seg.join(' ') + '" fill="none" stroke="#ff9e3d" stroke-width="2.2"/>'; seg = []; };
    list.forEach((h, i) => {
      if (i && xs[i] - xs[i - 1] > 60 * 864e5) { flush(); g += '<line x1="' + X(xs[i - 1]).toFixed(1) + '" y1="' + Y(ys[i - 1]).toFixed(1) + '" x2="' + X(xs[i]).toFixed(1) + '" y2="' + Y(ys[i]).toFixed(1) + '" stroke="#ff9e3d" stroke-width="1.2" stroke-dasharray="3 4" opacity=".6"/>'; }
      seg.push(X(xs[i]).toFixed(1) + ',' + Y(ys[i]).toFixed(1));
    });
    flush();
    g += list.map((h, i) => '<circle cx="' + X(xs[i]).toFixed(1) + '" cy="' + Y(ys[i]).toFixed(1) + '" r="3.2" fill="#ff9e3d"/>' +
      (h.sets.some(x => x.flag) ? '<path d="M' + X(xs[i]).toFixed(1) + ' ' + (H - 22) + ' v-10" stroke="#ff6f5e" stroke-width="3" stroke-linecap="round"/>' : '')).join('');
    const yd = d => fmtDate(d) + (list[0].date.slice(0, 4) !== list[list.length - 1].date.slice(0, 4) ? ' ' + d.slice(0, 4) : '');
    g += '<text class="ax" x="' + P + '" y="' + (H - 6) + '">' + yd(list[0].date) + '</text><text class="ax" x="' + W + '" y="' + (H - 6) + '" text-anchor="end">' + yd(list[list.length - 1].date) + '</text>';
    html += '<section><h2 class="sec c1"><span class="count">Top set</span>Progress</h2><div class="panel"><svg viewBox="0 0 ' + W + ' ' + H + '" class="wchart">' + g + '</svg>' +
      '<div class="lg"><span><i style="background:#ff9e3d"></i>Top set (' + unit + ')</span><span><i style="background:#8f9dff"></i>Volume</span>' + (list.some(h => h.sets.some(x => x.flag)) ? '<span><i style="background:#ff6f5e"></i>Integrity warning</span>' : '') + '</div></div></section>';
    html += '<section><h2 class="sec c4">Sessions</h2>' + list.slice().reverse().map(h => {
      const notes = h.sets.filter(x => x.note).map(x => x.note);
      return '<div class="exl"><b>' + esc(fmtDay(h.date)) + (h.date.slice(0, 4) !== today().slice(0, 4) ? ' ' + h.date.slice(0, 4) : '') + (h.day ? ' · ' + esc(h.day) : '') + (h.sets.some(x => x.flag) ? ' <i class="flagdot"></i>' : '') + '</b><span class="hv">' + fmtN(vol(h)) + (kind === 'weighted' ? ' kg' : '') + '</span>' +
        '<span>' + esc(setText(h.sets.map(x => Object.assign({ ex: name }, x)), kind)) + '</span>' + (notes.length ? '<span class="nt">' + notes.map(esc).join(' · ') + '</span>' : '') + '</div>';
    }).join('') + '</section></main>';
    $app.innerHTML = html;
  }

  // ---------- Edit sets of a past mission ----------
  let equeue = store.get('equeue', {});
  function editExerciseSheet(name) {
    const r = openMission, m = (data.missions || []).find(x => x.sets.some(y => r.ids.includes(y.id)));
    if (!m) return;
    const sets = m.sets.filter(x => x.ex === name);
    const kind = kindFor(name);
    let h = '<h3>' + esc(name) + '</h3><p>Fix a set. Saved to the sheet by its Set ID.</p>';
    sets.forEach((x, i) => {
      h += '<div class="grp">Set ' + (i + 1) + (x.wu ? ' · warm-up' : '') + '</div><div class="fl">' +
        (kind === 'timed' ? '<span class="fk">Time</span>' + miniStepper('ed' + i, x.d || 0, 's', 5) : '<span class="fk">Reps</span>' + miniStepper('er' + i, x.r, 'reps', 1)) +
        (kind === 'weighted' ? '<span class="fk">Weight</span>' + miniStepper('ew' + i, x.w, 'kg', 0.5) : '') +
        '</div><input class="field" id="en' + i + '" placeholder="Note" value="' + esc(x.note || '') + '" style="margin:2px 0 0">';
    });
    h += '<div id="newsets"></div><div class="row"><button class="ghost" id="addset">+ Add set</button></div>';
    h += '<button class="pillbtn c1 big" id="saveedit" style="margin-top:14px"><span class="lbl">Save changes</span></button>';
    const bg = sheet(h); wireSteppers(bg);
    let added = 0;
    const work = sets.filter(x => !x.wu), tmpl = work[work.length - 1] || sets[sets.length - 1] || { r: 8, w: 0 };
    bg.querySelector('#addset').addEventListener('click', () => {
      const i = sets.length + added++;
      bg.querySelector('#newsets').insertAdjacentHTML('beforeend', '<div class="grp">Set ' + (i + 1) + ' · new</div><div class="fl">' +
        (kind === 'timed' ? '<span class="fk">Time</span>' + miniStepper('ed' + i, tmpl.d || 30, 's', 5) : '<span class="fk">Reps</span>' + miniStepper('er' + i, tmpl.r, 'reps', 1)) +
        (kind === 'weighted' ? '<span class="fk">Weight</span>' + miniStepper('ew' + i, tmpl.w, 'kg', 0.5) : '') +
        '</div><input class="field" id="en' + i + '" placeholder="Note" value="" style="margin:2px 0 0">');
    });
    bg.querySelector('#saveedit').addEventListener('click', () => {
      const n0 = sets.length;
      sets.slice(0, n0).forEach((x, i) => {
        const rEl = bg.querySelector('#er' + i), dEl = bg.querySelector('#ed' + i), wEl = bg.querySelector('#ew' + i);
        const reps = rEl ? Math.round(num(rEl.value)) : x.r, d = dEl ? Math.round(num(dEl.value)) : (x.d || 0);
        const w = wEl ? Math.round(num(wEl.value) * 100) / 100 : x.w, note = bg.querySelector('#en' + i).value.trim();
        if (reps === x.r && w === x.w && d === (x.d || 0) && note === (x.note || '')) return;
        x.r = reps; x.w = w; x.d = d; x.note = note;
        equeue[x.id] = Object.assign({ id: x.id, reps, weight: w, note }, dEl ? { dur: d } : {});
        Object.values(data.history).forEach(list => list.forEach(hh => hh.sets.forEach(y => { if (y.id === x.id) { y.r = reps; y.w = w; y.d = d; y.note = note; } })));
      });
      // New sets: logged like a set ticked live, under this mission's date and day, after its last set.
      const hs = (data.history[name] || []).find(hh => hh.date === m.date && (hh.day || '') === (m.day || ''));
      for (let k = 0; k < added; k++) {
        const i = n0 + k, wEl = bg.querySelector('#ew' + i);
        const rEl = bg.querySelector('#er' + i), dEl = bg.querySelector('#ed' + i);
        const reps = rEl ? Math.round(num(rEl.value)) : 0, dur = dEl ? Math.round(num(dEl.value)) : (tmpl.d || 0);
        const w = wEl ? Math.round(num(wEl.value) * 100) / 100 : 0, note = bg.querySelector('#en' + i).value.trim();
        if (!reps && !w && !(dEl && dur)) continue;
        const id = uid(), n = sets.filter(x => !x.wu).length + 1;
        queueSet({ id, exercise: name, setNo: n, reps, rl: null, weight: w, load: tmpl.load || (data.exercises[name] || {}).load || 1, warm: false, dur, dist: 0, incline: 0, note, time: m.end || m.time },
          false, { date: m.date, day: m.day, away: m.away });
        const ms = { ex: name, n, r: reps, w, load: tmpl.load || 1, wu: false, d: dur, flag: false, note, id };
        m.sets.push(ms); sets.push(ms); openMission.ids.push(id);
        if (hs) hs.sets.push({ n, r: reps, w, rl: null, wu: false, d: dur, m: 0, inc: 0, flag: false, note, id });
      }
      store.set('equeue', equeue); saveData(); closeSheet();
      openMission = reportFromMission(m); render(); toast('Saved'); sync();
    });
  }

  // ---------- Log weight ----------
  function weightSheet() {
    const last = bodyList().filter(w => w.kg != null).slice(-1)[0];
    const bg = sheet('<h3>Log weight</h3><p>' + (last ? 'Starts from your last weigh-in: ' + Number(last.kg).toFixed(1) + ' kg on ' + fmtDate(last.date) + '.' : 'Your weight in kg.') + '</p>' +
      '<div class="bigstep">' + miniStepper('wkg', last ? Number(last.kg) : 80, 'kg', 0.1) + '</div>' +
      '<label>Date</label><input class="field" type="date" id="wdate" value="' + today() + '"><button class="pillbtn c2 big" id="savew" style="margin-top:14px"><span class="lbl">Save weight</span></button>');
    wireSteppers(bg);
    bg.querySelector('#savew').addEventListener('click', () => {
      const kg = Math.round(num(bg.querySelector('#wkg').value) * 10) / 10;
      if (!(kg > 0)) { toast('Type your weight'); return; }
      const e = { id: uid(), date: bg.querySelector('#wdate').value || today(), time: nowTime(), kg };
      BODY_FIELDS.forEach(([, f]) => f.forEach(([k]) => { if (k !== 'kg') e[k] = null; }));
      bqueue[e.id] = e; save(); closeSheet(); render(); toast('Weight saved'); sync();
    });
  }

  // ---------- Home tiles ----------
  function homeTiles() {
    const last = missionList()[0], ws = weekStart();
    const swims = cardioSessions(isSwim).filter(s => s.date >= ws).length, km = cardioSessions(isWalk).filter(s => s.date >= ws).reduce((a, s) => a + walkDist(s), 0) / 1000;
    const w = latest('kg');
    const tile = (a, c, t, n, s) => '<button class="tile ' + c + '" data-a="' + a + '"><span class="t">' + t + '</span><span><span class="n">' + n + '</span><span class="s">' + s + '</span></span></button>';
    return '<section><h2 class="sec c4">Systems</h2><div class="tiles">' +
      tile('missions', 'c4', 'Mission log', last ? missionStats(last).sets : '–', last ? 'sets · ' + esc(last.day || 'No day') + ', ' + (last.date === today() ? 'today' : fmtDate(last.date)) : 'no missions yet') +
      tile('cardio', 'c7', 'Cardio', swims || km ? (swims ? swims : km.toFixed(1)) : '0', swims ? (swims === 1 ? 'swim' : 'swims') + ' this week' + (km ? ' · ' + km.toFixed(1) + ' km' : '') : km ? 'km walked this week' : 'swims this week') +
      tile('bio', 'c6', 'Biometrics' + (balanceAlerts().length ? ' <i class="tdot ' + (balanceAlerts().some(x => x.level === 'red') ? 'red' : 'amber') + '"></i>' : ''), w ? w.v.toFixed(1) : '–', w ? 'kg · ' + fmtDate(w.date) : 'no entries yet') +
      tile('away', 'c2', 'Away', '›', 'build a session') + '</div></section>';
  }

  // ---------- Metric charts (Systems log) ----------
  let bioMetric = 'kg', bioRange = '90';
  const METRICS = [['kg', 'Weight', 'kg'], ['muscle', 'Muscle', 'kg'], ['fatpct', 'Fat %', '%'], ['fatkg', 'Fat', 'kg'], ['visceral', 'Visceral', 'kg'], ['torso', 'Torso', 'kg'], ['arms', 'Arms', 'kg'], ['legs', 'Legs', 'kg']];
  function metricChart() {
    const m = METRICS.find(x => x[0] === bioMetric), keys = bioMetric === 'arms' ? ['rarm', 'larm'] : bioMetric === 'legs' ? ['rleg', 'lleg'] : [bioMetric];
    const from = new Date(); from.setDate(from.getDate() - (bioRange === 'all' ? 1e5 : Number(bioRange)));
    const list = bodyList().filter(w => w.date >= today(from) && keys.some(k => w[k] != null));
    let h = '<div class="chips">' + METRICS.map(x => '<button class="chip' + (x[0] === bioMetric ? ' on' : '') + '" data-a="bmetric" data-m="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>' +
      '<div class="chips">' + [['30', '30 days'], ['90', '90 days'], ['all', 'All']].map(([k, l]) => '<button class="chip' + (k === bioRange ? ' on' : '') + '" data-a="brange" data-rg="' + k + '">' + l + '</button>').join('') + '</div>';
    if (!list.length) return h + '<p class="muted">No ' + m[1].toLowerCase() + ' readings in this range.</p>';
    const series = keys.map((k, i) => ({ k, col: ['#ff9e3d', '#8fc7ff'][i], pts: list.filter(w => w[k] != null).map(w => ({ t: parseD(w.date).getTime(), v: Number(w[k]), date: w.date })) }));
    const first = series[0].pts[0], last = series[0].pts[series[0].pts.length - 1];
    const ch = Math.round((last.v - first.v) * 10) / 10;
    h += '<p class="chg2">' + (series[0].pts.length > 1 ? (ch > 0 ? '+' : '') + ch.toFixed(1) + ' ' + m[2] + ' ' + (keys.length > 1 ? 'right ' : '') + 'since ' + fmtDate(first.date) : last.v.toFixed(1) + ' ' + m[2] + ' on ' + fmtDate(last.date) + '. The line starts with your second reading.') + '</p>';
    const allP = series.flatMap(s => s.pts);
    if (allP.length < 2) return h;
    const W = 300, H = 140, P = 30, t0 = Math.min(...allP.map(p => p.t)), t1 = Math.max(...allP.map(p => p.t));
    const lo = Math.min(...allP.map(p => p.v)), hi = Math.max(...allP.map(p => p.v)), pad = Math.max(0.2, (hi - lo) * 0.15);
    const X = t => P + (t1 > t0 ? (t - t0) / (t1 - t0) : 0.5) * (W - P - 8), Y = v => 8 + (hi + pad - v) / (hi - lo + 2 * pad) * (H - 30);
    let g = [lo, hi].map(v => '<line class="gl" x1="' + P + '" x2="' + W + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '"/><text class="ax" x="' + (P - 4) + '" y="' + (Y(v) + 3).toFixed(1) + '" text-anchor="end">' + v.toFixed(1) + '</text>').join('');
    series.forEach(s => { g += '<polyline points="' + s.pts.map(p => X(p.t).toFixed(1) + ',' + Y(p.v).toFixed(1)).join(' ') + '" fill="none" stroke="' + s.col + '" stroke-width="2.2"/>' + s.pts.map(p => '<circle cx="' + X(p.t).toFixed(1) + '" cy="' + Y(p.v).toFixed(1) + '" r="3" fill="' + s.col + '"/>').join(''); });
    g += '<text class="ax" x="' + P + '" y="' + (H - 6) + '">' + fmtDate(today(new Date(t0))) + '</text><text class="ax" x="' + W + '" y="' + (H - 6) + '" text-anchor="end">' + fmtDate(today(new Date(t1))) + '</text>';
    return h + '<svg viewBox="0 0 ' + W + ' ' + H + '" class="wchart">' + g + '</svg>' + (keys.length > 1 ? '<div class="lg"><span><i style="background:#ff9e3d"></i>Right</span><span><i style="background:#8fc7ff"></i>Left</span></div>' : '');
  }

  // ---------- Weekly debrief ----------
  function prevWeekStart() { const d = parseD(weekStart()); d.setDate(d.getDate() - 7); return today(d); }
  function debriefCard() {
    const wk = prevWeekStart();
    if (store.get('debriefSeen', '') === wk) return '';
    const ms = missionList().filter(m => weekStart(m.date) === wk);
    if (!ms.length) return '';
    const rec = ms.reduce((a, m) => a + missionCommendations(m).length, 0);
    return '<section><button class="pillbtn debrief" data-a="debrief"><span class="tag">New</span><span class="lbl">Weekly debrief</span><span class="meta">Week of ' + fmtDate(wk) + ' · ' + ms.length + (ms.length === 1 ? ' mission' : ' missions') +
      (rec ? ' · ' + rec + (rec === 1 ? ' commendation' : ' commendations') : '') + '</span></button></section>';
  }
  function renderDebrief() {
    const wk = debriefWeek || prevWeekStart(), end = parseD(wk); end.setDate(end.getDate() + 6);
    const before = parseD(wk); before.setDate(before.getDate() - 7);
    const ms = missionList().filter(m => weekStart(m.date) === wk), prev = missionList().filter(m => weekStart(m.date) === today(before));
    const vol = list => list.reduce((a, m) => a + missionStats(m).vol, 0), v = vol(ms), pv = vol(prev);
    const mins = ms.reduce((a, m) => a + missionStats(m).mins, 0);
    const mainDone = new Set(ms.map(m => m.day).filter(d => MAIN.includes(d))), missing = MAIN.filter(d => !mainDone.has(d));
    const isFull = isFullWeek(wk, workouts().filter(s => weekStart(s.date) === wk));
    const n = ms.length;
    let html = header('Weekly debrief', debriefBack, '', '<b>Debrief ' + logCode(wk).slice(4) + '</b><br>' + fmtDate(wk) + ' to ' + fmtDate(today(end))) + '<main>';
    html += '<section><h2 class="sec c3"><span class="count">' + n + (n === 1 ? ' mission' : ' missions') + '</span>Week of ' + fmtDate(wk) + '</h2><div class="wkrow" style="margin-top:0">' +
      (() => { const w = weekLists(wk); return rankHtml(w.list, w.cardio, isFull); })() + '<span class="wkt">' + (n >= 2 ? 'Streak kept' : 'Streak broken') + '</span><span class="wks">' +
      (isFull ? 'Full week' : wk >= cutoverWeek() ? 'Not a full week · ' + missing.join(', ') + ' missing' : 'Not a full week') + '</span></div></section>';
    const cmp = Plan.compare(v, pv);
    html += '<section><div class="stats"><div class="stat c2"><b>' + fmtN(v) + '</b><span>kg volume</span></div><div class="stat c7"><b>' + (cmp ? (cmp.dir === 'up' ? '▲ ' : cmp.dir === 'down' ? '▼ ' : '= ') + Math.abs(cmp.pct) + '%' : '–') + '</b><span>vs week before</span></div></div>' + (mins ? '<p class="muted" style="margin:8px 2px 0">' + (mins >= 60 ? Math.floor(mins / 60) + ' h ' : '') + (mins % 60) + ' min trained' + (ms.some(m => !missionStats(m).mins) ? ' (Fitbod sessions not counted)' : '') + '.</p>' : '') + '</section>';
    const recs = ms.flatMap(m => missionCommendations(m).map(c => Object.assign({ date: m.date }, c)));
    html += '<section><h2 class="sec c1">Commendations</h2>' + (recs.length ? commendHtml(recs, true) : '<p class="muted" style="margin:4px">No new records this week.</p>') + '</section>';
    const flags = ms.flatMap(m => { const seen = {}; return m.sets.filter(x => x.flag && !seen[x.ex] && (seen[x.ex] = 1)).map(x => ({ ex: x.ex, date: m.date })); });
    html += '<section><h2 class="sec c5">Integrity warnings</h2>' + (flags.length ? flags.map(f => '<div class="exl"><b>' + esc(f.ex) + '</b><span>' + fmtDay(f.date) + '</span></div>').join('') : '<p class="muted" style="margin:4px">None this week.</p>') + '</section>';
    const notes = ms.flatMap(m => m.sets.filter(x => x.note).map(x => ({ ex: x.ex, note: x.note, date: m.date })));
    if (notes.length) html += '<section><h2 class="sec c2">Notes</h2>' + notes.map(x => '<div class="exl"><b>' + esc(x.ex) + '</b><span>' + fmtDay(x.date) + ' · ' + esc(x.note) + '</span></div>').join('') + '</section>';
    const mus = Muscles.tally(ms.flatMap(m => m.sets.map(x => ({ exercise: x.ex, reps: x.r, weight: x.w, load: x.load, warm: x.wu }))));
    const rows = Object.entries(mus).sort((a, b) => b[1].score - a[1].score), max = Math.max(1, ...rows.map(x => x[1].score));
    if (rows.length) {
      const light = rows.slice(-2).map(([k]) => (Muscles.NAMES[k] || k).toLowerCase());
      html += '<section><h2 class="sec c4">Systems engaged</h2>' + rows.map(([k, x]) => '<div class="sys"><span class="nm">' + esc(Muscles.NAMES[k] || k) + '</span><span class="track"><i class="l' + Report.level(x.score, max) + '" style="width:' + Math.round(x.score / max * 100) + '%"></i></span><span class="val">' + (x.sets % 1 ? x.sets.toFixed(1) : x.sets) + ' sets</span></div>').join('') +
        '<p class="muted">Lightest: ' + light.join(' and ') + '.</p></section>';
    }
    const inWk = d => d >= wk && d <= today(end);
    const sw = cardioSessions(isSwim).filter(s => inWk(s.date)), wl = cardioSessions(c => isWalk(c) || isRun(c)).filter(s => inWk(s.date));
    const sdays = []; for (let i = 0; i < 7; i++) { const x = parseD(wk); x.setDate(x.getDate() + i); const sd = stepsDay(today(x)); if (sd.has) sdays.push(sd.total); }
    const bal = balanceAlerts().filter(a => inWk(a.date));
    const bw = bodyList().filter(w => w.kg != null), wIn = bw.filter(w => inWk(w.date)), wBefore = bw.filter(w => w.date < wk).slice(-1)[0];
    const wch = wIn.length && wBefore ? Math.round((wIn[wIn.length - 1].kg - wBefore.kg) * 10) / 10 : null;
    html += '<section><h2 class="sec c7">Cardio and body</h2><div class="tri3"><div class="stat c7"><b>' + sw.length + '</b><span>' + (sw.length === 1 ? 'swim' : 'swims') + ' · ' + sw.reduce((a, s) => a + laps(s), 0) + ' laps</span></div>' +
      '<div class="stat c6"><b>' + (wl.reduce((a, s) => a + walkDist(s), 0) / 1000).toFixed(1) + '</b><span>km on foot</span></div><div class="stat c2"><b>' + (wch == null ? '–' : (wch > 0 ? '+' : '') + wch.toFixed(1)) + '</b><span>kg weight</span></div></div>' +
      (sdays.length ? '<p class="muted" style="margin:8px 2px 0">' + fmtN(Math.round(sdays.reduce((a, b) => a + b, 0) / sdays.length)) + ' steps a day on average.</p>' : '') +
      bal.map(a => '<p class="balert ' + a.level + '">Balance alert · ' + a.weak + ' ' + a.part + ' ' + a.pct + '% below the other side</p>').join('') + '</section></main>';
    $app.innerHTML = html;
  }
  let debriefWeek = '', debriefBack = 'home';

  // ---------- Full weeks ----------
  // From the first week with a current main day name, a full week needs every main day.
  // Before that (older names), any four missions that are not bonus days count.
  function cutoverWeek() {
    if (cutoverWeek.d === data) return cutoverWeek.v;
    const first = (data.sessions || []).filter(s => MAIN.includes(s.day)).map(s => s.date).sort()[0];
    cutoverWeek.d = data; cutoverWeek.v = first ? weekStart(first) : '9999';
    return cutoverWeek.v;
  }
  function isFullWeek(k, list) {
    if (!list || !list.length) return false;
    if (k >= cutoverWeek()) return MAIN.every(d => list.some(s => s.day === d));
    return list.filter(s => !isBonus(s.day || '') && !/^(Swim|Walk|Run)$/.test(s.day)).length >= 4;
  }
  function weeksMap() {
    const m = {};
    workouts().forEach(s => { const k = weekStart(s.date); (m[k] || (m[k] = [])).push(s); });
    return m;
  }

  // ---------- Year view (Mission log) ----------
  let yearOpen = store.get('yearOpen', false), yearAnim = false;
  function yearSection() {
    const from = new Date(); from.setDate(from.getDate() - 365);
    const total = workouts().filter(s => s.date >= today(from)).length;
    let h = '<button class="srow yr" data-a="year"><span class="k">Last 12 months ' + (yearOpen ? '▾' : '▸') + '</span><span class="t1"><span class="big1" style="color:var(--c1)">' + total + '</span> missions</span></button>';
    if (!yearOpen) return h;
    const wm = weeksMap(), weeks = [];
    const d = parseD(weekStart());
    for (let i = 51; i >= 0; i--) { const x = new Date(d); x.setDate(x.getDate() - 7 * i); const k = today(x); weeks.push({ k, n: (wm[k] || []).length, full: isFullWeek(k, wm[k]) }); }
    const months = [];
    weeks.forEach(w => { const mk = w.k.slice(0, 7); let m = months.find(x => x.mk === mk); if (!m) months.push(m = { mk, weeks: [] }); m.weeks.push(w); });
    const MN = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
    h += '<div class="panel yearp"><div class="mbars' + (yearAnim ? ' anim' : '') + '" style="grid-template-columns:repeat(' + months.length + ',1fr)">' + months.map((m, ci) =>
      '<div class="mb"><div class="col">' + m.weeks.map((w, wi) => '<i class="y' + Math.min(w.n, 4) + (w.full ? ' full' : '') + '"' + (yearAnim ? ' style="animation-delay:' + wi * 150 + 'ms"' : '') + '></i>').join('') +
      '</div><span>' + MN[Number(m.mk.slice(5)) - 1] + '</span></div>').join('') + '</div>' +
      '<div class="lg">' + [0, 1, 2, 3, 4].map(k => '<span><i class="y' + k + '"></i>' + (k === 4 ? '4+' : k) + '</span>').join('') + '<span><i class="y0 full"></i>Full week</span></div>' +
      '<div class="stats" style="margin-top:10px"><div class="stat c3"><b>' + weeks.filter(w => w.n >= 2).length + '<small>/52</small></b><span>weeks with 2+</span></div>' +
      '<div class="stat c4"><b>' + weeks.filter(w => w.full).length + '<small>/52</small></b><span>full weeks</span></div></div></div>';
    yearAnim = false;
    return h;
  }

  // ---------- Last mission line ----------
  function lastMissionLine() {
    const last = workouts().slice().sort((a, b) => b.date.localeCompare(a.date))[0];
    if (!last) return '';
    const y = new Date(); y.setDate(y.getDate() - 1);
    const when = last.date === today() ? 'today' : last.date === today(y) ? 'yesterday' : fmtDay(last.date);
    return '<p class="lastm">Last mission: <b style="color:' + dayColour(last.day) + '">' + esc(last.day || 'No day') + '</b> · ' + when + '</p>';
  }

  // ---------- Balance alert ----------
  function balanceAlerts() {
    const thr = (data.settings && data.settings.balance) || 5, out = [];
    [['arm', 'rarm', 'larm'], ['leg', 'rleg', 'lleg']].forEach(([part, r, l]) => {
      const scans = bodyList().filter(w => w[r] != null && w[l] != null && w[r] > 0 && w[l] > 0);
      if (scans.length < 2) return;
      const gap = w => (Math.max(w[r], w[l]) - Math.min(w[r], w[l])) / Math.max(w[r], w[l]) * 100;
      const a = scans[scans.length - 2], b = scans[scans.length - 1];
      if (gap(a) >= thr && gap(b) >= thr) {
        const weak = b[l] < b[r] ? 'left' : 'right';
        out.push({ part, key: weak === 'left' ? l : r, weak, pct: Math.round(gap(b) * 10) / 10, level: gap(b) >= 10 ? 'red' : 'amber', date: b.date });
      }
    });
    return out;
  }

  // ---------- Steps (from the Shortcut) and step top-up ----------
  function stepsPerMetre() {
    const set = data.settings && data.settings.stepsPerKm;
    if (set > 0) return { v: set / 1000, own: true, fromSettings: true };
    const from = new Date(); from.setDate(from.getDate() - 30);
    const rows = (data.steps || []).filter(x => x.date >= today(from) && x.dist > 0);
    const s = rows.reduce((a, x) => a + x.steps, 0), d = rows.reduce((a, x) => a + x.dist, 0);
    return d > 2000 ? { v: s / d, own: true } : { v: 1.3, own: false };
  }
  function healthStepsIn(date, m0, m1) {
    return (data.steps || []).filter(x => x.date === date).reduce((a, x) => {
      const o = Math.max(0, Math.min(m1, x.hour * 60 + 60) - Math.max(m0, x.hour * 60));
      return a + x.steps * o / 60;
    }, 0);
  }
  function topUp(s) {
    const dist = walkDist(s); if (!dist || tooFast(s)) return 0;
    const m0 = toMin(s.time), m1 = m0 + walkDur(s) / 60;
    return Math.max(0, Math.round(dist * stepsPerMetre().v - healthStepsIn(s.date, m0, m1)));
  }
  function stepsDay(date) {
    const health = (data.steps || []).filter(x => x.date === date).reduce((a, x) => a + x.steps, 0);
    const add = cardioSessions(c => isWalk(c) || isRun(c)).filter(s => s.date === date).reduce((a, s) => a + topUp(s), 0);
    return { health, add, total: health + add, has: (data.steps || []).some(x => x.date === date) };
  }
  // Daily totals for every day with Health data (or a logged walk), from..to inclusive.
  function stepsDays(from, to) {
    const out = [], d = new Date(from);
    while (today(d) <= to) { const k = today(d); out.push(Object.assign({ date: k }, stepsDay(k))); d.setDate(d.getDate() + 1); }
    return out;
  }
  const avgOf = list => list.length ? Math.round(list.reduce((a, d) => a + d.total, 0) / list.length) : 0;
  // Low-steps alert: the last 30 full days against the year before them. Quiet until there are 30 days to compare with.
  function stepsAlert() {
    const y = new Date(); y.setDate(y.getDate() - 1);
    const a = new Date(y); a.setDate(a.getDate() - 29);
    const b = new Date(y); b.setDate(b.getDate() - 364);
    const recent = stepsDays(a, today(y)).filter(d => d.has);
    const base = stepsDays(b, today(y)).filter(d => d.has);
    if (recent.length < 20 || base.length < recent.length + 30) return null;
    const r = avgOf(recent), yr = avgOf(base), drop = 1 - r / yr;
    return { recent: r, year: yr, drop, low: drop >= 0.15 };
  }
  let stepsOpen = store.get('stepsOpen', false), stepsView = 'days', recOpen = store.get('recOpen', false);
  function stepsSection() {
    if (!(data.steps || []).length) return '<section><h2 class="sec c2">Steps</h2><p class="muted">No steps yet. Set up the Steps shortcut from the setup guide, and your Apple Health steps arrive here each morning.</p></section>';
    const t = new Date(), s13 = new Date(); s13.setDate(s13.getDate() - 13);
    const days = stepsDays(s13, today(t));
    const wk = days.slice(-8, -1).filter(d => d.has), avg = avgOf(wk), al = stepsAlert();
    const low = al && al.low;
    let h = '<section><h2 class="sec ' + (low ? 'c5' : 'c2') + ' secf" data-a="stepsfold"><span class="count">' + (wk.length ? fmtN(avg) + ' a day' : 'First day') + '<small>' + (wk.length ? 'last 7 full days' : 'average starts tomorrow') + '</small></span>' + (low ? '<em class="lowtag">Low</em>' : '') + 'Steps<i>' + (stepsOpen ? '▾' : '▸') + '</i></h2>';
    if (low && !stepsOpen) h += '<p class="lowline">Last 30 days: ' + fmtN(al.recent) + ' a day, ' + Math.round(al.drop * 100) + '% below your 12-month ' + fmtN(al.year) + '.</p>';
    if (!stepsOpen) return h + '</section>';
    h += '<div class="panel"><div class="seg"><button class="' + (stepsView === 'days' ? 'on' : '') + '" data-a="stepsview" data-v="days">14 days</button><button class="' + (stepsView === 'months' ? 'on' : '') + '" data-a="stepsview" data-v="months">12 months</button></div>';
    if (stepsView === 'days') {
      const mx = Math.max(1000, ...days.map(d => d.total)), added = days.slice(-7).reduce((a, d) => a + d.add, 0), sp = stepsPerMetre();
      h += '<div class="mini steps">' + days.map(d => '<i style="height:' + Math.max(3, d.total / mx * 60) + 'px"><u style="height:' + (d.total ? d.add / d.total * 100 : 0) + '%"></u></i>').join('') + '</div>' +
        '<div class="axis">' + days.map((d, k) => '<span>' + (k % 2 ? '' : new Date(d.date + 'T12:00').getDate()) + '</span>').join('') + '</div>' +
        '<div class="lg"><span><i style="background:var(--c2)"></i>Apple Health</span><span><i style="background:var(--c6)"></i>Added from logged walks and runs</span></div>' +
        '<p class="muted" style="margin:6px 0 0">' + (added ? fmtN(added) + ' steps added this week. ' : '') + (sp.own ? 'Your stride: ' + fmtN(Math.round(sp.v * 1000)) + ' steps per km' + (sp.fromSettings ? ', from the Settings tab.' : '.') : 'Stride estimate: 1,300 steps per km. Set yours on the Settings tab.') + '</p>';
    } else {
      const months = [];
      for (let k = 11; k >= 0; k--) {
        const m0 = new Date(t.getFullYear(), t.getMonth() - k, 1), m1 = new Date(t.getFullYear(), t.getMonth() - k + 1, 0);
        const end = k === 0 ? (() => { const y = new Date(); y.setDate(y.getDate() - 1); return y; })() : m1;
        const list = end >= m0 ? stepsDays(m0, today(end)).filter(d => d.has) : [];
        months.push({ m: m0, avg: avgOf(list), n: list.length, part: k === 0 });
      }
      const withData = months.filter(m => m.n), mx = Math.max(1000, ...months.map(m => m.avg));
      const yr = avgOf([].concat(...withData.map(m => Array(m.n).fill({ total: m.avg }))));
      const line = yr / mx * 70;
      h += '<div class="mh"><b style="color:var(--c2)">' + (withData.length ? fmtN(yr) + ' a day' : '') + '</b><span>' + (withData.length ? (withData.length < 12 ? 'over ' + withData.length + ' month' + (withData.length > 1 ? 's' : '') + ' with data' : 'last 12 months') : '') + '</span></div>' +
        '<div class="mini months" style="position:relative">' + (withData.length ? '<b class="avgline" style="bottom:' + line + 'px"></b>' : '') + months.map(m => '<i class="' + (m.part ? 'part' : '') + (m.n ? '' : ' none') + '" style="height:' + (m.n ? Math.max(3, m.avg / mx * 70) : 3) + 'px"></i>').join('') + '</div>' +
        '<div class="axis">' + months.map(m => '<span>' + 'JFMAMJJASOND'[m.m.getMonth()] + '</span>').join('') + '</div>' +
        '<p class="muted" style="margin:6px 0 0">Average per day for each month. The line is your 12-month average. This month counts up to yesterday.' + (withData.length < 12 ? ' To fill earlier months, run the Steps shortcut once with “last 365 days”.' : '') + '</p>';
    }
    if (al) h += '<p class="' + (al.low ? 'lowline' : 'muted') + '" style="margin:8px 0 0">Last 30 days: ' + fmtN(al.recent) + ' a day, ' + (al.drop > 0 ? Math.round(al.drop * 100) + '% below' : Math.round(-al.drop * 100) + '% above') + ' your 12-month ' + fmtN(al.year) + '.' + (al.low ? ' The alert shows at 15% below.' : '') + '</p>';
    return h + '</div></section>';
  }

  // ---------- Runs ----------
  const RUN = 'Running';
  const isRun = c => /running/i.test(c.exercise);
  function zoneOf(hr) {
    const mx = data.settings && data.settings.maxHr;
    if (!mx || !hr) return null;
    const p = hr / mx;
    return p < 0.6 ? { n: 1, name: 'Recovery' } : p < 0.7 ? { n: 2, name: 'Easy' } : p < 0.8 ? { n: 3, name: 'Steady' } : p < 0.9 ? { n: 4, name: 'Hard' } : { n: 5, name: 'Max' };
  }
  const runHr = s => (s.rows.find(r => r.hr) || {}).hr || 0;
  const pace = s => { const km = walkDist(s) / 1000; return km ? walkDur(s) / 60 / km : 0; };
  const mmPace = p => Math.floor(p) + ':' + String(Math.round((p % 1) * 60)).padStart(2, '0');
  function runTab() {
    const mk = today().slice(0, 7), all = cardioSessions(isRun), month = all.filter(s => s.date.slice(0, 7) === mk);
    const km = month.reduce((a, s) => a + walkDist(s), 0) / 1000, dur = month.reduce((a, s) => a + walkDur(s), 0);
    let h = '<section><div class="tri3"><div class="stat c1"><b>' + km.toFixed(1) + '</b><span>km this month</span></div><div class="stat c6"><b>' + month.length + '</b><span>' + (month.length === 1 ? 'run' : 'runs') + ' this month</span></div>' +
      '<div class="stat c4"><b>' + (km ? mmPace(dur / 60 / km) : '–') + '</b><span>min per km</span></div></div></section>';
    const withHr = all.filter(s => runHr(s) && walkDist(s)).slice(0, 10).reverse();
    if (withHr.length >= 2) {
      // heartbeats per km: average heart rate × minutes per km. Lower means fitter at the same effort.
      const bpk = withHr.map(s => runHr(s) * pace(s)), W = 300, H = 120, lo = Math.min(...bpk), hi = Math.max(...bpk), pad = Math.max(10, (hi - lo) * 0.2);
      const X = i => 16 + i * (W - 30) / Math.max(1, withHr.length - 1), Y = v => 10 + (hi + pad - v) / (hi - lo + 2 * pad) * (H - 34);
      h += '<section><h2 class="sec c5"><span class="count">Last ' + withHr.length + '</span>Heart rate at pace</h2><div class="panel"><svg viewBox="0 0 ' + W + ' ' + H + '" class="wchart">' +
        '<polyline points="' + bpk.map((v, i) => X(i).toFixed(1) + ',' + Y(v).toFixed(1)).join(' ') + '" fill="none" stroke="#ff6f5e" stroke-width="2.2"/>' + bpk.map((v, i) => '<circle cx="' + X(i).toFixed(1) + '" cy="' + Y(v).toFixed(1) + '" r="3" fill="#ff6f5e"/>').join('') +
        '<text class="ax" x="16" y="' + (H - 6) + '">' + fmtDate(withHr[0].date) + '</text><text class="ax" x="' + W + '" y="' + (H - 6) + '" text-anchor="end">' + fmtDate(withHr[withHr.length - 1].date) + '</text></svg>' +
        '<p class="muted" style="margin:4px 0 0">Heartbeats per km: average heart rate × minutes per km. Going down over the weeks means the same running costs your heart less.</p></div></section>';
    }
    if (!(data.settings && data.settings.maxHr)) h += '<p class="muted">Add your max heart rate on the Settings tab of the sheet to see a zone for each run.</p>';
    h += recentList(all.slice(0, 12), s => { const z = zoneOf(runHr(s)); return (walkDist(s) / 1000).toFixed(1) + ' km · ' + Math.round(walkDur(s) / 60) + ' min · ' + (pace(s) ? mmPace(pace(s)) + '/km' : '') + (runHr(s) ? ' · ' + runHr(s) + ' bpm' : '') + (z ? ' · zone ' + z.n + ' ' + z.name.toLowerCase() : ''); });
    return h;
  }
  function runSheet() {
    const last = cardioSessions(isRun)[0];
    const bg = sheet('<h3>Log run</h3><p>Average heart rate is on the Fitness summary when you end the workout.</p><label>Time</label>' + miniStepper('rt', last ? Math.round(walkDur(last) / 60) : 30, 'min', 1) +
      '<label>Distance</label>' + miniStepper('rd', last ? walkDist(last) : 5000, 'm', 100) + '<label>Average heart rate</label>' + miniStepper('rh', last ? runHr(last) || 140 : 140, 'bpm', 1) +
      '<button class="pillbtn c1 big" id="saverun" style="margin-top:18px"><span class="lbl">Save run</span></button>');
    wireSteppers(bg);
    bg.querySelector('#saverun').addEventListener('click', () => {
      ensureExercise(RUN, 'Cardio', 'Cardio');
      logCardio('Run', [{ exercise: RUN, dur: Math.round(num(bg.querySelector('#rt').value) * 60), dist: num(bg.querySelector('#rd').value), hr: Math.round(num(bg.querySelector('#rh').value)) }]);
      closeSheet(); toast('Run saved');
    });
  }

  // ---------- Rest ring ----------
  const RING = (() => {
    const N = 12, out = [], p = (r, a) => [32 + r * Math.sin(a * Math.PI / 180), 32 - r * Math.cos(a * Math.PI / 180)];
    for (let k = 0; k < N; k++) {
      const a0 = k * 30 + 3, a1 = (k + 1) * 30 - 3, [x1, y1] = p(30, a0), [x2, y2] = p(30, a1), [x3, y3] = p(21, a1), [x4, y4] = p(21, a0);
      out.push('M' + x1.toFixed(1) + ' ' + y1.toFixed(1) + 'A30 30 0 0 1 ' + x2.toFixed(1) + ' ' + y2.toFixed(1) + 'L' + x3.toFixed(1) + ' ' + y3.toFixed(1) + 'A21 21 0 0 0 ' + x4.toFixed(1) + ' ' + y4.toFixed(1) + 'Z');
    }
    return out;
  })();
  function ringSvg(left, total) {
    const on = Math.ceil(Math.max(0, left) / total * 12);
    return '<svg class="ring" viewBox="0 0 64 64">' + RING.map((d, k) => '<path d="' + d + '" fill="' + (left <= 0 ? '#ff6f5e' : k < on ? (left <= 15 ? '#ff6f5e' : '#ff9e3d') : '#26262e') + '"/>').join('') + '</svg>';
  }

  // ---------- Delete a finished workout ----------
  function deleteWorkout() {
    const r = view === 'mission' ? openMission : store.get('lastReport', null); if (!r || r.deleted) return;
    const idset = new Set(r.ids || []);
    data.missions = (data.missions || []).filter(m => !m.sets.some(x => idset.has(x.id)));
    (r.ids || []).forEach(id => { queue[id] = { id, deleted: true, date: r.date, time: '', day: r.day, exercise: '', set: 1, _v: 99 }; });
    const i = (data.sessions || []).findIndex(x => x.date === r.date && x.day === r.day);
    if (i >= 0) data.sessions.splice(i, 1);
    dropFromHistory(new Set(r.ids || []), x => x.date === r.date && x.day === r.day && /app$/.test(x.key));
    data.cardio = (data.cardio || []).filter(c => !(r.ids || []).includes(c.id));
    r.deleted = true;
    const lr = store.get('lastReport', null);
    if (lr && (lr.ids || []).some(id => idset.has(id))) { lr.deleted = true; store.set('lastReport', lr); }
    const back = view === 'mission' ? 'missions' : 'home';
    saveData(); save(); view = back; render(); toast('Mission deleted'); sync();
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

  function lastNote(name) {
    for (const h of (data.history[name] || [])) { const s = h.sets.slice().reverse().find(x => x.note); if (s) return { date: h.date, note: s.note }; }
    return null;
  }
  function tags(ex) {
    const s = ((data.exercises[ex.name] || {}).settings || '').split(',').map(x => x.trim()).filter(Boolean);
    let h = '';
    if (ex.warn === 'flag') h += '<span class="ialert"><i></i>Integrity alert last time · weight held</span>';
    if (ex.from) h += '<span class="swaptag">Stand-in for ' + esc(ex.from) + '</span>';
    const ln = lastNote(ex.name);
    if (ln) h += '<span class="notetag">Note ' + esc(fmtDate(ln.date)) + ': ' + esc(ln.note) + '</span>';
    if (s.length) h += '<div class="settings">' + s.map(x => '<span>' + esc(x) + '</span>').join('') + '</div>';
    return h;
  }

  function setRow(ex, ei, si, code, nk) {
    const s = ex.sets[si], key = ei + ':' + si;
    let cls = 'set' + (s.done ? ' done' : '') + (s.warm ? ' warm' : '') + (ex.kind === 'cardio' ? ' wide' : '') + (key === nk ? ' next' : '');
    // Unticked sets sit on a sliding row: swipe left to show Remove.
    let h = (s.done ? '' : '<div class="setw"><button class="rmx" data-a="rmset" data-e="' + ei + '" data-s="' + si + '">Remove</button>') +
      '<div class="' + cls + '"' + (s.done ? '' : ' data-sw="1"') + '><span class="n' + (code ? ' code ' + code.c : '') + '">' + (code ? code.t : s.warm ? 'W' : si + 1) + '</span>';
    const t = session.timer;
    if (ex.kind === 'timed' && !s.done) {
      if (t && t.ei === ei && t.si === si) {
        const sw = t.side === 'sw', len = sw ? SWITCH_S : s.dur, el = timerElapsed(t), left = Math.max(0, len - el);
        const sd = perSide(ex) ? (sw ? '<i class="tsd sw">Switch</i>' : '<i class="tsd">' + ((t.side || 1) === 1 ? 'L' : 'R') + '</i>') : '';
        h += '<div class="trun' + (sw ? ' tsw' : '') + '"><span class="fill" id="tfill" style="width:' + Math.min(100, el / len * 100) + '%"></span>' + sd + '<b id="tleft">' + mmss(left) + '</b>' + (sw ? '' : '<small>of ' + mmss(s.dur) + '</small>') +
          '<button class="mini" data-a="tpause">' + (t.paused ? 'Go' : 'Pause') + '</button></div>';
      } else h += stepper('dur', s.dur, 's', 5, ei, si) + '<button class="tbtn tgo" data-a="tstart" data-e="' + ei + '" data-s="' + si + '" aria-label="Start"><span class="tri"></span></button>';
    } else if (ex.kind === 'timed') h += stepper('dur', s.dur, 's', 5, ei, si);
    else if (ex.kind === 'cardio') h += stepper('dur', Math.round(s.dur / 60), 'min', 1, ei, si) + stepper('dist', s.dist, 'm', 50, ei, si) + stepper('incline', s.incline, '%', 0.5, ei, si);
    else { if (ex.kind === 'weighted') h += stepper('weight', s.weight, 'kg', ex.step, ei, si); h += stepper('reps', s.reps, 'reps', 1, ei, si); }
    h += '<button class="check" data-a="check" data-e="' + ei + '" data-s="' + si + '">✓' + (s.done && s.rl != null ? '<small>' + (s.rl >= 4 ? '4+' : s.rl) + ' left</small>' : '') + (s.done && s.flag ? '<small class="fl">⚠</small>' : '') + '</button></div>';
    if (!s.done) h += '</div>';
    return h;
  }
  const cols = ex => ex.kind === 'weighted' ? '<div class="cols"><span>kg</span><span>' + (ex.stepUp && ex.sets.some(x => !x.done) ? 'reps · min ' + ex.floor : 'reps') + '</span></div>' : ex.kind === 'bodyweight' ? '<div class="cols"><span>reps</span></div>' : '';

  // ---------- Folding finished exercises ----------
  let openBlk = {}, foldSeen = null, foldSid = null;
  const exDone = ex => ex.kind !== 'cardio' && ex.sets.length > 0 && ex.sets.every(s => s.done);
  function foldLine(ex) {
    const ms = ex.sets.filter(s => s.done).map(s => ({ r: s.reps, w: s.weight, wu: s.warm, d: s.dur || 0 }));
    const conv = s => ({ r: s.reps, w: s.weight, d: s.dur, wu: s.warm });
    const c = ex.lastVol ? Plan.compare(Plan.volume(ex.sets.map(conv), ex.kind, ex.load), ex.lastVol) : null;
    const badge = !c ? '' : c.dir === 'up' ? '<span class="badge up">▲ +' + c.pct + '%</span>' : c.dir === 'down' ? '<span class="badge down">▼ ' + c.pct + '%</span>' : '<span class="badge same">=</span>';
    return '<span class="fn">' + esc(ex.name) + '</span><span class="fs">' + esc(setText(ms, ex.kind)) + '</span>' + badge;
  }
  function renderSession() {
    if (foldSid !== session.id) { openBlk = {}; foldSeen = null; foldSid = session.id; }
    const nowFolded = [];
    const nk = nextKey(), codes = ['c2', 'c7', 'c6', 'c3'];
    const dr = session.draft;
    let html = header(session.day, 'home', '', dr ? (session.custom ? '<b class="dtag">Planning</b> · custom mission<br><span style="color:var(--muted)">Add exercises, then Engage. The clock starts then.</span>' : '<b class="dtag">Draft</b> · planned ' + fmtDay(session.made) + '<br><span style="color:var(--muted)">Edits save as you go. Engage from Home to start.</span>') : '<b>' + logCode(session.date) + '</b> · <span id="mclock" class="mclock">T+ ' + missionClock() + '</span>') + '<main' + (dr ? ' class="draftm"' : '') + '>';
    blocks().forEach(b => {
      const bk = b.eis.length === 1 ? 'e' + b.eis[0] : 's' + b.ss;
      if (!session.draft && b.eis.every(ei => exDone(session.exercises[ei])) && !openBlk[bk]) {
        nowFolded.push(bk);
        html += '<section class="fold" data-blk="' + bk + '"><button data-a="unfold" data-k="' + bk + '">' + (b.eis.length > 1 ? '<span class="fl">' + esc(b.ss) + '</span>' : '') + '<span class="fk">✓</span><span class="fw">' +
          b.eis.map(ei => '<span class="frow">' + foldLine(session.exercises[ei]) + '</span>').join('') + '</span></button></section>';
        return;
      }
      if (b.eis.length === 1) {
        const ei = b.eis[0], ex = session.exercises[ei];
        html += '<section data-blk="' + bk + '" class="ex k' + (ei % 5) + '"><div class="head"><div class="grow"><h2>' + esc(ex.name) + '</h2>' +
          (ex.last ? '<div class="sub">Last: ' + esc(ex.last) + '</div>' : '') + '<div class="why' + (ex.warn ? ' warnwhy' : '') + '">' + esc(ex.reason) + '</div>' + tags(ex) + '</div>' +
          '<button class="more" data-a="exmenu" data-e="' + ei + '">•••</button></div>' + volumeBox(ex) + cols(ex);
        ex.sets.forEach((s, si) => { html += setRow(ex, ei, si, null, nk); });
        html += '<div class="row"><button class="ghost" data-a="addset" data-e="' + ei + '">+ Set</button>' + (ex.kind === 'weighted' ? '<button class="ghost" data-a="addwarm" data-e="' + ei + '">+ Warm-up</button>' : '') + '</div></section>';
      } else {
        const L = b.ss, three = b.eis.length > 2;
        html += '<section data-blk="' + bk + '" class="ss"><div class="bar' + (three ? ' circ' : '') + '"><span class="where">' + (three ? 'One station' : 'Same station') + '</span>' + (three ? 'Circuit ' : 'Superset ') + esc(L) + '</div>';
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
    if (!session.exercises.length) html += '<section><p class="muted" style="margin:4px 4px 10px">An empty mission. Add exercises one at a time, by muscle group or by name, and log them as you go.</p></section>';
    html += '<section><button class="pillbtn c4" data-a="addex"><span class="lbl">Add exercise</span></button></section></main>';
    html += dr && session.custom ? '<div class="foot two"><button class="pillbtn c1 big" data-a="cengage"' + (session.exercises.length ? '' : ' disabled') + '><span class="lbl">Engage</span></button><button class="pillbtn c4 big" data-a="cdiscard"><span class="lbl">Discard</span></button></div>'
      : dr ? '<div class="foot two"><button class="pillbtn c3 big" data-a="home"><span class="lbl">Save draft</span></button><button class="pillbtn c4 big" data-a="dreset"><span class="lbl">Reset</span></button></div>'
      : '<div class="foot"><button class="pillbtn c1 big" data-a="finish"><span class="lbl">Complete mission</span></button></div>';
    $app.innerHTML = html;
    // A block that has just folded: bring the next unfinished one into view.
    const fresh = foldSeen ? nowFolded.filter(k => !foldSeen.includes(k)) : [];
    foldSeen = nowFolded;
    if (fresh.length) {
      const el = $app.querySelector('[data-blk="' + fresh[fresh.length - 1] + '"]');
      let nx = el && el.nextElementSibling;
      while (nx && (nx.classList.contains('fold') || !nx.dataset.blk)) nx = nx.nextElementSibling;
      if (nx) setTimeout(() => nx.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    }
  }

  // ---------- Rest timer and alert mode ----------
  // Rest from the Exercises tab; a superset rests for the longest rest in its group.
  function restFor(ei) {
    const def = (data.settings && data.settings.rest) || 60, ex = ei != null && session.exercises[ei];
    if (!ex) return def;
    const group = ex.ss ? session.exercises.filter(o => o.ss === ex.ss) : [ex];
    return Math.max(...group.map(o => { const r = (data.exercises[o.name] || {}).rest; return r > 0 ? r : def; }));
  }
  function startRest(ei) {
    const secs = restFor(ei);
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
      ? '<div class="top" data-r="go">' + ringSvg(0, 1) + '<b>+' + mmss(-left) + '</b><span class="lab">tap to clear</span><button class="r skip" data-r="go">Go</button></div>'
      : '<div class="top">' + ringSvg(left, session.rest.total) + '<b>' + mmss(left) + '</b><button class="r" data-r="-15">−15</button><button class="r" data-r="15">+15</button><button class="r skip" data-r="go">Skip</button></div>' +
        '';
    // Red alert flashes for 3 seconds, then the bar stays a steady red until you clear it or log a set.
    document.body.classList.toggle('redalert', over && -left < 3);
    if (over && !session.rest.alerted) { session.rest.alerted = true; save(); Sound.restEnd(); }
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-r]'); if (!b || !session || !session.rest) return;
    Sound.tap();
    if (b.dataset.r === 'go') clearRest();
    else { session.rest.until += Number(b.dataset.r) * 1000; session.rest.total += Number(b.dataset.r); session.rest.alerted = false; save(); renderRest(); }
  });

  // ---------- Swipe a set left to remove it ----------
  (function () {
    let row = null, x0 = 0, y0 = 0, dx = 0, horiz = null;
    const close = except => document.querySelectorAll('.set.swo').forEach(r => { if (r !== except) { r.classList.remove('swo'); r.style.transform = ''; r.parentNode.classList.remove('act'); } });
    document.addEventListener('touchstart', e => {
      const tg = e.target && e.target.closest ? e.target : null, r = tg && tg.closest('.set[data-sw]');
      if (!r || e.touches[0].clientX < 34) { if (!(tg && tg.closest('.rmx'))) close(); row = null; return; }
      close(r); row = r; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; horiz = null;
    }, { passive: true });
    document.addEventListener('touchmove', e => {
      if (!row) return;
      const mx = e.touches[0].clientX - x0, my = e.touches[0].clientY - y0;
      if (horiz === null && Math.hypot(mx, my) > 8) horiz = Math.abs(mx) > Math.abs(my);
      if (!horiz) return;
      dx = Math.max(-96, Math.min(0, mx + (row.classList.contains('swo') ? -88 : 0)));
      row.parentNode.classList.add('act'); row.style.transition = 'none'; row.style.transform = 'translateX(' + dx + 'px)';
    }, { passive: true });
    document.addEventListener('touchend', () => {
      if (!row || !horiz) { row = null; return; }
      row.style.transition = 'transform .15s ease-out';
      if (dx < -44) { row.classList.add('swo'); row.style.transform = 'translateX(-88px)'; } else { const r = row; r.classList.remove('swo'); r.style.transform = ''; setTimeout(() => r.parentNode && r.parentNode.classList.remove('act'), 160); }
      row = null;
    });
  })();

  // ---------- Hold + or − to repeat ----------
  // One step on tap; hold and it repeats, faster the longer you hold. The click that ends a hold is swallowed.
  (function () {
    let t = null, sel = null, n = 0, x0 = 0, y0 = 0, swallow = false;
    const stop = () => { clearTimeout(t); t = null; if (n > 0) swallow = true; sel = null; n = 0; };
    const fire = () => { const b = sel && document.querySelector(sel); if (!b) { stop(); return; } b.click(); n++; t = setTimeout(fire, n < 4 ? 170 : n < 12 ? 90 : 45); };
    document.addEventListener('pointerdown', e => {
      const b = e.target.closest('button[data-step]'); if (!b) return;
      swallow = false; n = 0; x0 = e.clientX; y0 = e.clientY;
      sel = 'button[data-step="' + b.dataset.step + '"]' + ['a', 'f', 'e', 's', 'd'].filter(k => b.dataset[k] != null).map(k => '[data-' + k + '="' + CSS.escape(b.dataset[k]) + '"]').join('');
      clearTimeout(t); t = setTimeout(fire, 420);
    });
    document.addEventListener('pointermove', e => { if (t && Math.hypot(e.clientX - x0, e.clientY - y0) > 12) { clearTimeout(t); t = null; sel = null; } });
    ['pointerup', 'pointercancel'].forEach(ev => document.addEventListener(ev, stop));
    document.addEventListener('click', e => { if (swallow && e.isTrusted) { swallow = false; e.stopPropagation(); e.preventDefault(); } }, true);
  })();

  // ---------- Pull down to sync ----------
  // At the top of any screen, pull down and let go past the line: send what is waiting and fetch the sheet. Not during a mission.
  (function () {
    let sy = 0, dy = 0, on = false, el = null;
    const PULL = 110;
    const bar = () => el || (el = Object.assign(document.createElement('div'), { className: 'ptr', innerHTML: '<i></i><span></span>' }), document.body.appendChild(el), el);
    const hide = () => { if (el) { el.classList.remove('busy'); el.style.height = '0px'; } push(0, true); };
    const push = (h, anim) => { [$app, document.querySelector('.rail')].forEach(x => { if (!x) return; x.style.transition = anim ? 'transform .2s ease-out' : 'none'; x.style.transform = h ? 'translateY(' + h + 'px)' : ''; }); };
    document.addEventListener('touchstart', e => {
      on = !session && !document.getElementById('sheet') && window.scrollY <= 0;
      sy = e.touches[0].clientY; dy = 0;
    }, { passive: true });
    document.addEventListener('touchmove', e => {
      if (!on) return;
      dy = e.touches[0].clientY - sy;
      if (dy <= 0 || window.scrollY > 0) { if (window.scrollY > 0) on = false; hide(); return; }
      const b = bar(), h = Math.min(90, dy * 0.55);
      b.style.transition = 'none'; b.style.height = h + 'px'; push(h);
      b.classList.toggle('ready', dy > PULL);
      b.querySelector('span').textContent = dy > PULL ? 'Release to sync' : 'Pull to sync';
      b.querySelector('i').style.width = Math.min(100, dy / PULL * 100) + '%';
    }, { passive: true });
    document.addEventListener('touchend', () => {
      if (!on) return; on = false;
      const b = el; if (!b) return;
      b.style.transition = 'height .2s ease-out';
      if (dy <= PULL) { hide(); return; }
      b.classList.add('busy'); b.style.height = '44px'; push(44, true); b.querySelector('span').textContent = 'Syncing';
      sync({ download: true }).then(() => { render(); hide(); toast(lastError ? 'Sync failed: ' + lastError : 'Synced'); });
    });
  })();

  // ---------- Swipe the rail to go back ----------
  // Start a swipe at the left edge of the screen and drag right; let go past a third of the screen to go back.
  (function () {
    let sx = 0, sy = 0, dx = 0, active = false, decided = false;
    const railEdge = () => 34;
    document.addEventListener('touchstart', e => {
      const t = e.touches[0];
      active = !!document.querySelector('header .eb') && !document.getElementById('sheet') && t.clientX <= railEdge() && t.clientY > 70;
      sx = t.clientX; sy = t.clientY; dx = 0; decided = false;
    }, { passive: true });
    document.addEventListener('touchmove', e => {
      if (!active) return;
      const t = e.touches[0], mx = t.clientX - sx, my = t.clientY - sy;
      if (!decided) { if (Math.abs(mx) < 8 && Math.abs(my) < 8) return; decided = true; if (Math.abs(my) > Math.abs(mx) || mx < 0) { active = false; return; } }
      dx = Math.max(0, mx); e.preventDefault();
      $app.style.transition = 'none'; $app.style.transform = 'translateX(' + dx + 'px)'; $app.style.opacity = String(1 - dx / innerWidth * 0.5);
    }, { passive: false });
    document.addEventListener('touchend', () => {
      if (!active) return; active = false;
      const go = dx > innerWidth / 3;
      $app.style.transition = 'transform .18s ease-out, opacity .18s'; $app.style.transform = go ? 'translateX(' + innerWidth + 'px)' : ''; $app.style.opacity = go ? '0' : '';
      setTimeout(() => {
        $app.style.transition = ''; $app.style.transform = ''; $app.style.opacity = '';
        if (go) { const b = document.querySelector('header .eb'); if (b) { Sound.tap(); b.click(); } }
      }, go ? 180 : 0);
    });
  })();

  // ---------- Exercise timer ----------
  const SWITCH_S = 5, perSide = ex => ex && ex.kind === 'timed' && ex.load >= 2;
  function timerElapsed(t) { return (t.paused ? t.pausedAt - t.start : Date.now() - t.start) / 1000; }
  function missionClock() {
    if (!session || !session.started) return '00:00';
    const s = Math.max(0, Math.floor((Date.now() - new Date(session.started).getTime()) / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(s % 60).padStart(2, '0');
  }
  function tick() {
    const mc = document.getElementById('mclock'); if (mc && session) mc.textContent = 'T+ ' + missionClock();
    if (session && session.timer && view === 'session') {
      const t = session.timer, ex = session.exercises[t.ei], s = ex && ex.sets[t.si];
      if (!s) { session.timer = null; }
      else {
        const el = timerElapsed(t);
        const len = t.side === 'sw' ? SWITCH_S : s.dur;
        if (el >= len && !t.paused) {
          if (perSide(ex) && (t.side || 1) === 1) { t.side = 'sw'; t.start = Date.now(); Sound.done(); flash(); save(); render(); }
          else if (t.side === 'sw') { t.side = 2; t.start = Date.now(); Sound.done(); save(); render(); }
          else { session.timer = null; Sound.timerEnd(); flash(); completeSet(t.ei, t.si); }
        }
        else { const a = document.getElementById('tleft'), f = document.getElementById('tfill'); if (a) a.textContent = mmss(len - el); if (f) f.style.width = Math.min(100, el / len * 100) + '%'; }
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
    // Rest only between sets of this exercise (or rounds of its superset); none after the last one.
    const group = ex.ss ? session.exercises.filter(o => o.ss === ex.ss) : [ex];
    const moreHere = group.some(x => x.sets.some(y => !y.done));
    if (!s.warm) { if (moreHere && !inGroupRoundOpen(ei, si)) startRest(ei); else clearRest(); }
    render();
  }

  function askRepsLeft(ei, si) {
    const ex = session.exercises[ei], s = ex.sets[si];
    const showFlag = needsBackFlag(ex.name);
    const bg = sheet('<h3>Reps left?</h3><p>How many more reps could you have done with good form?</p><div class="rl-grid">' +
      [0, 1, 2, 3, 4].map(n => '<button data-rl="' + n + '">' + (n === 4 ? '4+' : n) + '</button>').join('') + '</div>' +
      (showFlag ? '<button class="sia' + (s.flag ? ' on' : '') + '" id="sia"><div class="haz"></div><div class="siabody"><b>Structural integrity warning</b><span>Lower back · weight holds next session</span></div><span class="tog"></span></button>' : '') +
      '<input class="field" id="snote" placeholder="Note for next time (optional)" value="' + esc(s.note || '') + '" style="margin-top:10px">' +
      '<div class="row" style="justify-content:center"><button class="ghost" data-rl="skip">Skip</button></div>');
    if (showFlag) bg.querySelector('#sia').addEventListener('click', () => { s.flag = !s.flag; bg.querySelector('#sia').classList.toggle('on', s.flag); if (s.flag) Sound.alert(); });
    bg.querySelectorAll('[data-rl]').forEach(b => b.addEventListener('click', () => {
      s.rl = b.dataset.rl === 'skip' ? null : Number(b.dataset.rl);
      s.note = bg.querySelector('#snote').value.trim();
      closeSheet(); completeSet(ei, si);
    }));
  }

  function exerciseMenu(ei) {
    const ex = session.exercises[ei];
    const alts = Library.alternatives(data, ex.name, { otherGear: true, limit: 5 });
    const canSwap = !ex.sets.some(s => s.done);
    const bg = sheet('<h3>' + esc(ex.name) + '</h3>' + historyButton(ex.name) +
      (alts.length ? '<p>Machine out of order? Pick a stand-in. It is logged as its own exercise.</p>' + alts.map(a => '<button class="swap" data-alt="' + esc(a.name) + '"><b>' + esc(a.name) + '</b><span>' + esc(a.muscle) + ' · ' + esc(a.needs.join(', ').toLowerCase()) + (a.isNew ? '' : ' · ' + esc(a.line)) + (a.spine ? ' · <i class="spinemark">⚠ back load</i>' : '') + '</span><span class="tagx' + (a.isNew ? ' newx' : '') + '">' + (a.isNew ? 'new · ' : '') + (canSwap ? 'use' : 'add') + '</span></button>').join('') : '') +
      '<div class="list" style="margin-top:8px"><button data-m="settings">Machine settings</button>' + (ei > 0 ? '<button data-m="up">Move up</button>' : '') + (ei < session.exercises.length - 1 ? '<button data-m="down">Move down</button>' : '') +
      '<button data-m="removeset">Remove last set</button><button class="danger" data-m="remove">Remove from this mission</button></div>');
    bg.querySelectorAll('[data-alt]').forEach(b => b.addEventListener('click', () => {
      adopt(b.dataset.alt);
      const row = data.routine.find(r => r.day === session.day && r.exercise === ex.name) || { sets: ex.sets.length, target: ex.target };
      const nx = buildExercise(b.dataset.alt, session.day, Object.assign({}, row, { exercise: b.dataset.alt, weight: 0, superset: ex.ss }), { from: ex.name });
      if (canSwap) session.exercises[ei] = nx; else session.exercises.splice(ei + 1, 0, nx);
      save(); closeSheet(); render();
    }));
    bg.querySelector('[data-a=exhist]').addEventListener('click', () => openHistory(ex.name));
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

  // Pick an exercise: browse by muscle, or search. Your own exercises first in each group, then new ones from the catalogue.
  function pickExercise(title, onPick, opts) {
    opts = opts || {};
    const names = Object.keys(data.exercises).concat(Library.catalog.list.map(c => c.name).filter(n => !data.exercises[n])).filter(n => !(opts.skip || []).includes(n));
    const eqs = Object.keys(data.settings.equipment || {});
    const isOwn = n => !!data.exercises[n] && !!Library.lastDate(data, n);
    const groupOf = n => { const p = Library.primary(n); return p ? Muscles.NAMES[p] : 'Mobility and other'; };
    const order = Object.values(Muscles.NAMES).concat('Mobility and other');
    const row = n => {
      const c = !isOwn(n) && Library.catalog.get(n), info = data.exercises[n] || c || {};
      let sub = isOwn(n) ? 'last ' + fmtDate(Library.lastDate(data, n)) : (info.equipment || '').toLowerCase();
      if (opts.gear) { const miss = Library.needs(n, info).filter(g => !opts.gear.includes(g)); if (miss.length) sub += ' · needs ' + miss.join(', ').toLowerCase(); }
      return '<button class="pk" data-n="' + esc(n) + '"><b>' + esc(n) + '</b><span>' + esc(sub) + '</span>' + (isOwn(n) ? '' : '<span class="newx">new' + (c && c.spine ? ' · ⚠' : '') + '</span>') + '</button>';
    };
    const sorted = list => list.filter(isOwn).sort((a, b) => Library.lastDate(data, b).localeCompare(Library.lastDate(data, a))).concat(list.filter(n => !isOwn(n)).sort());
    const groups = order.map(g => ({ g, list: sorted(names.filter(n => groupOf(n) === g)) })).filter(x => x.list.length);
    const bg = sheet('<h3>' + esc(title) + '</h3><input class="field" id="q" placeholder="Search, or type a new name" autocomplete="off">' +
      '<div id="res"></div><div id="newbox" style="display:none"><label>Equipment for the new exercise</label><select class="field" id="eq">' +
      eqs.map(e => '<option' + (e === 'Cable' ? ' selected' : '') + '>' + esc(e) + '</option>').join('') + '</select>' +
      '<div class="row"><button class="primary" id="addnew">Add new exercise</button></div></div>');
    const q = bg.querySelector('#q'), res = bg.querySelector('#res'), newbox = bg.querySelector('#newbox');
    const pick = name => { adopt(name); closeSheet(); onPick(name); };
    const draw = () => {
      const t = q.value.trim().toLowerCase();
      res.innerHTML = t ? '<div class="list pkl">' + (sorted(names.filter(n => n.toLowerCase().includes(t))).map(row).join('') || '<p class="muted">Nothing found.</p>') + '</div>'
        : groups.map(x => '<details class="mg"><summary><b>' + esc(x.g) + '</b><span>' + x.list.filter(isOwn).length + ' yours · ' + x.list.filter(n => !isOwn(n)).length + ' new</span></summary><div class="list pkl">' + x.list.map(row).join('') + '</div></details>').join('');
      newbox.style.display = t && !names.some(n => n.toLowerCase() === t) ? 'block' : 'none';
      res.querySelectorAll('[data-n]').forEach(b => b.addEventListener('click', () => pick(b.dataset.n)));
    };
    bg.querySelector('#addnew').addEventListener('click', () => {
      const name = q.value.trim(), eq = bg.querySelector('#eq').value;
      const type = ['Bodyweight', 'Timed', 'Cardio'].includes(eq) ? eq : 'Weighted';
      const load = type === 'Weighted' || type === 'Bodyweight' ? 1 : 0;
      data.exercises[name] = { type, load, equipment: eq, inc: null, settings: '' }; saveData();
      const ne = store.get('newExercises', []); ne.push({ name, type, load, equipment: eq }); store.set('newExercises', ne);
      pick(name);
    });
    q.addEventListener('input', draw); draw();
  }
  function addExerciseSheet() {
    pickExercise('Add exercise', name => { session.exercises.push(buildExercise(name, session.day, null)); save(); render(); window.scrollTo(0, document.body.scrollHeight); });
  }

  // ---------- Away builder ----------
  // Your changes to the built list, per day: swap[planned] = another exercise, or null to remove it; add = extra exercises.
  let awayEd = store.get('awayEdits', {});
  const awayEdits = () => awayEd[awayPick.day] || (awayEd[awayPick.day] = { swap: {}, add: [] });
  const saveAwayEdits = () => store.set('awayEdits', awayEd);
  const isNewEx = n => !data.exercises[n] || !Library.lastDate(data, n);
  function awayList() {
    const e = awayEdits(), day = awayPick.day;
    const base = Library.buildAway(data, day, cfg.gear, cfg.dbMax).map(x => Object.assign(x, { key: x.from || x.name }));
    const out = base.map(x => {
      if (!(x.key in e.swap)) return x;
      const v = e.swap[x.key];
      if (v === null) return { key: x.key, name: null, from: x.key, removed: true, dbMax: x.dbMax };
      const r = data.routine.find(y => y.day === day && y.exercise === x.key);
      if (v === x.key) return { key: x.key, name: v, from: null, row: r, dbMax: x.dbMax };
      const p = Library.primary(v);
      return { key: x.key, name: v, from: x.key, isNew: isNewEx(v), muscle: p ? Muscles.NAMES[p] : '', row: r ? Object.assign({}, r, { exercise: v, weight: 0 }) : null, dbMax: x.dbMax };
    });
    return out.concat(e.add.map(n => ({ key: n, name: n, from: null, added: true, isNew: isNewEx(n), row: null, dbMax: cfg.dbMax })));
  }
  function awayEditSheet(key, added) {
    const e = awayEdits(), cur = awayList().find(x => x.key === key) || {};
    if (added) {
      const bg = sheet('<h3>' + esc(key) + '</h3><p class="muted">Added by you.</p><div class="row"><button class="danger" id="rm">Remove</button></div>');
      bg.querySelector('#rm').addEventListener('click', () => { e.add = e.add.filter(n => n !== key); saveAwayEdits(); closeSheet(); render(); });
      return;
    }
    const taken = awayList().map(x => x.name).filter(n => n && n !== cur.name);
    const alts = Library.alternatives(data, key, { allowed: cfg.gear, limit: 6, newLimit: 6 }).filter(x => !taken.includes(x.name) && x.name !== cur.name);
    const opt = (n, sub, tag) => '<button class="pk" data-n="' + esc(n) + '"><b>' + esc(n) + '</b><span>' + esc(sub) + '</span>' + (tag ? '<span class="newx">' + tag + '</span>' : '') + '</button>';
    const bg = sheet('<h3>' + esc(key) + '</h3><p class="muted">' + (cur.name ? 'Now: ' + esc(cur.name) : 'Not in this session.') + '</p>' +
      '<div class="list pkl">' + (cur.name !== key ? opt(key, 'as planned' + (Library.needs(key, data.exercises[key]).every(g => cfg.gear.includes(g)) ? '' : ' · needs other equipment'), '') : '') +
      alts.map(x => opt(x.name, x.isNew ? (x.needs || []).join(', ').toLowerCase() : x.line, x.isNew ? 'new' + (x.spine ? ' · ⚠' : '') : '')).join('') + '</div>' +
      '<div class="row"><button id="more">Pick another</button>' + (cur.name ? '<button class="danger" id="rm">Remove</button>' : '') + '</div>');
    const set = v => { e.swap[key] = v; const auto = Library.buildAway(data, awayPick.day, cfg.gear, cfg.dbMax).find(x => (x.from || x.name) === key); if (auto && v !== null && auto.name === v) delete e.swap[key]; saveAwayEdits(); closeSheet(); render(); };
    bg.querySelectorAll('[data-n]').forEach(b => b.addEventListener('click', () => { adopt(b.dataset.n); set(b.dataset.n); }));
    const rm = bg.querySelector('#rm'); if (rm) rm.addEventListener('click', () => set(null));
    bg.querySelector('#more').addEventListener('click', () => pickExercise('Instead of ' + key, n => set(n), { skip: taken, gear: cfg.gear }));
  }
  function renderAway() {
    const days = routineDays().filter(d => !isBonus(d));
    if (!days.includes(awayPick.day)) awayPick.day = days[0];
    const list = awayList();
    const kept = list.filter(x => x.name);
    let html = header('Away', 'home', '') + '<main><section><h2 class="sec c7">Away session</h2>' +
      '<div class="sub2">Train</div><div class="chips">' + days.map(d => '<button class="chip' + (d === awayPick.day ? ' on' : '') + '" data-a="aday" data-day="' + esc(d) + '">' + esc(d) + '</button>').join('') + '</div>' +
      '<div class="sub2">Equipment here</div><div class="chips">' + Library.GEAR.map(g => '<button class="chip' + (cfg.gear.includes(g) ? ' on' : '') + '" data-a="agear" data-g="' + esc(g) + '">' + esc(g) + '</button>').join('') + '</div>' +
      (cfg.gear.includes('Dumbbells') ? '<div class="sub2">Dumbbells up to</div>' + miniStepper('dbmax', cfg.dbMax, 'kg', 2.5) : '') + '</section>' +
      '<section><h2 class="sec c4"><span class="count">' + kept.length + ' exercises</span>Built for you</h2><p class="muted" style="margin:-2px 2px 8px">Tap an exercise to swap or remove it.</p>' +
      list.map(x => {
        const k = ' data-a="aedit" data-k="' + esc(x.key) + '"' + (x.added ? ' data-added="1"' : '');
        if (x.added) return '<button class="swap"' + k + '><b>' + esc(x.name) + '</b><span>added by you</span><span class="tagx' + (x.isNew ? ' newx' : '') + '">' + (x.isNew ? 'new' : 'added') + '</span></button>';
        if (!x.name) return '<button class="swap dim"' + k + '><b>' + esc(x.from) + '</b><span>' + (x.removed ? 'removed by you' : 'no stand-in with this equipment · tap to pick one') + '</span><span class="tagx">' + (x.removed ? 'removed' : 'skip') + '</span></button>';
        return '<button class="swap"' + k + '><b>' + esc(x.name) + '</b><span>' + (x.from ? 'for ' + esc(x.from) + (x.muscle ? ' · ' + esc(x.muscle) : '') : 'as planned') + '</span><span class="tagx' + (x.from ? (x.isNew ? ' newx' : '') : ' same') + '">' + (x.from ? (x.isNew ? 'new' : 'swap') : 'same') + '</span></button>';
      }).join('') +
      '<button class="pillbtn c4" data-a="aadd" style="margin-top:10px"><span class="lbl">Add exercise</span></button></section></main>' +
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
    const fromLog = view === 'mission';
    let html = header('Mission report', fromLog ? 'missions' : 'home', '', '<b>' + logCode(r.date) + '</b> · ' + esc(r.day)) + '<main>';
    html += '<section><h2 class="sec c1"><span class="count">' + esc(fmtDate(r.date)) + '</span>' + esc(r.day) + ' complete</h2>' +
      '<div class="stats"><div class="stat c2"><b>' + fmtN(r.vol) + '</b><span>kg volume</span></div><div class="stat c3"><b>' + r.sets + '</b><span>working sets</span></div>' +
      '<div class="stat c4"><b>' + (r.mins || '–') + '</b><span>minutes</span></div><div class="stat c7"><b>' + (r.away ? 'Away' : cnt('up') + ' ▲') + '</b><span>' + (r.away ? 'progression paused' : 'exercises up') + '</span></div></div></section>';
    if (r.recs && r.recs.length) html += '<section><h2 class="sec c1">Commendations</h2>' + commendHtml(r.recs) + '</section>';
    if (r.flags && r.flags.length) html += '<section><h2 class="sec c5">Integrity warnings</h2>' + r.flags.map(f => '<div class="exl"><b><i class="flagdot"></i> ' + esc(f.name) + '</b><span>' + (f.sets.length === 1 ? 'Set ' + f.sets[0] : 'Sets ' + f.sets.join(', ')) + ' · weight held next time</span></div>').join('') + '</section>';
    html += '<section><h2 class="sec c3">Hull status</h2><div class="hullbox">' + Report.bodySvg(r.muscles) +
      '<div class="legend"><span><i class="l1"></i>Light</span><span><i class="l2"></i>Worked</span><span><i class="l3"></i>Full load</span></div></div></section>';
    if (prog.length && !r.away) html += '<section><h2 class="sec c4">Progress by exercise</h2><div class="tri3"><div class="stat c7"><b>' + cnt('up') + '</b><span>up</span></div><div class="stat c2"><b>' + cnt('same') + '</b><span>same</span></div><div class="stat c5"><b>' + cnt('down') + '</b><span>down</span></div></div>' +
      prog.map(p => '<button class="prog progb" data-a="exhist" data-n="' + esc(p.name) + '"><span class="nm">' + esc(p.name) + '</span>' + badge(p.cmp) + '<span class="sub">' + fmtN(p.vol) + unit(p.kind) + (p.last ? ' vs ' + fmtN(p.last) : '') + ' ›</span></button>').join('') +
      '<p class="muted">Weighted: kg lifted. Bodyweight: total reps. Timed: total seconds. ' + (view === 'mission' ? 'Compared with the last time you did that exercise, on the same day where possible.' : 'Compared with the last time you did that exercise on the same day.') + '</p></section>';
    if (r.lines && r.lines.length) html += '<section><h2 class="sec c3"><span class="count">Tap for history</span>Sets</h2>' + r.lines.map(l => '<div class="exl exrow"><button class="exb" data-a="exhist" data-n="' + esc(l.name) + '"><b>' + (l.flag ? '<i class="flagdot"></i> ' : '') + esc(l.name) + '</b><span>' + esc(l.text) + '</span>' + (l.notes ? '<span class="nt">' + esc(l.notes) + '</span>' : '') + '</button>' +
      (fromLog ? '<button class="fixb" data-a="editex" data-n="' + esc(l.name) + '">Fix</button>' : '') + '</div>').join('') + '</section>';
    html += '<section><h2 class="sec c4">Systems engaged</h2>' + (rows.length ? rows.map(([k, v]) => {
      const lv = Report.level(v.score, max);
      return '<div class="sys"><span class="nm">' + esc(Muscles.NAMES[k] || k) + '</span><span class="track"><i class="l' + lv + '" style="width:' + Math.round(v.score / max * 100) + '%"></i></span>' +
        '<span class="val">' + (v.sets % 1 ? v.sets.toFixed(1) : v.sets) + (v.sets === 1 ? ' set' : ' sets') + (v.vol ? ' · ' + fmtN(v.vol) + ' kg' : '') + '</span></div>';
    }).join('') : '<p class="muted">No strength sets logged.</p>') + '<p class="muted">Main muscle counts a full set, helper muscles half a set.</p></section>';
    if (r.ids && r.ids.length && !r.deleted) html += '<section><button class="pillbtn delbtn" data-a="delworkout"><span class="lbl">Delete this mission</span><span class="meta">Removes ' + (r.total || r.ids.length) + ' sets from the sheet</span></button></section>';
    html += '</main>' + (fromLog ? '' : '<div class="foot"><button class="pillbtn c1 big" data-a="home"><span class="lbl">Done</span></button></div>');
    $app.innerHTML = html;
    Report.scan($app.querySelector('.hullbox'), [view, r.date, r.day, (r.ids || [])[0]].join('|'));
  }

  // ---------- Setup ----------
  function renderSettings() {
    const waiting = Object.keys(queue).length + Object.keys(bqueue).length;
    $app.innerHTML = header('Setup', 'home', '') + '<main><section><h2 class="sec c3">Sheet link</h2>' +
      '<label>Script link (from Apps Script, ends in /exec)</label><input class="field" id="url" autocapitalize="off" autocorrect="off" value="' + esc(cfg.url) + '">' +
      '<label>Password (the TOKEN in the script)</label><input class="field" id="token" autocapitalize="off" autocorrect="off" value="' + esc(cfg.token) + '">' +
      '<div class="row" style="margin-top:14px"><button class="pillbtn c1" data-a="savecfg"><span class="lbl">Save and load plan</span></button></div></section>' +
      '<section><h2 class="sec c4">Sync</h2><div class="muted">' + waiting + ' entries waiting to sync.' + (lastError ? '<br>Last error: ' + esc(lastError) : '') + '</div>' +
      '<div class="pair"><button class="pillbtn c2" data-a="syncnow"><span class="lbl">Sync now</span></button><button class="pillbtn c6" data-a="reload"' + (session ? ' disabled' : '') + '><span class="lbl">Reload plan</span></button></div>' +
      (session ? '<p class="muted">Complete the current mission to reload the plan.</p>' : '') + '</section>' +
      '<section><h2 class="sec c7">Sound</h2><button class="pillbtn ' + (cfg.mute ? 'done' : 'c7') + '" data-a="mute"><span class="lbl">' + (cfg.mute ? 'Sound off' : 'Sound on') + '</span><span class="meta">Tap to switch</span></button></section>' +
      '<p class="foot-note">Version ' + VERSION + '</p></main>';
  }

  // ---------- Panels ----------
  function sheet(inner) {
    closeSheet();
    const bg = document.createElement('div'); bg.className = 'sheet-bg'; bg.id = 'sheet';
    bg.innerHTML = '<div class="sheet"><button class="sx" aria-label="Close">×</button>' + inner + '</div>';
    bg.querySelector('.sx').addEventListener('click', closeSheet);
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
  // A catalogue exercise you pick for the first time joins your Exercises tab.
  function adopt(name) {
    if (!name || data.exercises[name]) return;
    const c = Library.catalog.get(name); if (!c) return;
    const inc = (data.settings.equipment || {})[c.equipment];
    data.exercises[name] = { type: c.type, load: c.load, equipment: c.equipment, inc: inc == null ? null : inc, settings: '', rest: null }; saveData();
    const ne = store.get('newExercises', []); ne.push({ name, type: c.type, load: c.load, equipment: c.equipment }); store.set('newExercises', ne);
  }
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
      (data.cardio || (data.cardio = [])).unshift({ date: ctx.date, time, day, exercise: s.exercise, reps: s.reps, dur: s.dur, dist: s.dist, inc: s.incline, hr: s.hr || 0, id: s.id });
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
    else if (a === 'pick') { if (session) { toast('Finish ' + session.day + ' first'); return; } pickDay = b.dataset.day; render(); }
    else if (a === 'brief') briefPanel(b.dataset.day);
    else if (a === 'unfold') { openBlk[b.dataset.k] = true; render(); }
    else if (a === 'cengage') { if (session && session.custom && session.exercises.length) engageCustom(); }
    else if (a === 'cdiscard') confirmSheet('Discard this custom mission?', () => { session = null; save(); dropDraft(CUSTOM); view = 'home'; render(); }, 'Discard');
    else if (a === 'dedit') { if (session) { toast('Finish ' + session.day + ' first'); return; } openDraft(b.dataset.day); }
    else if (a === 'dreset') { const day = session && session.draft ? session.day : b.dataset.day; confirmSheet('Throw away your edits to ' + day + ' and go back to the proposal?', () => { if (session && session.draft) { session = null; save(); } dropDraft(day); view = 'home'; render(); toast('Back to the proposal'); }, 'Reset'); }
    else if (a === 'engage' || a === 'start') {
      if (a === 'engage') pickDay = null;
      if (session) { toast('Finish ' + session.day + ' first'); view = 'session'; render(); return; }
      engage(b.dataset.day);
    }
    else if (a === 'away') { awayPick.day = nextUp() || awayPick.day; view = 'away'; render(); window.scrollTo(0, 0); }
    else if (a === 'aday') { awayPick.day = b.dataset.day; render(); }
    else if (a === 'aedit') awayEditSheet(b.dataset.k, !!b.dataset.added);
    else if (a === 'blank') {
      if (session) { toast('Finish the mission in progress first'); return; }
      if (drafts()[CUSTOM]) { openCustom(); return; }
      const bg = sheet('<h3>Custom mission</h3><p class="muted" style="margin:0 0 10px">Name it, or keep the default.</p><input id="mname" class="field" value="Custom" maxlength="40" autocomplete="off"><div class="pair" style="margin-top:14px"><button class="pillbtn c1" id="mgo"><span class="lbl">Plan it</span></button><button class="pillbtn c4" id="mno"><span class="lbl">Cancel</span></button></div>');
      const inp = bg.querySelector('#mname'); inp.focus(); inp.select();
      const go = () => { const nm = inp.value.trim() || 'Custom'; closeSheet(); openCustom(nm); };
      bg.querySelector('#mgo').addEventListener('click', go);
      bg.querySelector('#mno').addEventListener('click', closeSheet);
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    }
    else if (a === 'aadd') pickExercise('Add to ' + awayPick.day, name => { const e = awayEdits(); if (!e.add.includes(name)) e.add.push(name); saveAwayEdits(); render(); }, { skip: awayList().map(x => x.name).filter(Boolean), gear: cfg.gear });
    else if (a === 'agear') { const g = b.dataset.g; cfg.gear = cfg.gear.includes(g) ? cfg.gear.filter(x => x !== g) : cfg.gear.concat(g); store.set('cfg', cfg); render(); }
    else if (a === 'awayengage') {
      if (session) { toast('Finish ' + session.day + ' first'); return; }
      const al = awayList().filter(x => x.name); al.forEach(x => adopt(x.name));
      engage(awayPick.day, { away: true, list: al, dbMax: cfg.gear.includes('Dumbbells') ? cfg.dbMax : null });
    }
    else if (a === 'swim') swimSheet();
    else if (a === 'walk') walkSheet();
    else if (a === 'logscan') scanSheet();
    else if (a === 'bio') { view = 'bio'; render(); window.scrollTo(0, 0); }
    else if (a === 'cardio') { view = 'cardio'; render(); window.scrollTo(0, 0); }
    else if (a === 'ctab') { cardioTab = b.dataset.t; render(); }
    else if (a === 'sarow') { cardioOpen = cardioOpen === b.dataset.t ? null : b.dataset.t; if (cardioOpen && cardioOpen !== 'Steps') cardioTab = cardioOpen; store.set('cardioOpen', cardioOpen); render(); }
    else if (a === 'delcardio') confirmSheet('Delete this ' + cardioTab.toLowerCase() + '?', () => deleteCardio(b.dataset.key), 'Delete');
    else if (a === 'delworkout') confirmSheet('Delete this mission? Every set is removed from the sheet.', deleteWorkout, 'Delete');
    else if (a === 'exhist') openHistory(b.dataset.n);
    else if (a === 'recfold') { recOpen = !recOpen; store.set('recOpen', recOpen); render(); }
    else if (a === 'stepsfold') { stepsOpen = !stepsOpen; store.set('stepsOpen', stepsOpen); render(); }
    else if (a === 'stepsview') { stepsView = b.dataset.v; render(); }
    else if (a === 'year') { yearOpen = !yearOpen; store.set('yearOpen', yearOpen); yearAnim = yearOpen; render(); }
    else if (a === 'shortweek') { if (session) { toast('Finish ' + session.day + ' first'); return; } reducedPanel(); }
    else if (a === 'run') runSheet();
    else if (a === 'exrange') { exhRange = b.dataset.rg; render(); }
    else if (a === 'histback') { view = histBack === 'exhist' ? 'home' : histBack; render(); if (view === 'session' && session) {} }
    else if (a === 'debrief') { store.set('debriefSeen', prevWeekStart()); debriefWeek = prevWeekStart(); debriefBack = 'home'; view = 'debrief'; render(); window.scrollTo(0, 0); }
    else if (a === 'wkdeb') { debriefWeek = b.dataset.w; debriefBack = 'missions'; view = 'debrief'; render(); window.scrollTo(0, 0); }
    else if (a === 'logweight') weightSheet();
    else if (a === 'bmetric') { bioMetric = b.dataset.m; render(); }
    else if (a === 'brange') { bioRange = b.dataset.rg; render(); }
    else if (a === 'editex') editExerciseSheet(b.dataset.n);
    else if (a === 'missions') { view = 'missions'; yearAnim = yearOpen; render(); window.scrollTo(0, 0); }
    else if (a === 'mission') { const m = missionList().find(x => x.date + '|' + x.time + '|' + x.day === b.dataset.k); if (m) { openMission = reportFromMission(m); view = 'mission'; render(); window.scrollTo(0, 0); } }
    else if (a === 'scanview') scanOverlay(b.dataset.id, false);
    else if (a === 'delscan') { const id = b.dataset.id, w = bodyList().find(x => x.id === id); confirmSheet('Delete the scan from ' + (w ? fmtDate(w.date) : 'this day') + '?', () => { bqueue[id] = Object.assign({}, w, { deleted: true }); data.body = (data.body || []).filter(x => x.id !== id); saveData(); save(); render(); sync(); }, 'Delete'); }
    else if (a === 'inc' || a === 'dec') {
      const step = Number(b.dataset.step) * (a === 'inc' ? 1 : -1);
      const cur = b.dataset.f === 'dur' && ex.kind === 'cardio' ? Math.round(s.dur / 60) : s[b.dataset.f];
      setField(ex, s, b.dataset.f, cur + step); render();
    }
    else if (a === 'check') {
      // Ticking a set elsewhere closes any finished exercise you had reopened.
      const myKey = ex.ss ? 's' + ex.ss : 'e' + ei;
      Object.keys(openBlk).forEach(k => { if (k !== myKey) delete openBlk[k]; });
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
    else if (a === 'rmset') {
      if (!s || s.done) return;
      ex.sets.splice(si, 1);
      if (session.timer && session.timer.ei === ei) session.timer = null;
      if (session.rest && session.rest.ei === ei) clearRest();
      save(); render(); toast('Set removed');
    }
    else if (a === 'addset') { const src = ex.sets.filter(x => !x.warm).slice(-1)[0] || {}; ex.sets.push(newSet(ex, { reps: src.reps, weight: src.weight, dur: src.dur, dist: src.dist, incline: src.incline }, false)); save(); render(); }
    else if (a === 'addround') { session.exercises.forEach(x => { if (x.ss === b.dataset.g) { const src = x.sets.slice(-1)[0] || {}; x.sets.push(newSet(x, { reps: src.reps, weight: src.weight, dur: src.dur }, false)); } }); save(); render(); }
    else if (a === 'addwarm') { const w = (ex.sets.find(x => !x.warm) || {}).weight || 0; ex.sets.unshift(newSet(ex, { reps: 8, weight: Math.round(w * 0.5 / ex.step) * ex.step || 0 }, true)); save(); render(); }
    else if (a === 'exmenu') exerciseMenu(ei);
    else if (a === 'addex') addExerciseSheet();
    else if (a === 'finish') {
      const any = session.exercises.some(x => x.sets.some(y => y.done));
      if (!any) confirmSheet('No sets logged. Abort this mission?', () => { clearRest(); session = null; save(); view = 'home'; render(); }, 'Leave');
      else finishSession();
    }
    else if (a === 'savecfg') {
      cfg.url = document.getElementById('url').value.trim(); cfg.token = document.getElementById('token').value.trim(); store.set('cfg', cfg);
      toast('Loading plan…');
      download().then(() => { lastError = ''; view = session ? 'session' : 'home'; render(); toast('Plan loaded'); sync(); }).catch(err => { lastError = err.message; render(); toast(err.message); });
    }
    else if (a === 'syncnow') sync().then(() => toast(Object.keys(queue).length + Object.keys(bqueue).length ? 'Some entries still waiting' : 'All synced'));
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
