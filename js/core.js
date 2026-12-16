/* 12/19 迷因交換禮物大會 — 核心遊戲邏輯（純函式，瀏覽器與 Node 測試共用） */
(function (root) {
  'use strict';
  const TIERS = [
    { key: 'hot', name: '夯', color: '#ff4d3d' },
    { key: 'top', name: '頂級', color: '#ffd166' },
    { key: 'elite', name: '人上人', color: '#b78cff' },
    { key: 'npc', name: 'NPC', color: '#7fc8a9' },
    { key: 'trash', name: '拉完了', color: '#9aa0a6' },
  ];
  const TIER_INDEX = Object.fromEntries(TIERS.map((t, i) => [t.key, i]));
  const DEFAULT_AWARDS = ['最佳創意獎', '最佳品質獎', '最佳搞笑獎', '最佳用心獎', '最佳？？獎'];
  const CARDS = { R: { name: '石頭', icon: '✊' }, S: { name: '剪刀', icon: '✌️' }, P: { name: '布', icon: '✋' } };
  const BEATS = { R: 'S', S: 'P', P: 'R' };
  const PHASES = [
    ['title', '開場'], ['video', '聖誕影片'], ['intro', '角色登場'], ['wall', '全員合照牆'],
    ['rps', '剪刀石頭布消牌戰'], ['rpsResult', '消牌戰結算'], ['photo', '照片故事'],
    ['gacha', '扭蛋交換禮物'], ['unbox', '一起拆禮物'], ['judge', '裁判評級'], ['awards', '特別獎'],
    ['lineup', '彈珠檯上場名單'], ['end', '活動結束'],
  ];
  const PHASE_NAME = Object.fromEntries(PHASES);
  const START_COLORS = { white: '白色', silver: '銀色' };

  let rand = Math.random;
  function setRandom(fn) { rand = fn || Math.random; }
  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function randInt(n) { return Math.floor(rand() * n); }
  function shuffle(arr) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = randInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  function pick(arr) { return arr[randInt(arr.length)]; }
  const clone = o => JSON.parse(JSON.stringify(o));
  let nowFn = () => Date.now();
  function setNow(fn) { nowFn = fn || (() => Date.now()); }

  function defaultSettings() {
    return {
      title: '12/19 迷因交換禮物大會',
      openingVideo: 'demo/video/opening.mp4',
      pinballUrl: 'https://xmas-pinball-0d0a8205.deed.page/',
      awardNames: DEFAULT_AWARDS.slice(),
      rpsRanges: [{ from: 1, to: 1, pts: 7 }, { from: 2, to: 3, pts: 5 }, { from: 4, to: 8, pts: 3 }, { from: 9, to: 12, pts: 2 }],
      lastPlacePts: 10,
      ratingPts: { hot: 8, top: 6, elite: 4, npc: 3, trash: 1 },
      photoPts: 1,
      decoyCanScore: false,
      photoMode: 'random',
      photoOrderMode: 'random',
      photoOrder: [],
      photoAssign: {},
      demoAssign: {},
      part: { rpsOut: [], giftOut: [], photoHost: [] },
      sounds: { tier: {}, award: {} },
      bgm: { volume: 0.7, groups: {} },
      introAutoBgm: true,
      phoneAnswer: true, phoneBase: '',
      marbleTable: [[0, 5, 1], [6, 8, 2], [9, 11, 3], [12, 14, 4], [15, 17, 5], [18, 20, 6], [21, 23, 7], [24, 26, 8], [27, 28, 9]],
      marbleCap: 28,
    };
  }
  const DEMO_NAMES = ['神．信翔', '武士．良擎', '鑽石．帝權', '聖誕．小美', '麋鹿．阿哲', '雪人．小芸', '薑餅．阿凱', '鈴鐺．佩琪', '星星．子豪', '拐杖糖．雅婷', '襪子．建宏', '火雞．怡君'];
  function demoPlayers() {
    return DEMO_NAMES.map((name, i) => {
      const n = String(i + 1).padStart(2, '0');
      return { id: 'p' + n, name, present: true, avatar: `demo/avatars/p${n}.png`, bgm: `demo/bgm/p${n}.mp3`, meme: `demo/memes/p${n}.png`, photos: [1, 2, 3].map(k => `demo/photos/p${n}_${k}.jpg`) };
    });
  }
  function emptyGame() { return { phase: null, roster: [], started: false, startedAt: null }; }

  /* ---------- 各環節參加設定 ---------- */
  function partOf(s) { const p = (s.settings && s.settings.part) || {}; return { rpsOut: p.rpsOut || [], giftOut: p.giftOut || [], photoHost: p.photoHost || [] }; }
  function baseRoster(s) {
    if (s.game && s.game.started && Array.isArray(s.game.roster) && s.game.roster.length) return s.game.roster.slice();
    return s.players.filter(p => p.present).map(p => p.id);
  }
  function segRoster(s, seg) {
    const base = baseRoster(s), pt = partOf(s);
    if (seg === 'rps') return s.game && s.game.rps && s.game.rps.roster ? s.game.rps.roster.slice() : base.filter(id => !pt.rpsOut.includes(id));
    if (seg === 'gift') return s.game && s.game.gacha && s.game.gacha.roster ? s.game.gacha.roster.slice() : base.filter(id => !pt.giftOut.includes(id));
    if (seg === 'photo') return base.filter(id => !pt.photoHost.includes(id));
    if (seg === 'demo') return base.filter(id => pt.photoHost.includes(id));
    return base;
  }
  const inGift = (s, id) => segRoster(s, 'gift').includes(id);
  function demoState() { return { v: 1, players: demoPlayers(), settings: defaultSettings(), game: emptyGame(), ui: { scoreboard: false, skip: 0, zoom: null } }; }

  const nameOf = (s, id) => { const p = s.players.find(x => x.id === id); return p ? p.name : '（已刪除）'; };
  const playerOf = (s, id) => s.players.find(x => x.id === id);
  const cardsLeft = h => h ? (h.R + h.S + h.P) : 0;

  /* ---------- 計分 ---------- */
  function rpsPointsFor(rank, n, settings) {
    if (n > 1 && rank === n) return settings.lastPlacePts;
    const r = settings.rpsRanges.find(x => rank >= x.from && rank <= x.to);
    return r ? r.pts : 0;
  }
  function marblesFor(total, settings) {
    const t = Math.max(0, Math.min(total, settings.marbleCap));
    const tb = settings.marbleTable;
    for (const [a, b, n] of tb) if (t >= a && t <= b) return n;
    return tb.length ? tb[tb.length - 1][2] : 0;
  }
  function computeScores(s) {
    const g = s.game, st = s.settings, roster = g.roster || [];
    const out = {};
    roster.forEach(id => { out[id] = { id, name: nameOf(s, id), rps: 0, rpsRank: null, rpsTied: false, rpsSkip: false, giftSkip: false, photo: 0, rating: 0, tier: null, ratingSeq: null, awards: [], total: 0 }; });
    if (g.rps) {
      const rr = g.rps, rp = rr.roster || roster;
      rp.forEach(id => { if (out[id] && rr.ended) { out[id].rpsRank = rr.ranks ? rr.ranks[id] : null; } });
      roster.forEach(id => { if (out[id] && !rp.includes(id)) out[id].rpsSkip = true; });
      if (rr.ended) {
        if (rr.ranks) rp.forEach(id => { if (out[id]) out[id].rps = rr.pts && rr.pts[id] != null ? rr.pts[id] : 0; });
        else rr.finishOrder.forEach((id, i) => { if (out[id]) { out[id].rpsRank = i + 1; out[id].rps = rpsPointsFor(i + 1, rp.length, st); } });
        const cnt = {}; rp.forEach(id => { const k = out[id] && out[id].rpsRank; if (k != null) cnt[k] = (cnt[k] || 0) + 1; });
        rp.forEach(id => { if (out[id] && cnt[out[id].rpsRank] > 1) out[id].rpsTied = true; });
      }
    }
    const giftR = segRoster(s, 'gift'); roster.forEach(id => { if (out[id] && !giftR.includes(id)) out[id].giftSkip = true; });
    if (g.photo) g.photo.rounds.forEach(r => { if (r.demo) return; (r.awarded || []).forEach(id => { if (out[id]) out[id].photo += r.pts; }); });
    if (g.judge) {
      Object.entries(g.judge.ratings).forEach(([id, r]) => { if (out[id]) { out[id].tier = r.tier; out[id].ratingSeq = r.seq; out[id].rating = st.ratingPts[r.tier] || 0; } });
      g.judge.awards.forEach((a, i) => { if (a.winner && out[a.winner]) out[a.winner].awards.push(i); });
    }
    Object.values(out).forEach(o => { o.total = o.rps + o.photo + o.rating; o.marbles = marblesFor(o.total, st); o.start = o.awards.length ? 'silver' : 'white'; });
    return out;
  }
  const PRIZE_COLORS = [
    { key: 'white', name: '白' }, { key: 'silver', name: '銀' }, { key: 'gold', name: '金' },
    { key: 'epic', name: '史詩' }, { key: 'rainbow', name: '虹彩' }, { key: 'hidden', name: '隱藏' },
  ];
  function prizeOf(s, id) { const pr = (s.game.lineup && s.game.lineup.prizes) || {}; const r = pr[id] || {}; const o = {}; PRIZE_COLORS.forEach(c => { o[c.key] = r[c.key] || 0; }); return o; }
  function prizeTotal(s, id) { const o = prizeOf(s, id); return PRIZE_COLORS.reduce((n, c) => n + o[c.key], 0); }
  function prizeSummary(s) { const o = {}; PRIZE_COLORS.forEach(c => { o[c.key] = 0; }); s.game.roster.forEach(id => { const r = prizeOf(s, id); PRIZE_COLORS.forEach(c => { o[c.key] += r[c.key]; }); }); return o; }
  function lineup(s) {
    const sc = computeScores(s);
    const arr = Object.values(sc);
    arr.sort((a, b) => {
      // 沒參加交換禮物的人（沒有評級）排在最後
      const ta = a.tier ? TIER_INDEX[a.tier] : (a.giftSkip ? 100 : 99), tb = b.tier ? TIER_INDEX[b.tier] : (b.giftSkip ? 100 : 99);
      if (ta !== tb) return ta - tb;
      return (a.ratingSeq || 1e9) - (b.ratingSeq || 1e9) || (s.game.roster.indexOf(a.id) - s.game.roster.indexOf(b.id));
    });
    return arr.map((o, i) => Object.assign({ order: i + 1 }, o));
  }

  /* ---------- 設定檢查 ---------- */
  function setupWarnings(s) {
    const w = []; const present = s.players.filter(p => p.present);
    const n = present.length;
    if (n < 3) w.push({ level: 'error', text: `出席人數只有 ${n} 位，照片故事至少需要 3 位。` });
    const pn = segRoster(s, 'photo').length, ph = segRoster(s, 'demo');
    ph.forEach(h => { const p = playerOf(s, h); const c = p ? (p.photos || []).filter(Boolean).length : 0; if (c < 3) w.push({ level: 'warn', text: `照片故事主持人 ${nameOf(s, h)} 只有 ${c} 張照片：示範輪需要主持人自己的 3 張照片，請補齊。` }); });
    if (ph.length && pn < 3) w.push({ level: 'error', text: `照片故事扣掉主持人示範後只剩 ${pn} 位參加者，至少需要 3 位。` });
    const rn = segRoster(s, 'rps').length, gn = segRoster(s, 'gift').length;
    if (rn < n || gn < n) { if (rn < 2) w.push({ level: 'warn', text: `消牌戰只剩 ${rn} 位參加，無法對戰。` }); if (gn < 2) w.push({ level: 'warn', text: `交換禮物只剩 ${gn} 位參加，無法交換。` }); }
    if (s.settings.photoMode === 'manual' && n >= 3) {
      const stt = photoAssignStatus(s);
      if (!stt.complete) {
        const nErr = stt.errors.length, nMiss = stt.issues.filter(i => i.level !== 'error').length;
        w.push({ level: nErr ? 'warn' : 'info', text: nErr ? `照片故事（手動安排）還有 ${nErr} 個衝突需要修正。` : `照片故事（手動安排）還有未填的位置，進入遊戲前可按「其餘自動補齊」。` + (nMiss ? '' : '') });
      }
    }
    const names = new Set();
    present.forEach(p => { if (names.has(p.name)) w.push({ level: 'warn', text: `角色名稱重複：${p.name}` }); names.add(p.name); });
    for (let r = 1; r < n; r++) if (!s.settings.rpsRanges.some(x => r >= x.from && r <= x.to)) { w.push({ level: 'warn', text: `消牌戰名次分沒有涵蓋第 ${r} 名（出席 ${n} 位，最後一名固定 +${s.settings.lastPlacePts}）。請在「計分規則」補上。` }); break; }
    present.forEach(p => { const m = missingOf(p); if (m.length) w.push({ level: 'info', text: `${p.name} 還缺：${m.join('、')}` }); });
    if (!s.settings.openingVideo) w.push({ level: 'info', text: '還沒匯入聖誕開場影片。' });
    return w;
  }
  function missingOf(p) {
    const m = [];
    if (!p.avatar) m.push('大頭照'); if (!p.bgm) m.push('BGM'); if (!p.meme) m.push('迷因圖');
    const ph = (p.photos || []).filter(Boolean).length; if (ph < 3) m.push(`生活照 ${3 - ph} 張`);
    return m;
  }

  /* ---------- 照片分配：每張照片整場只出現一次 ---------- */
  function pk(owner, slot) { return owner + ':' + slot; }
  function parseDecoy(d) {
    if (!d || typeof d !== 'object') return null;
    const slot = +d.slot;
    if (!d.owner || (slot !== 0 && slot !== 1 && slot !== 2)) return null;
    return { owner: d.owner, slot };
  }
  function emptyPhotoRow() { return { own: null, decoys: [null, null] }; }
  function assignRow(assign, id) {
    const r = (assign && assign[id]) || emptyPhotoRow();
    const own = (r.own === 0 || r.own === 1 || r.own === 2) ? r.own : (r.own === '0' || r.own === '1' || r.own === '2' ? +r.own : null);
    return { own, decoys: [parseDecoy(r.decoys && r.decoys[0]), parseDecoy(r.decoys && r.decoys[1])] };
  }
  function presentIds(s) { // 照片安排用：參加照片故事的人（不含主持人示範）
    return segRoster(s, 'photo');
  }
  function demoRow(s, id) {
    const r = ((s.settings && s.settings.demoAssign) || {})[id] || {};
    const own = (r.own === 0 || r.own === 1 || r.own === 2) ? r.own : null;
    return { own, decoys: [parseDecoy(r.decoys && r.decoys[0]), parseDecoy(r.decoys && r.decoys[1])] };
  }
  function photoAssignStatus(s) {
    const roster = presentIds(s);
    const assign = (s.settings && s.settings.photoAssign) || {};
    const issues = [];
    const used = {};
    const rows = {};
    const addUse = (key, rec) => { (used[key] = used[key] || []).push(rec); };
    roster.forEach(tid => {
      const row = assignRow(assign, tid);
      rows[tid] = row;
      if (row.own != null) addUse(pk(tid, row.own), { teller: tid, where: 'own' });
      row.decoys.forEach((d, i) => {
        if (!d) return;
        if (!roster.includes(d.owner)) issues.push({ level: 'error', teller: tid, text: `${nameOf(s, tid)} 的陪襯 ${i + 1} 不是今天出席的玩家` });
        else if (d.owner === tid) issues.push({ level: 'error', teller: tid, text: `${nameOf(s, tid)} 的陪襯 ${i + 1} 不能用自己的照片（本人照請在「本人照片」選）` });
        else addUse(pk(d.owner, d.slot), { teller: tid, where: 'decoy' + (i + 1) });
      });
      const d0 = row.decoys[0], d1 = row.decoys[1];
      if (d0 && d1 && d0.owner === d1.owner) issues.push({ level: 'error', teller: tid, text: `${nameOf(s, tid)} 的兩張陪襯都來自 ${nameOf(s, d0.owner)}，必須是兩位不同的玩家` });
      const filled = (row.own != null ? 1 : 0) + row.decoys.filter(Boolean).length;
      if (filled > 0 && filled < 3) issues.push({ level: 'warn', teller: tid, text: `${nameOf(s, tid)} 的安排還沒填完（本人 1 張 + 兩位不同玩家的陪襯）` });
      else if (filled === 0 && s.settings.photoMode === 'manual') issues.push({ level: 'info', teller: tid, text: `${nameOf(s, tid)} 尚未安排` });
    });
    Object.entries(used).forEach(([key, recs]) => {
      if (recs.length < 2) return;
      const parts = key.split(':'), owner = parts[0], slot = +parts[1];
      issues.push({ level: 'error', teller: recs[1].teller, key, text: `${nameOf(s, owner)} 的第 ${slot + 1} 張照片用了 ${recs.length} 次：` + recs.map(r => `${nameOf(s, r.teller)}（${r.where === 'own' ? '本人' : '陪襯'}）`).join('、') });
    });
    if (s.settings.photoOrderMode === 'manual') {
      const ord = (s.settings.photoOrder || []).filter(id => roster.includes(id));
      const missing = roster.filter(id => !ord.includes(id));
      if (missing.length) issues.push({ level: 'info', text: `上台順序還沒排進：${missing.map(id => nameOf(s, id)).join('、')}（可用「其餘自動補齊」，或進入遊戲時會依名單順序補在後面）` });
    }
    const hosts = segRoster(s, 'demo'); const drows = {};
    hosts.forEach(hid => {
      const row = demoRow(s, hid); drows[hid] = row;
      if (row.own != null) addUse(pk(hid, row.own), { teller: hid, where: 'own' });
      // 示範輪只用主持人自己的三張照片
      const hp = playerOf(s, hid); const hn = hp ? (hp.photos || []).filter(Boolean).length : 0;
      if (hn < 3) issues.push({ level: 'warn', teller: hid, text: `主持人 ${nameOf(s, hid)} 只有 ${hn} 張照片，示範輪需要主持人自己的 3 張照片，請到「角色名單與素材」補齊。` });
    });
    // 重新計算重複（示範輪只用主持人自己的照片計入重複；示範陪襯允許與正式輪重複）
    for (let i = issues.length - 1; i >= 0; i--) if (issues[i].key) issues.splice(i, 1);
    Object.entries(used).forEach(([key, recs]) => {
      if (recs.length < 2) return;
      const parts = key.split(':'), owner = parts[0], slot = +parts[1];
      issues.push({ level: 'error', teller: recs[1].teller, key, text: `${nameOf(s, owner)} 的第 ${slot + 1} 張照片用了 ${recs.length} 次：` + recs.map(r => `${nameOf(s, r.teller)}（${r.where === 'own' ? '本人' : '陪襯'}）`).join('、') });
    });
    const errors = issues.filter(i => i.level === 'error');
    const demoComplete = true; // 示範輪固定使用主持人自己的三張照片，不需要另外安排
    const complete = demoComplete && roster.length >= 3 && !errors.length && roster.every(tid => {
      const r = rows[tid];
      return r.own != null && r.decoys[0] && r.decoys[1] && r.decoys[0].owner !== r.decoys[1].owner && r.decoys[0].owner !== tid && r.decoys[1].owner !== tid;
    });
    return { issues, errors, rows, used, complete, roster, hosts, drows };
  }
  function autoFillPhotoAssign(s) {
    const roster = presentIds(s);
    if (roster.length < 3) return { ok: false, assign: {}, order: [], issues: [{ level: 'error', text: '出席不足 3 位，無法安排照片。' }] };
    const assign = {};
    roster.forEach(id => { assign[id] = assignRow(s.settings.photoAssign, id); });
    const hosts = segRoster(s, 'demo'); const demo = {};
    hosts.forEach(h => { demo[h] = demoRow(s, h); });
    const rowOf = tid => assign[tid] || demo[tid];
    const used = {};
    roster.forEach(tid => {
      const r = assign[tid];
      if (r.own != null && used[pk(tid, r.own)] == null) used[pk(tid, r.own)] = tid;
      r.decoys.forEach(d => { if (d && used[pk(d.owner, d.slot)] == null) used[pk(d.owner, d.slot)] = tid; });
    });
    hosts.forEach(h => {
      const r = demo[h];
      if (r.own != null && used[pk(h, r.own)] == null) used[pk(h, r.own)] = h;
      // 示範輪的陪襯可以和正式輪重複（正式輪已用完全部參加者照片），不佔用
    });
    const holes = [];
    hosts.forEach(tid => {
      const r = demo[tid];
      if (r.own == null) holes.push({ type: 'own', tid });
      r.decoys.forEach((d, i) => { if (d && !roster.includes(d.owner)) r.decoys[i] = null; }); // 陪襯稍後另外補（可與正式輪重複）
    });
    roster.forEach(tid => {
      const r = assign[tid];
      if (r.own == null) holes.push({ type: 'own', tid });
      r.decoys.forEach((d, i) => { if (!d) holes.push({ type: 'decoy', tid, i }); });
    });
    function remain(owner) { return [0, 1, 2].filter(slot => used[pk(owner, slot)] == null); }
    // 回溯搜尋：每次挑「可選最少」的空位先填（MRV），並限制步數；超過就換順序重試，避免卡住
    let budget = 0, exhausted = false;
    const done = holes.map(() => false);
    function candsFor(hole) {
      const r = rowOf(hole.tid);
      if (hole.type === 'own') return shuffle(remain(hole.tid)).map(slot => ({ owner: hole.tid, slot }));
      const other = r.decoys[1 - hole.i];
      const banned = {}; banned[hole.tid] = true; if (other) banned[other.owner] = true;
      const c = []; roster.forEach(owner => { if (!banned[owner]) remain(owner).forEach(slot => c.push({ owner, slot })); });
      return shuffle(c);
    }
    function solve(depth) {
      if (depth >= holes.length) return true;
      if (--budget < 0) { exhausted = true; return false; }
      let bi = -1, bc = null;
      for (let i = 0; i < holes.length; i++) {
        if (done[i]) continue;
        const c = candsFor(holes[i]);
        if (!bc || c.length < bc.length) { bi = i; bc = c; if (!c.length) break; }
      }
      if (!bc.length) return false;
      const hole = holes[bi], r = rowOf(hole.tid);
      done[bi] = true;
      for (const c of bc) {
        const k = pk(c.owner, c.slot);
        if (used[k] != null) continue;
        used[k] = hole.tid;
        if (hole.type === 'own') r.own = c.slot; else r.decoys[hole.i] = { owner: c.owner, slot: c.slot };
        if (solve(depth + 1)) return true;
        delete used[k];
        if (hole.type === 'own') r.own = null; else r.decoys[hole.i] = null;
        if (exhausted) break;
      }
      done[bi] = false;
      return false;
    }
    let filledOk = holes.length === 0;
    const snapAssign = clone(assign), snapUsed = clone(used);
    for (let attempt = 0; !filledOk && attempt < 40; attempt++) {
      budget = 3000; exhausted = false; done.fill(false);
      filledOk = solve(0);
      if (!filledOk) { // 還原後重試（保留原本指定的位置）
        Object.keys(assign).forEach(k => { assign[k] = clone(snapAssign[k]); });
        Object.keys(used).forEach(k => { delete used[k]; }); Object.assign(used, clone(snapUsed));
      }
    }

    hosts.forEach(h => { demo[h].decoys = [null, null]; }); // 示範輪只用主持人自己的三張照片
    let order = (s.settings.photoOrder || []).filter(id => roster.includes(id));
    order = order.concat(roster.filter(id => !order.includes(id)));
    const next = Object.assign(clone(s), { settings: Object.assign({}, s.settings, { photoAssign: assign, demoAssign: demo, photoOrder: s.settings.photoOrderMode === 'manual' ? order : (s.settings.photoOrder || []) }) });
    const status = photoAssignStatus(next);
    if (!filledOk || !status.complete) {
      const issues = status.issues.slice();
      if (!filledOk) issues.unshift({ level: 'error', text: '目前的指定互相衝突或剩餘照片不夠，無法自動補齊。請先修正紅色警告，再試一次。' });
      return { ok: false, assign, order, issues };
    }
    return { ok: true, assign, demo, order, issues: [] };
  }
  function buildPhotoPlan(roster) {
    const n = roster.length; if (n < 3) return null;
    const circle = shuffle(roster);
    const offs = shuffle(Array.from({ length: n - 1 }, (_, i) => i + 1)).slice(0, 2); // 兩個不同位移 → 陪襯照片來自兩位不同的玩家
    const slots = {}; roster.forEach(id => { slots[id] = shuffle([0, 1, 2]); });
    const plan = {};
    circle.forEach((st, k) => {
      const g1 = circle[(k + offs[0]) % n], g2 = circle[(k + offs[1]) % n];
      const cards = shuffle([{ owner: st, slot: slots[st][0], real: true }, { owner: g1, slot: slots[g1][1], real: false }, { owner: g2, slot: slots[g2][2], real: false }]);
      plan[st] = { cards, answer: cards.findIndex(c => c.real) };
    });
    return { plan, order: shuffle(roster) };
  }
  function planFromAssignment(s, roster, assign, orderMode, photoOrder) {
    if (!roster || roster.length < 3) return null;
    const rows = {};
    roster.forEach(id => { rows[id] = assignRow(assign, id); });
    if (roster.some(tid => { const r = rows[tid]; return r.own == null || !r.decoys[0] || !r.decoys[1]; })) return null;
    const plan = {};
    roster.forEach(tid => {
      const r = rows[tid];
      const cards = shuffle([
        { owner: tid, slot: r.own, real: true },
        { owner: r.decoys[0].owner, slot: r.decoys[0].slot, real: false },
        { owner: r.decoys[1].owner, slot: r.decoys[1].slot, real: false },
      ]);
      plan[tid] = { cards, answer: cards.findIndex(c => c.real) };
    });
    let order;
    if (orderMode === 'manual') {
      const pref = (photoOrder || []).filter(id => roster.includes(id));
      order = pref.concat(roster.filter(id => !pref.includes(id)));
    } else order = shuffle(roster);
    return { plan, order };
  }
  function buildPhotoPlanFromSettings(s, roster) {
    const full = roster || baseRoster(s);
    const pt = partOf(s);
    roster = full.filter(id => !pt.photoHost.includes(id));
    const hosts = full.filter(id => pt.photoHost.includes(id));
    if (roster.length < 3) return null;
    const st = s.settings || {};
    let res, demoAssign = st.demoAssign || {};
    if (st.photoMode !== 'manual') res = buildPhotoPlan(roster);
    else {
      const status = photoAssignStatus(s);
      let assign = st.photoAssign, order = st.photoOrder;
      if (!status.complete) {
        const filled = autoFillPhotoAssign(s);
        if (!filled.ok) return null;
        assign = filled.assign; order = filled.order; demoAssign = filled.demo || demoAssign;
      }
      res = planFromAssignment(s, roster, assign, st.photoOrderMode, order);
    }
    if (!res) return null;
    if (hosts.length) {
      const used = new Set();
      Object.values(res.plan).forEach(pl => pl.cards.forEach(c => used.add(pk(c.owner, c.slot))));
      const demos = [];
      hosts.forEach(h => {
        let cards = null;
        const dr = demoRow({ settings: { demoAssign } }, h);
        const hp = playerOf(s, h); const hcount = hp ? (hp.photos || []).filter(Boolean).length : 0;
        if (hcount >= 3) {
          const story = dr.own != null ? dr.own : pick([0, 1, 2]); // 主持人要講的那一張
          cards = shuffle([0, 1, 2].map(k => ({ owner: h, slot: k, real: k === story })));
        }
        if (cards) { cards.forEach(c => used.add(pk(c.owner, c.slot))); res.plan[h] = { cards, answer: cards.findIndex(c => c.real), demo: true }; demos.push(h); }
      });
      res.order = demos.concat(res.order); res.demos = demos;
    }
    return res;
  }

  const rpsRoster = g => (g.rps && g.rps.roster) || g.roster;
  /* 名次：已清空手牌的人依清空順序（同輪一起清空＝同名次）；直接結算時剩下的人依剩餘手牌少→多，同張數同名次。
     並列採標準競賽排名（1,2,2,4），並列的人都拿並列中最好名次的分數；最後一名（若並列則全部）+最後一名分數。 */
  function finalizeRps(s) {
    const r = s.game.rps; if (!r || !r.ended) return;
    const rp = rpsRoster(s.game), n = rp.length;
    let batches = r.batches;
    if (!batches) { batches = r.finishOrder.map(id => [id]); } // 舊資料
    const ranks = {}, pts = {};
    let ahead = 0; const groups = [];
    batches.forEach(b => { const rank = ahead + 1; b.forEach(id => { ranks[id] = rank; }); groups.push({ rank, ids: b.slice() }); ahead += b.length; });
    const lastRank = groups.length ? groups[groups.length - 1].rank : 0;
    rp.forEach(id => { if (ranks[id] == null) return; pts[id] = (n > 1 && ranks[id] === lastRank) ? s.settings.lastPlacePts : rpsPointsFor(ranks[id], n, s.settings); });
    r.ranks = ranks; r.pts = pts; r.lastGroup = groups.length ? groups[groups.length - 1].ids.slice() : [];
  }
  function rpsStandings(s) { // 依名次排序的列表（顯示用）
    const r = s.game.rps; if (!r) return [];
    const sc = computeScores(s); const rp = rpsRoster(s.game);
    return rp.filter(id => r.finishOrder.includes(id)).map(id => ({ id, rank: sc[id].rpsRank, pts: sc[id].rps, tied: sc[id].rpsTied, cards: cardsLeft(r.hands[id]), forced: !!(r.forced && r.forced.order.includes(id)) }))
      .sort((a, b) => (a.rank || 99) - (b.rank || 99) || r.finishOrder.indexOf(a.id) - r.finishOrder.indexOf(b.id));
  }

  /* ---------- 動作 ---------- */
  const LABELS = {
    PRIZE_ADD: '記錄獎品彈珠', PRIZE_SUB: '減少獎品彈珠', START_EVENT: '開始活動', GOTO: '切換階段', INTRO_GO: '切換登場角色', RPS_MATCH: '抽出對戰', RPS_PICK: '登記出牌', RPS_REVEAL: '公布對戰結果', RPS_CANCEL: '取消這場對戰', RPS_FORCE_END: '直接結算消牌戰',
    PHOTO_NEXT: '抽出說故事的人', PHOTO_FLIP: '翻開照片', PHOTO_GUESS: '勾選猜對', PHONE_ANS: '手機作答', PHONE_LOCK: '鎖定手機答案', PHONE_APPLY: '套用手機答案', PHOTO_SETTLE: '揭曉並結算照片', PHOTO_REPLAN: '重新套用照片安排', GACHA_SPIN: '轉動扭蛋', GACHA_MEME: '揭曉迷因', GACHA_CONFIRM: '確認交接',
    JUDGE_CONFIRM: '確認評級', JUDGE_SPOT: '大螢幕顯示評級', AWARD_SET: '選擇特別獎得主', AWARD_REVEAL: '揭曉特別獎', AWARD_MUSIC: '播放特別獎音樂', AWARD_STOP: '停止特別獎音樂', LINEUP_GO: '上場名單切換',
  };
  const NOT_UNDOABLE = new Set(['PHONE_ANS', 'UI_ROOM', 'BGM_TOGGLE', 'BGM_NEXT', 'BGM_VOL', 'VIDEO', 'BGM', 'UI_SCOREBOARD', 'UI_SKIP', 'UI_ZOOM', 'GACHA_SKIP']);

  function autoIntroBgm(s) { // 角色登場：自動播放目前角色的出場音樂（沒有音樂就停止）
    const g = s.game; if (!g.intro || g.phase !== 'intro') return;
    const id = g.roster[g.intro.idx]; const p = playerOf(s, id);
    const seq = ((g.bgm && g.bgm.seq) || 0) + 1;
    g.bgm = (s.settings.introAutoBgm !== false && p && p.bgm) ? { id, playing: true, seq } : null;
  }
  function initPhase(s, phase) {
    const g = s.game, roster = g.roster;
    if (phase === 'intro' && !g.intro) g.intro = { idx: 0 };
    if ((phase === 'rps' || phase === 'rpsResult') && !g.rps) {
      const rp = roster.filter(id => !partOf(s).rpsOut.includes(id));
      g.rps = { roster: rp, hands: Object.fromEntries(rp.map(id => [id, { R: 1, S: 1, P: 1 }])), apps: Object.fromEntries(rp.map(id => [id, 0])), match: null, round: 0, finishOrder: [], batches: [], ranks: null, pts: null, log: [], ended: rp.length <= 1, forced: null };
      if (rp.length === 1) g.rps.finishOrder = rp.slice();
      if (rp.length <= 1) finalizeRps(s);
    }
    if (phase === 'photo' && !g.photo) {
      const b = buildPhotoPlanFromSettings(s, roster);
      g.photo = { plan: b ? b.plan : null, order: b ? b.order : [], demos: b && b.demos ? b.demos : [], roster: roster.filter(id => !partOf(s).photoHost.includes(id)), cur: -1, flipped: [false, false, false], guesses: {}, settled: false, rounds: [], phone: { answers: {}, locked: false } };
    }
    if (phase === 'gacha' && !g.gacha) {
      const gr = roster.filter(id => !partOf(s).giftOut.includes(id));
      const A = gr.length ? pick(gr) : null;
      g.gacha = { roster: gr, A, cur: A, round: 1, drawn: [], pending: null, exchanges: [], done: gr.length < 2 };
    }
    if ((phase === 'judge' || phase === 'awards' || phase === 'lineup') && !g.judge) {
      g.judge = { ratings: {}, seq: 0, spot: null, suspense: -1, music: null, musicSeq: 0, awards: s.settings.awardNames.map(() => ({ winner: null, revealed: false })), focus: -1 };
    }
    if (phase === 'lineup' && !g.lineup) g.lineup = { idx: -1, prizes: {} };
    if (phase === 'video' && !g.video) g.video = { status: 'idle', seq: 0 };
  }

  // 回傳新的 state，或 null（不合法/重複的操作 → 不做事，達到防連點）
  function reduce(state, a) {
    const s = clone(state), g = s.game, st = s.settings;
    switch (a.type) {
      case 'START_EVENT': {
        const roster = s.players.filter(p => p.present).map(p => p.id);
        if (!roster.length) return null;
        s.game = { phase: 'title', roster, started: true, startedAt: nowFn(), bgm: null };
        return s;
      }
      case 'GOTO': {
        if (!g.started || !PHASE_NAME[a.phase] || g.phase === a.phase) return null;
        initPhase(s, a.phase); g.phase = a.phase; g.bgm = null; s.ui.zoom = null;
        if (a.phase === 'intro') autoIntroBgm(s);
        if (g.judge && g.phase !== 'awards') { g.judge.suspense = -1; if (g.judge.music && g.judge.music.on) { g.judge.musicSeq = (g.judge.musicSeq || 0) + 1; g.judge.music = Object.assign({}, g.judge.music, { on: false, fade: true, seq: g.judge.musicSeq }); } }
        if (a.phase === 'video') { g.video.status = a.autoplay ? 'playing' : g.video.status; if (a.autoplay) g.video.seq++; }
        return s;
      }
      case 'VIDEO': {
        if (g.phase !== 'video') return null; const v = g.video;
        if (a.cmd === 'play') { if (v.status === 'playing') return null; if (v.status === 'ended' || v.status === 'idle') v.seq++; v.status = 'playing'; }
        else if (a.cmd === 'pause') { if (v.status !== 'playing') return null; v.status = 'paused'; }
        else if (a.cmd === 'replay') { v.status = 'playing'; v.seq++; }
        else if (a.cmd === 'skip' || a.cmd === 'ended') { if (v.status === 'ended') return null; if (a.cmd === 'ended' && a.seq != null && a.seq !== v.seq) return null; v.status = 'ended'; }
        else return null;
        return s;
      }
      case 'INTRO_GO': {
        if (g.phase !== 'intro') return null; const i = a.idx;
        if (i < 0 || i >= g.roster.length || i === g.intro.idx) return null;
        g.intro.idx = i; g.bgm = null; autoIntroBgm(s); return s;
      }
      case 'BGM': { // 切換專屬 BGM（同時間只會有一首）
        if (g.phase !== 'intro') return null;
        const id = g.roster[g.intro.idx]; if (a.id && a.id !== id) return null;
        g.bgm = (g.bgm && g.bgm.id === id && g.bgm.playing) ? { id, playing: false, seq: g.bgm.seq } : { id, playing: true, seq: ((g.bgm && g.bgm.seq) || 0) + 1 };
        return s;
      }
      case 'RPS_MATCH': {
        const r = g.rps; if (g.phase !== 'rps' || r.ended) return null;
        if (r.match && !r.match.revealed) return null;
        const alive = rpsRoster(g).filter(id => !r.finishOrder.includes(id));
        if (alive.length < 2) return null;
        const minA = Math.min(...alive.map(id => r.apps[id]));
        const low = shuffle(alive.filter(id => r.apps[id] === minA));
        let pair;
        if (low.length >= 2) pair = low.slice(0, 2);
        else { const rest = alive.filter(id => id !== low[0]); const m2 = Math.min(...rest.map(id => r.apps[id])); pair = [low[0], pick(rest.filter(id => r.apps[id] === m2))]; }
        pair = shuffle(pair);
        r.round++; pair.forEach(id => r.apps[id]++);
        r.match = { round: r.round, a: pair[0], b: pair[1], picks: { a: null, b: null }, revealed: false, result: null };
        return s;
      }
      case 'RPS_PICK': {
        const r = g.rps; if (g.phase !== 'rps' || !r.match || r.match.revealed) return null;
        const side = a.side === 'b' ? 'b' : 'a'; const pid = r.match[side];
        if (a.card !== null && (!CARDS[a.card] || r.hands[pid][a.card] < 1)) return null;
        if (r.match.picks[side] === a.card) return null;
        r.match.picks[side] = a.card; return s;
      }
      case 'RPS_CANCEL': {
        const r = g.rps; if (g.phase !== 'rps' || !r.match || r.match.revealed) return null;
        r.apps[r.match.a]--; r.apps[r.match.b]--; r.round--; r.match = null; return s;
      }
      case 'RPS_REVEAL': {
        const r = g.rps; const m = r && r.match; if (g.phase !== 'rps' || !m || m.revealed || !m.picks.a || !m.picks.b) return null;
        const ca = m.picks.a, cb = m.picks.b; let outcome;
        if (ca === cb) { outcome = 'tie'; r.hands[m.a][ca]--; r.hands[m.b][cb]--; }
        else if (BEATS[ca] === cb) { outcome = 'a'; r.hands[m.a][ca]--; }
        else { outcome = 'b'; r.hands[m.b][cb]--; }
        r.batches = r.batches || [];
        let cleared = [m.a, m.b].filter(id => cardsLeft(r.hands[id]) === 0);
        const drawOrder = false; // 同輪清空 → 同名次（不再抽籤）
        if (cleared.length) r.batches.push(cleared.slice());
        cleared.forEach(id => r.finishOrder.push(id));
        const alive = rpsRoster(g).filter(id => !r.finishOrder.includes(id));
        let lastAuto = null;
        if (alive.length === 1) { lastAuto = alive[0]; r.finishOrder.push(alive[0]); r.batches.push([alive[0]]); }
        if (alive.length <= 1) r.ended = true;
        if (r.ended) finalizeRps(s);
        const ranks = {}; rpsRoster(g).forEach(id => { if (r.ranks && r.ranks[id] != null) ranks[id] = r.ranks[id]; });
        if (!r.ranks) { // 進行中：已清空的人先顯示目前名次
          let ahead = 0; r.batches.forEach(b => { b.forEach(id => { ranks[id] = ahead + 1; }); ahead += b.length; });
        }
        m.revealed = true; m.result = { outcome, cleared, drawOrder, ranks, lastAuto };
        r.log.push({ round: m.round, a: m.a, b: m.b, ca, cb, outcome, cleared, drawOrder });
        return s;
      }
      case 'RPS_FORCE_END': { // 主持人「直接結算」：剩下的人依剩餘手牌少→多排名，同張數 → 同名次、同分
        const r = g.rps; if (g.phase !== 'rps' || r.ended) return null;
        if (r.match && !r.match.revealed) { r.apps[r.match.a]--; r.apps[r.match.b]--; r.round--; }
        r.match = null; r.batches = r.batches || [];
        const alive = rpsRoster(g).filter(id => !r.finishOrder.includes(id));
        const ordered = alive.slice().sort((x, y) => cardsLeft(r.hands[x]) - cardsLeft(r.hands[y]) || rpsRoster(g).indexOf(x) - rpsRoster(g).indexOf(y));
        const startRank = r.finishOrder.length + 1;
        let cur = null, curCards = null;
        ordered.forEach(id => { const c = cardsLeft(r.hands[id]); if (cur && c === curCards) cur.push(id); else { cur = [id]; curCards = c; r.batches.push(cur); } r.finishOrder.push(id); });
        r.ended = true; r.forced = { startRank, order: ordered, cards: Object.fromEntries(ordered.map(id => [id, cardsLeft(r.hands[id])])) };
        finalizeRps(s);
        return s;
      }
      case 'PHOTO_REPLAN': {
        if (g.phase !== 'photo' || !g.photo) return null;
        if (g.photo.cur >= 0 || (g.photo.rounds && g.photo.rounds.length)) return null;
        const b = buildPhotoPlanFromSettings(s, g.roster);
        if (!b) return null;
        g.photo = { plan: b.plan, order: b.order, demos: b.demos || [], roster: g.roster.filter(id => !partOf(s).photoHost.includes(id)), cur: -1, flipped: [false, false, false], guesses: {}, settled: false, rounds: [], phone: { answers: {}, locked: false } };
        s.ui.zoom = null; return s;
      }
      case 'PHOTO_NEXT': {
        const p = g.photo; if (g.phase !== 'photo' || !p.plan) return null;
        if (p.cur >= 0 && !p.settled) return null; if (p.cur >= p.order.length - 1) return null;
        p.cur++; p.flipped = [false, false, false]; p.guesses = {}; p.settled = false; p.phone = { answers: {}, locked: false }; s.ui.zoom = null; return s;
      }
      case 'PHOTO_FLIP': {
        const p = g.photo; if (g.phase !== 'photo' || p.cur < 0 || p.settled || p.flipped[a.i] || a.i < 0 || a.i > 2) return null;
        p.flipped[a.i] = true; return s;
      }
      case 'PHOTO_GUESS': {
        const p = g.photo; if (g.phase !== 'photo' || p.cur < 0 || p.settled) return null;
        if (!photoEligible(s, a.id)) return null;
        if (!!p.guesses[a.id] === !!a.val) return null;
        if (a.val) p.guesses[a.id] = true; else delete p.guesses[a.id];
        return s;
      }
      case 'PHONE_ANS': { // 手機作答（可在鎖定前更改）
        const p = g.photo; if (g.phase !== 'photo' || !p || p.cur < 0 || p.settled) return null;
        p.phone = p.phone || { answers: {}, locked: false };
        if (p.phone.locked) return null;
        const teller = p.order[p.cur]; if (a.id === teller || !g.roster.includes(a.id)) return null;
        const c = a.c; if (!(c === 0 || c === 1 || c === 2) || !p.flipped[c]) return null;
        const cur = p.phone.answers[a.id]; if (cur && cur.c === c) return null;
        p.phone.answers[a.id] = { c, at: a.at || Date.now() }; return s;
      }
      case 'PHONE_LOCK': case 'PHONE_APPLY': { // 鎖定手機答案／依手機答案勾選猜對的人（可撤銷）
        const p = g.photo; if (g.phase !== 'photo' || !p || p.cur < 0 || p.settled) return null;
        p.phone = p.phone || { answers: {}, locked: false };
        if (a.type === 'PHONE_LOCK') { if (!!p.phone.locked === !!a.val) return null; p.phone.locked = !!a.val; if (!a.val) return s; }
        applyPhoneAnswers(s); return s;
      }
      case 'PHOTO_SETTLE': {
        const p = g.photo; if (g.phase !== 'photo' || p.cur < 0 || p.settled || !p.flipped.every(Boolean)) return null;
        const teller = p.order[p.cur], plan = p.plan[teller];
        p.phone = p.phone || { answers: {}, locked: false };
        if (!p.phone.locked && Object.keys(p.phone.answers).length) { applyPhoneAnswers(s); p.phone.locked = true; } // 沒鎖定就結算：先依手機答案勾選
        const correct = Object.keys(p.guesses).filter(id => p.guesses[id]);
        const demo = !!plan.demo;
        const awarded = demo ? [] : correct.filter(id => photoEligible(s, id));
        p.settled = true;
        p.rounds.push({ teller, answer: plan.answer, cards: plan.cards, correct, awarded, pts: st.photoPts, demo, phone: p.phone ? clone(p.phone.answers) : {} });
        return s;
      }
      case 'GACHA_SPIN': {
        const q = g.gacha; if (g.phase !== 'gacha' || q.done || q.pending) return null;
        const pool = (q.roster || g.roster).filter(id => id !== q.A && id !== q.cur && !q.drawn.includes(id));
        const target = pool.length ? pick(pool) : q.A;
        q.pending = { target, round: q.round, at: nowFn(), skip: false, meme: false };
        s.ui.zoom = null; return s;
      }
      case 'GACHA_SKIP': { const q = g.gacha; if (!q || !q.pending || q.pending.skip) return null; q.pending.skip = true; return s; }
      case 'GACHA_MEME': { const q = g.gacha; if (g.phase !== 'gacha' || !q.pending || q.pending.meme) return null; q.pending.meme = true; q.pending.skip = true; return s; }
      case 'GACHA_CONFIRM': {
        const q = g.gacha; if (g.phase !== 'gacha' || !q.pending) return null;
        const t = q.pending.target;
        q.exchanges.push({ round: q.round, drawer: q.cur, giver: t, receiver: q.cur });
        q.pending = null; s.ui.zoom = null;
        if (t === q.A) { q.done = true; }
        else { q.drawn.push(t); q.cur = t; q.round++; }
        return s;
      }
      case 'JUDGE_CONFIRM': {
        if (!['judge', 'awards', 'lineup'].includes(g.phase)) return null;
        const j = g.judge; if (!g.roster.includes(a.id) || !inGift(s, a.id) || TIER_INDEX[a.tier] == null) return null;
        const cur = j.ratings[a.id];
        if (cur && cur.tier === a.tier) return null; // 同等級重複確認 → 不重複加分也不改順序
        j.seq++; j.ratings[a.id] = { tier: a.tier, seq: j.seq, edited: !!cur }; j.spot = a.id;
        return s;
      }
      case 'JUDGE_SPOT': { const j = g.judge; if (!j || j.spot === a.id) return null; j.spot = a.id; return s; }
      case 'AWARD_SET': {
        const j = g.judge; if (!j || a.i < 0 || a.i >= j.awards.length) return null;
        const w = a.id || null; if (w && (!g.roster.includes(w) || !inGift(s, w))) return null; if (j.awards[a.i].winner === w) return null;
        j.awards[a.i].winner = w; if (!w) j.awards[a.i].revealed = false;
        if (j.suspense === a.i) { j.suspense = -1; if (j.music && j.music.i === a.i) j.musicSeq = (j.musicSeq || 0) + 1; j.music = Object.assign({}, j.music, { on: false, fade: true, seq: j.musicSeq }); }
        return s;
      }
      case 'AWARD_MUSIC': { // 先播放這個獎的音樂：大螢幕進入懸念畫面（不顯示得主）
        const j = g.judge; if (!j || g.phase !== 'awards') return null; const aw = j.awards[a.i];
        if (!aw || !aw.winner || aw.revealed) return null;
        if (j.suspense === a.i && j.music && j.music.on && j.music.i === a.i) return null;
        j.musicSeq = (j.musicSeq || 0) + 1;
        j.suspense = a.i; j.music = { i: a.i, seq: j.musicSeq, on: true, fade: false };
        return s;
      }
      case 'AWARD_STOP': { // 停止音樂（懸念畫面保留）
        const j = g.judge; if (!j || !j.music || !j.music.on) return null;
        j.musicSeq = (j.musicSeq || 0) + 1; j.music = Object.assign({}, j.music, { on: false, fade: true, seq: j.musicSeq });
        return s;
      }
      case 'AWARD_REVEAL': {
        const j = g.judge; if (!j || g.phase !== 'awards') return null; const aw = j.awards[a.i];
        if (!aw || !aw.winner) return null; if (aw.revealed && j.focus === a.i) return null;
        const keep = j.suspense === a.i && j.music && j.music.on && j.music.i === a.i; // 已在播這個獎的音樂 → 不重播
        aw.revealed = true; j.focus = a.i; j.suspense = -1;
        if (!keep) { j.musicSeq = (j.musicSeq || 0) + 1; j.music = { i: a.i, seq: j.musicSeq, on: true, fade: false }; }
        return s;
      }
      case 'PRIZE_ADD': case 'PRIZE_SUB': {
        if (g.phase !== 'lineup' || !g.lineup) return null;
        if (!PRIZE_COLORS.some(c => c.key === a.color) || !g.roster.includes(a.id)) return null;
        const pr = g.lineup.prizes = g.lineup.prizes || {}; const row = pr[a.id] = pr[a.id] || {};
        const cur = row[a.color] || 0;
        if (a.type === 'PRIZE_SUB') { if (cur <= 0) return null; row[a.color] = cur - 1; }
        else row[a.color] = cur + 1;
        return s;
      }
      case 'LINEUP_GO': {
        if (g.phase !== 'lineup') return null; const n = g.roster.length;
        const i = Math.max(-1, Math.min(n - 1, a.idx)); if (i === g.lineup.idx) return null; g.lineup.idx = i; return s;
      }
      case 'UI_ROOM': { if (!a.room || s.ui.room === a.room) return null; s.ui.room = a.room; return s; }
      case 'BGM_TOGGLE': { s.ui.bgmPaused = !s.ui.bgmPaused; return s; }
      case 'BGM_NEXT': { s.ui.bgmNextSeq = (s.ui.bgmNextSeq || 0) + 1; return s; }
      case 'BGM_VOL': { const v = Math.max(0, Math.min(1, +a.val)); s.settings.bgm = Object.assign({ volume: 0.7, groups: {} }, s.settings.bgm, { volume: isNaN(v) ? 0.7 : v }); return s; }
      case 'UI_SCOREBOARD': { s.ui.scoreboard = a.val == null ? !s.ui.scoreboard : !!a.val; return s; }
      case 'UI_SKIP': { s.ui.skip = (s.ui.skip || 0) + 1; return s; }
      case 'UI_ZOOM': {
        s.ui = s.ui || { scoreboard: false, skip: 0, zoom: null };
        const cur = s.ui.zoom;
        if (!a.kind) { if (!cur) return null; s.ui.zoom = null; return s; }
        if (a.kind === 'photo') {
          const p = g.photo, i = +a.i;
          if (g.phase !== 'photo' || !p || p.cur < 0 || i < 0 || i > 2 || !p.flipped[i]) return null;
          if (cur && cur.kind === 'photo' && cur.i === i) { s.ui.zoom = null; return s; }
          s.ui.zoom = { kind: 'photo', i }; return s;
        }
        if (a.kind === 'meme') {
          const q = g.gacha;
          if (g.phase !== 'gacha' || !q || !q.pending || !q.pending.meme) return null;
          if (cur && cur.kind === 'meme') { s.ui.zoom = null; return s; }
          s.ui.zoom = { kind: 'meme' }; return s;
        }
        return null;
      }
    }
    return null;
  }
  function applyPhoneAnswers(s) { // 手機答案 → 猜對名單（只對可計分的人；示範輪不計分所以不會勾）
    const p = s.game.photo; const teller = p.order[p.cur], plan = p.plan[teller]; const ans = (p.phone && p.phone.answers) || {};
    s.game.roster.forEach(id => { if (!photoEligible(s, id) || !ans[id]) return; if (ans[id].c === plan.answer) p.guesses[id] = true; else delete p.guesses[id]; });
  }
  function photoEligible(s, id) {
    const p = s.game.photo; if (!p || p.cur < 0) return false;
    const teller = p.order[p.cur]; if (id === teller || !s.game.roster.includes(id)) return false;
    if (p.plan[teller].demo) return false; // 主持人示範輪不計分
    if (partOf(s).photoHost.includes(id)) return false; // 主持人不參與猜分
    const parts = p.roster || s.game.roster.filter(x => !partOf(s).photoHost.includes(x));
    if (!parts.includes(id)) return false;
    if (!s.settings.decoyCanScore && p.plan[teller].cards.some(c => c.owner === id)) return false;
    return true;
  }
  function decoyOwners(s) { const p = s.game.photo; if (!p || p.cur < 0) return []; const t = p.order[p.cur]; return p.plan[t].cards.filter(c => !c.real).map(c => c.owner); }

  /* 帶撤銷紀錄的 dispatch：ctx = { state, undo: [{label, game}] } */
  function dispatch(ctx, action) {
    const next = reduce(ctx.state, action);
    if (!next) return false;
    if (!NOT_UNDOABLE.has(action.type)) {
      ctx.undo.push({ label: LABELS[action.type] || action.type, game: ctx.state.game });
      if (ctx.undo.length > 150) ctx.undo.shift();
    }
    ctx.state = next; return true;
  }
  function undo(ctx) {
    const u = ctx.undo.pop(); if (!u) return false;
    ctx.state = Object.assign(clone(ctx.state), { game: clone(u.game) }); return u.label;
  }

  const api = { TIERS, TIER_INDEX, DEFAULT_AWARDS, CARDS, PHASES, PHASE_NAME, START_COLORS, setRandom, setNow, mulberry32, shuffle, clone, defaultSettings, demoPlayers, demoState, emptyGame,
    PRIZE_COLORS, prizeOf, prizeTotal, prizeSummary, applyPhoneAnswers, nameOf, playerOf, cardsLeft, rpsPointsFor, marblesFor, computeScores, lineup, setupWarnings, missingOf, partOf, baseRoster, segRoster, inGift, rpsRoster, rpsStandings, demoRow, buildPhotoPlan, buildPhotoPlanFromSettings, planFromAssignment, photoAssignStatus, autoFillPhotoAssign, assignRow, presentIds, pk, reduce, dispatch, undo, photoEligible, decoyOwners, LABELS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Core = api;
})(typeof window !== 'undefined' ? window : globalThis);
