/* 評級音效與頒獎音樂：預設用 Web Audio 即時合成（離線可用），可在 sounds.html 上傳檔案取代（存在 IndexedDB） */
(function () {
  'use strict';
  let AC = null, master = null, unlocked = false;
  const playing = new Set();
  function ac() {
    if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); master = AC.createGain(); master.gain.value = 0.9; master.connect(AC.destination); } catch (e) { } }
    return AC;
  }
  let curOut = null; const live = [];
  const out = () => curOut || master;
  function track(n) { live.push(n); }
  function unlock() { const a = ac(); if (a && a.state === 'suspended') a.resume().catch(() => { }); unlocked = true; }
  function ready() { const a = ac(); return !!a && a.state === 'running'; }
  ['pointerdown', 'keydown', 'touchstart'].forEach(ev => window.addEventListener(ev, unlock, true));

  function env(g, t, a, d, peak) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  function osc(type, f, t, dur, peak, o) {
    const a = ac(), x = a.createOscillator(), g = a.createGain();
    x.type = type; x.frequency.setValueAtTime(f, t);
    if (o && o.to) x.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    env(g, t, (o && o.attack) || 0.01, dur, peak);
    let node = x;
    if (o && o.filter) { const fl = a.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = o.filter; x.connect(fl); node = fl; }
    node.connect(g).connect(out()); x.start(t); x.stop(t + dur + 0.1); track(x);
  }
  function noiseBuf(sec) { const a = ac(), b = a.createBuffer(1, Math.ceil(a.sampleRate * sec), a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }
  function noise(t, dur, peak, type, freq, q) {
    const a = ac(), src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    src.buffer = noiseBuf(dur + 0.05); f.type = type || 'bandpass'; f.frequency.setValueAtTime(freq || 1000, t); f.Q.value = q || 1;
    env(g, t, 0.005, dur, peak); src.connect(f).connect(g).connect(out()); src.start(t); src.stop(t + dur + 0.1); track(src);
    return f;
  }
  const N = { C3: 130.81, E3: 164.81, F3: 174.61, G3: 196, A3: 220, C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392, A4: 440, B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880, B5: 987.77, C6: 1046.5, D6: 1174.66, E6: 1318.5, G6: 1568 };
  const seq = (notes, t0, step, type, peak, dur, o) => notes.forEach((f, i) => { if (f) osc(type, f, t0 + i * step, dur || step * 0.95, peak, o); });

  const DEFAULTS = {
    // ---- 評級 ----
    tier_hot(t) { // 超屌：上升音 + 強力和弦 + 爆炸 + 閃亮尾音
      osc('sawtooth', 120, t, 0.9, 0.18, { to: 1400, filter: 3000 });
      noise(t + 0.85, 0.9, 0.5, 'lowpass', 1800);
      osc('sine', 90, t + 0.85, 0.8, 0.7, { to: 30 });
      [N.C4, N.E4, N.G4, N.C5].forEach(f => { osc('sawtooth', f, t + 0.9, 1.8, 0.12, { filter: 3500 }); osc('square', f * 1.005, t + 0.9, 1.8, 0.06, { filter: 2500 }); });
      seq([N.C5, N.E5, N.G5, N.C6, N.E6, N.G6], t + 1.0, 0.09, 'triangle', 0.16, 0.35);
      [N.C6, N.E6, N.G6].forEach((f, i) => osc('sine', f, t + 1.7 + i * 0.12, 1.2, 0.12));
      noise(t + 1.3, 0.5, 0.12, 'highpass', 5000);
    },
    tier_top(t) { // 華麗但比夯收斂
      seq([N.G4, N.C5, N.E5, N.G5], t, 0.11, 'triangle', 0.2, 0.4);
      [N.C5, N.E5, N.G5].forEach(f => osc('sawtooth', f, t + 0.45, 1.1, 0.08, { filter: 3000 }));
      noise(t + 0.45, 0.4, 0.18, 'lowpass', 2500);
      osc('sine', N.C6, t + 0.8, 0.8, 0.1);
    },
    tier_elite(t) { // 中等：明亮上行三音
      seq([N.C5, N.E5, N.G5], t, 0.13, 'triangle', 0.2, 0.35);
      osc('sine', N.C6, t + 0.4, 0.5, 0.1);
    },
    tier_npc(t) { // 普通：平淡兩聲
      osc('square', 392, t, 0.18, 0.08, { filter: 1200 });
      osc('square', 370, t + 0.24, 0.3, 0.08, { filter: 1200 });
    },
    tier_trash(t) { // 放屁 + 噗通
      const a = ac();
      const o = a.createOscillator(), g = a.createGain(), fl = a.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(110, t); o.frequency.linearRampToValueAtTime(55, t + 0.9);
      const lfo = a.createOscillator(), lg = a.createGain(); lfo.frequency.setValueAtTime(28, t); lfo.frequency.linearRampToValueAtTime(14, t + 0.9); lg.gain.value = 35;
      lfo.connect(lg).connect(o.frequency); 
      fl.type = 'lowpass'; fl.frequency.value = 700;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.45, t + 0.05); g.gain.setValueAtTime(0.4, t + 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
      o.connect(fl).connect(g).connect(out()); o.start(t); o.stop(t + 1); track(o); track(lfo);
      noise(t, 0.9, 0.18, 'lowpass', 500);
      // 噗通落水
      osc('sine', 300, t + 1.0, 0.25, 0.4, { to: 70 });
      noise(t + 1.0, 0.2, 0.2, 'lowpass', 900);
      osc('sine', 180, t + 1.3, 0.2, 0.2, { to: 60 });
    },
    // ---- 頒獎（五首不同） ----
    award_0(t) { // 最佳創意獎：俏皮跳躍
      seq([N.C5, N.E5, N.G5, N.C6, N.G5, N.C6, N.E6], t, 0.14, 'square', 0.09, 0.16, { filter: 3000 });
      [N.C4, N.G3, N.C4].forEach((f, i) => osc('triangle', f, t + i * 0.33, 0.3, 0.18));
      osc('sine', N.G6, t + 1.0, 0.8, 0.1);
    },
    award_1(t) { // 最佳品質獎：莊嚴號角
      [[N.C4, 0], [N.C4, 0.25], [N.C4, 0.5], [N.F4, 0.75]].forEach(([f, d]) => { osc('sawtooth', f, t + d, d === 0.75 ? 1.4 : 0.22, 0.13, { filter: 2200 }); osc('sawtooth', f * 1.5, t + d, d === 0.75 ? 1.4 : 0.22, 0.08, { filter: 2200 }); });
      osc('sawtooth', N.A4, t + 0.75, 1.4, 0.08, { filter: 2200 });
      noise(t + 0.75, 0.6, 0.1, 'highpass', 4000);
    },
    award_2(t) { // 最佳搞笑獎：滑稽長號（滑音）
      [[300, 150, 0], [260, 130, 0.45], [340, 120, 0.9]].forEach(([f, to, d]) => osc('sawtooth', f, t + d, 0.4, 0.16, { to, filter: 1600 }));
      osc('square', 800, t + 1.35, 0.12, 0.08); osc('square', 600, t + 1.5, 0.3, 0.08);
    },
    award_3(t) { // 最佳用心獎：溫暖音樂盒
      seq([N.E5, N.G5, N.B5, N.E6, N.B5, N.G5, N.A5, N.E5], t, 0.2, 'sine', 0.2, 0.6);
      [N.C4, N.G3].forEach((f, i) => osc('triangle', f, t + i * 0.8, 0.8, 0.12));
      osc('sine', N.B5, t + 1.6, 1.2, 0.1);
    },
    award_4(t) { // 最佳？？獎：神秘懸疑後揭曉
      osc('sine', 220, t, 1.0, 0.16, { to: 233 }); osc('sine', 233, t, 1.0, 0.12, { to: 220 });
      seq([N.A3, N.C4, N.E4], t + 0.2, 0.25, 'triangle', 0.12, 0.3);
      noise(t + 1.0, 0.5, 0.15, 'bandpass', 1200);
      [N.A4, N.C5, N.E5, N.A5].forEach(f => osc('sawtooth', f, t + 1.2, 1.3, 0.09, { filter: 3000 }));
      osc('sine', N.A5, t + 1.6, 0.9, 0.1);
    },
  };

  /* 內建頒獎音樂前面加一段約 6 秒的鋪陳（鼓聲滾奏＋上升音），讓「先播音樂、高潮再揭曉」也能用 */
  const BUILDUP = 6.0;
  function buildup(t) {
    for (let k = 0; k < 44; k++) { const tt = t + k * (0.125 - k * 0.0012); noise(tt, 0.07, 0.10 + k * 0.004, 'bandpass', 180 + k * 4, 1.2); }
    osc('sawtooth', 110, t, BUILDUP - 0.2, 0.07, { to: 440, filter: 1400, attack: 1.5 });
    osc('sine', 55, t + BUILDUP - 0.25, 0.5, 0.5, { to: 30 });
    noise(t + BUILDUP - 0.25, 0.6, 0.35, 'lowpass', 2500);
  }
  ['0', '1', '2', '3', '4'].forEach(k => { const orig = DEFAULTS['award_' + k]; DEFAULTS['award_' + k] = t => { buildup(t); orig(t + BUILDUP); }; });

  /* ---- 可控制的播放（頒獎音樂）：可淡出、可查詢是否正在播 ---- */
  let current = null; // { kind, key, gain, nodes, ended }
  function stopCurrent(fade) {
    const c = current; if (!c) return; current = null;
    const a = ac(); const t = a.currentTime; const d = fade ? 0.8 : 0.03;
    try { c.gain.gain.cancelScheduledValues(t); c.gain.gain.setValueAtTime(c.gain.gain.value, t); c.gain.gain.linearRampToValueAtTime(0.0001, t + d); } catch (e) { }
    c.nodes.forEach(n => { try { n.stop(t + d + 0.05); } catch (e) { } });
    setTimeout(() => { try { c.gain.disconnect(); } catch (e) { } }, (d + 0.3) * 1000);
  }
  async function playControlled(kind, key, settings) {
    const a = ac(); if (!a) return false;
    if (a.state !== 'running') { try { await a.resume(); } catch (e) { } }
    if (a.state !== 'running') return false;
    stopCurrent(false);
    const gain = a.createGain(); gain.gain.value = 1; gain.connect(master);
    const c = { kind, key: String(key), gain, nodes: [] }; current = c;
    live.length = 0; curOut = gain;
    let ok = false;
    const ref = refFor(settings, kind, key);
    if (ref) {
      const buf = await customBuffer(ref);
      if (current !== c) { curOut = null; return false; }
      if (buf) { const src = a.createBufferSource(); src.buffer = buf; src.connect(gain); src.start(); c.nodes.push(src); src.onended = () => { c.ended = true; }; ok = true; }
    }
    if (!ok) { const fn = DEFAULTS[kind + '_' + key]; if (fn) { fn(a.currentTime + 0.02); c.nodes.push(...live); ok = true; } }
    curOut = null;
    return ok;
  }
  function isPlaying() { return !!current && !current.ended; }

  const buffers = new Map();
  async function customBuffer(ref) {
    if (buffers.has(ref)) return buffers.get(ref);
    const blob = await Store.url(ref).then(u => u ? fetch(u).then(r => r.blob()) : null).catch(() => null);
    if (!blob) return null;
    try { const buf = await ac().decodeAudioData(await blob.arrayBuffer()); buffers.set(ref, buf); return buf; } catch (e) { return null; }
  }
  function refFor(settings, kind, key) {
    const sd = (settings && settings.sounds) || {}; const m = sd[kind] || {}; const v = m[key]; return v ? (typeof v === 'string' ? v : v.ref) : null;
  }
  function stopAll() { playing.forEach(x => { try { x.stop(); } catch (e) { } if (x.pause) x.pause(); }); playing.clear(); }

  /* kind: 'tier' key hot/top/... 或 'award' key 0..4。回傳 Promise（是否成功出聲） */
  async function play(kind, key, settings) {
    const a = ac(); if (!a) return false;
    if (a.state !== 'running') { try { await a.resume(); } catch (e) { } }
    if (a.state !== 'running') return false;
    stopAll();
    const ref = refFor(settings, kind, key);
    if (ref) {
      const buf = await customBuffer(ref);
      if (buf) { const src = a.createBufferSource(); src.buffer = buf; src.connect(master); src.start(); playing.add(src); src.onended = () => playing.delete(src); return true; }
    }
    const fn = DEFAULTS[kind + '_' + key];
    if (fn) fn(a.currentTime + 0.02);
    return !!fn;
  }
  window.Sounds = { play, playControlled, stopCurrent, isPlaying, unlock, ready, stopAll, DEFAULTS, customBuffer,
    TIER_KEYS: ['hot', 'top', 'elite', 'npc', 'trash'],
    label: (kind, key) => kind === 'tier' ? ((Core.TIERS.find(t => t.key === key) || {}).name || key) : key };
})();
