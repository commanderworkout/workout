// Console sounds, synthesized on the phone (no audio files). Muted from Setup.
(function (root) {
  let ctx = null, muted = false;
  function ac() {
    if (!ctx) { const C = root.AudioContext || root.webkitAudioContext; if (!C) return null; ctx = new C(); }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  // notes: [[freq, start, length, type, volume]]
  function play(notes) {
    if (muted) return;
    const a = ac(); if (!a) return;
    const t0 = a.currentTime + 0.01;
    notes.forEach(([f, s, len, type, vol]) => {
      const o = a.createOscillator(), g = a.createGain();
      o.type = type || 'sine'; o.frequency.setValueAtTime(f, t0 + s);
      g.gain.setValueAtTime(0.0001, t0 + s);
      g.gain.exponentialRampToValueAtTime(vol || 0.12, t0 + s + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + s + len);
      o.connect(g).connect(a.destination); o.start(t0 + s); o.stop(t0 + s + len + 0.02);
    });
  }
  const S = {
    tap: () => play([[1320, 0, 0.05, 'sine', 0.06], [1760, 0.045, 0.05, 'sine', 0.05]]),
    done: () => play([[880, 0, 0.07, 'triangle', 0.09], [1175, 0.07, 0.09, 'triangle', 0.09]]),
    restEnd: () => play([[988, 0, 0.12, 'square', 0.05], [988, 0.2, 0.12, 'square', 0.05], [1319, 0.4, 0.25, 'square', 0.05]]),
    timerEnd: () => play([[660, 0, 0.1, 'triangle', 0.1], [990, 0.1, 0.1, 'triangle', 0.1], [1320, 0.2, 0.22, 'triangle', 0.1]]),
    engage: () => { if (muted) return; const a = ac(); if (!a) return; const o = a.createOscillator(), g = a.createGain(), t = a.currentTime;
      o.type = 'sawtooth'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(880, t + 0.9);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
      o.connect(g).connect(a.destination); o.start(t); o.stop(t + 1.05); },
    alert: () => play([[740, 0, 0.18, 'sawtooth', 0.05], [554, 0.2, 0.18, 'sawtooth', 0.05]]),
    unlock: () => ac(),
    setMuted: m => { muted = !!m; },
    isMuted: () => muted
  };
  root.Sound = S;
})(typeof window !== 'undefined' ? window : globalThis);
