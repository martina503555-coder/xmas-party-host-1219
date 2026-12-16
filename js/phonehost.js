/* 主持畫面：照片故事手機作答的連線端（發布題目狀態與照片、接收答案） */
(function () {
  'use strict';
  function fnv(str) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, '0'); }
  function create(opts) {
    const getState = opts.getState, act = opts.act;
    let leaveT = 0, rc = null, room = null, clients = [], lastSt = null, lastSealed = null, connecting = false;
    const imgs = new Map(); // key -> { chunks:[sealed parts], round }
    const pending = new Set();
    const seen = {}; // playerId -> last hello time
    const status = {}; // url -> 'ok' | 'down' | 'connecting'
    const changeCbs = new Set();
    const emit = () => changeCbs.forEach(f => { try { f(); } catch (e) { } });

    const enabled = s => s.settings.phoneAnswer !== false;
    const roundKey = s => { const p = s.game.photo; return room + ':' + p.cur + ':' + p.order[p.cur]; };
    const imgKey = (c, ref) => fnv(room + '|' + c.owner + '|' + c.slot + '|' + ref);

    function snapshot(s) {
      const g = s.game;
      const players = (g.started ? g.roster : s.players.filter(p => p.present).map(p => p.id)).map(id => ({ id, name: Core.nameOf(s, id) }));
      const base = { v: 1, title: s.settings.title, players, started: !!g.started, phase: g.started ? g.phase : 'wait', phaseName: g.started ? (Core.PHASE_NAME[g.phase] || g.phase) : '活動尚未開始' };
      if (!g.started || g.phase !== 'photo' || !g.photo || !g.photo.plan) return base;
      const p = g.photo; const demos = p.demos || [];
      base.done = p.rounds.length; base.total = p.order.length - demos.length;
      if (p.cur < 0) return Object.assign(base, { cur: -1 });
      const teller = p.order[p.cur], plan = p.plan[teller], ph = p.phone || { answers: {}, locked: false };
      const cards = plan.cards.map((c, i) => { const pl = Core.playerOf(s, c.owner) || {}; const ref = (pl.photos || [])[c.slot]; return { f: !!p.flipped[i], k: p.flipped[i] && ref ? imgKey(c, ref) : null }; });
      const out = Object.assign(base, {
        cur: p.cur, rk: roundKey(s), teller, tellerName: Core.nameOf(s, teller), demo: !!plan.demo,
        label: plan.demo ? '🎤 主持人示範輪（不計分）' : `說故事 ${p.cur + 1 - demos.length} / ${p.order.length - demos.length}`,
        cards, eligible: g.roster.filter(id => Core.photoEligible(s, id)), hosts: Core.partOf(s).photoHost || [],
        decoyOwners: s.settings.decoyCanScore ? [] : plan.cards.filter(c => !c.real).map(c => c.owner),
        answered: Object.keys(ph.answers), locked: !!ph.locked, settled: !!p.settled,
      });
      if (p.settled) { const r = p.rounds[p.rounds.length - 1]; out.answer = plan.answer; out.awarded = r.awarded; out.ans = Object.fromEntries(Object.entries(ph.answers).map(([k, v]) => [k, v.c])); }
      return out;
    }

    function pubAll(topic, payload, retain) { clients.forEach(c => { if (c.connected) c.publish(topic, payload, { qos: 1, retain: !!retain }); }); }
    function pubOne(c, topic, payload, retain) { if (c.connected) c.publish(topic, payload, { qos: 1, retain: !!retain }); }

    async function ensureImages(s, snap) {
      if (!snap.cards) return;
      const p = s.game.photo, plan = p.plan[snap.teller];
      for (let i = 0; i < 3; i++) {
        const k = snap.cards[i].k; if (!k || imgs.has(k) || pending.has(k)) continue;
        pending.add(k);
        const c = plan.cards[i]; const ref = ((Core.playerOf(s, c.owner) || {}).photos || [])[c.slot];
        const url = await Store.url(ref); const du = await PhoneNet.downscale(url, 600, 0.72);
        if (!du || !rc) { pending.delete(k); continue; }
        const sealed = await rc.seal({ u: du }); const parts = PhoneNet.chunks(sealed);
        const entry = { chunks: parts.map((d, j) => JSON.stringify({ n: parts.length, i: j, d })), rk: snap.rk };
        imgs.set(k, entry); pending.delete(k);
        entry.chunks.forEach((m, j) => pubAll(rc.base + 'img/' + k + '/' + j, m, true));
      }
      // 清掉不是這一輪的舊照片（不留在 broker 上）
      const keep = new Set(snap.cards.map(c => c.k).filter(Boolean));
      [...imgs.keys()].forEach(k => { if (keep.has(k)) return; const e = imgs.get(k); e.chunks.forEach((_, j) => pubAll(rc.base + 'img/' + k + '/' + j, '', true)); imgs.delete(k); });
    }

    async function publishState(force) {
      const s = getState(); if (!s || !rc) return;
      const snap = snapshot(s); const json = JSON.stringify(snap);
      if (!force && json === lastSt) { return; }
      lastSt = json; lastSealed = await rc.seal(snap);
      pubAll(rc.base + 'st', lastSealed, true);
      ensureImages(s, snap);
    }

    async function onMessage(topic, msg) {
      if (!rc || !topic.startsWith(rc.base)) return;
      const t = topic.slice(rc.base.length);
      if (t.startsWith('hello/')) { const id = t.slice(6); seen[id] = Date.now(); emit(); return; }
      if (t.startsWith('ans/')) {
        if (!msg || !msg.length) return;
        const o = await rc.open(msg.toString()); if (!o) return;
        const s = getState(); const g = s.game; if (g.phase !== 'photo' || !g.photo || g.photo.cur < 0) return;
        const id = t.slice(4); seen[id] = Date.now();
        if (o.rk !== roundKey(s) || o.id !== id) return;
        act({ type: 'PHONE_ANS', id, c: o.c, at: o.at });
      }
    }

    function disconnect() { clients.forEach(c => { try { c.end(true); } catch (e) { } }); clients = []; Object.keys(status).forEach(k => delete status[k]); }
    async function start(newRoom) {
      disconnect(); room = newRoom; rc = await PhoneNet.roomCtx(room); lastSt = null; imgs.clear();
      PhoneNet.BROKERS.forEach(url => {
        status[url] = 'connecting';
        let c; try { c = PhoneNet.connect(url); } catch (e) { status[url] = 'down'; return; }
        clients.push(c);
        c.on('connect', () => {
          status[url] = 'ok'; emit();
          c.subscribe([rc.base + 'ans/+', rc.base + 'hello/+'], { qos: 1 });
          if (lastSealed) pubOne(c, rc.base + 'st', lastSealed, true); else publishState(true);
          imgs.forEach((e, k) => e.chunks.forEach((m, j) => pubOne(c, rc.base + 'img/' + k + '/' + j, m, true)));
        });
        c.on('message', (topic, msg) => onMessage(topic, msg));
        c.on('close', () => { if (status[url] !== 'down') { status[url] = 'down'; emit(); } });
        c.on('error', () => { status[url] = 'down'; emit(); });
      });
      emit();
    }

    return {
      sync(s) {
        if (!window.mqtt || !window.PhoneNet || !window.crypto || !crypto.subtle) return;
        const inPhoto = s.game && s.game.started && s.game.phase === 'photo';
        if (!enabled(s) || (!inPhoto && !clients.length)) { if (!enabled(s) && clients.length) { disconnect(); room = null; rc = null; emit(); } return; }
        if (!inPhoto) { // 離開照片故事：通知手機後斷線
          if (!leaveT) { if (rc) publishState(false); leaveT = setTimeout(() => { leaveT = 0; const t = getState(); if (!(t.game.started && t.game.phase === 'photo')) { disconnect(); room = null; rc = null; emit(); } }, 4000); }
          return;
        }
        if (leaveT) { clearTimeout(leaveT); leaveT = 0; }
        if (!s.ui.room) { act({ type: 'UI_ROOM', room: PhoneNet.newRoom() }); return; }
        if (s.ui.room !== room && !connecting) { connecting = true; start(s.ui.room).then(() => { connecting = false; publishState(true); }); return; }
        if (rc) publishState(false);
      },
      status: () => ({ room, brokers: Object.assign({}, status), seen: Object.assign({}, seen), ok: Object.values(status).some(x => x === 'ok') }),
      onChange(f) { changeCbs.add(f); },
      republish() { lastSt = null; publishState(true); },
      _snapshot: snapshot,
    };
  }
  window.PhoneHost = { create };
})();
