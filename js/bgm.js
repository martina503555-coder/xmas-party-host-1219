/* 各環節背景音樂（BGM）：播放清單存在 settings.bgm（檔案在 IndexedDB），只在「出聲的視窗」播放 */
(function () {
  'use strict';
  const GROUPS = [
    { key: 'wait', name: '活動前等待／開場', phases: ['title'] },
    { key: 'intro', name: '角色登場／全員合照牆', phases: ['intro', 'wall'] },
    { key: 'rps', name: '消牌戰（含結算）', phases: ['rps', 'rpsResult'] },
    { key: 'photo', name: '照片故事', phases: ['photo'] },
    { key: 'gacha', name: '扭蛋接力交換禮物', phases: ['gacha'] },
    { key: 'unbox', name: '一起拆禮物', phases: ['unbox'] },
    { key: 'judge', name: '裁判評級', phases: ['judge'] },
    { key: 'awards', name: '特別獎／頒獎', phases: ['awards'] },
    { key: 'final', name: '彈珠檯上場名單／活動結束', phases: ['lineup', 'end'] },
  ];
  const GROUP_OF = {}; GROUPS.forEach((g, i) => g.phases.forEach(p => { GROUP_OF[p] = i; }));
  const FADE = 1.5, DUCK = 0.25;
  const K_POS = 'xmas1219.v1.bgmPos', K_STATUS = 'xmas1219.v1.bgmStatus';

  function bgmSettings(settings) {
    const b = (settings && settings.bgm) || {}; const groups = {};
    GROUPS.forEach(g => { const x = (b.groups && b.groups[g.key]) || {}; groups[g.key] = { tracks: Array.isArray(x.tracks) ? x.tracks : [], loop: x.loop !== false, shuffle: !!x.shuffle }; });
    return { volume: typeof b.volume === 'number' ? b.volume : 0.7, groups };
  }
  function groupIndexFor(state) {
    const g = state.game;
    if (!g || !g.started) return 0;
    if (g.phase === 'video') return -1; // 影片：暫停 BGM
    return GROUP_OF[g.phase] != null ? GROUP_OF[g.phase] : 0;
  }
  /* 沒有上傳音樂的環節：沿用前面最近一個有音樂的環節；前面都沒有就安靜 */
  function resolveGroup(cfg, gi) {
    for (let i = gi; i >= 0; i--) if (cfg.groups[GROUPS[i].key].tracks.length) return GROUPS[i].key;
    return null;
  }

  function create(opts) {
    opts = opts || {};
    let enabled = false;
    const decks = [new Audio(), new Audio()];
    decks.forEach(a => { a.preload = 'auto'; });
    let active = 0;
    let cur = null; // { group, order:[idx], pos, track }
    let awardSeen = false, awardSeqSeen = null;
    let lastState = null, lastNextSeq = null, unlockedOnce = false;
    let fadeTimer = null, duckUntil = 0, duckTimer = null, paused = false, statusName = '';
    let saveTick = 0;

    const level = () => { // 目標音量倍率
      if (!lastState) return 0;
      const s = lastState, g = s.game;
      if (paused) return 0;
      if (g.started && g.phase === 'video' && g.video && g.video.status === 'playing') return 0;
      if (g.started && g.phase === 'intro' && g.bgm && g.bgm.playing) return 0;
      if (g.judge && g.judge.music && g.judge.music.on && g.phase === 'awards' && !(window.Sounds && Sounds.isPlaying && !Sounds.isPlaying() && awardSeen)) return 0;
      if (Date.now() < duckUntil) return DUCK;
      return 1;
    };
    const vol = () => bgmSettings(lastState && lastState.settings).volume;

    function ramp(deck, target, secs) {
      const from = deck._lvl == null ? deck.volume : deck._lvl;
      const t0 = performance.now();
      clearInterval(deck._ramp);
      deck._ramp = setInterval(() => {
        const k = Math.min(1, (performance.now() - t0) / (secs * 1000));
        const v = from + (target - from) * k; deck._lvl = v; deck.volume = Math.max(0, Math.min(1, v));
        if (k >= 1) { clearInterval(deck._ramp); if (target === 0 && deck._stopAfter) { deck.pause(); deck._stopAfter = false; } }
      }, 40);
    }
    function applyLevel(secs) {
      const d = decks[active];
      if (!cur) return;
      const target = level() * vol();
      d._stopAfter = target === 0 && (paused || level() === 0);
      ramp(d, target, secs == null ? 0.6 : secs);
      if (target > 0 && d.paused && cur) d.play().catch(() => { });
    }

    function shuffleArr(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
    function makeOrder(cfg, key) { const n = cfg.groups[key].tracks.length; const idx = Array.from({ length: n }, (_, i) => i); return cfg.groups[key].shuffle ? shuffleArr(idx) : idx; }

    async function loadInto(deck, ref) { const u = await Store.url(ref); if (u) { deck.src = u; return true; } return false; }

    async function startTrack(group, order, pos, offset, fadeSecs) {
      const cfg = bgmSettings(lastState.settings);
      const tracks = cfg.groups[group].tracks;
      const tr = tracks[order[pos]]; if (!tr) return;
      const old = decks[active];
      const nd = 1 - active;
      const deck = decks[nd];
      if (!(await loadInto(deck, tr.ref))) return;
      try { deck.currentTime = offset || 0; } catch (e) { }
      deck._lvl = 0; deck.volume = 0;
      const playing = deck.play().then(() => true).catch(() => false);
      const ok = await playing;
      // 舊的淡出
      if (cur || !old.paused) { old._stopAfter = true; ramp(old, 0, fadeSecs == null ? FADE : fadeSecs); }
      active = nd;
      cur = { group, order, pos, track: tr };
      statusName = tr.name || '背景音樂';
      if (!ok) { /* 尚未解鎖：等點擊後重試 */ pendingPlay = true; } else pendingPlay = false;
      applyLevel(fadeSecs == null ? FADE : fadeSecs);
      publish();
    }
    let pendingPlay = false;

    function fadeOutAll(secs) {
      decks.forEach(d => { if (!d.paused) { d._stopAfter = true; ramp(d, 0, secs == null ? FADE : secs); } });
      cur = null; statusName = ''; publish();
    }

    async function next(manual) {
      if (!cur) return;
      const cfg = bgmSettings(lastState.settings); const gs = cfg.groups[cur.group];
      let pos = cur.pos + 1, order = cur.order;
      if (pos >= order.length) { if (!gs.loop && !manual) { fadeOutAll(1.0); return; } pos = 0; if (gs.shuffle) order = shuffleArr(order); }
      await startTrack(cur.group, order, pos, 0, 1.0);
    }
    decks.forEach(d => d.addEventListener('ended', () => { if (d === decks[active]) next(false); }));
    d_error();
    function d_error() { decks.forEach(d => d.addEventListener('error', () => { })); }

    function savePos() {
      try { if (cur) localStorage.setItem(K_POS, JSON.stringify({ group: cur.group, order: cur.order, pos: cur.pos, time: decks[active].currentTime || 0, at: Date.now() })); else localStorage.removeItem(K_POS); } catch (e) { }
    }
    function publish() {
      const st = { name: cur ? statusName : '', group: cur ? cur.group : null, paused, playing: !!(cur && !decks[active].paused), duck: Date.now() < duckUntil, at: Date.now() };
      try { localStorage.setItem(K_STATUS, JSON.stringify(st)); } catch (e) { }
      if (opts.onStatus) opts.onStatus(st);
    }

    async function switchGroup(key, resume) {
      const cfg = bgmSettings(lastState.settings);
      if (!key) { fadeOutAll(FADE); return; }
      if (cur && cur.group === key) return;
      let order = makeOrder(cfg, key), pos = 0, offset = 0;
      if (resume) {
        try { const p = JSON.parse(localStorage.getItem(K_POS)); if (p && p.group === key && Array.isArray(p.order) && p.order.length === cfg.groups[key].tracks.length && Date.now() - p.at < 6 * 3600e3) { order = p.order; pos = Math.min(p.pos, order.length - 1); offset = p.time || 0; } } catch (e) { }
      }
      await startTrack(key, order, pos, offset, cur ? FADE : 1.0);
    }

    let firstSync = true;
    async function sync(state) {
      lastState = state;
      { const m = state.game.judge && state.game.judge.music; const sq = m ? m.seq : 0; if (sq !== awardSeqSeen) { awardSeqSeen = sq; awardSeen = false; } if (window.Sounds && Sounds.isPlaying && Sounds.isPlaying()) awardSeen = true; }
      const ui = state.ui || {};
      paused = !!ui.bgmPaused;
      const nseq = ui.bgmNextSeq || 0;
      if (lastNextSeq == null) lastNextSeq = nseq;
      const nextPressed = nseq !== lastNextSeq; lastNextSeq = nseq;
      if (!enabled) return;
      const gi = groupIndexFor(state);
      if (gi < 0) { applyLevel(0.8); publish(); firstSync = false; return; } // 影片階段：保留目前音樂但依狀態暫停
      const cfg = bgmSettings(state.settings);
      const key = resolveGroup(cfg, gi);
      const wasFirst = firstSync; firstSync = false;
      if (!key) { if (cur) fadeOutAll(FADE); }
      else if (!cur || cur.group !== key) await switchGroup(key, wasFirst);
      else {
        // 播放清單內容變了（上傳／刪除）→ 重新開始該組
        const refs = cfg.groups[key].tracks.map(t => t.ref).join('|');
        if (cur.refsSig && cur.refsSig !== refs) { cur = null; await switchGroup(key, false); }
        if (cur) cur.refsSig = refs;
      }
      if (cur && !cur.refsSig) cur.refsSig = cfg.groups[cur.group].tracks.map(t => t.ref).join('|');
      if (nextPressed && cur) await next(true);
      applyLevel();
      publish();
    }

    function duck(ms) { duckUntil = Math.max(duckUntil, Date.now() + ms); applyLevel(0.25); clearTimeout(duckTimer); duckTimer = setTimeout(() => { applyLevel(0.8); publish(); }, ms + 30); publish(); }

    // 解鎖後重試播放
    const retry = () => { if (pendingPlay && cur) { const d = decks[active]; d.play().then(() => { pendingPlay = false; applyLevel(0.5); }).catch(() => { }); } };
    ['pointerdown', 'keydown', 'touchstart'].forEach(ev => window.addEventListener(ev, () => setTimeout(retry, 50), true));
    setInterval(() => { if (enabled) { if (++saveTick % 2 === 0) savePos(); if (window.Sounds && Sounds.isPlaying && Sounds.isPlaying()) awardSeen = true; const want = level() * vol(); const d = decks[active]; if (cur && d._lvl != null && Math.abs(d._lvl - want) > 0.01 && !d._rampOn) { /* handled below */ } if (cur) { const tgtStop = want === 0; if ((want > 0 && d.paused && !pendingPlay) || Math.abs((d._lvl || 0) - want) > 0.01) applyLevel(); } publish(); } }, 700);
    window.addEventListener('beforeunload', savePos);

    const api = {
      setEnabled(v) { enabled = !!v; if (!enabled) { decks.forEach(d => d.pause()); } else if (lastState) { firstSync = true; sync(lastState); } },
      isEnabled: () => enabled,
      sync, duck,
      status: () => ({ name: cur ? statusName : '', group: cur ? cur.group : null, paused, level: level(), volume: decks[active].volume, playing: !!(cur && !decks[active].paused) }),
      _decks: decks,
    };
    (window.__bgmPlayers = window.__bgmPlayers || []).push(api);
    return api;
  }

  function readStatus() { try { return JSON.parse(localStorage.getItem(K_STATUS)); } catch (e) { return null; } }
  window.BGM = { GROUPS, bgmSettings, groupIndexFor, resolveGroup, create, readStatus, K_STATUS };
})();
