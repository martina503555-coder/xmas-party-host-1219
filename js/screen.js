/* 大螢幕視窗 */
(function () {
  'use strict';
  const root = document.getElementById('stageRoot');
  const stage = Stage.create(root, {
    isPlayer: () => true,
    onVideoEnded: seq => Store.send({ t: 'videoEnded', seq }),
    onBgmClick: () => Store.send({ t: 'bgmClick' }),
    onZoom: z => Store.send({ t: 'zoom', zoom: z }),
  });
  function load() { const s = Store.loadState(); if (s) stage.render(s); else stage.render(Core.demoState()); }
  Store.on(m => { if (m.t === 'state') load(); });
  load();
  Store.heartbeat(); setInterval(Store.heartbeat, 1500);
  window.addEventListener('beforeunload', () => { try { localStorage.setItem(Store.K_HB, '0'); } catch (e) { } });
  // 第一次點擊：進入全螢幕並啟用聲音（瀏覽器規定要有一次點擊才能自動出聲）
  const cover = document.createElement('div'); cover.className = 'click-cover';
  cover.innerHTML = '<h2>🎄 大螢幕視窗</h2><p>把這個視窗拖到投影幕上，然後<b>點一下畫面</b></p><p>就會進入全螢幕並啟用聲音</p><p style="opacity:.6;font-size:calc(var(--u)*1.3)">之後可按 F 鍵切換全螢幕</p>';
  root.appendChild(cover);
  cover.addEventListener('click', () => { cover.remove(); document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => { }); try { new AudioContext().resume(); } catch (e) { } load(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') Store.send({ t: 'zoom', zoom: null });
    if (e.key === 'f' || e.key === 'F') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => { }); }
  });
  window.__stage = stage;
})();
