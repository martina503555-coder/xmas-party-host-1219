/* 主持畫面（雙視窗模式 / 單螢幕模式） */
(function () {
  'use strict';
  const { esc, avBox, stamp, colorChip, handHtml } = Stage;
  const SINGLE = /[?&]single=1/.test(location.search);
  const ctx = { state: Store.loadState() || Core.demoState(), undo: Store.loadUndo() };
  if (!Store.loadState()) Store.saveAll(ctx);
  const local = { judgeSel: {}, settingsTab: null, drawerOpen: true, showAnswer: false };
  let lock = false, stage = null;
  const app = document.getElementById('app');
  const S = () => ctx.state, G = () => ctx.state.game;
  const screenAlive = () => !SINGLE && Store.screenAlive();

  /* ---------- 動作 ---------- */
  const FREE = new Set(['PHONE_ANS', 'UI_ROOM', 'PRIZE_ADD', 'PRIZE_SUB', 'RPS_PICK', 'PHOTO_GUESS', 'BGM', 'UI_SCOREBOARD', 'UI_ZOOM', 'JUDGE_SPOT', 'AWARD_SET', 'VIDEO']);
  function preparePhotoPlan() {
    const s = S(), st = s.settings;
    if (st.photoMode !== 'manual') return true;
    const v = Core.photoAssignStatus(s);
    if (v.errors.length) {
      alert('照片安排還有衝突，請先到「活動設定 → 照片安排」修正：\n\n' + v.errors.map(i => i.text).join('\n'));
      local.settingsTab = 'photo'; renderSettings();
      return false;
    }
    if (!v.complete) {
      if (!confirm('還有未安排的照片位置。按「確定」會自動補齊其餘位置後進入照片故事。')) return false;
      const r = Core.autoFillPhotoAssign(s);
      if (!r.ok) { alert((r.issues || []).filter(i => i.level === 'error').map(i => i.text).join('\n') || '無法自動補齊，請先修正衝突。'); local.settingsTab = 'photo'; renderSettings(); return false; }
      st.photoAssign = r.assign; if (r.demo) st.demoAssign = r.demo;
      if (st.photoOrderMode === 'manual') st.photoOrder = r.order;
      save();
    }
    return true;
  }
  function act(a) {
    if (a.type === 'GOTO' && a.phase === 'photo' && !(S().game && S().game.photo)) {
      if (!preparePhotoPlan()) return false;
    }
    if (!FREE.has(a.type)) { if (lock) return false; lock = true; setTimeout(() => { lock = false; }, 500); }
    const ok = Core.dispatch(ctx, a);
    if (ok) { Store.saveAll(ctx); render(); if (a.type === 'PHONE_LOCK' && a.val || a.type === 'PHONE_APPLY' || a.type === 'PHOTO_SETTLE' && S().game.photo && S().game.photo.phone && S().game.photo.phone.locked) afterPhoneApply(a); }
    return ok;
  }
  function doUndo() {
    if (!ctx.undo.length) return toast('沒有可以撤銷的動作');
    const last = ctx.undo[ctx.undo.length - 1].label;
    if (!confirm(`撤銷上一筆：「${last}」？\n抽選資格、分數和進度都會一起還原。`)) return;
    const l = Core.undo(ctx); Store.saveAll(ctx); render(); toast('已撤銷：' + l);
  }
  function toast(t) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 2200); }
  function openScreen() { const w = window.open('screen.html', 'xmas1219screen', 'popup=yes,width=1280,height=720'); if (!w) alert('瀏覽器擋住了彈出視窗，請允許此頁開啟新視窗，或直接用瀏覽器開啟 screen.html。'); }
  function save() { Store.saveAll(ctx); }
  const phone = window.PhoneHost ? PhoneHost.create({ getState: () => ctx && ctx.state, act }) : { sync() { }, status: () => ({ room: null, brokers: {}, seen: {}, ok: false }), onChange() { } };
  let phoneT = 0; phone.onChange(() => { if (phoneT) return; phoneT = setTimeout(() => { phoneT = 0; refreshPhonePanel(); }, 300); });
  setInterval(() => refreshPhonePanel(), 5000);

  /* ---------- 版面 ---------- */
  function shell() {
    if (SINGLE) {
      app.innerHTML = `<div class="single"><div id="stageRoot" style="position:absolute;inset:0"></div><div class="drawer" id="drawer"><button class="drawer-tab" data-cmd="drawer" title="收合/展開控制面板（H）">≡</button><div class="topbar" id="topbar"></div><div class="ctrl" id="ctrl"></div></div></div><div id="modal"></div>`;
    } else {
      app.innerHTML = `<div class="host"><div class="topbar" id="topbar"></div><div class="host-main"><div class="ctrl" id="ctrl"></div><div class="side"><div class="preview"><span class="tag">大螢幕預覽</span><div id="stageRoot" style="position:absolute;inset:0"></div></div><div class="sbox" id="sbox"></div></div></div></div><div id="modal"></div>`;
    }
    stage = Stage.create(document.getElementById('stageRoot'), {
      isPlayer: () => SINGLE || !Store.screenAlive(),
      onVideoEnded: seq => act({ type: 'VIDEO', cmd: 'ended', seq }),
      onBgmClick: () => act({ type: 'BGM' }),
      onZoom: z => act(z ? { type: 'UI_ZOOM', kind: z.kind, i: z.i } : { type: 'UI_ZOOM' }),
    });
  }

  function updateBgmBar() {
    const el = document.getElementById('bgmName'); if (!el || !window.BGM) return;
    const stt = BGM.readStatus(); const s = S();
    let t;
    if (s.ui.bgmPaused) t = '⏸ 背景音樂已暫停';
    else if (!stt || Date.now() - stt.at > 6000) t = '🎵 背景音樂';
    else if (!stt.name) t = '🎵 （這個環節沒有背景音樂）';
    else t = '🎵 ' + stt.name + (stt.playing ? '' : '（等待播放）');
    if (el.textContent !== t) el.textContent = t;
    el.title = t;
  }
  setInterval(updateBgmBar, 1000);
  document.addEventListener('input', e => {
    if (e.target && e.target.id === 'bgmVol') { act({ type: 'BGM_VOL', val: (+e.target.value) / 100 }); }
  });

  function topbar() {
    const s = S(), g = s.game; const alive = screenAlive();
    const steps = g.started ? `<div class="phase-steps">${Core.PHASES.map(([k, n], i) => { const ci = Core.PHASES.findIndex(x => x[0] === g.phase); return `<span class="${k === g.phase ? 'cur' : i < ci ? 'past' : ''}">${n}</span>`; }).join('')}</div>` : '';
    const undoLabel = ctx.undo.length ? `↶ 撤銷上一筆（${esc(ctx.undo[ctx.undo.length - 1].label)}）` : '↶ 撤銷上一筆';
    return `<h1>🎄 ${esc(s.settings.title)}${SINGLE ? '・單螢幕' : ''}</h1>
      ${SINGLE ? '' : `<button class="btn" data-cmd="openScreen">🖥️ 開啟大螢幕視窗</button><span class="pill ${alive ? 'ok' : 'bad'}">${alive ? '大螢幕已連線・聲音從大螢幕出' : '大螢幕未開啟・聲音從這裡出'}</span>`}
      <button class="btn ${s.ui.scoreboard ? 'on' : ''}" data-a="UI_SCOREBOARD" ${g.started ? '' : 'disabled'}>📊 計分板${s.ui.scoreboard ? '（顯示中）' : ''}</button>
      <button class="btn" data-cmd="undo" ${ctx.undo.length ? '' : 'disabled'}>${undoLabel}</button>
      <button class="btn" data-cmd="settings">⚙️ 活動設定</button><a class="btn" href="sounds.html" target="_blank" title="上傳評級音效與頒獎音樂">🔊 音效與音樂</a>
      ${g.started ? `<button type="button" class="btn" data-cmd="jumpToggle" aria-haspopup="menu" aria-expanded="false" title="緊急跳到某個階段">跳到階段… ▾</button>` : ''}
      <span class="bgm-ctl" id="bgmCtl">
        <button type="button" class="btn sm" data-a="BGM_TOGGLE" title="背景音樂 播放／暫停">${s.ui.bgmPaused ? '▶' : '⏸'}</button>
        <button type="button" class="btn sm" data-a="BGM_NEXT" title="背景音樂 下一首">⏭</button>
        <span class="bgm-name" id="bgmName">🎵 —</span>
        <label class="bgm-vol" title="背景音樂音量">🔊<input type="range" id="bgmVol" min="0" max="100" step="1" value="${Math.round(BGM.bgmSettings(s.settings).volume * 100)}"></label>
      </span>
      <div style="flex-basis:100%;height:0"></div>${steps}`;
  }

  /* ---------- 各階段控制面板 ---------- */
  const B = (label, a, cls, extra) => `<button class="btn ${cls || ''}" data-a="${a.type}" data-p='${esc(JSON.stringify(a))}' ${extra || ''}>${label}</button>`;
  const go = (phase, label, cls, extra) => B(label, { type: 'GOTO', phase }, cls || 'primary big', extra);
  const hp = (s, id, cls, attrs) => { const p = Core.playerOf(s, id) || {}; return `<span class="hp ${cls || ''}" ${attrs || ''}>${p.avatar ? `<img data-ref="${esc(p.avatar)}">` : ''}${esc(p.name)}</span>`; };

  function ctrlHtml() {
    const s = S(), g = s.game, st = s.settings;
    if (!g.started) {
      const w = Core.setupWarnings(s); const present = s.players.filter(p => p.present);
      return `<h2>準備開場</h2><p class="hint">先到「⚙️ 活動設定」確認名單、出場順序、出席勾選和素材；${SINGLE ? '' : '再按上方「🖥️ 開啟大螢幕視窗」，把新視窗拖到投影幕上並點一下進入全螢幕。'}</p>
        <div class="panel"><b>今天出席 ${present.length} 位</b>（出場順序）：<div class="grid-pl" style="margin-top:8px">${present.map(p => hp(s, p.id)).join('')}</div></div>
        <div class="warnbox">${w.map(x => `<div class="${x.level}">${x.level === 'error' ? '⛔' : x.level === 'warn' ? '⚠️' : 'ℹ️'} ${esc(x.text)}</div>`).join('') || '<div class="info">✅ 設定都齊了</div>'}</div>
        <div class="row" style="margin-top:14px"><button class="btn primary big" data-cmd="start">🎬 開始活動</button><button class="btn" data-cmd="settings">⚙️ 活動設定</button><a class="btn" href="sounds.html" target="_blank" title="上傳評級音效與頒獎音樂">🔊 音效與音樂</a></div>`;
    }
    switch (g.phase) {
      case 'title': return `<h2>開場</h2><p class="hint">大螢幕正顯示活動標題。準備好就播放聖誕開場影片。</p><div class="row">${B('▶ 播放開場影片', { type: 'GOTO', phase: 'video', autoplay: true }, 'primary big')}${go('intro', '跳過影片，直接角色登場', 'btn')}</div>`;
      case 'video': {
        const v = g.video; const label = { idle: '尚未播放', playing: '播放中', paused: '已暫停', ended: '已播完（停在結尾）' }[v.status];
        return `<h2>聖誕開場影片</h2><p class="hint">狀態：<b>${label}</b>　${screenAlive() ? '影片在大螢幕視窗播放（含聲音）。' : '影片在本視窗播放。'}${st.openingVideo ? '' : '<br>⚠️ 還沒匯入開場影片，請到設定匯入 MP4。'}</p>
          <div class="row">${v.status === 'playing' ? B('⏸ 暫停', { type: 'VIDEO', cmd: 'pause' }, 'big') : B('▶ 播放', { type: 'VIDEO', cmd: 'play' }, 'big')}${B('⟲ 重播', { type: 'VIDEO', cmd: 'replay' }, 'big')}${B('⏭ 跳過', { type: 'VIDEO', cmd: 'skip' }, 'big', v.status === 'ended' ? 'disabled' : '')}</div>
          <div class="row" style="margin-top:18px">${go('intro', '🎭 角色登場 →', v.status === 'ended' ? 'primary big' : 'big')}</div>`;
      }
      case 'intro': {
        const i = g.intro.idx, id = g.roster[i], p = Core.playerOf(s, id) || {}, playing = g.bgm && g.bgm.playing;
        return `<h2>角色登場　${i + 1} / ${g.roster.length}</h2>
          <div class="panel" style="display:flex;gap:14px;align-items:center"><div style="width:120px;height:120px;cursor:pointer" data-a="BGM" data-p='{"type":"BGM"}' title="點一下播放/暫停 BGM">${avBox(s, id)}</div>
          <div><div style="font-size:26px;font-weight:900;color:var(--gold)">${esc(p.name)}</div><div class="row">${p.bgm ? B(playing ? '⏸ 暫停專屬 BGM' : '♪ 播放專屬 BGM', { type: 'BGM' }, playing ? 'green big' : 'big') : '<span class="miss">還沒匯入 BGM</span>'}</div><div class="hint">點大頭照（這裡或大螢幕上）也能播放／暫停。換人或離開這個階段會自動停止。</div></div></div>
          <div class="row"><label><input type="checkbox" data-scmd="introAuto" ${s.settings.introAutoBgm !== false ? 'checked' : ''}> 按下一位自動播放出場音樂</label><span class="hint">（開啟時，角色出現的同時自動播放他的出場音樂；點大頭照仍可重播或暫停）</span></div>
          <div class="row">${B('◀ 上一位', { type: 'INTRO_GO', idx: i - 1 }, 'big', i === 0 ? 'disabled' : '')}${i < g.roster.length - 1 ? B('下一位 ▶', { type: 'INTRO_GO', idx: i + 1 }, 'primary big') : go('wall', '👥 介紹完畢：全員合照牆 →')}</div>
          <h3>快速跳到</h3><div class="grid-pl">${g.roster.map((x, k) => hp(s, x, k === i ? 'sel' : '', `data-a="INTRO_GO" data-p='{"type":"INTRO_GO","idx":${k}}'`)).join('')}</div>`;
      }
      case 'wall': return `<h2>全員角色合照牆</h2><p class="hint">大螢幕正顯示全員合照牆。</p><div class="row">${go('rps', '✊✌️✋ 開始消牌戰 →')}</div>`;
      case 'rps': return rpsCtrl(s);
      case 'rpsResult': {
        const sc = Core.computeScores(s);
        const skippedR = g.roster.filter(id => !Core.rpsRoster(g).includes(id));
        return `<h2>消牌戰結算</h2><p class="hint">名次規則：先清空手牌的人排名在前；同一輪一起清空＝同名次。直接結算時，剩下的人剩餘手牌少的在前，張數相同＝同名次。並列採 1、2、2、4，並列的人拿並列中最好名次的分數。${skippedR.length ? `<br>不參加消牌戰：${skippedR.map(id => esc(Core.nameOf(s, id))).join('、')}` : ''}</p><table class="t"><tr><th>名次</th><th>角色</th><th>得分</th></tr>${Core.rpsStandings(s).map(o => `<tr><td class="num">${o.rank}${o.tied ? ' <span class="hint">並列</span>' : ''}</td><td>${esc(Core.nameOf(s, o.id))}</td><td class="num">+${o.pts}</td></tr>`).join('')}</table>
          <div class="row" style="margin-top:14px">${go('photo', '📸 進入照片故事 →')}</div>`;
      }
      case 'photo': return photoCtrl(s);
      case 'gacha': return gachaCtrl(s);
      case 'unbox': return `<h2>🎁 一起拆禮物</h2><p class="hint">大螢幕停在「一起拆禮物」。等大家拆完再進入評級。</p><div class="row">${go('judge', '⚖️ 進入裁判評級 →')}</div>`;
      case 'judge': return judgeCtrl(s);
      case 'awards': return awardsCtrl(s);
      case 'lineup': return lineupCtrl(s);
      case 'end': return `<h2>活動結束 🎉</h2><p class="hint">大螢幕顯示「${esc(st.title)}・活動結束」。</p><div class="row">${go('lineup', '← 回到上場名單', 'btn')}</div>`;
    }
    return '';
  }

  function rpsCtrl(s) {
    const g = s.game, r = g.rps, m = r.match; let h = `<h2>剪刀石頭布消牌戰</h2>`;
    const rp = Core.rpsRoster(g);
    const alive = rp.filter(id => !r.finishOrder.includes(id));
    const skippedR = g.roster.filter(id => !rp.includes(id));
    if (skippedR.length) h += `<p class="hint">不參加消牌戰：${skippedR.map(id => esc(Core.nameOf(s, id))).join('、')}</p>`;
    if (rp.length < 2) h += `<div class="panel">參加消牌戰的人不足 2 位，無法對戰。可直接前往下一階段，或到「活動設定 → 參加設定」調整。</div>`;
    h += `<p class="hint">已清空 ${r.finishOrder.length} / ${rp.length} 人・已對戰 ${r.round} 場。贏家消耗出的牌、輸家收回、平手兩人都消耗。</p>`;
    if (r.ended) h += `<div class="panel"><b>消牌戰結束！</b>${r.forced ? `（主持人直接結算：第 ${r.forced.startRank} 名之後依剩餘手牌排名）` : ''}</div><div class="row">${go('rpsResult', '🏅 查看消牌戰結算 →')}</div>`;
    else if (!m || m.revealed) {
      if (m && m.revealed) h += `<div class="panel">第 ${m.round} 場結果：${resultText(s, m)}</div>`;
      h += `<div class="row">${B(m ? '⚔️ 下一場對戰（抽兩位）' : '⚔️ 開始對戰（抽兩位）', { type: 'RPS_MATCH' }, 'primary big')}</div>`;
    } else {
      const side = k => { const id = m[k]; const hand = r.hands[id]; return `<div class="panel" style="flex:1"><div style="font-size:20px;font-weight:900;margin-bottom:6px">${esc(Core.nameOf(s, id))}</div><div class="row">${['R', 'S', 'P'].map(c => `<button class="btn cardbtn ${m.picks[k] === c ? 'sel' : ''}" data-a="RPS_PICK" data-p='{"type":"RPS_PICK","side":"${k}","card":"${c}"}' ${hand[c] > 0 ? '' : 'disabled title="這張已經用掉"'}>${Core.CARDS[c].icon}<div style="font-size:12px">${Core.CARDS[c].name}</div></button>`).join('')}</div><div class="hint">${m.picks[k] ? '已登記：' + Core.CARDS[m.picks[k]].name : '請選這位出的牌（只能選手上還有的）'}</div></div>`; };
      h += `<h3>第 ${m.round} 場：登記雙方出的牌（大螢幕先不顯示）</h3><div class="row" style="align-items:stretch">${side('a')}${side('b')}</div>
        <div class="row">${B('📣 公布結果', { type: 'RPS_REVEAL' }, 'primary big', m.picks.a && m.picks.b ? '' : 'disabled')}${B('取消這場（抽錯時）', { type: 'RPS_CANCEL' }, 'sm')}</div>`;
    }
    h += `<h3>手牌狀況</h3><table class="t"><tr><th>角色</th><th>剩餘手牌</th><th class="num">上場</th><th class="num">名次</th></tr>${rp.map(id => { const rk = r.finishOrder.indexOf(id); const rank = rk < 0 ? '' : (r.ranks && r.ranks[id] != null ? r.ranks[id] : (() => { let a = 0; for (const b of (r.batches || [])) { if (b.includes(id)) return a + 1; a += b.length; } return rk + 1; })()); return `<tr><td>${esc(Core.nameOf(s, id))}</td><td style="font-size:18px">${['R', 'S', 'P'].map(c => `<span style="opacity:${r.hands[id][c] ? 1 : .15}">${Core.CARDS[c].icon}</span>`).join(' ')} <span class="hint">剩 ${Core.cardsLeft(r.hands[id])} 張</span></td><td class="num">${r.apps[id]}</td><td class="num">${rank}</td></tr>`; }).join('')}</table>`;
    if (!r.ended) h += `<div class="big-red-zone"><b style="color:#ff9a9a">⏱ 時間不夠？</b><div class="hint">直接結算：剩下的 ${alive.length} 人依「剩餘手牌少 → 多」排名，張數一樣同名次、同分，最後一名照樣 +${s.settings.lastPlacePts} 分。可以用「撤銷上一筆」還原。</div><button class="btn red big" data-cmd="forceEnd">⏹ 直接結算消牌戰</button></div>`;
    return h;
  }
  function resultText(s, m) {
    const res = m.result, n = id => esc(Core.nameOf(s, id));
    let t = `${n(m.a)} ${Core.CARDS[m.picks.a].icon} vs ${Core.CARDS[m.picks.b].icon} ${n(m.b)} → ${res.outcome === 'tie' ? '平手，兩人各消耗一張' : (res.outcome === 'a' ? n(m.a) : n(m.b)) + ' 勝'}`;
    if (res.cleared.length === 2) t += `<br>🎉 兩人同輪清空，並列第 ${res.ranks[res.cleared[0]]} 名`;
    else res.cleared.forEach(id => { t += `<br>🎉 ${n(id)} 清空手牌，第 ${res.ranks[id]} 名`; });
    if (res.lastAuto) t += `<br>剩最後一位 ${n(res.lastAuto)} → 最後一名`;
    return t;
  }

  function photoCtrl(s) {
    const g = s.game, p = g.photo; let h = `<h2>照片故事</h2>`;
    if (!p.plan) return h + `<p class="hint">無法產生照片安排（出席不足 3 位，或手動安排有衝突）。請到「活動設定 → 照片安排」修正。</p><div class="row"><button class="btn" data-cmd="openPhotoTab">打開照片安排</button></div>${go('gacha', '跳到扭蛋交換禮物 →')}`;
    const doneN = p.rounds.length, N = p.order.length;
    const modeTxt = s.settings.photoMode === 'manual' ? '手動安排' : '隨機分配';
    const orderTxt = s.settings.photoOrderMode === 'manual' && s.settings.photoMode === 'manual' ? '，上台順序已指定' : '，上台順序隨機';
    h += `<p class="hint">已完成 ${doneN} / ${N} 位（${modeTxt}${orderTxt}）。每人 1 張本人照 + 2 張分別來自兩位不同玩家，整場每張照片只出現一次。翻開的照片點一下可在大螢幕放大。</p>`;
    if (p.cur < 0) h += `<div class="row"><button class="btn" data-cmd="openPhotoTab">📋 查看／修改照片安排</button>${s.settings.photoMode === 'manual' ? B('重新套用安排', { type: 'PHOTO_REPLAN' }, 'sm') : ''}</div>`;
    if (p.cur < 0 || p.settled) {
      if (p.cur >= 0) { const r = p.rounds[p.rounds.length - 1]; h += `<div class="panel">上一輪：${esc(Core.nameOf(s, r.teller))}，答案 ${'ABC'[r.answer]}。${r.demo ? '🎤 示範輪，不計分。' : `猜對 +${r.pts}：${r.awarded.map(id => esc(Core.nameOf(s, id))).join('、') || '（無）'}`}</div>`; }
      h += phoneMini(s);
      h += `<div class="row">${doneN < N ? B('🎲 抽一位說故事', { type: 'PHOTO_NEXT' }, 'primary big') : go('gacha', '🎰 全員輪完：進入扭蛋交換禮物 →')}<button class="btn" data-a="UI_SCOREBOARD">📊 ${s.ui.scoreboard ? '關閉' : '開啟'}計分板</button></div>`;
      return h;
    }
    const teller = p.order[p.cur], plan = p.plan[teller]; const decoys = Core.decoyOwners(s);
    h += `<div class="panel" style="display:flex;gap:12px;align-items:center"><div style="width:70px;height:70px">${avBox(s, teller)}</div><div style="font-size:22px;font-weight:900">${plan.demo ? '🎤 主持人示範輪（不計分）：' : `第 ${p.cur + 1 - (p.demos || []).length} 位：`}${esc(Core.nameOf(s, teller))}</div></div>`;
    h += `<div class="panel secret ${SINGLE ? 'hold-reveal' + (local.showAnswer ? ' show' : '') : ''}"><div class="secret-tag">🔒 只有主持人看得到${SINGLE ? '（單螢幕：按住這裡才顯示答案）' : ''}</div><div class="thumbs3 ans">${plan.cards.map((c, i) => { const pl = Core.playerOf(s, c.owner) || {}; const ref = (pl.photos || [])[c.slot]; return `<div class="thumb ${c.real ? 'real' : ''} ${p.flipped[i] ? 'zoomable' : ''}" ${p.flipped[i] ? `data-zoom="photo" data-i="${i}" title="點一下在大螢幕放大"` : ''}><span class="l">${'ABC'[i]}</span>${ref ? `<img data-ref="${esc(ref)}">` : '缺照片'}<span class="who">${c.real ? '✅ 本人' : '陪襯：' + esc(pl.name)}</span></div>`; }).join('')}</div><div class="ans" style="margin-top:4px">正確答案：<b style="color:#5ef38c;font-size:18px">${'ABC'[plan.answer]}</b></div></div>`;
    h += `<h3>逐張翻開（講完一張再翻下一張）</h3><div class="row">${[0, 1, 2].map(i => B(p.flipped[i] ? `✔ ${'ABC'[i]} 已翻開` : `翻開 ${'ABC'[i]}`, { type: 'PHOTO_FLIP', i }, p.flipped[i] ? '' : (p.flipped.indexOf(false) === i ? 'primary big' : 'big'), p.flipped[i] ? 'disabled' : '')).join(' ')}${[0, 1, 2].filter(i => p.flipped[i]).map(i => B((s.ui.zoom && s.ui.zoom.kind === 'photo' && s.ui.zoom.i === i ? '縮小 ' : '放大 ') + 'ABC'[i], { type: 'UI_ZOOM', kind: 'photo', i }, s.ui.zoom && s.ui.zoom.kind === 'photo' && s.ui.zoom.i === i ? 'on' : '')).join('')}</div>`;
    const all = p.flipped.every(Boolean);
    h += `<div id="phonePanel">${phonePanel(s)}</div>`;
    h += `<div id="guessList">${guessSummary(s)}</div><h3>勾選猜對的人 ${all ? '' : '<span class="hint">（三張都講完才開放）</span>'}</h3><div class="grid-pl">${g.roster.filter(id => id !== teller).map(id => { const el = Core.photoEligible(s, id); const isDecoy = decoys.includes(id); return hp(s, id, (p.guesses[id] ? 'sel ' : '') + (!el || !all ? 'disabled' : ''), el && all ? `data-a="PHOTO_GUESS" data-p='${JSON.stringify({ type: 'PHOTO_GUESS', id, val: !p.guesses[id] })}'` : `title="${isDecoy ? '陪襯照片的主人，本輪不計分' : ''}"`) + (isDecoy && !s.settings.decoyCanScore ? '' : ''); }).join('')}</div>
      ${plan.demo ? '<p class="hint">🎤 這是主持人示範輪：大家可以一起猜，但<b>不計分</b>，所以不用勾選。</p>' : ''}<p class="hint">說故事的人不參與猜分；主持人（示範）也不參與猜分；陪襯照片的主人${s.settings.decoyCanScore ? '本輪可以得分（設定已開啟）' : '本輪不計分（灰色）'}。已勾 ${Object.keys(p.guesses).length} 人。</p>
      <div class="row">${B('🔍 揭曉並結算', { type: 'PHOTO_SETTLE' }, 'primary big', all ? '' : 'disabled')}</div>`;
    return h;
  }

  /* ---------- 照片故事：手機作答 ---------- */
  const BROKER_NAME = u => /shiftr/.test(u) ? 'shiftr' : /emqx/.test(u) ? 'EMQX' : /hivemq/.test(u) ? 'HiveMQ' : u;
  function phoneNetLine() {
    const ps = phone.status();
    const b = Object.entries(ps.brokers).map(([u, v]) => `<span class="pz-net ${v}">${v === 'ok' ? '🟢' : v === 'connecting' ? '🟡' : '🔴'} ${BROKER_NAME(u)}</span>`).join(' ');
    return `<span class="hint">房號 <b class="room-code">${esc(S().ui.room || '—')}</b>　中繼：${b || '未連線'}${ps.ok ? '' : '　⚠️ 手機作答需要網路'}</span>`;
  }
  function phoneMini(s) {
    if (s.settings.phoneAnswer === false || !window.PhoneHost) return '';
    return `<div class="panel phone-panel"><b>📱 手機作答</b>：大螢幕會顯示 QR code，大家掃描後選自己的名字即可。<div class="row" style="margin-top:6px">${phoneNetLine()} <button class="btn sm" data-cmd="phoneRoom">換新房號</button></div></div>`;
  }
  function phonePanel(s) {
    if (s.settings.phoneAnswer === false || !window.PhoneHost) return '';
    const g = s.game, p = g.photo, ph = p.phone || { answers: {}, locked: false };
    const teller = p.order[p.cur], plan = p.plan[teller], ps = phone.status(), now = Date.now();
    const ids = g.roster.filter(id => id !== teller), ans = ph.answers;
    const n = ids.filter(id => ans[id]).length;
    const chips = ids.map(id => {
      const a = ans[id], el = Core.photoEligible(s, id), on = ps.seen[id] && now - ps.seen[id] < 40000;
      const val = a ? (local.revealPhone ? `<b class="${a.c === plan.answer ? 'ok' : 'ng'}">${'ABC'[a.c]}${a.c === plan.answer ? ' ✅' : ' ❌'}</b>` : '✔ 已答') : '未答';
      return `<span class="ph-chip ${a ? 'done' : ''} ${el ? '' : 'nos'}" data-phone-id="${esc(id)}" title="${el ? '' : '本輪不計分'}"><i class="dot ${on ? 'on' : ''}"></i>${esc(Core.nameOf(s, id))}：${val}</span>`;
    }).join('');
    const right = ids.filter(id => ans[id] && ans[id].c === plan.answer).length;
    return `<div class="panel phone-panel"><div class="row" style="justify-content:space-between"><b style="font-size:18px">📱 手機答案：已作答 ${n} / ${ids.length}${ph.locked ? '　🔒 已鎖定' : ''}</b>${phoneNetLine()}</div>
      <div class="ph-chips">${chips}</div>
      ${local.revealPhone ? `<p class="hint">答對 ${right} 人（綠點＝手機在線）。${plan.demo ? '示範輪不計分。' : ''}</p>` : '<p class="hint">答案先藏起來，按「顯示答案」才看得到每個人選哪張（大螢幕只顯示作答人數）。綠點＝手機在線。</p>'}
      <div class="row"><button class="btn ${local.revealPhone ? 'on' : ''}" data-cmd="phoneReveal">👁 ${local.revealPhone ? '隱藏' : '顯示'}每個人的答案</button>
      ${ph.locked ? B('🔓 解鎖（讓大家再改）', { type: 'PHONE_LOCK', val: false }) : B('🔒 鎖定答案並自動勾選', { type: 'PHONE_LOCK', val: true }, 'primary')}
      ${B('↻ 依手機答案重新勾選', { type: 'PHONE_APPLY' }, 'sm')}</div>
      <p class="hint">鎖定後手機不能再改，並自動把「選對的人」勾進下方名單（不計分的人不會勾）；下方名單仍可手動修改，最後按「揭曉並結算」。</p></div>`;
  }
  function refreshPhonePanel() {
    const el = document.getElementById('phonePanel'); const s = S();
    if (el && s.game.phase === 'photo' && s.game.photo && s.game.photo.cur >= 0 && !s.game.photo.settled) el.innerHTML = phonePanel(s);
  }

  function phoneApplyInfo(s) { // 手機答案套用結果
    const g = s.game, p = g.photo; if (!p || p.cur < 0) return null;
    const teller = p.order[p.cur], plan = p.plan[teller], ph = p.phone || { answers: {} };
    const right = [], wrong = [], skipped = [], noAns = [];
    g.roster.filter(id => id !== teller).forEach(id => {
      const a = ph.answers[id]; if (!a) { if (Core.photoEligible(s, id)) noAns.push(id); return; }
      const ok = a.c === plan.answer;
      if (!Core.photoEligible(s, id)) skipped.push({ id, ok }); else (ok ? right : wrong).push(id);
    });
    return { demo: !!plan.demo, right, wrong, skipped, noAns, locked: !!ph.locked, n: Object.keys(ph.answers).length };
  }
  function guessSummary(s) {
    const g = s.game; if (g.phase !== 'photo' || !g.photo || g.photo.cur < 0 || g.photo.settled || s.settings.phoneAnswer === false) return '';
    const info = phoneApplyInfo(s); if (!info || !info.locked) return '';
    const nm = ids => ids.map(id => esc(Core.nameOf(s, id))).join('、') || '（無）';
    let t;
    if (info.demo) t = `🎤 示範輪不計分，所以名單不會勾選。手機答對：${nm(info.skipped.filter(x => x.ok).map(x => x.id))}；答錯：${nm(info.skipped.filter(x => !x.ok).map(x => x.id))}`;
    else t = `✅ 已依手機答案自動勾選 <b>${info.right.length}</b> 人：${nm(info.right)}` + (info.wrong.length ? `<br>❌ 手機答錯（未勾選）：${nm(info.wrong)}` : '') + (info.skipped.length ? `<br><span class="hint">本輪不計分所以不勾：${info.skipped.map(x => esc(Core.nameOf(s, x.id)) + (x.ok ? '（答對）' : '（答錯）')).join('、')}</span>` : '') + (info.noAns.length ? `<br><span class="hint">沒有用手機作答：${nm(info.noAns)}</span>` : '');
    return `<div class="panel phone-applied ${local.phoneFlash ? 'flash' : ''}" id="phoneApplied">${t}<div class="hint">仍可在下方手動修改，最後按「揭曉並結算」。</div></div>`;
  }
  function afterPhoneApply(a) {
    const s = S(); if (s.game.phase !== 'photo' || !s.game.photo || s.game.photo.cur < 0) return;
    const info = phoneApplyInfo(s); if (!info) return;
    local.phoneFlash = true;
    const el = document.getElementById('guessList'); if (el) { el.innerHTML = guessSummary(s); el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
    document.querySelectorAll('#ctrl .grid-pl .hp.sel').forEach(e => e.classList.add('flash'));
    setTimeout(() => { local.phoneFlash = false; }, 2500);
  }

  function gachaCtrl(s) {
    const g = s.game, q = g.gacha, n = (q.roster || g.roster).length, nm = id => esc(Core.nameOf(s, id)); let h = `<h2>扭蛋交換禮物</h2>`;
    const skipG = g.roster.filter(id => !(q.roster || g.roster).includes(id));
    if (skipG.length) h += `<p class="hint">不參加交換禮物：${skipG.map(nm).join('、')}（不會被扭到，也不列入評級與特別獎）</p>`;
    if (n < 2) h += `<div class="panel">參加交換禮物的人不足 2 位，無法交換。</div>`;
    h += `<p class="hint">首抽玩家 A：<b>${nm(q.A)}</b>（A 的禮物保留到最後一輪）。每輪抽中的人把禮物交給抽的人，然後接棒。</p>`;
    if (q.done) h += `<div class="panel">✅ 交換接力完成！最後一輪 ${nm(q.A)} 把禮物交給 ${nm(q.exchanges[q.exchanges.length - 1].receiver)}。</div><div class="row">${go('unbox', '🎁 一起拆禮物 →')}</div>`;
    else if (!q.pending) h += `<div class="panel" style="font-size:20px">第 ${q.round} / ${n} 輪：現在輪到 <b style="color:var(--gold)">${nm(q.cur)}</b> 轉扭蛋${q.round === n ? '（最後一輪，一定會轉到 A）' : ''}</div><div class="row">${B(`🎰 轉動旋鈕（${nm(q.cur)}）`, { type: 'GACHA_SPIN' }, 'primary big')}</div>`;
    else {
      const t = q.pending.target, spinning = !q.pending.skip && Date.now() - q.pending.at < Stage.GACHA_MS;
      h += `<div class="panel" style="font-size:18px">第 ${q.pending.round} 輪：${nm(q.cur)} 轉到了 <b style="color:var(--gold)">${nm(t)}</b>（已固定，重整也不會變）</div>
        <div class="row">${spinning ? B('⏩ 跳過動畫', { type: 'GACHA_SKIP' }, 'big') : ''}${B('😂 揭曉迷因', { type: 'GACHA_MEME' }, q.pending.meme ? 'big' : 'primary big', q.pending.meme ? 'disabled' : '')}${q.pending.meme ? B(s.ui.zoom && s.ui.zoom.kind === 'meme' ? '縮小迷因圖' : '🔍 放大迷因圖', { type: 'UI_ZOOM', kind: 'meme' }, s.ui.zoom && s.ui.zoom.kind === 'meme' ? 'on' : '') : ''}</div>
        <p class="hint">${nm(t)} 介紹自己為什麼根據這張迷因選這份禮物，然後把禮物交給 ${nm(q.cur)}。${q.pending.meme ? '點迷因圖也可以在大螢幕放大。' : ''}</p>
        <div class="row">${B(`✅ 確認交接：${nm(t)} 的禮物 → ${nm(q.cur)}`, { type: 'GACHA_CONFIRM' }, q.pending.meme ? 'primary big' : 'big')}</div>`;
    }
    if (q.exchanges.length) h += `<h3>已確認的交換紀錄</h3><table class="t"><tr><th>輪</th><th>送出禮物</th><th>收到禮物</th></tr>${q.exchanges.map(e => `<tr><td class="num">${e.round}</td><td>${nm(e.giver)}</td><td>${nm(e.receiver)}</td></tr>`).join('')}</table>`;
    return h;
  }

  function judgeCtrl(s) {
    const g = s.game, j = g.judge, st = s.settings; const sc = Core.computeScores(s);
    const giftIds = g.roster.filter(id => Core.inGift(s, id));
    const rated = Object.keys(j.ratings).filter(id => giftIds.includes(id)).length;
    const L = Core.lineup(s);
    const skipJ = g.roster.filter(id => !giftIds.includes(id));
    let h = `<h2>裁判評級</h2><p class="hint">選好等級後按「確認評級」才會登記並顯示在大螢幕。確認的先後決定彈珠檯同等級的上場順序；修正到別的等級會排到新等級的最後面，不會重複加分。已評 ${rated} / ${giftIds.length}。</p>`;
    h += `<table class="t"><tr><th>準備禮物的人</th><th>目前</th><th>選擇等級（只在主持畫面）</th><th></th></tr>${skipJ.length ? `<tr><td colspan="4" class="hint">不參加交換禮物，不評級：${skipJ.map(id => esc(Core.nameOf(s, id))).join('、')}</td></tr>` : ''}${giftIds.map(id => {
      const cur = j.ratings[id]; const sel = local.judgeSel[id] || (cur && cur.tier) || null;
      const pos = cur ? L.findIndex(x => x.id === id) + 1 : null;
      return `<tr><td><b>${esc(Core.nameOf(s, id))}</b></td><td>${cur ? `${stamp(cur.tier, 'sm')} <span class="hint">第${pos}位上場</span>` : '<span class="hint">未評</span>'}</td>
        <td>${Core.TIERS.map(t => `<button class="btn sm ${sel === t.key ? 'on' : ''}" style="${sel === t.key ? `background:${t.color};color:#111;font-weight:900` : ''}" data-cmd="jsel" data-id="${id}" data-tier="${t.key}">${t.name} +${st.ratingPts[t.key]}</button>`).join(' ')}</td>
        <td>${B(cur ? '修正評級' : '確認評級', { type: 'JUDGE_CONFIRM', id, tier: sel }, 'primary', sel && (!cur || cur.tier !== sel) ? '' : 'disabled')} ${cur ? B('大螢幕顯示', { type: 'JUDGE_SPOT', id }, 'sm', j.spot === id ? 'disabled' : '') : ''}</td></tr>`;
    }).join('')}</table>`;
    h += `<div class="row" style="margin-top:14px"><button class="btn primary big" data-cmd="toAwards">🏆 進入五個特別獎 →</button></div>`;
    return h;
  }
  function awardsCtrl(s) {
    const g = s.game, j = g.judge, names = s.settings.awardNames;
    const mus = j.music, sus = j.suspense;
    const playing = !!(mus && mus.on);
    let h = `<h2>五個特別獎</h2><p class="hint">選好得主後，可以先按「▶ 播放音樂」：大螢幕會出現懸念畫面（獎名＋「得獎的是……」），音樂開始播放，<b>還不會顯示得主</b>。等音樂到高潮時按「🎉 揭曉」，得主大頭照和迷因圖才出現，音樂繼續播、不會重頭開始。<br>也可以不播音樂直接按「揭曉」，音樂會在揭曉時開始（和以前一樣）。換下一個獎、離開這個階段或按「⏹ 停止音樂」時，音樂會淡出停止。有任一獎的人從 <b>銀色彈珠</b> 開始；不另外加總分。</p>`;
    const status = sus != null && sus >= 0 ? `大螢幕：懸念畫面「${esc(names[sus])}」` : (j.focus >= 0 ? `大螢幕：已揭曉「${esc(names[j.focus])}」` : '大螢幕：特別獎開場');
    h += `<div class="panel">${status}　｜　音樂：<b>${playing ? '▶ 播放中（' + esc(names[mus.i] || '') + '）' : '⏹ 沒有播放'}</b> <button class="btn sm" data-a="AWARD_STOP" ${playing ? '' : 'disabled'}>⏹ 停止音樂</button></div>`;
    h += `<table class="t"><tr><th>獎項</th><th>得主（只在主持畫面）</th><th>步驟</th></tr>${names.map((n, i) => { const a = j.awards[i] || { winner: null }; const inSus = sus === i && !a.revealed;
      const musicBtn = B(inSus && playing ? '▶ 音樂播放中' : '▶ 播放音樂', { type: 'AWARD_MUSIC', i }, inSus ? 'on' : '', a.winner && !a.revealed && !(inSus && playing) ? '' : 'disabled');
      const revBtn = B(a.revealed ? (j.focus === i ? '✔ 大螢幕顯示中' : '再顯示一次') : '🎉 揭曉', { type: 'AWARD_REVEAL', i }, a.revealed ? '' : 'primary', a.winner && !(a.revealed && j.focus === i) ? '' : 'disabled');
      return `<tr><td><b>${esc(n)}</b></td><td><select data-cmd="awardSet" data-i="${i}"><option value="">（從缺／未選）</option>${g.roster.filter(id => Core.inGift(s, id) || a.winner === id).map(id => `<option value="${id}" ${a.winner === id ? 'selected' : ''}>${esc(Core.nameOf(s, id))}</option>`).join('')}</select></td><td>${musicBtn} ${revBtn}</td></tr>`; }).join('')}</table>`;
    h += `<div class="row" style="margin-top:14px">${go('lineup', '🎯 總分與彈珠檯上場名單 →')}</div>`;
    return h;
  }
  function prizeCell(s, id) {
    const o = Core.prizeOf(s, id);
    return `<div class="pz-cell"><div class="row" style="gap:4px;flex-wrap:wrap">${Core.PRIZE_COLORS.map(c => `<span style="display:inline-flex;align-items:center;gap:2px"><button class="btn sm pz-btn" data-a="PRIZE_ADD" data-p='${esc(JSON.stringify({ type: 'PRIZE_ADD', id, color: c.key }))}' title="${c.name} +1"><i class="pz pz-${c.key}"></i>${c.name} <b>${o[c.key]}</b></button><button class="btn sm pz-minus" data-a="PRIZE_SUB" data-p='${esc(JSON.stringify({ type: 'PRIZE_SUB', id, color: c.key }))}' title="${c.name} −1" ${o[c.key] ? '' : 'disabled'}>−</button></span>`).join('')}</div><div class="hint">共 ${Core.prizeTotal(s, id)} 顆</div></div>`;
  }
  function prizeSummaryHost(s) {
    const o = Core.prizeSummary(s); const t = Core.PRIZE_COLORS.reduce((n, c) => n + o[c.key], 0);
    return `<div class="panel pz-list">🎁 全部獎品彈珠合計：${Core.PRIZE_COLORS.map(c => `<span class="pz-item"><i class="pz pz-${c.key}"></i>${c.name} ×${o[c.key]}</span>`).join('')}<span class="pz-item">共 ${t} 顆</span></div>`;
  }
  function lineupCtrl(s) {
    const g = s.game, L = Core.lineup(s), idx = g.lineup.idx, st = s.settings; let h = `<h2>彈珠檯上場名單</h2>`;
    h += `<p class="hint">依禮物評級（夯→頂級→人上人→NPC→拉完了），同等級依裁判確認先後。按「下一位」大螢幕會放大顯示目前玩家。</p><p class="hint">🎁 玩家玩完彈珠檯後，在該玩家那一列點顏色按鈕記錄得到的獎品彈珠（每點一次 +1）；記錯了按該顏色旁邊的「−」。大螢幕會即時顯示每個人拿到的獎品彈珠，也可以用「↶ 撤銷」還原。</p>`;
    h += `<div class="row">${B('📋 顯示全部名單', { type: 'LINEUP_GO', idx: -1 }, idx < 0 ? 'on' : '', idx < 0 ? 'disabled' : '')}${B('◀ 上一位', { type: 'LINEUP_GO', idx: idx - 1 }, 'big', idx < 0 ? 'disabled' : '')}${idx < L.length - 1 ? B(idx < 0 ? '▶ 第一位上場' : '下一位 ▶', { type: 'LINEUP_GO', idx: idx + 1 }, 'primary big') : go('end', '🎉 全部玩完：活動結束 →')}</div>`;
    if (idx >= 0) { const o = L[idx]; h += `<div class="panel" style="font-size:18px">目前：<b style="color:var(--gold);font-size:24px">${esc(o.name)}</b>　彈珠 <b>${o.marbles}</b> 顆　起始 ${colorChip(o.start)}　總分 ${o.total}${o.total > st.marbleCap ? `（超過 ${st.marbleCap}，以 ${st.marbleCap} 換算）` : ''}<div class="hint">在彈珠檯設定：玩家名稱「${esc(o.name)}」、起始等級「${o.start === 'silver' ? '銀色' : '白色'}」、抽數 ${o.marbles}。</div></div>`; }
    h += `<div class="row">${st.pinballUrl ? `<button class="btn green big" data-cmd="pinball">🎯 開啟彈珠檯</button>` : '<span class="hint">（在設定填入彈珠檯網址就會出現「開啟彈珠檯」按鈕）</span>'}</div>`;
    h += `<table class="t"><tr><th>順序</th><th>角色</th><th>禮物評級</th><th class="num">消牌</th><th class="num">照片</th><th class="num">評級</th><th class="num">總分</th><th class="num">彈珠</th><th>起始</th><th>🎁 獎品彈珠（點顏色 +1）</th></tr>${L.map((o, i) => `<tr style="${i === idx ? 'background:rgba(255,209,102,.18)' : ''}"><td class="num">${o.order}</td><td>${esc(o.name)}</td><td>${o.tier ? stamp(o.tier, 'sm') : '未評'}</td><td class="num">${o.rps}</td><td class="num">${o.photo}</td><td class="num">${o.rating}</td><td class="num"><b>${o.total}</b></td><td class="num">${o.marbles}</td><td>${colorChip(o.start)}</td><td>${prizeCell(s, o.id)}</td></tr>`).join('')}</table>` + prizeSummaryHost(s);
    return h;
  }

  function sideScore() {
    const s = S(); if (!s.game.started) return `<h4>計分板</h4><div class="hint">活動開始後顯示</div>`;
    const sc = Object.values(Core.computeScores(s)).sort((a, b) => b.total - a.total);
    return `<h4>計分板（主持人隨時可看）</h4><table class="t"><tr><th>角色</th><th class="num">消牌戰</th><th class="num">照片</th><th class="num">評級</th><th class="num">總分</th></tr>${sc.map(o => `<tr><td>${esc(o.name)}</td><td class="num">${o.rps}</td><td class="num">${o.photo}</td><td class="num">${o.rating}</td><td class="num"><b>${o.total}</b></td></tr>`).join('')}</table>`;
  }

  /* ---------- 跳到階段選單（放在 body，不會因為畫面重繪而消失） ---------- */
  let jumpMenu = null;
  function closeJump() { if (jumpMenu) { jumpMenu.remove(); jumpMenu = null; } const b = document.querySelector('[data-cmd="jumpToggle"]'); if (b) b.setAttribute('aria-expanded', 'false'); }
  function openJump(btn) {
    closeJump();
    const m = document.createElement('div'); m.className = 'jump-menu'; m.setAttribute('role', 'menu');
    const cur = G().phase;
    m.innerHTML = `<div class="jump-title">跳到階段</div>` + Core.PHASES.map(([k, n]) => `<button type="button" role="menuitem" data-jump="${k}" class="${k === cur ? 'cur' : ''}" ${k === cur ? 'disabled' : ''}>${esc(n)}${k === cur ? '（目前）' : ''}</button>`).join('');
    document.body.appendChild(m);
    const r = btn.getBoundingClientRect();
    const w = m.offsetWidth, h = m.offsetHeight;
    m.style.left = Math.max(6, Math.min(r.left, window.innerWidth - w - 6)) + 'px';
    m.style.top = (r.bottom + 4 + h > window.innerHeight ? Math.max(6, r.top - h - 4) : r.bottom + 4) + 'px';
    jumpMenu = m; btn.setAttribute('aria-expanded', 'true');
  }
  document.addEventListener('click', e => {
    const item = e.target.closest('[data-jump]');
    if (item) {
      const ph = item.dataset.jump; closeJump();
      if (ph !== G().phase && confirm(`緊急跳到「${Core.PHASE_NAME[ph]}」？（可撤銷）`)) act({ type: 'GOTO', phase: ph });
      return;
    }
    const tg = e.target.closest('[data-cmd="jumpToggle"]');
    if (tg) { if (jumpMenu) closeJump(); else openJump(tg); return; }
    if (jumpMenu && !e.target.closest('.jump-menu')) closeJump();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && jumpMenu) { e.preventDefault(); e.stopImmediatePropagation(); closeJump(); } }, true);

  /* ---------- 繪製 ---------- */
  let scrollKeep = 0;
  function render() {
    const tb = document.getElementById('topbar'), ctrl = document.getElementById('ctrl');
    scrollKeep = ctrl.scrollTop;
    tb.innerHTML = topbar(); updateBgmBar(); ctrl.innerHTML = ctrlHtml(); ctrl.scrollTop = scrollKeep;
    Store.hydrate(ctrl);
    const sb = document.getElementById('sbox'); if (sb) sb.innerHTML = sideScore();
    if (SINGLE) { document.getElementById('drawer').classList.toggle('closed', !local.drawerOpen); document.getElementById('stageRoot').style.right = local.drawerOpen ? '430px' : '0'; }
    stage.render(S());
    if (local.settingsTab) renderSettings();
    phone.sync(S());
  }

  /* ---------- 事件 ---------- */
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-a],[data-cmd]'); if (!el || el.disabled || el.classList.contains('disabled')) return;
    if (el.tagName === 'SELECT') return;
    if (el.dataset.a) { let a; try { a = el.dataset.p ? JSON.parse(el.dataset.p) : { type: el.dataset.a }; } catch (x) { a = { type: el.dataset.a }; } act(a); return; }
    const c = el.dataset.cmd, s = S();
    if (c === 'openScreen') openScreen();
    else if (c === 'undo') doUndo();
    else if (c === 'settings') { local.settingsTab = local.settingsTab || 'players'; renderSettings(); }
    else if (c === 'drawer') { local.drawerOpen = !local.drawerOpen; render(); }
    else if (c === 'start') {
      const w = Core.setupWarnings(s); if (w.some(x => x.level === 'error') && !confirm('設定還有問題：\n' + w.filter(x => x.level !== 'info').map(x => x.text).join('\n') + '\n\n仍要開始嗎？')) return;
      if (s.game.started && !confirm('目前已有進行中的活動，確定要重新開始？')) return;
      act({ type: 'START_EVENT' });
    }
    else if (c === 'forceEnd') {
      const r = s.game.rps; const alive = Core.rpsRoster(s.game).filter(id => !r.finishOrder.includes(id));
      if (confirm(`確定要「直接結算」消牌戰嗎？\n\n剩下 ${alive.length} 人：${alive.map(id => Core.nameOf(s, id) + '（' + Core.cardsLeft(r.hands[id]) + ' 張）').join('、')}\n會依剩餘手牌少→多排名，同張數同名次、同分，最後一名 +${s.settings.lastPlacePts}。\n（之後可以用「撤銷上一筆」還原）`)) act({ type: 'RPS_FORCE_END' });
    }
    else if (c === 'jsel') { local.judgeSel[el.dataset.id] = el.dataset.tier; render(); }
    else if (c === 'toAwards') { const n = Object.keys(s.game.judge.ratings).length; const need = s.game.roster.filter(id => Core.inGift(s, id)).length; if (n < need && !confirm(`還有 ${need - n} 位沒評級，確定進入特別獎？`)) return; act({ type: 'GOTO', phase: 'awards' }); }
    else if (c === 'pinball') { window.open(pinballUrl(), 'xmas1219pinball'); }
    else if (c === 'phoneReveal') { local.revealPhone = !local.revealPhone; render(); }
    else if (c === 'phoneRoom') { if (confirm('換新房號後，大家要重新掃描 QR code，確定嗎？')) act({ type: 'UI_ROOM', room: PhoneNet.newRoom() }); }
    else if (c === 'openPhotoTab') { local.settingsTab = 'photo'; renderSettings(); }
  });
  document.addEventListener('click', e => {
    const z = e.target.closest('[data-zoom]');
    if (!z || z.closest('.stage')) return; // stage handles its own
    act({ type: 'UI_ZOOM', kind: z.getAttribute('data-zoom'), i: +(z.getAttribute('data-i') || 0) });
  });
  document.addEventListener('change', e => {
    const el = e.target;
      if (el.dataset.cmd === 'awardSet') act({ type: 'AWARD_SET', i: +el.dataset.i, id: el.value || null });
  });
  document.addEventListener('pointerdown', e => { if (e.target.closest('.hold-reveal')) { local.showAnswer = true; e.target.closest('.hold-reveal').classList.add('show'); } });
  document.addEventListener('pointerup', () => { if (local.showAnswer) { local.showAnswer = false; document.querySelectorAll('.hold-reveal.show').forEach(x => x.classList.remove('show')); } });
  document.addEventListener('keydown', e => {
    if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (e.key === 'Escape' && S().ui && S().ui.zoom) { e.preventDefault(); act({ type: 'UI_ZOOM' }); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); doUndo(); }
    else if (e.key === 'b' || e.key === 'B') act({ type: 'UI_SCOREBOARD' });
    else if (SINGLE && (e.key === 'h' || e.key === 'H')) { local.drawerOpen = !local.drawerOpen; render(); }
    else if (SINGLE && (e.key === 'f' || e.key === 'F')) { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => { }); }
  });
  function pinballUrl() { return S().settings.pinballUrl; }

  Store.on(m => {
    if (m.t === 'videoEnded') act({ type: 'VIDEO', cmd: 'ended', seq: m.seq });
    else if (m.t === 'bgmClick') act({ type: 'BGM' });
    else if (m.t === 'zoom') act(m.zoom ? { type: 'UI_ZOOM', kind: m.zoom.kind, i: m.zoom.i } : { type: 'UI_ZOOM' });
    else if (m.t === 'state') { const s2 = Store.loadState(); if (s2 && JSON.stringify(s2) !== JSON.stringify(ctx.state)) { ctx.state = s2; ctx.undo = Store.loadUndo(); render(); } }
  });
  let lastAlive = null;
  setInterval(() => { const a = screenAlive(); if (a !== lastAlive) { lastAlive = a; render(); } else if (G().phase === 'gacha') render(); }, 1000);

  /* ================= 活動設定 ================= */
  const MEDIA = { avatar: { label: '大頭照', accept: 'image/jpeg,image/png,image/webp' }, meme: { label: '迷因圖', accept: 'image/jpeg,image/png,image/webp' }, bgm: { label: 'BGM', accept: 'audio/mpeg,.mp3' }, photo: { label: '生活照', accept: 'image/jpeg,image/png,image/webp' }, video: { label: '開場影片', accept: 'video/mp4,.mp4' } };
  function pickFiles(accept, multiple) {
    return new Promise(res => { const inp = document.getElementById('filePick'); inp.value = ''; inp.accept = accept; inp.multiple = !!multiple; inp.onchange = () => res(Array.from(inp.files || [])); inp.click(); });
  }
  const mthumb = (ref, cmd, attrs, label) => `<span class="mthumb sm ${ref ? '' : 'missing'}" data-scmd="${cmd}" ${attrs} title="點一下匯入/替換">${ref ? `<img data-ref="${esc(ref)}">` : esc(label)}</span>`;
  let audioPrev = null;
  function renderSettings() {
    const s = S(), tab = local.settingsTab; const m = document.getElementById('modal');
    if (!tab) { m.innerHTML = ''; return; }
    const keepScroll = m.querySelector('.mb') ? m.querySelector('.mb').scrollTop : 0;
    const tabs = [['players', '角色名單與素材'], ['part', '🙋 參加設定'], ['global', '全場素材・獎項・彈珠檯'], ['rules', '計分規則'], ['photo', '照片安排'], ['sounds', '🔊 音效與音樂'], ['manage', '活動管理']];
    let body = '';
    if (tab === 'players') body = playersTab(s); else if (tab === 'part') body = partTab(s); else if (tab === 'sounds') body = soundsTab(s); else if (tab === 'global') body = globalTab(s); else if (tab === 'rules') body = rulesTab(s); else if (tab === 'photo') body = photoTab(s); else body = manageTab(s);
    m.innerHTML = `<div class="modal-bg"><div class="modal"><div class="mh"><h2>⚙️ 活動設定</h2><div class="tabs row" style="margin:0">${tabs.map(([k, n]) => `<button class="btn ${k === tab ? 'on' : ''}" data-scmd="tab" data-tab="${k}">${n}</button>`).join('')}</div><span style="flex:1"></span><button class="btn primary" data-scmd="close">完成</button></div><div class="mb">${body}</div></div></div>`;
    Store.hydrate(m); m.querySelector('.mb').scrollTop = keepScroll;
  }
  function playersTab(s) {
    const roster = s.game.started ? s.game.roster : [];
    return `<p class="hint">點縮圖就能匯入或替換（圖片 JPG/PNG/WebP、音樂 MP3）。紅框代表還缺。素材存在這台電腦的瀏覽器裡（IndexedDB），重整或關掉也不會不見。${s.game.started ? '<br>⚠️ 活動已開始：出席名單在按「開始活動」時已鎖定，這裡改出席勾選要到「開始新活動」才會生效；改名字、換素材會立即生效。' : ''}</p>
      <table class="ptable"><tr><th>順序</th><th>出席</th><th>角色名稱</th><th>大頭照</th><th>專屬 BGM</th><th>迷因圖</th><th>三張生活照（不要拍到自己）</th><th>還缺</th><th></th></tr>
      ${s.players.map((p, i) => { const miss = Core.missingOf(p); return `<tr>
        <td><button class="btn sm" data-scmd="up" data-i="${i}" ${i ? '' : 'disabled'}>↑</button><button class="btn sm" data-scmd="down" data-i="${i}" ${i < s.players.length - 1 ? '' : 'disabled'}>↓</button> ${i + 1}</td>
        <td><input type="checkbox" data-scmd="present" data-i="${i}" ${p.present ? 'checked' : ''}></td>
        <td><input type="text" data-scmd="name" data-i="${i}" value="${esc(p.name)}" style="width:150px"></td>
        <td>${mthumb(p.avatar, 'media', `data-i="${i}" data-kind="avatar"`, '缺大頭照')}</td>
        <td>${p.bgm ? `<button class="btn sm" data-scmd="listen" data-i="${i}">▶ 試聽</button>` : '<span class="miss">缺</span>'} <button class="btn sm" data-scmd="media" data-i="${i}" data-kind="bgm">${p.bgm ? '替換' : '匯入'} MP3</button></td>
        <td>${mthumb(p.meme, 'media', `data-i="${i}" data-kind="meme"`, '缺迷因圖')}</td>
        <td>${[0, 1, 2].map(k => mthumb((p.photos || [])[k], 'media', `data-i="${i}" data-kind="photo" data-k="${k}"`, '缺照片' + (k + 1))).join(' ')} <button class="btn sm" data-scmd="photos3" data-i="${i}" title="一次選 3 張">一次選3張</button></td>
        <td>${miss.length ? `<span class="miss">${miss.join('、')}</span>` : '<span class="okc">✔ 齊全</span>'}</td>
        <td><button class="btn sm" data-scmd="del" data-i="${i}" ${roster.includes(p.id) ? 'disabled title="活動進行中的玩家不能刪除"' : ''}>刪除</button></td></tr>`; }).join('')}
      </table><div class="row"><button class="btn green" data-scmd="add">＋ 新增角色</button><span class="hint">出席 ${s.players.filter(p => p.present).length} / ${s.players.length} 位</span></div>`;
  }
  function partTab(s) {
    const base = Core.baseRoster(s), pt = Core.partOf(s), g = s.game;
    const started = g.started;
    const lockRps = !!(g.rps), lockGift = !!(g.gacha);
    const lockPhoto = !!(g.photo && (g.photo.cur >= 0 || (g.photo.rounds || []).length));
    const row = (id) => {
      const rpsOut = pt.rpsOut.includes(id), giftOut = pt.giftOut.includes(id), host = pt.photoHost.includes(id);
      return `<tr><td><b>${esc(Core.nameOf(s, id))}</b></td>
        <td style="text-align:center"><label><input type="checkbox" data-scmd="part" data-seg="rpsOut" data-id="${id}" ${rpsOut ? 'checked' : ''} ${lockRps ? 'disabled' : ''}> 不參加</label></td>
        <td style="text-align:center"><label><input type="checkbox" data-scmd="part" data-seg="giftOut" data-id="${id}" ${giftOut ? 'checked' : ''} ${lockGift ? 'disabled' : ''}> 不參加</label></td>
        <td style="text-align:center"><label><input type="checkbox" data-scmd="part" data-seg="photoHost" data-id="${id}" ${host ? 'checked' : ''} ${lockPhoto ? 'disabled' : ''}> 主持人</label></td></tr>`;
    };
    const nm = ids => ids.map(id => esc(Core.nameOf(s, id))).join('、') || '（無）';
    const rpsIn = Core.segRoster(s, 'rps'), giftIn = Core.segRoster(s, 'gift'), phIn = Core.segRoster(s, 'photo'), hosts = Core.segRoster(s, 'demo');
    return `<p class="hint">每個環節可以個別設定誰<b>不參加</b>。沒勾的人照常參加。${started ? '' : '（活動開始前就可以先設定）'}</p>
      <table class="ptable"><tr><th>角色</th><th>✊✌️✋ 消牌戰</th><th>🎁 交換禮物<br><span class="hint">扭蛋接力・拆禮物・裁判評級・特別獎</span></th><th>📸 照片故事</th></tr>${base.map(row).join('')}</table>
      <div class="panel" style="margin-top:10px"><b>目前設定</b>
        <div>消牌戰參加 ${rpsIn.length} 位${pt.rpsOut.length ? `（不參加：${nm(base.filter(id => pt.rpsOut.includes(id)))}）` : ''}</div>
        <div>交換禮物參加 ${giftIn.length} 位${pt.giftOut.length ? `（不參加：${nm(base.filter(id => pt.giftOut.includes(id)))}，例如只負責評分的裁判）` : ''}</div>
        <div>照片故事參加 ${phIn.length} 位${hosts.length ? `（主持人示範：${nm(hosts)}）` : ''}</div></div>
      <div class="panel"><b>說明</b>
        <ul style="margin:6px 0 0 18px;line-height:1.7">
          <li><b>消牌戰「不參加」</b>：不會被抽到對戰，也不列入名次和得分（例如主持人自己不下場玩）。</li>
          <li><b>交換禮物「不參加」</b>：不會被扭蛋抽到、不用拆自己準備的禮物、不會被裁判評級，也不能拿特別獎（例如只負責評分的裁判）。最後的彈珠檯上場名單仍會列出他，只用他有參加的環節（消牌戰、照片故事）的分數換算彈珠，排在最後。</li>
          <li><b>照片故事「主持人」</b>：主持人在最前面先做一輪<b>示範</b>（用主持人自己的照片）。示範輪不計分；主持人也不參與猜答案得分。主持人的照片不會出現在其他人的正式輪裡。隨機和手動安排都適用；示範輪的三張牌都是主持人自己的照片（不用別人的照片當陪襯）。</li>
          <li>某個環節一旦開始，該環節的參加設定就會鎖定（灰色），避免進行中改變名單。消牌戰／交換禮物在進入該環節時鎖定；照片故事在抽出第一位後鎖定。</li>
        </ul></div>`;
  }
  function soundsTab(s) {
    return `<p class="hint">音效設定請到獨立的後台頁面：<a class="btn" href="sounds.html" target="_blank">🔊 開啟「音效與音樂」後台</a></p>`;
  }
  function globalTab(s) {
    const st = s.settings;
    return `<div class="panel"><h3 style="margin-top:0">活動名稱</h3><input type="text" data-scmd="title" value="${esc(st.title)}" style="width:360px"></div>
      <div class="panel"><h3 style="margin-top:0">聖誕開場影片（MP4）</h3><div class="row">${st.openingVideo ? `<video data-ref="${esc(st.openingVideo)}" controls style="width:320px;border-radius:8px;background:#000"></video>` : '<span class="miss">還沒匯入</span>'}<button class="btn" data-scmd="video">${st.openingVideo ? '替換影片' : '匯入影片'}</button></div></div>
      <div class="panel"><h3 style="margin-top:0">角色登場</h3><label><input type="checkbox" data-scmd="introAuto" ${st.introAutoBgm !== false ? 'checked' : ''}> 按下一位自動播放出場音樂</label></div>
      <div class="panel"><h3 style="margin-top:0">照片故事・手機作答</h3><label><input type="checkbox" data-scmd="phoneAnswer" ${st.phoneAnswer !== false ? 'checked' : ''}> 開放手機掃 QR code 作答（需要網路）</label>
      <div class="row" style="margin-top:6px"><span class="hint">手機網址（留空＝自動）：</span><input data-scmd="phoneBase" value="${esc(st.phoneBase || '')}" placeholder="https://martina503555-coder.github.io/xmas-party-host-1219/play.html" style="flex:1;min-width:260px"></div></div>
      <div class="panel"><h3 style="margin-top:0">五個特別獎名稱</h3>${st.awardNames.map((n, i) => `<div class="row">第 ${i + 1} 獎 <input type="text" data-scmd="award" data-i="${i}" value="${esc(n)}" style="width:260px"></div>`).join('')}<button class="btn sm" data-scmd="awardReset">恢復預設（第五獎＝最佳？？獎）</button></div>
      <div class="panel"><h3 style="margin-top:0">彈珠檯網址（選填）</h3><input type="url" data-scmd="pinball" value="${esc(st.pinballUrl || '')}" style="width:460px" placeholder="https://..."><p class="hint">上場名單會出現「開啟彈珠檯」按鈕。目前的彈珠檯不接受網址參數，玩家名稱、起始等級和抽數請在彈珠檯的設定視窗輸入（上場名單會顯示要填的值）。</p></div>`;
  }
  function rulesTab(s) {
    const st = s.settings; const n = s.players.filter(p => p.present).length;
    return `<div class="panel"><h3 style="margin-top:0">消牌戰名次分（出席 ${n} 位）</h3><table class="t" style="width:auto">${st.rpsRanges.map((r, i) => `<tr><td>第 <input type="number" data-scmd="rr" data-i="${i}" data-f="from" value="${r.from}"> ～ <input type="number" data-scmd="rr" data-i="${i}" data-f="to" value="${r.to}"> 名</td><td>各加 <input type="number" data-scmd="rr" data-i="${i}" data-f="pts" value="${r.pts}"> 分</td><td><button class="btn sm" data-scmd="rrDel" data-i="${i}">刪除</button></td></tr>`).join('')}</table>
      <div class="row"><button class="btn sm" data-scmd="rrAdd">＋ 新增級距</button>　最後一名改為 <input type="number" data-scmd="lastPts" value="${st.lastPlacePts}"> 分（覆蓋原本名次分）</div></div>
      <div class="panel"><h3 style="margin-top:0">照片故事</h3>
        <div class="row">分配方式：<label class="pill ${st.photoMode !== 'manual' ? 'ok' : ''}"><input type="radio" name="pmode" data-scmd="photoMode" value="random" ${st.photoMode !== 'manual' ? 'checked' : ''}> 隨機</label>
        <label class="pill ${st.photoMode === 'manual' ? 'ok' : ''}"><input type="radio" name="pmode" data-scmd="photoMode" value="manual" ${st.photoMode === 'manual' ? 'checked' : ''}> 手動安排</label>
        <button class="btn sm" data-scmd="tab" data-tab="photo">打開照片安排</button></div>
        猜對加 <input type="number" data-scmd="photoPts" value="${st.photoPts}"> 分　<label><input type="checkbox" data-scmd="decoy" ${st.decoyCanScore ? 'checked' : ''}> 陪襯照片的主人該輪也能猜分（預設不計分）</label></div>
      <div class="panel"><h3 style="margin-top:0">禮物評級分數</h3>${Core.TIERS.map(t => `${t.name} <input type="number" data-scmd="tierPts" data-k="${t.key}" value="${st.ratingPts[t.key]}">　`).join('')}</div>
      <div class="panel"><h3 style="margin-top:0">彈珠數換算</h3><table class="t" style="width:auto">${st.marbleTable.map((r, i) => `<tr><td><input type="number" data-scmd="mt" data-i="${i}" data-f="0" value="${r[0]}"> ～ <input type="number" data-scmd="mt" data-i="${i}" data-f="1" value="${r[1]}"> 分</td><td>→ <input type="number" data-scmd="mt" data-i="${i}" data-f="2" value="${r[2]}"> 顆</td></tr>`).join('')}</table>
      <div class="row">換算上限 <input type="number" data-scmd="cap" value="${st.marbleCap}"> 分（超過時保留並顯示原始總分，彈珠以上限換算）</div></div>`;
  }

  function photoTab(s) {
    const st = s.settings, roster = Core.presentIds(s), status = Core.photoAssignStatus(s);
    const locked = !!(s.game.photo && (s.game.photo.cur >= 0 || (s.game.photo.rounds && s.game.photo.rounds.length)));
    const usedBy = {};
    Object.entries(status.used || {}).forEach(([k, recs]) => { usedBy[k] = recs; });
    const order = (() => {
      const pref = (st.photoOrder || []).filter(id => roster.includes(id));
      return pref.concat(roster.filter(id => !pref.includes(id)));
    })();
    const whoUses = (owner, slot, except) => {
      const recs = usedBy[Core.pk(owner, slot)] || [];
      return recs.filter(r => r.teller !== except);
    };
    const thumb = (owner, slot, cls, attrs) => {
      const p = Core.playerOf(s, owner) || {}, ref = (p.photos || [])[slot];
      return `<span class="mthumb sm ${ref ? '' : 'missing'} ${cls || ''}" ${attrs}>${ref ? `<img data-ref="${esc(ref)}">` : (slot + 1)}</span>`;
    };
    let h = `<p class="hint">兩種模式可以隨時切換。「隨機」維持原本的自動分配。「手動安排」可以在開場前指定每位說故事的人要用哪一張本人照、哪兩張別人的照片；真照片在 A／B／C 的位置仍會隨機。每張生活照整場只能出現一次，兩張陪襯必須來自兩位不同的其他玩家。</p>`;
    h += `<div class="row">分配方式：
      <label class="pill ${st.photoMode !== 'manual' ? 'ok' : ''}"><input type="radio" name="pmode2" data-scmd="photoMode" value="random" ${st.photoMode !== 'manual' ? 'checked' : ''}> 隨機</label>
      <label class="pill ${st.photoMode === 'manual' ? 'ok' : ''}"><input type="radio" name="pmode2" data-scmd="photoMode" value="manual" ${st.photoMode === 'manual' ? 'checked' : ''}> 手動安排</label>
    </div>`;
    if (st.photoMode !== 'manual') {
      h += `<p class="hint">目前是隨機分配，進入照片故事時系統會自動安排。若要自己指定，請改選「手動安排」。</p>`;
      const hostsR = Core.segRoster(s, 'demo');
      if (hostsR.length) h += `<div class="panel">🎤 主持人示範：${hostsR.map(id => esc(Core.nameOf(s, id))).join('、')} 會在最前面先示範一輪（不計分），示範輪只用主持人自己的三張照片，順序由系統隨機安排。</div>` + hostsR.map(id => { const p = Core.playerOf(s, id) || {}; const n = (p.photos || []).filter(Boolean).length; return n < 3 ? `<div class="warn">⚠️ 主持人 ${esc(Core.nameOf(s, id))} 只有 ${n} 張照片，示範輪需要主持人自己的 3 張照片，請補齊。</div>` : ''; }).join('');
      return h;
    }
    h += `<div class="row">上台順序：
      <label class="pill ${st.photoOrderMode !== 'manual' ? 'ok' : ''}"><input type="radio" name="pord" data-scmd="photoOrderMode" value="random" ${st.photoOrderMode !== 'manual' ? 'checked' : ''}> 隨機抽出</label>
      <label class="pill ${st.photoOrderMode === 'manual' ? 'ok' : ''}"><input type="radio" name="pord" data-scmd="photoOrderMode" value="manual" ${st.photoOrderMode === 'manual' ? 'checked' : ''}> 手動指定</label>
    </div>`;
    if (locked) h += `<div class="warnbox"><div class="warn">照片故事已經開始抽人，安排已鎖定。若要重排，請撤銷到進入照片故事之前，或到「活動管理」開始新活動。</div></div>`;
    const dis = locked ? 'disabled' : '';
    h += `<div class="row"><button class="btn green" data-scmd="photoAutoFill" ${dis}>✨ 其餘自動補齊</button><button class="btn" data-scmd="photoClear" ${dis}>清除全部安排</button>${s.game.phase === 'photo' && s.game.photo && s.game.photo.cur < 0 && !locked ? B('重新套用到本場', { type: 'PHOTO_REPLAN' }, 'sm') : ''}<span class="hint">${status.complete ? '✅ 安排完整，沒有衝突' : '未完成或有衝突時，會顯示在下面'}</span></div>`;
    h += `<div class="warnbox">${status.issues.map(x => `<div class="${x.level}">${esc(x.text)}</div>`).join('') || (status.complete ? '<div class="info">✅ 每位都已安排妥當，每張照片只出現一次。</div>' : '')}</div>`;
    if (roster.length < 3) return h + `<p class="miss">出席不足 3 位，無法安排。</p>`;
    h += `<table class="ptable pharr"><tr><th>${st.photoOrderMode === 'manual' ? '上台' : ''}</th><th>說故事的人</th><th>本人照片（可留自動）</th><th>陪襯照片 1</th><th>陪襯照片 2</th></tr>`;
    const rows = order;
    rows.forEach((tid, idx) => {
      const r = Core.assignRow(st.photoAssign, tid);
      const ownBtns = `<button class="btn sm ${r.own == null ? 'on' : ''}" data-scmd="photoOwn" data-id="${tid}" data-slot="auto" ${dis}>自動</button>` + [0, 1, 2].map(slot => {
        const clash = whoUses(tid, slot, tid);
        const cls = (r.own === slot ? 'sel' : '') + (clash.length ? ' usedby' : '');
        const title = clash.length ? `已被 ${clash.map(c => Core.nameOf(s, c.teller)).join('、')} 使用` : `第 ${slot + 1} 張`;
        return thumb(tid, slot, cls, `data-scmd="photoOwn" data-id="${tid}" data-slot="${slot}" title="${esc(title)}" ${dis}`);
      }).join('');
      const decoyCell = (i) => {
        const d = r.decoys[i];
        const sel = `<select data-scmd="photoDecoyPlayer" data-id="${tid}" data-i="${i}" ${dis}><option value="">（選玩家）</option>${roster.filter(id => id !== tid).map(id => `<option value="${id}" ${d && d.owner === id ? 'selected' : ''}>${esc(Core.nameOf(s, id))}</option>`).join('')}</select>`;
        const thumbs = d && d.owner ? [0, 1, 2].map(slot => {
          const clash = whoUses(d.owner, slot, tid);
          const cls = (d.slot === slot ? 'sel' : '') + (clash.length ? ' usedby' : '');
          const title = clash.length ? `已被 ${clash.map(c => Core.nameOf(s, c.teller)).join('、')} 使用` : `第 ${slot + 1} 張`;
          return thumb(d.owner, slot, cls, `data-scmd="photoDecoySlot" data-id="${tid}" data-i="${i}" data-slot="${slot}" title="${esc(title)}" ${dis}`);
        }).join('') : '<span class="hint">先選玩家</span>';
        return `<div class="phsel">${sel}${thumbs}</div>`;
      };
      const orderCell = st.photoOrderMode === 'manual' ? `<td class="num"><button class="btn sm" data-scmd="photoOrderUp" data-i="${idx}" ${dis || idx === 0 ? 'disabled' : ''}>↑</button><button class="btn sm" data-scmd="photoOrderDown" data-i="${idx}" ${dis || idx === rows.length - 1 ? 'disabled' : ''}>↓</button> ${idx + 1}</td>` : '<td></td>';
      h += `<tr>${orderCell}<td><b>${esc(Core.nameOf(s, tid))}</b></td><td><div class="phsel">${ownBtns}</div></td><td>${decoyCell(0)}</td><td>${decoyCell(1)}</td></tr>`;
    });
    h += `</table>`;
    h += demoRowsHtml(s, roster, status, dis, thumb);
    return h;
  }
  function demoRowsHtml(s, roster, status, dis, thumb) {
    const hosts = status.hosts || []; if (!hosts.length) return '';
    let h = `<h3>🎤 主持人示範輪（排在最前面，不計分）</h3><p class="hint">示範輪<b>只用主持人自己的三張照片</b>，不會用到其他玩家的照片。可以指定主持人要講的是哪一張（留「自動」則隨機）。</p><table class="ptable pharr"><tr><th></th><th>主持人</th><th>主持人要講的照片（可留自動）</th><th>示範輪的三張照片</th></tr>`;
    hosts.forEach(hid => {
      const r = Core.demoRow(s, hid);
      const ownBtns = `<button class="btn sm ${r.own == null ? 'on' : ''}" data-scmd="demoOwn" data-id="${hid}" data-slot="auto" ${dis}>自動</button>` + [0, 1, 2].map(slot => thumb(hid, slot, r.own === slot ? 'sel' : '', `data-scmd="demoOwn" data-id="${hid}" data-slot="${slot}" ${dis}`)).join('');
      const hp = Core.playerOf(s, hid) || {}; const n = (hp.photos || []).filter(Boolean).length;
      const warn = n < 3 ? `<div class="warn">⚠️ 主持人只有 ${n} 張照片，示範輪需要主持人自己的 3 張照片，請到「角色名單與素材」補齊。</div>` : '';
      h += `<tr><td>示範</td><td><b>${esc(Core.nameOf(s, hid))}</b></td><td><div class="phsel">${ownBtns}</div></td><td>主持人自己的第 1、2、3 張照片${warn}</td></tr>`;
    });
    return h + `</table>`;
  }
  function manageTab(s) {
    const w = Core.setupWarnings(s);
    return `<div class="panel"><h3 style="margin-top:0">設定檢查</h3><div class="warnbox">${w.map(x => `<div class="${x.level}">${esc(x.text)}</div>`).join('') || '<div class="info">✅ 都齊了</div>'}</div></div>
      <div class="panel"><h3 style="margin-top:0">開始新活動</h3><p class="hint">保留角色名單、素材和設定，清除所有進度（抽選、分數、評級、撤銷紀錄），回到「準備開場」。</p><button class="btn red" data-scmd="newEvent">🔄 開始新活動</button></div>
      <div class="panel"><h3 style="margin-top:0">名單</h3><p class="hint">排演用 12 人示範名單（含示範大頭照、迷因、照片、BGM 和影片）。正式活動可以「清空名單」後新增，或直接在示範名單上改名字、換素材。</p><div class="row"><button class="btn" data-scmd="loadDemo">載入 12 人示範名單</button><button class="btn" data-scmd="clearPlayers">清空名單（建立正式名單）</button></div></div>
      <div class="panel"><h3 style="margin-top:0">投影</h3><p class="hint">雙視窗：主持畫面按「🖥️ 開啟大螢幕視窗」，把新視窗拖到投影幕、點一下進入全螢幕。<br>單螢幕：開 <b>host.html?single=1</b>（首頁的「單螢幕模式」），按 H 收合控制面板。</p></div>`;
  }
  function resetGame() { ctx.state.game = Core.emptyGame(); ctx.state.ui = { scoreboard: false, skip: 0, zoom: null }; ctx.undo = []; local.judgeSel = {}; }
  async function importInto(p, kind, k) {
    const files = await pickFiles(MEDIA[kind].accept, false); if (!files.length) return;
    const ref = await Store.importFile(files[0], p.id + '_' + kind);
    if (kind === 'photo') { p.photos = p.photos || [null, null, null]; await Store.removeRef(p.photos[k]); p.photos[k] = ref; }
    else { await Store.removeRef(p[kind]); p[kind] = ref; }
    save(); render(); toast(`已匯入 ${p.name} 的${MEDIA[kind].label}`);
  }
  document.addEventListener('click', async e => {
    const el = e.target.closest('[data-scmd]'); if (!el || el.disabled || el.hasAttribute('disabled') || el.closest('[disabled]')) return;
    const c = el.dataset.scmd, s = S(), i = +el.dataset.i, p = s.players[i];
    if (['present', 'name', 'title', 'award', 'pinball', 'rr', 'lastPts', 'photoPts', 'decoy', 'tierPts', 'mt', 'cap', 'photoMode', 'photoOrderMode', 'photoDecoyPlayer', 'part', 'demoDecoyPlayer'].includes(c)) return;
    if (c === 'tab') { local.settingsTab = el.dataset.tab; renderSettings(); }
    else if (c === 'close') { local.settingsTab = null; if (audioPrev) audioPrev.pause(); renderSettings(); render(); }
    else if (c === 'up' || c === 'down') { const j = c === 'up' ? i - 1 : i + 1; [s.players[i], s.players[j]] = [s.players[j], s.players[i]]; save(); render(); }
    else if (c === 'media') importInto(p, el.dataset.kind, +el.dataset.k);
    else if (c === 'photos3') { const files = await pickFiles(MEDIA.photo.accept, true); if (!files.length) return; p.photos = p.photos || [null, null, null]; for (let k = 0; k < Math.min(3, files.length); k++) { await Store.removeRef(p.photos[k]); p.photos[k] = await Store.importFile(files[k], p.id + '_photo'); } save(); render(); toast(`已匯入 ${Math.min(3, files.length)} 張生活照`); }
    else if (c === 'listen') { const u = await Store.url(p.bgm); if (!audioPrev) audioPrev = new Audio(); if (!audioPrev.paused && audioPrev._i === i) { audioPrev.pause(); return; } audioPrev.src = u; audioPrev._i = i; audioPrev.play(); }
    else if (c === 'del') { if (!confirm(`刪除角色「${p.name}」？`)) return; [p.avatar, p.bgm, p.meme, ...(p.photos || [])].forEach(r => Store.removeRef(r)); s.players.splice(i, 1); save(); render(); }
    else if (c === 'add') { const id = 'u' + Date.now().toString(36); s.players.push({ id, name: `新角色 ${s.players.length + 1}`, present: true, avatar: null, bgm: null, meme: null, photos: [null, null, null] }); save(); render(); }
    else if (c === 'video') { const f = await pickFiles(MEDIA.video.accept); if (!f.length) return; await Store.removeRef(s.settings.openingVideo); s.settings.openingVideo = await Store.importFile(f[0], 'video'); save(); render(); toast('已匯入開場影片'); }
    else if (c === 'awardReset') { s.settings.awardNames = Core.DEFAULT_AWARDS.slice(); save(); render(); }
    else if (c === 'rrAdd') { const last = s.settings.rpsRanges[s.settings.rpsRanges.length - 1]; const f = last ? last.to + 1 : 1; s.settings.rpsRanges.push({ from: f, to: f + 2, pts: 2 }); save(); render(); }
    else if (c === 'rrDel') { s.settings.rpsRanges.splice(i, 1); save(); render(); }
    else if (c === 'newEvent') { if (!confirm('開始新活動？所有進度（抽選、分數、評級、撤銷紀錄）都會清除，名單與素材保留。')) return; resetGame(); save(); local.settingsTab = null; render(); renderSettings(); toast('已清除進度，可以開始新活動'); }
    else if (c === 'loadDemo') { if (!confirm('載入 12 人示範名單？目前名單會被取代（已匯入的素材檔仍留在瀏覽器），進度也會清除。')) return; s.players = Core.demoPlayers(); s.settings.openingVideo = s.settings.openingVideo || 'demo/video/opening.mp4'; resetGame(); save(); render(); }
    else if (c === 'clearPlayers') { if (!confirm('清空名單？所有角色與進度都會清除，可以重新建立正式名單。')) return; s.players.forEach(pp => [pp.avatar, pp.bgm, pp.meme, ...(pp.photos || [])].forEach(r => Store.removeRef(r))); s.players = []; s.settings.photoAssign = {}; s.settings.photoOrder = []; resetGame(); save(); local.settingsTab = 'players'; render(); }
    else if (c === 'demoOwn') {
      const id = el.dataset.id, slot = el.dataset.slot === 'auto' ? null : +el.dataset.slot;
      s.settings.demoAssign = s.settings.demoAssign || {};
      const row = Core.demoRow(s, id); row.own = row.own === slot ? null : slot; s.settings.demoAssign[id] = row; save(); render();
    }
    else if (c === 'demoDecoySlot') {
      const id = el.dataset.id, i = +el.dataset.i, slot = +el.dataset.slot;
      s.settings.demoAssign = s.settings.demoAssign || {};
      const row = Core.demoRow(s, id); const cur = row.decoys[i];
      if (cur) row.decoys[i] = cur.slot === slot ? null : { owner: cur.owner, slot };
      s.settings.demoAssign[id] = row; save(); render();
    }
    else if (c === 'photoOwn') {
      const id = el.dataset.id, slot = el.dataset.slot === 'auto' ? null : +el.dataset.slot;
      s.settings.photoAssign = s.settings.photoAssign || {};
      const row = Core.assignRow(s.settings.photoAssign, id);
      row.own = (row.own === slot) ? null : slot;
      s.settings.photoAssign[id] = row; save(); render();
    }
    else if (c === 'photoDecoySlot') {
      const id = el.dataset.id, i = +el.dataset.i, slot = +el.dataset.slot;
      s.settings.photoAssign = s.settings.photoAssign || {};
      const row = Core.assignRow(s.settings.photoAssign, id);
      const cur = row.decoys[i];
      if (cur && cur.slot === slot) row.decoys[i] = null;
      else {
        const owner = cur && cur.owner;
        if (!owner) return;
        row.decoys[i] = { owner, slot };
      }
      s.settings.photoAssign[id] = row; save(); render();
    }
    else if (c === 'photoOrderUp' || c === 'photoOrderDown') {
      const roster = Core.presentIds(s);
      let order = (s.settings.photoOrder || []).filter(id => roster.includes(id));
      order = order.concat(roster.filter(id => !order.includes(id)));
      const i = +el.dataset.i, j = c === 'photoOrderUp' ? i - 1 : i + 1;
      if (j < 0 || j >= order.length) return;
      [order[i], order[j]] = [order[j], order[i]];
      s.settings.photoOrder = order; s.settings.photoOrderMode = 'manual'; save(); render();
    }
    else if (c === 'photoAutoFill') {
      const r = Core.autoFillPhotoAssign(s);
      s.settings.photoAssign = r.assign; if (r.demo) s.settings.demoAssign = r.demo;
      if (s.settings.photoOrderMode === 'manual') s.settings.photoOrder = r.order;
      save(); render();
      toast(r.ok ? '已自動補齊其餘位置' : '有些位置補不齊，請看上方警告');
    }
    else if (c === 'photoClear') {
      if (!confirm('清除全部手動安排？')) return;
      s.settings.photoAssign = {}; s.settings.demoAssign = {}; save(); render();
    }
  });
  document.addEventListener('change', e => {
    const el = e.target; const c = el.dataset.scmd; if (!c) return; const s = S(), st = s.settings, i = +el.dataset.i; const num = v => { const x = parseInt(v, 10); return isNaN(x) ? 0 : x; };
    if (c === 'introAuto') { st.introAutoBgm = el.checked; save(); render(); return; }
    if (c === 'phoneAnswer') { st.phoneAnswer = el.checked; save(); render(); return; }
    if (c === 'phoneBase') { st.phoneBase = el.value.trim(); save(); render(); return; }
    if (c === 'part') {
      const seg = el.dataset.seg, id = el.dataset.id;
      st.part = st.part || { rpsOut: [], giftOut: [], photoHost: [] };
      const arr = (st.part[seg] || []).filter(x => x !== id); if (el.checked) arr.push(id); st.part[seg] = arr;
    }
    else if (c === 'present') s.players[i].present = el.checked;
    else if (c === 'name') s.players[i].name = el.value.trim() || s.players[i].name;
    else if (c === 'title') st.title = el.value.trim() || '12/19 迷因交換禮物大會';
    else if (c === 'award') { st.awardNames[i] = el.value.trim() || Core.DEFAULT_AWARDS[i]; }
    else if (c === 'pinball') st.pinballUrl = el.value.trim();
    else if (c === 'rr') st.rpsRanges[i][el.dataset.f] = num(el.value);
    else if (c === 'lastPts') st.lastPlacePts = num(el.value);
    else if (c === 'photoPts') st.photoPts = num(el.value);
    else if (c === 'decoy') st.decoyCanScore = el.checked;
    else if (c === 'photoMode') st.photoMode = el.value === 'manual' ? 'manual' : 'random';
    else if (c === 'photoOrderMode') {
      st.photoOrderMode = el.value === 'manual' ? 'manual' : 'random';
      if (st.photoOrderMode === 'manual' && !(st.photoOrder && st.photoOrder.length)) st.photoOrder = Core.presentIds(s);
    }
    else if (c === 'demoDecoyPlayer') {
      const id = el.dataset.id, i = +el.dataset.i, owner = el.value || null;
      st.demoAssign = st.demoAssign || {};
      const row = Core.demoRow(s, id);
      row.decoys[i] = owner ? { owner, slot: 0 } : null;
      st.demoAssign[id] = row;
    }
    else if (c === 'photoDecoyPlayer') {
      const id = el.dataset.id, i = +el.dataset.i;
      st.photoAssign = st.photoAssign || {};
      const row = Core.assignRow(st.photoAssign, id);
      const owner = el.value || null;
      row.decoys[i] = owner ? { owner, slot: row.decoys[i] && row.decoys[i].owner === owner ? row.decoys[i].slot : null } : null;
      if (row.decoys[i] && row.decoys[i].slot == null) row.decoys[i] = { owner, slot: 0 };
      // if slot 0 might be ok as default start; host can click another thumb
      st.photoAssign[id] = row;
    }
    else if (c === 'tierPts') st.ratingPts[el.dataset.k] = num(el.value);
    else if (c === 'mt') st.marbleTable[i][+el.dataset.f] = num(el.value);
    else if (c === 'cap') st.marbleCap = num(el.value);
    else return;
    save(); render();
  });

  shell(); render();
  { const hint = document.createElement('div'); hint.className = 'sound-hint hidden'; hint.textContent = '🔇 點一下啟用音效'; document.body.appendChild(hint);
    const upd = () => { const plays = SINGLE || !Store.screenAlive(); hint.classList.toggle('hidden', !(plays && window.Sounds && !Sounds.ready())); };
    hint.addEventListener('click', () => { Sounds.unlock(); setTimeout(upd, 200); }); setInterval(upd, 1500); }
  window.__host = { phone, ctx, act, render, local, get locked() { return lock; } };
})();
