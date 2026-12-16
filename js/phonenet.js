/* 手機作答連線（照片故事）：透過公開 MQTT（WebSocket/TLS）中繼，內容以房號衍生的金鑰 AES-GCM 加密。
   主持畫面同時連多個 broker；手機連第一個成功的。 */
(function () {
  'use strict';
  const BROKERS = [
    'wss://public.cloud.shiftr.io',          // 443 埠，場地 Wi-Fi／行動網路最不容易被擋
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
  ];
  const BROKER_OPTS = { 'wss://public.cloud.shiftr.io': { username: 'public', password: 'public' } };
  const CHUNK = 24000;
  const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const enc = new TextEncoder(), dec = new TextDecoder();
  function newRoom() { const a = new Uint8Array(6); crypto.getRandomValues(a); return Array.from(a, x => ROOM_CHARS[x % ROOM_CHARS.length]).join(''); }
  function normRoom(r) { return String(r || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); }
  const b64 = buf => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = str => { const s = atob(str); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
  async function sha(str) { return new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(str))); }
  const hex = u => Array.from(u, x => x.toString(16).padStart(2, '0')).join('');
  async function shortHash(str) { return hex(await sha(str)).slice(0, 12); }

  async function roomCtx(room) {
    room = normRoom(room);
    const base = 'mgx1219/' + hex(await sha('topic:' + room)).slice(0, 20) + '/';
    const key = await crypto.subtle.importKey('raw', await sha('key:' + room), 'AES-GCM', false, ['encrypt', 'decrypt']);
    return {
      room, base,
      async seal(obj) { const iv = crypto.getRandomValues(new Uint8Array(12)); const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj))); const out = new Uint8Array(12 + ct.byteLength); out.set(iv); out.set(new Uint8Array(ct), 12); return b64(out); },
      async open(str) { try { const u = unb64(String(str)); const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, key, u.slice(12)); return JSON.parse(dec.decode(pt)); } catch (e) { return null; } },
    };
  }
  function connect(url, extra) {
    const o = Object.assign({ reconnectPeriod: url === BROKERS[0] ? 2500 : 6000, connectTimeout: 9000, keepalive: 30, clean: true, clientId: 'mgx_' + Math.random().toString(36).slice(2, 12) }, BROKER_OPTS[url] || {}, extra || {});
    return mqtt.connect(url, o);
  }
  /* 把一張圖片縮到最長邊 max px，回傳 JPEG dataURL */
  function downscale(url, max, q) {
    return new Promise(res => {
      if (!url) return res(null);
      const im = new Image();
      im.onload = () => { try { const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)); const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k)); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', q || 0.72)); } catch (e) { res(null); } };
      im.onerror = () => res(null); im.src = url;
    });
  }
  function chunks(str) { const out = []; for (let i = 0; i < str.length; i += CHUNK) out.push(str.slice(i, i + CHUNK)); return out.length ? out : ['']; }
  window.PhoneNet = { BROKERS, newRoom, normRoom, roomCtx, connect, downscale, chunks, shortHash };
})();
