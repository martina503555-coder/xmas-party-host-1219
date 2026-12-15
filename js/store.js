/* 本機儲存、雙視窗同步、IndexedDB 素材 */
(function () {
  'use strict';
  const NS = 'xmas1219.v1.';
  const K_STATE = NS + 'state', K_UNDO = NS + 'undo', K_HB = NS + 'screenHeartbeat', K_EVT = NS + 'event', K_PING = NS + 'ping';
  const bc = ('BroadcastChannel' in window) ? new BroadcastChannel('xmas1219') : null;
  const listeners = new Set();
  const seen = new Set();
  function emit(msg) { if (msg && msg.mid) { if (seen.has(msg.mid)) return; seen.add(msg.mid); } listeners.forEach(fn => { try { fn(msg); } catch (e) { console.error(e); } }); }
  if (bc) bc.onmessage = e => emit(e.data);
  window.addEventListener('storage', e => {
    if (e.key === K_STATE) emit({ t: 'state' });
    else if (e.key === K_EVT && e.newValue) { try { emit(JSON.parse(e.newValue)); } catch (_) { } }
    else if (e.key === K_HB) emit({ t: 'hb' });
  });
  function send(msg) {
    msg.mid = Math.random().toString(36).slice(2) + Date.now(); seen.add(msg.mid);
    if (bc) try { bc.postMessage(msg); } catch (e) { }
    try { localStorage.setItem(K_EVT, JSON.stringify(msg)); } catch (e) { }
  }

  function loadState() {
    try { const s = JSON.parse(localStorage.getItem(K_STATE)); if (s && s.v === 1 && s.players && s.game) { s.settings = Object.assign(Core.defaultSettings(), s.settings || {}); const d0 = Core.defaultSettings(); s.settings.part = Object.assign({}, d0.part, s.settings.part || {}); s.settings.sounds = Object.assign({}, d0.sounds, s.settings.sounds || {}); s.settings.sounds.tier = s.settings.sounds.tier || {}; s.settings.sounds.award = s.settings.sounds.award || {}; s.settings.demoAssign = s.settings.demoAssign || {}; s.settings.bgm = Object.assign({ volume: 0.7, groups: {} }, s.settings.bgm || {}); s.settings.bgm.groups = s.settings.bgm.groups || {}; s.ui = Object.assign({ scoreboard: false, skip: 0, zoom: null }, s.ui || {}); return s; } } catch (e) { }
    return null;
  }
  function loadUndo() { try { return JSON.parse(localStorage.getItem(K_UNDO)) || []; } catch (e) { return []; } }
  function saveAll(ctx) {
    try { localStorage.setItem(K_STATE, JSON.stringify(ctx.state)); }
    catch (e) { alert('儲存失敗：瀏覽器空間不足。'); }
    try { localStorage.setItem(K_UNDO, JSON.stringify(ctx.undo)); }
    catch (e) { ctx.undo = ctx.undo.slice(-30); try { localStorage.setItem(K_UNDO, JSON.stringify(ctx.undo)); } catch (_) { } }
    send({ t: 'state' });
  }

  /* ---- IndexedDB ---- */
  let dbp = null;
  function db() {
    if (!dbp) dbp = new Promise((res, rej) => { const r = indexedDB.open('xmas1219-media', 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    return dbp;
  }
  async function idbPut(key, blob) { const d = await db(); return new Promise((res, rej) => { const tx = d.transaction('files', 'readwrite'); tx.objectStore('files').put(blob, key); tx.oncomplete = () => res(key); tx.onerror = () => rej(tx.error); }); }
  async function idbGet(key) { const d = await db(); return new Promise((res, rej) => { const tx = d.transaction('files'); const q = tx.objectStore('files').get(key); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
  async function idbDel(key) { const d = await db(); return new Promise(res => { const tx = d.transaction('files', 'readwrite'); tx.objectStore('files').delete(key); tx.oncomplete = () => res(); tx.onerror = () => res(); }); }
  async function idbKeys() { const d = await db(); return new Promise(res => { const tx = d.transaction('files'); const q = tx.objectStore('files').getAllKeys(); q.onsuccess = () => res(q.result); q.onerror = () => res([]); }); }

  const urlCache = new Map(), pending = new Map();
  function urlSync(ref) { if (!ref) return null; if (!ref.startsWith('idb:')) return ref; return urlCache.get(ref) || null; }
  function url(ref) {
    if (!ref) return Promise.resolve(null);
    if (!ref.startsWith('idb:')) return Promise.resolve(ref);
    if (urlCache.has(ref)) return Promise.resolve(urlCache.get(ref));
    if (!pending.has(ref)) pending.set(ref, idbGet(ref.slice(4)).then(b => { const u = b ? URL.createObjectURL(b) : null; if (u) urlCache.set(ref, u); pending.delete(ref); return u; }).catch(() => null));
    return pending.get(ref);
  }
  async function importFile(file, prefix) {
    const key = prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    await idbPut(key, file); const ref = 'idb:' + key; urlCache.set(ref, URL.createObjectURL(file)); return ref;
  }
  async function removeRef(ref) { if (ref && ref.startsWith('idb:')) { await idbDel(ref.slice(4)); urlCache.delete(ref); } }
  /* 把畫面中 data-ref 的 img/audio/video 補上實際網址 */
  function hydrate(root) {
    root.querySelectorAll('[data-ref]').forEach(el => {
      const ref = el.getAttribute('data-ref'); if (!ref) return;
      const u = urlSync(ref);
      if (u) { if (el.getAttribute('src') !== u) el.setAttribute('src', u); }
      else url(ref).then(x => { if (x && el.getAttribute('data-ref') === ref) el.setAttribute('src', x); });
    });
  }

  window.Store = { K_STATE, K_HB, K_PING, loadState, loadUndo, saveAll, send, on: fn => listeners.add(fn), url, urlSync, importFile, removeRef, hydrate, idbKeys, idbDel,
    heartbeat() { try { localStorage.setItem(K_HB, String(Date.now())); } catch (e) { } send({ t: 'hb' }); },
    screenAlive() { const t = +localStorage.getItem(K_HB) || 0; return Date.now() - t < 4000; } };
})();
