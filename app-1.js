(function () {
  'use strict';
  const VERSION = '2.15.1';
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
    o.innerHTML = '<div class="sweepbar"></div><div class="eng-t">Engaging</div><div class="eng-d">' + esc(session.day) + '</div>';
    document.body.appendChild(o);
    setTimeout(() => {
      session.draft = false; session.custom = false; session.date = today(); session.started = new Date().toISOString();
      session.exercises.forEach(ex => ex.sets.forEach(s => { s.done = false; }));
      dropDraft(CUSTOM); save(); render(); window.scrollTo(0, 0); setTimeout(() => o.remove(), 250);
    }, 950);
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
  function isoWeek(d) { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - y0) / 864e5 + 1) / 7); }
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
  function dayButton(d, cls, meta, tag) {
    return '<button class="pillbtn ' + cls + (d === pickDay ? ' sel' : '') + '" data-a="pick" data-day="' + esc(d) + '"><span class="lbl">' + esc(d) + '</span>' +
      '<span class="meta">' + esc(meta) + '</span>' + (tag ? '<span class="tag">' + tag + '</span>' : '') + '</button>';
  }
  function estMinutes(day) {
    const rows = data.routine.filter(r => r.day === day);
    const sets = rows.reduce((a, r) => a + (r.sets || 3), 0);
    return Math.round(sets * (0.75 + (data.settings.rest || 60) / 60) / 5) * 5;
  }

  let shortOpen = false, pickDay = null, briefOpen = false;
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
    let html = header('Welcome aboard', '', '', '<b>' + esc(rankOf(wk.list, fullNow2)) + (surname ? ' ' + esc(surname) : '') + '</b><br><span id="greetsys" class="gsys ' + sy.c + '">' + esc(sy.line) + '</span>') + '<main>';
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
    html += frame('fr', 'Status report', 'WK', String(isoWeek(new Date())),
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
    const side = (bonus.length ? '<button class="sb1' + (!session && sel === bonus[0] ? ' sel' : '') + '" data-a="pick" data-day="' + esc(bonus[0]) + '"' + (doneWk[bonus[0]] ? ' style="background:var(--panel2);color:var(--muted)"' : '') + '>' + (doneWk[bonus[0]] ? '✓ ' : '') + 'Bonus</button>' : '') +
      (short.length ? '<button class="sb2' + (shortOpen ? ' on' : '') + '" data-a="shortweek">Reduced</button>' : '');
    mb += '<div class="big">' + (side ? '<div class="side">' + side + '</div>' : '') + engage + '</div>';
    if (!session && sel) {
      const rows = data.routine.filter(r => r.day === sel).sort((a, b) => a.order - b.order), dft = drafts()[sel];
      const items = dft ? dft.exercises.map(ex => ({ name: ex.name, ss: ex.ss, kind: ex.kind, sets: ex.sets }))
        : rows.map(r => { let pl; try { pl = Plan.planExercise(r.exercise, sel, data, r, today()); } catch (e) { pl = null; } return { name: r.exercise, ss: r.superset, kind: (pl && pl.kind) || kindFor(r.exercise), sets: (pl && pl.sets) || [] }; });
      const moved = dft && dft.sig !== planSig(sel);
      mb += '<button class="brief' + (briefOpen ? ' on' : '') + '" data-a="brief"><span class="k">Briefing' + (dft ? ' <em class="dtag">Draft</em>' : '') + '</span><span>' + items.length + ' exercises ' + (briefOpen ? '▾' : '▸') + '</span></button>';
      if (briefOpen) mb += (moved ? '<p class="dmoved">The plan has moved since you drafted this on ' + fmtDay(dft.made) + '. Keep yours, or reset to see the new proposal.</p>' : '') + '<div class="bl">' + items.map((r, i) => {
        const ps = r.sets.filter(x => !x.warm), kind = r.kind;
        const same = f => ps.every(x => x[f] === ps[0][f]);
        const nums = f => same(f) ? String(ps[0][f]) : ps.map(x => x[f]).join('/');
        const what = !ps.length ? '' : kind === 'timed' ? (same('dur') ? ps.length + ' × ' + ps[0].dur + 's' : nums('dur') + ' s')
          : kind === 'cardio' ? Math.round((ps[0].dur || 0) / 60) + ' min'
          : (same('reps') ? ps.length + ' × ' + ps[0].reps : nums('reps')) + (ps.some(x => x.weight) ? ' @ ' + nums('weight') + ' kg' : '');
        return '<div class="blr"><i>' + (r.ss ? esc(r.ss) : i + 1) + '</i><span>' + esc(r.name) + '</span><b>' + what + '</b></div>';
      }).join('') + '</div><div class="bact"><button class="c3" data-a="dedit" data-day="' + esc(sel) + '">' + (dft ? 'Edit draft' : 'Edit plan') + '</button>' + (dft ? '<button class="c4" data-a="dreset" data-day="' + esc(sel) + '">Reset to proposal</button>' : '') + '</div>';
    }
    if (short.length && shortOpen) {
      const sd = short.filter(d => doneWk[d]);
      mb += '<div class="rp"><div class="rp-h"><span class="k">Reduced protocol</span><span class="chev">' + (sd.length ? sd.map(d => esc(d) + ' done ' + fmtDay(doneWk[d]).split(' ')[0]).join(' · ') : 'Standing by') + ' ▾</span></div>' +
        short.map(d => doneWk[d] ? dayButton(d, 'done', 'Done ' + fmtDay(doneWk[d]), '✓') : dayButton(d, 'c6', lastDoneOf(d) ? 'Last ' + fmtDate(lastDoneOf(d)) : '', '')).join('') + '</div>';
    }
    mb += '<div class="qlog"><button class="c3" data-a="swim"><small>Log</small><b>Swim</b></button><button class="c2" data-a="walk"><small>Log</small><b>Walk</b></button><button class="c5" data-a="run"><small>Log</small><b>Run</b></button></div>' +
      '<div class="qlog"><button class="c6" data-a="away"><small>Build</small><b>Away</b></button><button class="c4" data-a="blank"><small>' + (drafts()[CUSTOM] ? 'Resume' : 'Build') + '</small><b>' + (drafts()[CUSTOM] ? esc(drafts()[CUSTOM].name) : 'Custom') + '</b></button></div>';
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
