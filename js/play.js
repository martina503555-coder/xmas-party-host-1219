/* 照片故事：手機作答頁 */
(function () {
  'use strict';
  const $app = document.getElementById('app'), $net = document.getElementById('net');
  const qs = new URLSearchParams(location.search);
  let room = PhoneNet.normRoom(qs.get('r') || qs.get('room') || localStorage.getItem('mgx_lastRoom') || '');
  let rc = null, clients = [], state = null, me = null, myAns = null, lastSent = 0, lastView = '';
  const parts = {}, imgUrl = {};
  const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LBL = ['A', 'B', 'C'];
  const meKey = () => 'mgx_me_' + room, ansKey = () => 'mgx_ans_' + room;

  function netStatus() {
    const n = navigator.onLine === false ? 0 : clients.filter(c => c.connected).length;
    $net.className = 'pl-net ' + (n ? 'ok' : 'bad');
    $net.textContent = !rc ? '尚未輸入房號' : n ? `🟢 已連線（房號 ${room}）${state ? '' : '・等待主持人…'}` : '🔴 連線中斷，正在重新連線…（請確認手機有網路）';
  }
  function nameOf(id) { const p = state && state.players.find(x => x.id === id); return p ? p.name : id; }

  function view() {
    if (!room) return `<div class="pl-card"><h1>📱 照片故事・手機作答</h1><p>請輸入大螢幕上的房號：</p><input id="roomIn" class="pl-in" maxlength="8" autocomplete="off"><p><button class="pl-btn" id="roomGo" style="width:100%">進入</button></p></div>`;
    if (!state) return `<div class="pl-card"><h1>📱 照片故事</h1><p class="pl-big">等待主持人連線…</p><p class="pl-muted">房號 ${esc(room)}。如果一直停在這裡，請重新掃描大螢幕上的 QR code。</p></div>`;
    if (!me || !state.players.some(p => p.id === me)) {
      return `<div class="pl-card"><h1>👋 你是誰？</h1><p class="pl-muted">點你的名字（之後重新整理也會記得）</p><div class="pl-names">${state.players.map(p => `<button data-me="${esc(p.id)}">${esc(p.name)}</button>`).join('')}</div></div>`;
    }
    const top = `<div class="pl-top"><span class="pl-me">🙋 ${esc(nameOf(me))}</span><button class="pl-btn ghost" id="swap">換人</button></div>`;
    if (state.phase !== 'photo') return top + `<div class="pl-card"><p class="pl-q">目前階段：${esc(state.phaseName)}</p><p class="pl-big">照片故事開始後，<br>題目會出現在這裡 📸</p></div>`;
    if (state.cur == null || state.cur < 0) return top + `<div class="pl-card"><p class="pl-big">📸 照片故事即將開始<br><span class="pl-muted">請留在這個畫面</span></p></div>`;
    const S = state;
    if (S.teller === me) return top + `<div class="pl-card"><p class="pl-q">${esc(S.label)}</p><p class="pl-big">🎤 這題是你的！<br><span class="pl-muted">請上台說故事，這題不用作答</span></p>${S.settled ? resultLine() : ''}</div>`;
    const mine = myAns && myAns.rk === S.rk ? myAns.c : null;
    const canAns = !S.locked && !S.settled;
    let note = '';
    if (S.demo) note = '<div class="pl-banner info">示範輪：可以先練習選，不計分</div>';
    else if (S.hosts && S.hosts.includes(me)) note = '<div class="pl-banner info">你是照片故事主持人，可以選但不計分</div>';
    else if (S.decoyOwners && S.decoyOwners.includes(me)) note = '<div class="pl-banner info">這題有你的照片（煙霧彈），可以選但不計分</div>';
    const cards = S.cards.map((c, i) => {
      if (!c.f) return `<button class="pl-photo back" disabled><span class="lbl">${LBL[i]}</span>🂠 照片 ${LBL[i]} 還沒翻開</button>`;
      const u = c.k && imgUrl[c.k];
      const cls = ['pl-photo', mine === i ? 'sel' : '', S.settled && S.answer === i ? 'right' : '', u ? '' : 'loading'].join(' ');
      return `<button class="${cls}" data-c="${i}" ${canAns ? '' : 'disabled'}><span class="lbl">${LBL[i]}</span><span class="st">✓ 我選這張</span>${u ? `<img src="${u}" alt="照片 ${LBL[i]}">` : '照片載入中…'}</button>`;
    }).join('');
    const answered = S.answered && S.answered.includes(me);
    let status = '';
    if (S.settled) status = resultLine();
    else if (S.locked) status = `<div class="pl-banner ${mine != null ? 'ok' : 'bad'}">🔒 主持人已鎖定答案${mine != null ? `（你選了 ${LBL[mine]}）` : '（你沒有作答）'}</div>`;
    else if (mine != null) status = `<div class="pl-banner ok">${answered ? '✅ 已送出' : '⏳ 傳送中…'}：你選了 ${LBL[mine]}<br><span class="pl-muted">主持人鎖定前都可以改</span></div>`;
    else status = `<div class="pl-banner info">${S.cards.some(c => c.f) ? '👆 點一張你覺得是真的照片' : '等主持人翻開照片…'}</div>`;
    return top + `<div class="pl-card"><div class="pl-q">${esc(S.label)}</div><div class="pl-teller">${esc(S.tellerName)} 的故事</div><div class="pl-tip">哪一張才是 ${esc(S.tellerName)} 故事裡的照片？</div>${note}${status}<div class="pl-cards">${cards}</div></div>`;
  }
  function resultLine() {
    const S = state; const mine = myAns && myAns.rk === S.rk ? myAns.c : (S.ans && S.ans[me] != null ? S.ans[me] : null);
    if (S.teller === me) return `<div class="pl-banner info">正確答案：照片 ${LBL[S.answer]}・猜對 ${(S.awarded || []).length} 人</div>`;
    if (mine == null) return `<div class="pl-banner info">揭曉！正確答案是照片 ${LBL[S.answer]}</div>`;
    return mine === S.answer ? `<div class="pl-banner ok">🎉 答對了！正確答案是照片 ${LBL[S.answer]}${(S.awarded || []).includes(me) ? '' : '（這題不計分）'}</div>` : `<div class="pl-banner bad">😅 差一點！正確答案是照片 ${LBL[S.answer]}（你選了 ${LBL[mine]}）</div>`;
  }
  function render(force) {
    const html = view(); netStatus();
    if (!force && html === lastView) return; lastView = html;
    const y = window.scrollY; $app.innerHTML = html; window.scrollTo(0, y);
  }

  $app.addEventListener('click', e => {
    const t = e.target.closest('button,[data-c]'); if (!t) return;
    if (t.id === 'roomGo') { const v = PhoneNet.normRoom(document.getElementById('roomIn').value); if (v) { room = v; history.replaceState(null, '', '?r=' + v); boot(); } return; }
    if (t.dataset.me) { me = t.dataset.me; localStorage.setItem(meKey(), me); hello(); render(); return; }
    if (t.id === 'swap') { if (confirm('要換成別人嗎？')) { me = null; localStorage.removeItem(meKey()); render(); } return; }
    if (t.dataset.c != null) answer(+t.dataset.c);
  });

  function pub(topic, payload, retain) { clients.forEach(c => { if (c.connected) c.publish(topic, payload, { qos: 1, retain: !!retain }); }); }
  async function sendAnswer() {
    if (!myAns || !rc || !me) return; lastSent = Date.now();
    pub(rc.base + 'ans/' + me, await rc.seal({ id: me, rk: myAns.rk, c: myAns.c, at: myAns.at }), true);
  }
  function answer(c) {
    const S = state; if (!S || S.locked || S.settled || S.teller === me || !S.cards[c] || !S.cards[c].f) return;
    myAns = { rk: S.rk, c, at: Date.now() }; localStorage.setItem(ansKey(), JSON.stringify(myAns));
    if (navigator.vibrate) navigator.vibrate(30);
    sendAnswer(); render();
  }
  function hello() { if (rc && me) pub(rc.base + 'hello/' + me, '1', false); }

  async function onMsg(topic, msg) {
    if (!topic.startsWith(rc.base)) return;
    const t = topic.slice(rc.base.length);
    if (t === 'st') {
      if (!msg.length) return; const o = await rc.open(msg.toString()); if (!o) return;
      state = o;
      // 主持人還沒收到我的答案（重新連線／主持畫面重新整理）→ 再送一次
      if (myAns && o.rk === myAns.rk && !o.locked && !o.settled && !(o.answered || []).includes(me) && Date.now() - lastSent > 2500) sendAnswer();
      render(); return;
    }
    if (t.startsWith('img/')) {
      if (!msg.length) return;
      const [, k] = t.split('/'); if (imgUrl[k]) return;
      let o; try { o = JSON.parse(msg.toString()); } catch (e) { return; }
      const p = parts[k] = parts[k] || []; p[o.i] = o.d;
      if (p.filter(x => x != null).length === o.n) { const r = await rc.open(p.join('')); if (r && r.u) { imgUrl[k] = r.u; delete parts[k]; render(); } }
    }
  }
  async function boot() {
    clients.forEach(c => { try { c.end(true); } catch (e) { } }); clients = [];
    state = null; lastView = '';
    if (!room) { render(true); return; }
    localStorage.setItem('mgx_lastRoom', room);
    me = localStorage.getItem(meKey());
    try { myAns = JSON.parse(localStorage.getItem(ansKey()) || 'null'); } catch (e) { myAns = null; }
    rc = await PhoneNet.roomCtx(room); render(true);
    PhoneNet.BROKERS.forEach(url => {
      let c; try { c = PhoneNet.connect(url); } catch (e) { return; }
      clients.push(c);
      c.on('connect', () => { c.subscribe([rc.base + 'st', rc.base + 'img/#'], { qos: 1 }); hello(); netStatus(); if (myAns && state && state.rk === myAns.rk) sendAnswer(); });
      c.on('message', (tp, m) => onMsg(tp, m));
      c.on('close', netStatus); c.on('offline', netStatus); c.on('error', netStatus);
    });
  }
  setInterval(() => { hello(); netStatus(); }, 15000);
  window.addEventListener('offline', netStatus);
  window.addEventListener('online', () => { netStatus(); clients.forEach(c => { try { if (!c.connected) c.reconnect(); } catch (e) { } }); setTimeout(() => { hello(); if (myAns && state && state.rk === myAns.rk) sendAnswer(); }, 1500); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { hello(); clients.forEach(c => { if (!c.connected) try { c.reconnect(); } catch (e) { } }); } });
  window.__play = { get state() { return state; }, get me() { return me; }, get myAns() { return myAns; }, clients: () => clients, imgUrl };
  boot();
})();
