/* 大螢幕畫面（大螢幕視窗、主持預覽、單螢幕模式共用） */
(function () {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const GACHA_MS = 3400;
  const BALL_COLORS = ['#ff4d6d', '#ffd166', '#5ef38c', '#6fc3ff', '#b78cff', '#ff9f43', '#f15bb5', '#00d2d3'];

  function imgTag(ref, alt) { return ref ? `<img data-ref="${esc(ref)}" alt="${esc(alt || '')}">` : `<div class="noimg">${esc(alt || '未匯入')}</div>`; }
  function avBox(s, id, extra) { const p = Core.playerOf(s, id) || {}; return `<div class="av-box ${extra || ''}">${p.avatar ? imgTag(p.avatar, p.name) : `<div class="noimg">${esc((p.name || '?').slice(-2))}</div>`}</div>`; }
  const nm = (s, id) => esc(Core.nameOf(s, id));
  // 大螢幕只顯示剩餘手牌張數（不透露用過哪些牌型）；主持畫面仍用 handHtml 顯示完整手牌
  const leftHtml = h => { const n = Core.cardsLeft(h || {}); return `<div class="left-count ${n === 0 ? 'zero' : ''}">剩 <b>${n}</b> 張</div>`; };
  const rpsRankOf = (r, id) => { if (r.ranks && r.ranks[id] != null) return r.ranks[id]; let ahead = 0; for (const b of (r.batches || [])) { if (b.includes(id)) return ahead + 1; ahead += b.length; } const i = r.finishOrder.indexOf(id); return i < 0 ? null : i + 1; };
  const handHtml = h => `<div class="hand">${['R', 'S', 'P'].map(c => `<span class="${h && h[c] > 0 ? '' : 'used'}">${Core.CARDS[c].icon}</span>`).join('')}</div>`;
  const tierOf = k => Core.TIERS[Core.TIER_INDEX[k]];
  const stamp = (k, cls) => { const t = tierOf(k); return t ? `<span class="stamp ${cls || ''}" style="color:${t.color}">${esc(t.name)}</span>` : ''; };
  const colorChip = c => `<span class="colorchip ${c}"><i></i>${Core.START_COLORS[c]}</span>`;

  function scene(s, now) {
    const g = s.game, st = s.settings;
    if (!g.started) return { key: 'idle', html: `<div class="kicker">🎄 MERRY CHRISTMAS 🎄</div><h1 class="mega gold title-glow">${esc(st.title)}</h1><div class="sub">主持人準備中…</div>` };
    switch (g.phase) {
      case 'title': case 'video':
        return { key: 'title', html: `${stars()}<div class="kicker">🎄 MERRY CHRISTMAS 🎄</div><h1 class="mega gold title-glow">${esc(st.title)}</h1><div class="sub">今晚的主角們，準備好了嗎？</div>` };
      case 'intro': {
        const id = g.roster[g.intro.idx]; const p = Core.playerOf(s, id) || {};
        return { key: 'intro' + id, html: `<div class="spotlight"></div><div class="count-tag">角色登場 ${g.intro.idx + 1} / ${g.roster.length}</div>
          <div class="intro-card"><div class="face av-box" data-click="bgm">${p.avatar ? imgTag(p.avatar, p.name) : '<div class="noimg">未匯入大頭照</div>'}</div></div>
          <div class="role-name gold">${esc(p.name)}</div><div class="bgm-hint" id="bgmHint">${p.bgm ? '點大頭照播放專屬 BGM' : ''}</div>` };
      }
      case 'wall':
        return { key: 'wall', html: `<div class="hdr">全員角色合照牆</div><h1 class="big gold">今晚的 ${g.roster.length} 位主角全員到齊！</h1>
          <div class="wall ${g.roster.length <= 8 ? 'n-few' : ''}">${g.roster.map((id, i) => `<div class="pcard" style="animation-delay:${i * 0.08}s">${avBox(s, id)}<div class="nm">${nm(s, id)}</div></div>`).join('')}</div>` };
      case 'rps': return rpsScene(s);
      case 'rpsResult': {
        const list = Core.rpsStandings(s), n = list.length;
        const lastIds = (g.rps.lastGroup || []);
        const rows = list.map((o, i) => `<div class="rank-row ${lastIds.includes(o.id) && n > 1 ? 'lastp' : ''}" style="animation-delay:${i * .06}s"><div class="no">${o.rank}</div>${avBox(s, o.id)}<div class="nm">${nm(s, o.id)}${o.tied ? ' <span class="small" style="color:#ffe08a">並列</span>' : ''}${lastIds.includes(o.id) && n > 1 ? ' <span class="small" style="color:#ff9a9a">最後一名</span>' : ''}</div><div class="pts">+${o.pts}</div></div>`);
        const half = Math.ceil(rows.length / 2);
        const ordered = []; for (let i = 0; i < half; i++) { ordered.push(rows[i]); if (rows[i + half]) ordered.push(rows[i + half]); }
        const skipped = g.roster.filter(id => !Core.rpsRoster(g).includes(id));
        return { key: 'rpsResult', html: `<div class="hdr">剪刀石頭布消牌戰</div><h1 class="big gold">消牌戰結算</h1><div class="rank-grid">${ordered.join('')}</div><div class="rank-rule">名次規則：先清空手牌的人排名在前；同一輪一起清空＝同名次。直接結算時，剩下的人剩餘手牌少的在前，張數相同＝同名次。並列採 1、2、2、4，並列者同分。${skipped.length ? `　不參加：${skipped.map(id => nm(s, id)).join('、')}` : ''}</div>` };
      }
      case 'photo': return photoScene(s);
      case 'gacha': return gachaScene(s, now);
      case 'unbox': {
        const q = g.gacha;
        return { key: 'unbox', html: `${stars()}<h1 class="mega gold title-glow">🎁 一起拆禮物！</h1><div class="sub">交換接力完成，大家一起打開吧</div>
          <div class="ring">${q.exchanges.map(e => `<div class="ex">${avBox(s, e.giver)}<b>${nm(s, e.giver)}</b> 🎁➜ ${avBox(s, e.receiver)}<b>${nm(s, e.receiver)}</b></div>`).join('')}</div>` };
      }
      case 'judge': return judgeScene(s);
      case 'awards': return awardScene(s);
      case 'lineup': return lineupScene(s);
      case 'end': return { key: 'end', html: `${stars()}<div class="kicker">🎄 MERRY CHRISTMAS 🎄</div><h1 class="mega gold title-glow">${esc(st.title)}・活動結束</h1><div class="sub">謝謝大家！聖誕快樂 🎅</div>` };
    }
    return { key: 'none', html: '' };
  }
  function stars() { let h = ''; for (let i = 0; i < 10; i++) h += `<span class="star" style="left:${(i * 37 + 7) % 95}%;top:${(i * 53 + 11) % 85}%;animation-delay:${i * .3}s">✦</span>`; return h; }

  function rpsScene(s) {
    const g = s.game, r = g.rps, m = r.match;
    const mini = `<div class="mini-board">${Core.rpsRoster(g).map(id => { const rank = r.finishOrder.indexOf(id); return `<div class="m ${rank >= 0 ? 'done' : ''}">${avBox(s, id)}<b>${nm(s, id)}</b>${rank >= 0 ? `<span class="rank-badge">第${rpsRankOf(r, id)}名</span>` : leftHtml(r.hands[id])}</div>`; }).join('')}</div>`;
    if (!m) {
      const board = `<div class="board big">${Core.rpsRoster(g).map(id => { const rank = r.finishOrder.indexOf(id); return `<div class="cell ${rank >= 0 ? 'done' : ''}">${avBox(s, id)}<div><div class="nm">${nm(s, id)}</div>${rank >= 0 ? `<div class="rank-badge">第 ${rpsRankOf(r, id)} 名</div>` : leftHtml(r.hands[id])}</div></div>`; }).join('')}</div>`;
      let extra = '';
      if (r.forced) extra = `<div class="banner">主持人直接結算：剩下的人依剩餘手牌由少到多排名，張數相同同名次</div>`;
      return { key: 'rps-board-' + r.finishOrder.length + (r.ended ? 'e' : ''), html: `<div class="hdr">剪刀石頭布消牌戰</div><h1 class="big gold" style="margin-bottom:calc(var(--u)*2)">${r.ended ? '消牌戰結束！' : '每人三張牌：✊ ✌️ ✋　先清空手牌的人先拿名次'}</h1>${board}${extra}` };
    }
    const res = m.result;
    const side = (k, cls) => {
      const id = m[k]; let under = '';
      if (m.revealed) {
        const c = m.picks[k]; const tag = res.outcome === 'tie' ? '<span class="res-tag res-tie">平手・消耗</span>' : res.outcome === k ? '<span class="res-tag res-win">勝・消耗這張</span>' : '<span class="res-tag res-lose">敗・收回</span>';
        under = `<div class="thrown">${Core.CARDS[c].icon}</div>${tag}`;
      } else under = `<div class="thrown" style="opacity:.25">❔</div>`;
      return `<div class="fighter ${cls}">${avBox(s, id)}<div class="nm">${nm(s, id)}</div>${leftHtml(r.hands[id])}${under}</div>`;
    };
    let banner = '';
    if (m.revealed) {
      const parts = [];
      if (res.cleared.length === 2) parts.push(`🎉 ${nm(s, res.cleared[0])}、${nm(s, res.cleared[1])} 同輪清空手牌！並列第 ${res.ranks[res.cleared[0]]} 名`);
      else res.cleared.forEach(id => parts.push(`🎉 ${nm(s, id)} 清空手牌！第 ${res.ranks[id]} 名`));
      if (res.lastAuto) parts.push(`剩最後一位：${nm(s, res.lastAuto)} → 最後一名 +${s.settings.lastPlacePts} 分`);
      banner = parts.map(t => `<div class="banner">${t}</div>`).join('');
    }
    return { key: `rps-m${m.round}-${m.revealed}`, html: `<div class="hdr">剪刀石頭布消牌戰・第 ${m.round} 場</div><div class="vs-row" style="margin-top:calc(var(--u)*-6)">${side('a', 'l')}<div class="vs">VS</div>${side('b', 'r')}</div>${banner}${mini}` };
  }

  function photoScene(s) {
    const g = s.game, p = g.photo;
    if (!p.plan) return { key: 'photo-x', html: `<h1 class="big gold">照片故事</h1><div class="sub">出席人數不足 3 位，無法進行</div>` };
    if (p.cur < 0) return { key: 'photo-intro', html: `<div class="hdr">照片故事</div><h1 class="mega gold">三張照片，只有一張是本人拍的</h1><div class="sub">上台的人要把三張都講得像自己拍的，大家來猜哪張才是真的！</div>` };
    const teller = p.order[p.cur], plan = p.plan[teller]; const demo = !!plan.demo; const round = p.settled ? p.rounds[p.rounds.length - 1] : null;
    const cards = plan.cards.map((c, i) => {
      const pl = Core.playerOf(s, c.owner) || {}; const ref = (pl.photos || [])[c.slot];
      const cls = ['pcard3', p.flipped[i] ? 'flipped zoomable' : '', round ? (i === plan.answer ? 'answer' : 'dim') : ''].join(' ');
      const zoom = p.flipped[i] ? ` data-zoom="photo" data-i="${i}" title="點一下放大"` : '';
      return `<div class="${cls}"${zoom}><div class="lbl">${'ABC'[i]}</div><div class="inner"><div class="back"><b>${'ABC'[i]}</b></div><div class="front">${p.flipped[i] ? imgTag(ref, '（缺照片）') : ''}</div></div></div>`;
    }).join('');
    let win = '';
    if (round) win = `<div class="winners">正確答案是 <b class="gold">${'ABC'[plan.answer]}</b>！${round.awarded.length ? `猜對 +${round.pts}：${round.awarded.map(id => nm(s, id)).join('、')}` : '這輪沒有人猜對'}</div>`;
    else if (p.flipped.every(Boolean)) win = `<div class="winners" style="color:var(--gold)">三張都講完了！大家猜：哪一張才是 ${nm(s, teller)} 拍的？${demo ? '（示範輪，不計分）' : ''}</div>`;
    if (round && demo) win = `<div class="winners">🎤 示範輪結束！正確答案是 <b class="gold">${'ABC'[plan.answer]}</b>（示範輪不計分）</div>`;
    return { key: `photo-${p.cur}-${p.flipped.join('')}-${p.settled}`, html: `<div class="count-tag">${demo ? '🎤 主持人示範輪（不計分）' : `說故事 ${p.cur + 1 - (p.demos || []).length} / ${p.order.length - (p.demos || []).length}`}</div><div class="teller">${avBox(s, teller)}<div class="nm gold">${nm(s, teller)}</div></div><div class="cards3">${cards}</div>${win}` };
  }

  function gachaScene(s, now) {
    const g = s.game, q = g.gacha, n = (q.roster || g.roster).length;
    const chain = q.exchanges.length ? `<div class="chain">交換紀錄：${q.exchanges.map(e => `<span>第${e.round}輪 <b>${nm(s, e.giver)}</b>→<b>${nm(s, e.receiver)}</b></span>`).join('　')}</div>` : '';
    const balls = Array.from({ length: 14 }, (_, i) => `<div class="ball" style="--c:${BALL_COLORS[i % BALL_COLORS.length]};left:${(i * 23 + 5) % 80}%;top:${30 + ((i * 37) % 55)}%;animation-delay:${-(i * .07)}s"></div>`).join('');
    const pend = q.pending;
    let spinning = false, elapsed = 0;
    if (pend && !pend.skip) { elapsed = now - pend.at; spinning = elapsed < GACHA_MS && elapsed >= -1000; }
    const machine = (cls, delay) => `<div class="machine ${cls}" style="${delay ? `--dl:${delay}` : ''}"><div class="dome">${balls}</div><div class="body"></div><div class="label">GACHA</div><div class="knob"></div><div class="outlet"></div><div class="capsule" style="--c:${BALL_COLORS[(q.round * 3) % 8]}"><div class="top"></div><div class="bot"></div></div></div>`;
    const header = `<div class="hdr">扭蛋交換禮物・第 ${pend ? pend.round : q.round} 輪 / 共 ${n} 輪</div>`;
    if (!pend) {
      return { key: `gacha-idle-${q.round}`, html: `${header}<div class="gacha-wrap">${machine('idle')}<div class="gacha-side"><div class="turn">現在輪到${avBox(s, q.cur)}<span class="gold">${nm(s, q.cur)}</span> 轉扭蛋！</div>${q.round === n ? '<div class="small" style="color:var(--muted)">最後一輪</div>' : ''}</div></div>${chain}` };
    }
    if (spinning) {
      const html = `${header}<div class="gacha-wrap" data-anim-start="${pend.at}">${machine('spin')}<div class="gacha-side"><div class="turn">${nm(s, q.cur)} 轉動中…</div></div></div>${chain}`;
      return { key: `gacha-spin-${pend.round}-${pend.at}`, html, refreshIn: GACHA_MS - elapsed + 30, animOffset: elapsed };
    }
    const t = pend.target; const tp = Core.playerOf(s, t) || {};
    const memePart = pend.meme ? `<div class="meme-box av-box zoomable" data-zoom="meme" title="點一下放大">${imgTag(tp.meme, '（未匯入迷因圖）')}</div>` : '';
    return { key: `gacha-open-${pend.round}-${pend.meme}`, html: `${header}<div class="gacha-wrap"><div class="got">${avBox(s, t)}<div class="nm gold">${nm(s, t)}</div>
      <div class="small" style="margin-top:calc(var(--u)*.8)">${pend.meme ? `${nm(s, t)} 的禮物 → 交給 ${nm(s, q.cur)}` : `${nm(s, q.cur)} 扭到了 ${nm(s, t)}！`}</div></div>${memePart}</div>${chain}`, sfx: 'open' + pend.round };
  }

  function judgeScene(s) {
    const g = s.game, j = g.judge;
    const grid = `<div class="jgrid">${g.roster.filter(id => Core.inGift(s, id)).map(id => { const r = j.ratings[id]; return `<div class="cell ${j.spot === id ? 'on' : ''}">${avBox(s, id)}<div><div class="nm">${nm(s, id)}</div>${r ? stamp(r.tier, 'sm') : '<div class="wait">評審中…</div>'}</div></div>`; }).join('')}</div>`;
    const sp = j.spot && j.ratings[j.spot] ? j.spot : null;
    const spot = sp ? `<div class="spot-card">${avBox(s, sp)}<div class="nm">${nm(s, sp)}</div>${stamp(j.ratings[sp].tier, 'big')}</div>` : `<div class="spot-card"><h1 class="big gold">裁判評級</h1><div class="sub">夯・頂級・人上人・NPC・拉完了</div></div>`;
    return { key: `judge-${sp}-${sp ? j.ratings[sp].seq : ''}-${Object.keys(j.ratings).length}`, html: `<div class="hdr">裁判評級</div><div class="judge-wrap">${spot}${grid}</div>` };
  }
  function awardScene(s) {
    const g = s.game, j = g.judge, names = s.settings.awardNames;
    const list = `<div class="award-list">${names.map((nmx, i) => { const a = j.awards[i]; return `<span class="a ${j.focus === i ? 'on' : ''}">${esc(nmx)}${a && a.revealed ? '：' + nm(s, a.winner) : ''}</span>`; }).join('')}</div>`;
    const sus = j.suspense;
    if (sus != null && sus >= 0 && j.awards[sus] && !j.awards[sus].revealed) {
      // 懸念畫面：只顯示獎名與「得獎的是……」，不放入任何得主資訊
      const dots = `<span class="sus-dots"><i>.</i><i>.</i><i>.</i><i>.</i><i>.</i><i>.</i></span>`;
      return { key: `award-suspense-${sus}`, html: `<div class="sus-spot"></div><div class="sus-spot two"></div><div class="hdr">特別獎</div><div class="award-name gold sus-name">🏆 ${esc(names[sus])}</div><div class="sus-q">？</div><div class="sus-text">得獎的是${dots}</div>${list}` };
    }
    const a = j.awards[j.focus];
    if (j.focus < 0 || !a || !a.revealed || !a.winner) return { key: 'award-teaser', html: `<div class="hdr">特別獎</div><h1 class="mega gold title-glow">五大特別獎</h1><div class="sub">得主從 <b>銀色彈珠</b> 開始！</div>${list}` };
    const p = Core.playerOf(s, a.winner) || {};
    return { key: `award-${j.focus}-${a.winner}`, html: `${stars()}<div class="award-burst">${Array.from({length:28},(_,i)=>`<i style="--a:${i*12.86}deg;--c:${['#ffd166','#ff4d6d','#5ef38c','#6fc3ff','#fff'][i%5]}"></i>`).join('')}</div><div class="hdr">特別獎</div><div class="award-name gold">🏆 ${esc(names[j.focus])}</div><div class="award-row">${avBox(s, a.winner)}<div class="meme-box av-box">${imgTag(p.meme, '（未匯入迷因圖）')}</div></div><div class="role-name" style="font-size:calc(var(--u)*4);margin-top:calc(var(--u)*1)">${nm(s, a.winner)}</div>${list}` };
  }
  // 大螢幕不顯示「隱藏」彈珠（避免透露），也不顯示全部合計；每人總數也不計入隱藏
  const PUB_COLORS = () => Core.PRIZE_COLORS.filter(c => c.key !== 'hidden');
  const pubTotal = (s, id) => { const o = Core.prizeOf(s, id); return PUB_COLORS().reduce((n, c) => n + o[c.key], 0); };
  function prizeHtml(s, id) {
    const o = Core.prizeOf(s, id);
    return `<span class="pz-list">${PUB_COLORS().map(c => `<span class="pz-item ${o[c.key] ? '' : 'zero'}" title="${c.name}"><i class="pz pz-${c.key}"></i>${c.name}×${o[c.key]}</span>`).join('')}<span class="pz-item">共${pubTotal(s, id)}</span></span>`;
  }
  function prizeCompact(s, id) { // 名單總表用：只顯示有拿到的顏色（色點×數量），避免欄位太窄換行
    const o = Core.prizeOf(s, id); const got = PUB_COLORS().filter(c => o[c.key]);
    if (!got.length) return `<span class="pz-list" style="opacity:.35">—</span>`;
    return `<span class="pz-list">${got.map(c => `<span class="pz-item" title="${c.name}"><i class="pz pz-${c.key}"></i>×${o[c.key]}</span>`).join('')}</span>`;
  }
  function lineupScene(s) {
    const g = s.game, L = Core.lineup(s), idx = g.lineup.idx, cap = s.settings.marbleCap;
    const totTxt = o => o.total > cap ? `${o.total}<span class="small" style="color:var(--muted)">（以${cap}換算）</span>` : `${o.total}`;
    if (idx < 0) {
      const head = `<div class="lrow head"><span>順序</span><span>角色</span><span></span><span>禮物評級</span><span style="text-align:center">總分</span><span style="text-align:center">彈珠</span><span>起始</span><span>🎁 獎品彈珠</span></div>`;
      const rows = L.map((o, i) => `<div class="lrow" style="animation-delay:${i * .05}s"><span class="no">${o.order}</span>${avBox(s, o.id)}<span class="nm">${esc(o.name)}</span><span>${o.tier ? stamp(o.tier, 'sm') : '—'}</span><span class="tot">${totTxt(o)}</span><span class="mb">${o.marbles}顆</span>${colorChip(o.start)}<span>${prizeCompact(s, o.id)}</span></div>`);
      const half = Math.ceil(rows.length / 2);
      return { key: 'lineup-all', html: `<div class="hdr">獎品彈珠檯</div><h1 class="big gold">上場名單</h1><div class="lineup prize"><div>${head}${rows.slice(0, half).join('<div style="height:calc(var(--u)*.6)"></div>')}</div><div>${head}${rows.slice(half).join('<div style="height:calc(var(--u)*.6)"></div>')}</div></div>` };
    }
    const o = L[idx];
    const side = `<div class="side-list">${L.map((x, i) => `<div class="${i === idx ? 'cur' : i < idx ? 'done' : ''}">${x.order}. ${esc(x.name)}　${x.marbles}顆</div>`).join('')}</div>`;
    return { key: 'lineup-' + idx, html: `<div class="hdr">獎品彈珠檯・輪流上場</div><div class="now-wrap"><div class="now-card"><div class="order">第 ${o.order} 位上場</div>${avBox(s, o.id)}<div class="nm gold">${esc(o.name)}</div></div>
      <div class="now-info"><span class="k">禮物評級</span><span class="v">${o.tier ? stamp(o.tier, 'sm') : '—'}</span><span class="k">總分</span><span class="v">${totTxt(o)}</span><span class="k">彈珠數</span><span class="v"><span style="color:#9ff0c0">${o.marbles} 顆</span><div class="marbles ${o.start}">${'<i></i>'.repeat(o.marbles)}</div></span><span class="k">起始顏色</span><span class="v">${colorChip(o.start)}</span><span class="k">🎁 已獲得獎品彈珠</span><span class="v">${prizeHtml(s, o.id)}</span></div>${side}</div>` };
  }
  function scoreboard(s) {
    if (!s.game.started) return '';
    const sc = Object.values(Core.computeScores(s)).sort((a, b) => b.total - a.total);
    return `<div class="sb"><h2>計分板</h2><table><tr><th></th><th style="text-align:left">角色</th><th>消牌戰</th><th>照片故事</th><th>禮物評級</th><th>總分</th></tr>${sc.map((o, i) => `<tr><td>${i + 1}</td><td class="nm">${avBox(s, o.id)}${esc(o.name)}</td><td>${o.rps}</td><td>${o.photo}</td><td>${o.rating}${o.tier ? ' ' + stamp(o.tier, 'sm') : ''}</td><td class="tot">${o.total}</td></tr>`).join('')}</table></div>`;
  }

  /* ---- 飄雪 ---- */
  function snow(canvas) {
    const ctx = canvas.getContext('2d'); let flakes = [];
    function size() { canvas.width = canvas.clientWidth; canvas.height = canvas.clientHeight; flakes = Array.from({ length: Math.round(canvas.width * canvas.height / 14000) + 20 }, () => ({ x: Math.random() * canvas.width, y: Math.random() * canvas.height, r: Math.random() * 2.4 + .6, s: Math.random() * .6 + .25, w: Math.random() * 6.28 })); }
    size(); new ResizeObserver(size).observe(canvas);
    (function loop() { ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.fillStyle = 'rgba(255,255,255,.8)'; for (const f of flakes) { f.y += f.s; f.w += .01; f.x += Math.sin(f.w) * .3; if (f.y > canvas.height) { f.y = -4; f.x = Math.random() * canvas.width; } ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.28); ctx.fill(); } requestAnimationFrame(loop); })();
  }

  /* ---- 簡單音效（WebAudio，自行產生，不需檔案） ---- */
  let AC = null;
  function ac() { if (!AC) try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } return AC; }
  function tone(f, d, type, vol, delay) { const a = ac(); if (!a) return; const t = a.currentTime + (delay || 0); const o = a.createOscillator(), g = a.createGain(); o.type = type || 'sine'; o.frequency.value = f; g.gain.setValueAtTime(vol || .15, t); g.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(g).connect(a.destination); o.start(t); o.stop(t + d); }
  const SFX = {
    spin() { for (let i = 0; i < 14; i++) tone(300 + Math.random() * 400, .06, 'square', .05, i * .1); },
    open() { [523, 659, 784, 1047].forEach((f, i) => tone(f, .35, 'triangle', .14, i * .08)); },
    reveal() { tone(220, .25, 'sawtooth', .12); tone(660, .4, 'triangle', .14, .1); },
    fanfare() { [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, .5, 'triangle', .13, i * .11)); },
    stamp() { tone(110, .3, 'square', .2); tone(880, .3, 'triangle', .1, .05); },
  };
  function sfxKey(s) {
    const g = s.game; if (!g.started) return '';
    if (g.phase === 'rps' && g.rps.match && g.rps.match.revealed) return 'reveal:rps' + g.rps.match.round;
    if (g.phase === 'photo' && g.photo.settled) return 'fanfare:photo' + g.photo.cur;
    if (g.phase === 'gacha' && g.gacha.pending) return 'spin:g' + g.gacha.pending.at;
    if (g.phase === 'judge' && g.judge.spot && g.judge.ratings[g.judge.spot]) return 'stamp:j' + g.judge.ratings[g.judge.spot].seq;
    if (g.phase === 'awards' && g.judge.focus >= 0) return 'fanfare:a' + g.judge.focus + (g.judge.awards[g.judge.focus] || {}).winner;
    return '';
  }

  /* ---- 評級特效（兩個視窗都會顯示） ---- */
  function tierFx(tier) {
    const layer = document.querySelector('.stage .fx-layer'); if (!layer) return;
    layer.innerHTML = '';
    const add = (cls, html, style) => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html || ''; if (style) d.style.cssText = style; layer.appendChild(d); return d; };
    const rnd = (a, b) => a + Math.random() * (b - a);
    if (tier === 'hot' || tier === 'top') {
      const bursts = tier === 'hot' ? 7 : 4, sparks = tier === 'hot' ? 26 : 16;
      add('fx-flash' + (tier === 'top' ? ' soft' : ''));
      for (let b = 0; b < bursts; b++) {
        const cx = rnd(15, 85), cy = rnd(12, 55), hue = Math.floor(rnd(0, 360)), delay = b * (tier === 'hot' ? 0.28 : 0.35);
        for (let i = 0; i < sparks; i++) {
          const ang = (i / sparks) * Math.PI * 2, dist = rnd(tier === 'hot' ? 14 : 10, tier === 'hot' ? 26 : 18);
          add('fx-spark', '', `left:${cx}%;top:${cy}%;--dx:${Math.cos(ang) * dist}vw;--dy:${Math.sin(ang) * dist}vw;background:hsl(${hue + rnd(-30, 30)},100%,65%);animation-delay:${delay}s`);
        }
      }
      if (tier === 'hot') { for (let i = 0; i < 18; i++) add('fx-flame', '🔥', `left:${rnd(2, 96)}%;animation-delay:${rnd(0, 1.2)}s;font-size:${rnd(3, 7)}vh`); add('fx-word hot', '夯！'); }
      else add('fx-word top', '頂級！');
    } else if (tier === 'elite') {
      for (let i = 0; i < 22; i++) add('fx-twinkle', '✦', `left:${rnd(5, 95)}%;top:${rnd(8, 80)}%;animation-delay:${rnd(0, .8)}s;font-size:${rnd(2, 4.5)}vh;color:${i % 2 ? '#b78cff' : '#ffe08a'}`);
      add('fx-word elite', '人上人');
    } else if (tier === 'npc') {
      add('fx-word npc', 'NPC…');
    } else if (tier === 'trash') {
      for (let i = 0; i < 34; i++) add('fx-poop', '💩', `left:${rnd(0, 97)}%;animation-delay:${rnd(0, 1.4)}s;font-size:${rnd(4, 9)}vh;--rot:${rnd(-360, 360)}deg`);
      add('fx-word trash', '拉完了…');
    }
    clearTimeout(layer._t); layer._t = setTimeout(() => { layer.innerHTML = ''; }, 4200);
  }

  /* ---- Stage 物件 ---- */
  const LIVE_PLAY = 'https://martina503555-coder.github.io/xmas-party-host-1219/play.html';
  function phoneUrl(s) {
    let base = s.settings.phoneBase;
    if (!base) base = /^https?:$/.test(location.protocol) ? new URL('play.html', location.href).href.split('?')[0] : LIVE_PLAY;
    return base + '?r=' + encodeURIComponent(s.ui.room);
  }
  const qrCache = {};
  function qrImg(url) {
    if (qrCache[url]) return qrCache[url];
    if (typeof qrcode !== 'function') return '';
    try { const q = qrcode(0, 'M'); q.addData(url); q.make(); return (qrCache[url] = q.createDataURL(8, 2)); } catch (e) { return ''; }
  }
  function phoneBadge(s) {
    const g = s.game; if (!g || !g.started || g.phase !== 'photo' || !g.photo || !g.photo.plan || !s.ui || !s.ui.room || s.settings.phoneAnswer === false) return '';
    if (s.ui.zoom) return '';
    const p = g.photo, url = phoneUrl(s), img = qrImg(url);
    let cnt = '';
    if (p.cur >= 0 && !p.settled) {
      const teller = p.order[p.cur], ids = g.roster.filter(id => id !== teller), ans = (p.phone && p.phone.answers) || {};
      cnt = `<div class="pb-cnt">已作答 <b>${ids.filter(id => ans[id]).length}</b> / ${ids.length}${p.phone && p.phone.locked ? ' 🔒' : ''}</div>`;
    }
    const short = url.replace(/^https?:\/\//, '').replace(/\?.*$/, '');
    return `${img ? `<img class="pb-qr" src="${img}" alt="QR">` : ''}<div class="pb-t">📱 掃描用手機作答</div><div class="pb-room">房號 <b>${esc(s.ui.room)}</b></div><div class="pb-url">${esc(short)}</div>${cnt}`;
  }
  function create(root, opts) {
    opts = opts || {};
    root.classList.add('stage');
    root.innerHTML = `<canvas class="snow"></canvas><div class="lights">${'<i></i>'.repeat(22)}</div><div class="scene"></div><video class="stage-video hidden" playsinline preload="auto"></video><div class="overlay hidden"></div><div class="fx-layer"></div><div class="zoom-ov hidden" data-click="zoom-close"><button type="button" class="zoom-x" data-click="zoom-close" aria-label="關閉放大">×</button><div class="zoom-letter"></div><img alt=""><div class="zoom-hint">再點一下或按 Esc 關閉</div></div><audio class="bgm" preload="auto"></audio>`;
    root.insertAdjacentHTML('beforeend', '<div class="phone-badge hidden"></div>');
    const phoneEl = root.querySelector('.phone-badge');
    snow(root.querySelector('.snow'));
    const sceneEl = root.querySelector('.scene'), video = root.querySelector('video'), overlay = root.querySelector('.overlay'), bgm = root.querySelector('audio'), zoomEl = root.querySelector('.zoom-ov');
    let lastKey = null, lastHtml = null, timer = null, state = null, lastSfx = null, firstRender = true;
    let vidSeq = null, vidSrcRef = null, bgmId = null, introOld = null, introTok = 0;
    const st = {
      isPlayer: opts.isPlayer || (() => true),
      onVideoEnded: opts.onVideoEnded || (() => { }),
      onBgmClick: opts.onBgmClick || (() => { }),
      onZoom: opts.onZoom || (() => { }),
      render(s) {
        state = s; clearTimeout(timer);
        const sc = scene(s, Date.now());
        if (sc.html !== lastHtml) {
          sceneEl.innerHTML = sc.html; lastHtml = sc.html; lastKey = sc.key; Store.hydrate(sceneEl);
          if (sc.animOffset) sceneEl.querySelectorAll('.machine.spin *').forEach(el => { const cs = getComputedStyle(el); if (cs.animationName && cs.animationName !== 'none') { el.style.animationDelay = cs.animationDelay.split(',').map(d => (parseFloat(d) * 1000 - sc.animOffset) + 'ms').join(','); } });
        }
        if (sc.refreshIn) timer = setTimeout(() => st.render(state), Math.max(50, sc.refreshIn));
        // 計分板
        const sbOn = s.ui && s.ui.scoreboard && s.game.started;
        overlay.classList.toggle('hidden', !sbOn);
        if (sbOn) { const h = scoreboard(s); if (overlay._h !== h) { overlay.innerHTML = h; overlay._h = h; Store.hydrate(overlay); } }
        // 手機作答 QR（獨立於場景，答案進來不會重播動畫；只顯示作答人數）
        { const h = phoneBadge(s); if (phoneEl._h !== h) { phoneEl._h = h; phoneEl.innerHTML = h || ''; phoneEl.classList.toggle('hidden', !h); phoneEl.classList.toggle('big', !!h && s.game.photo.cur < 0); } }
        // 放大照片／迷因（不顯示拍攝者或答案）
        const g = s.game, z = s.ui && s.ui.zoom; let zref = null, zletter = '';
        if (z && z.kind === 'photo' && g.photo && g.photo.cur >= 0 && g.photo.flipped[z.i]) {
          const teller = g.photo.order[g.photo.cur], card = g.photo.plan[teller].cards[z.i];
          const pl = Core.playerOf(s, card.owner) || {}; zref = (pl.photos || [])[card.slot]; zletter = 'ABC'[z.i];
        } else if (z && z.kind === 'meme' && g.gacha && g.gacha.pending && g.gacha.pending.meme) {
          const tp = Core.playerOf(s, g.gacha.pending.target) || {}; zref = tp.meme; zletter = '';
        }
        const showZ = !!(z && (z.kind === 'photo' ? (zletter || zref) : z.kind === 'meme'));
        zoomEl.classList.toggle('hidden', !showZ);
        zoomEl.querySelector('.zoom-letter').textContent = zletter;
        const zim = zoomEl.querySelector('img');
        if (showZ) {
          if (zref) { zim.setAttribute('data-ref', zref); zim.style.display = ''; }
          else { zim.removeAttribute('data-ref'); zim.removeAttribute('src'); zim.style.display = 'none'; }
          Store.hydrate(zoomEl);
        } else { zim.removeAttribute('data-ref'); zim.removeAttribute('src'); }
        // BGM 提示
        const hint = sceneEl.querySelector('#bgmHint');
        if (hint) { const on = s.game.bgm && s.game.bgm.playing; const p = Core.playerOf(s, s.game.roster[s.game.intro.idx]) || {}; hint.classList.toggle('on', !!on); hint.textContent = !p.bgm ? '（還沒匯入 BGM）' : on ? '專屬 BGM 播放中（再點一下暫停）' : '點大頭照播放專屬 BGM'; }
        st.syncMedia();
        // 音效
        const k = sfxKey(s);
        let tierHit = false;
        if (k !== lastSfx) {
          if (!firstRender && k) {
            if (k.split(':')[0] === 'stamp') tierHit = true;
            const f = k.split(':')[0], g2 = s.game;
            if (f === 'stamp' && g2.judge && g2.judge.spot && g2.judge.ratings[g2.judge.spot]) { const tier = g2.judge.ratings[g2.judge.spot].tier; tierFx(tier); if (st.isPlayer() && !opts.mute && window.Sounds) Sounds.play('tier', tier, s.settings); }
            else if (f === 'fanfare' && k.startsWith('fanfare:a')) { /* 頒獎音樂改由 syncAwardMusic 控制 */ }
            else if (st.isPlayer() && !opts.mute) { SFX[f] && SFX[f](); if (f === 'spin') setTimeout(() => SFX.open(), 2700); }
          }
          lastSfx = k;
        }
        firstRender = false;
        syncAwardMusic(s, st.isPlayer(), opts.mute);
        if (window.BGM) {
          if (!stageMusic) { stageMusic = BGM.create(); }
          const en = st.isPlayer() && !opts.mute;
          if (stageMusic.isEnabled() !== en) stageMusic.setEnabled(en);
          stageMusic.sync(s);
          if (tierHit) stageMusic.duck(4200);
        }
      },
      async syncMedia() {
        const s = state; if (!s) return; const g = s.game; const player = st.isPlayer();
        // 開場影片
        const inVideo = g.started && g.phase === 'video' && g.video;
        video.classList.toggle('hidden', !inVideo);
        if (inVideo) {
          const ref = s.settings.openingVideo;
          if (ref !== vidSrcRef) { vidSrcRef = ref; const u = await Store.url(ref); if (u) video.src = u; else video.removeAttribute('src'); vidSeq = null; }
          video.muted = !player;
          const v = g.video;
          if (v.seq !== vidSeq) { vidSeq = v.seq; try { video.currentTime = 0; } catch (e) { } }
          if (v.status === 'playing') { if (video.paused && !video.ended) video.play().catch(() => { }); }
          else if (v.status === 'paused') video.pause();
          else if (v.status === 'ended') { video.pause(); if (video.duration && video.currentTime < video.duration - .2) try { video.currentTime = Math.max(0, video.duration - .05); } catch (e) { } }
        } else if (!video.paused) video.pause();
        // 角色專屬出場音樂（只在出聲的視窗播放）；換人或停止時前一首快速淡出
        const want = player && g.started && g.phase === 'intro' && g.bgm && g.bgm.playing ? g.bgm.id : null;
        const fadeTo = (el, target, ms, after) => { clearInterval(el._fd); const from = el.volume, t0 = performance.now(); el._fd = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / ms); el.volume = Math.max(0, Math.min(1, from + (target - from) * k)); if (k >= 1) { clearInterval(el._fd); el._fd = null; if (after) after(); } }, 30); };
        const fadeOutStop = el => { if (el.paused) return; fadeTo(el, 0, 400, () => { el.pause(); }); };
        if (!want) { fadeOutStop(bgm); if (introOld && !introOld.paused) fadeOutStop(introOld); }
        else {
          if (want !== bgmId) {
            bgmId = want; const tok = ++introTok;
            // 舊的那首移到另一個 audio 淡出，新的立刻開始
            if (!bgm.paused && bgm.getAttribute('src')) {
              if (!introOld) { introOld = new Audio(); }
              clearInterval(introOld._fd); introOld.pause();
              try { introOld.src = bgm.src; introOld.currentTime = bgm.currentTime; introOld.volume = bgm.volume; } catch (e) { }
              bgm.pause();
              introOld.play().catch(() => { }); fadeTo(introOld, 0, 400, () => introOld.pause());
            }
            const p = Core.playerOf(s, want); const u = p && await Store.url(p.bgm);
            if (tok !== introTok) return;
            if (u) { bgm.src = u; bgm.currentTime = 0; } else bgm.removeAttribute('src');
            bgm.volume = 0;
          }
          if (bgm.paused && bgm.getAttribute('src')) { bgm.play().then(() => fadeTo(bgm, 1, 250)).catch(() => { }); }
          else if (!bgm._fd && bgm.volume < 1) fadeTo(bgm, 1, 250);
        }
        if (g.phase !== 'intro' || !g.bgm) { bgmId = null; }
      },
      video, bgm, root,
    };
  /* ---- 頒獎音樂：依狀態播放／停止，揭曉時若同一首正在播就不重播 ---- */
    let lastMusicSeq = null, musicInited = false, stageMusic = null;
    st.bgmPlayer = () => stageMusic;
    function syncAwardMusic(s, isPlayer, mute) {
      const g = s.game, j = g.judge; const m = j && j.music;
      const seq = m ? m.seq : 0;
      if (!musicInited) { musicInited = true; lastMusicSeq = seq; return; } // 開啟／重整時不自動補播
      if (seq === lastMusicSeq) return;
      lastMusicSeq = seq;
      if (!window.Sounds || !isPlayer || mute) return;
      if (m && m.on && g.phase === 'awards') Sounds.playControlled('award', String(m.i), s.settings);
      else Sounds.stopCurrent(true);
    }


    video.addEventListener('ended', () => { if (st.isPlayer() && state && state.game.phase === 'video') st.onVideoEnded(state.game.video.seq); });
    root.addEventListener('click', e => {
      const zbtn = e.target.closest('[data-zoom]');
      if (zbtn) { st.onZoom({ kind: zbtn.getAttribute('data-zoom'), i: +(zbtn.getAttribute('data-i') || 0) }); e.preventDefault(); return; }
      if (e.target.closest('[data-click="zoom-close"]')) { st.onZoom(null); return; }
      if (e.target.closest('[data-click="bgm"]')) st.onBgmClick();
    });
    return st;
  }
  window.Stage = { create, scene, esc, imgTag, avBox, stamp, colorChip, handHtml, GACHA_MS };
})();
