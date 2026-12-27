  const subh = h => h.replace(/<h2 class="sec[^"]*"[^>]*>(?:<span class="count">[^<]*<\/span>)?([^<]*)(?:<i>[^<]*<\/i>)?<\/h2>/g, '<div class="subh">$1</div>').replace(/<section>|<\/section>/g, '');
  function spark(vals, col) {
    const m = Math.max(1, ...vals);
    return '<span class="spark">' + vals.map(v => '<i style="height:' + Math.max(8, v / m * 100) + '%;background:' + col + '"></i>').join('') + '</span>';
  }
  function cardioFrames(detail) {
    const ws = weekStart(), mk = monthKey(today());
    const swims = cardioSessions(isSwim), walks = cardioSessions(isWalk), runs = cardioSessions(isRun);
    const swW = swims.filter(x => x.date >= ws).length, kmW = walks.concat(runs).filter(x => x.date >= ws).reduce((a, x) => a + walkDist(x), 0) / 1000;
    let h = frame('fr', 'Cardio status', 'WK', String(isoWeek(new Date())),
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
