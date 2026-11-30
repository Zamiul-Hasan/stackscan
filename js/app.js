// Stackscan app: accounts, library, document editor, PDF export, text extraction, profile.
(() => {
'use strict';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const tick = () => new Promise(r => setTimeout(r, 0));
const I = window.Img;
const FNAME = Object.fromEntries(I.FILTERS);
const SHORT = { original: 'Original', magic: 'Magic', gray: 'Gray', bw: 'B&W' };
const MAX_SRC = 2400, SMALL = 1000;
const APP_VERSION = '1.0.0';
const DEFAULTS = { perSheet: '1', onboarded: false, filter: 'magic', autocrop: true, size: 'a4', orient: 'auto', margin: '0', quality: 'high', theme: 'dark', themeV2: true, reduceMotion: false, libView: 'grid',
  autolock: 0, pageNumbers: false, sigWhere: 'none', sigPos: 'br', ocrLang: 'eng' };
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

/* ---------- small helpers ---------- */
function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
}
const icon = id => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const fmtDate = t => { const d = new Date(t); return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined }) + ', ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }); };
const fmtBytes = b => b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1048576).toFixed(b < 10485760 ? 1 : 0) + ' MB';
const initials = n => (n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const safeName = s => (s || 'Scan').trim().replace(/\s*[\\/:*?"<>|]+\s*/g, ' ').replace(/\s+/g, ' ').replace(/\.pdf$/i, '').slice(0, 120) || 'Scan';
const defaultDocName = (prefix = 'Scan') => `${prefix} ${new Date().toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(/:/g, '.')}`;
function setAvatar(el, user) {
  el.textContent = '';
  if (user && user.avatar) el.append(h('img', { src: user.avatar, alt: '' }));
  else el.textContent = initials(user && user.name);
}
function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
const toBlob = (c, type = 'image/jpeg', q = .93) => new Promise(r => c.toBlob(r, type, q));
async function loadImg(src) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('decode')); i.src = src; }); }
async function canvasFromBlob(blob, max = MAX_SRC) {
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImg(url);
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = I.mk(img.naturalWidth * s, img.naturalHeight * s), x = c.getContext('2d');
    x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(url); }
}
const blobToDataURL = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); });
async function copyText(text, fallbackEl) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch (e) { if (fallbackEl) { fallbackEl.focus(); fallbackEl.select(); } return false; }
}

/* ---------- feel: haptics & touch ripple ---------- */
const haptic = (ms = 8) => { try { if (navigator.vibrate && !document.documentElement.classList.contains('reduce-motion')) navigator.vibrate(ms); } catch (e) {} };
addEventListener('pointerdown', e => {
  const el = e.target.closest('.btn,.qa,.li-btn,.db-btn,.tab,.acct,.chip-btn,.menu-list button,.add-tile');
  if (!el || el.disabled || reducedMotion()) return;
  const r = el.getBoundingClientRect(), size = Math.max(r.width, r.height) * 2.2;
  const sp = document.createElement('span'); sp.className = 'rpl';
  Object.assign(sp.style, { width: size + 'px', height: size + 'px', left: (e.clientX - r.left - size / 2) + 'px', top: (e.clientY - r.top - size / 2) + 'px' });
  el.append(sp); setTimeout(() => sp.remove(), 600);
}, { passive: true });

/* ---------- toast, dialogs, menus ---------- */
let toastT;
function toast(msg, ms = 2400, action) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  t.classList.toggle('top', $$('.sheet').some(x => !x.hidden && !x.classList.contains('closing')) || !$('#editor').hidden);
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  if (action) { const b = h('button', { text: action.label, type: 'button' }); b.onclick = () => { action.fn(); t.hidden = true; }; t.append(b); }
  clearTimeout(toastT); if (ms) toastT = setTimeout(() => t.hidden = true, ms);
}
function ask({ title, message = '', fields = [], ok = 'OK', cancel = 'Cancel', danger = false, validate, extra }) {
  return new Promise(resolve => {
    $('#modalTitle').textContent = title;
    $('#modalMsg').textContent = message; $('#modalMsg').hidden = !message;
    const box = $('#modalFields'); box.textContent = '';
    if (extra) box.append(extra);
    const inputs = fields.map((f, i) => {
      const id = 'mf' + i;
      const inp = h('input', { class: 'input', id, type: f.type || 'text', placeholder: f.placeholder || '', autocomplete: f.autocomplete || 'off', maxlength: f.max || 200 });
      inp.value = f.value || '';
      box.append(h('div', { class: 'field' }, h('label', { for: id, text: f.label }), inp));
      return inp;
    });
    const okB = $('#modalOk'); okB.textContent = ok; okB.className = 'btn ' + (danger ? 'danger solid' : 'primary'); okB.disabled = false;
    $('#modalCancel').textContent = cancel || ''; $('#modalCancel').hidden = !cancel;
    const err = $('#modalErr'); err.hidden = true;
    openSheet('#modal');
    setTimeout(() => { (inputs[0] || okB).focus(); if (inputs[0]) inputs[0].select(); }, 60);
    const done = v => { closeSheet('#modal'); $('#modalForm').onsubmit = null; $('#modalCancel').onclick = null; modalCancel = null; resolve(v); };
    modalCancel = () => done(null);
    $('#modalForm').onsubmit = async e => {
      e.preventDefault();
      const vals = inputs.map(i => i.value);
      if (validate) {
        okB.disabled = true; let msg;
        try { msg = await validate(vals); } finally { okB.disabled = false; }
        if (msg) { err.textContent = msg; err.hidden = false; return; }
      }
      done(fields.length ? vals : true);
    };
    $('#modalCancel').onclick = () => done(null);
  });
}
let modalCancel = null;
const reducedMotion = () => document.documentElement.classList.contains('reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;
function openSheet(sel) { const el = $(sel); el.classList.remove('closing'); el.hidden = false; }
function closeSheet(sel, instant) {
  const el = $(sel);
  if (el.hidden) return;
  if (instant || reducedMotion()) { el.classList.remove('closing'); el.hidden = true; return; }
  el.classList.add('closing');
  setTimeout(() => { if (el.classList.contains('closing')) { el.hidden = true; el.classList.remove('closing'); } }, 230);
}
function showMenu(title, items) {
  $('#menuTitle').textContent = title;
  const list = $('#menuList'); list.textContent = '';
  for (const it of items) {
    const b = h('button', { class: (it.danger ? 'danger' : '') + (it.on ? ' on' : ''), html: it.icon ? icon(it.icon) : '' }, it.dot ? h('span', { class: 'dot', style: `background:${it.dot}` }) : null, it.label, it.on ? ' ✓' : '');
    b.onclick = () => { closeSheet('#menu'); it.fn(); };
    list.append(b);
  }
  openSheet('#menu');
}
$('#menu').addEventListener('click', e => { if (e.target.id === 'menu') closeSheet('#menu'); });
// Drag a bottom sheet down to dismiss it (phones).
document.querySelectorAll('.sheet:not(.modal) .panel').forEach(panel => {
  let y0 = null, dy = 0;
  panel.addEventListener('pointerdown', e => {
    if (innerWidth >= 700 || panel.scrollTop > 2) return;
    if (e.clientY - panel.getBoundingClientRect().top > 64 || e.target.closest('input,select,textarea,button,canvas,a,label')) return;
    y0 = e.clientY; dy = 0; panel.setPointerCapture(e.pointerId); panel.classList.add('dragging');
  });
  panel.addEventListener('pointermove', e => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); panel.style.transform = `translateY(${dy}px)`; });
  const end = () => {
    if (y0 == null) return; y0 = null; panel.classList.remove('dragging');
    if (dy > 110) { closeSheet('#' + panel.closest('.sheet').id); haptic(); setTimeout(() => panel.style.transform = '', 300); }
    else { panel.classList.add('snap'); panel.style.transform = ''; setTimeout(() => panel.classList.remove('snap'), 360); }
  };
  panel.addEventListener('pointerup', end); panel.addEventListener('pointercancel', end);
});
addEventListener('offline', () => toast('You’re offline. Scanning and PDFs still work.', 3500));
addEventListener('online', () => toast('Back online'));

/* ---------- storage (IndexedDB) ---------- */
const DB = (() => {
  let p;
  const open = () => p ||= new Promise((res, rej) => {
    const r = indexedDB.open('stackscan', 2);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
      if (!db.objectStoreNames.contains('users')) db.createObjectStore('users', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('docs')) db.createObjectStore('docs', { keyPath: 'id' }).createIndex('userId', 'userId');
      if (!db.objectStoreNames.contains('pageStore')) db.createObjectStore('pageStore', { keyPath: 'id' }).createIndex('docId', 'docId');
    };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  const wrap = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const st = async (name, mode = 'readonly') => (await open()).transaction(name, mode).objectStore(name);
  return {
    get: async (s, k) => wrap((await st(s)).get(k)),
    all: async s => wrap((await st(s)).getAll()),
    byIndex: async (s, i, v) => wrap((await st(s)).index(i).getAll(v)),
    keysByIndex: async (s, i, v) => wrap((await st(s)).index(i).getAllKeys(v)),
    put: async (s, v, k) => { const o = await st(s, 'readwrite'); return wrap(k === undefined ? o.put(v) : o.put(v, k)); },
    del: async (s, k) => wrap((await st(s, 'readwrite')).delete(k)),
    has: async s => (await open()).objectStoreNames.contains(s)
  };
})();

/* ---------- passwords & recovery codes ---------- */
const enc = new TextEncoder();
const b64 = buf => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const b64url = buf => b64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = t => unb64(t.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((t.length + 3) % 4));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const randB64 = n => b64(crypto.getRandomValues(new Uint8Array(n)));
async function pbkdf2(secret, salt, iter) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations: iter }, key, 256));
}
const KDF_ITER = 600000; // OWASP 2023+ recommendation for PBKDF2-HMAC-SHA256
const MIN_PW = 8;
async function makeSecret(secret) { const salt = randB64(16), iter = KDF_ITER; return { salt, iter, hash: await pbkdf2(secret, salt, iter) }; }
// Brute-force protection: after 5 wrong tries, wait 30 s, then 1, 2, 4 … min (max 1 h).
const lockedFor = u => Math.max(0, ((u.fail && u.fail.until) || 0) - Date.now());
const waitText = ms => ms >= 60e3 ? `${Math.ceil(ms / 60e3)} min` : `${Math.ceil(ms / 1e3)} s`;
async function noteFail(u) {
  const n = ((u.fail && u.fail.n) || 0) + 1;
  u.fail = { n, until: n >= 5 ? Date.now() + Math.min(3600e3, 30e3 * 2 ** (n - 5)) : 0 };
  await DB.put('users', u);
  return u.fail.until ? `Too many wrong attempts. Try again in ${waitText(lockedFor(u))}.` : '';
}
async function clearFail(u) { if (u.fail) { delete u.fail; await DB.put('users', u); } }
async function checkSecret(secret, rec) {
  if (!rec) return false;
  const a = await pbkdf2(secret, rec.salt, rec.iter);
  let diff = a.length ^ rec.hash.length; for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ rec.hash.charCodeAt(i % rec.hash.length);
  return diff === 0;
}
const normCode = c => c.toUpperCase().replace(/[^A-Z0-9]/g, '');
function recoveryCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', r = crypto.getRandomValues(new Uint8Array(12));
  let s = ''; r.forEach((v, i) => { s += A[v % 32]; if (i === 3 || i === 7) s += '-'; }); return s;
}
async function setRecovery(user) { const code = recoveryCode(); user.rec = await makeSecret(normCode(code)); return code; }

/* ---------- fingerprint / face unlock (WebAuthn, device screen lock) ---------- */
const bioAvailable = (async () => {
  try { return !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch (e) { return false; }
})();
async function bioRegister(user) {
  const cred = await navigator.credentials.create({ publicKey: {
    challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: 'Stackscan' },
    user: { id: enc.encode(user.id).slice(0, 64), name: user.email || user.name, displayName: user.name },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
    timeout: 60000, attestation: 'none' } });
  return b64(cred.rawId);
}
async function bioCheck(user) {
  const a = await navigator.credentials.get({ publicKey: {
    challenge: crypto.getRandomValues(new Uint8Array(32)), timeout: 60000, userVerification: 'required',
    allowCredentials: [{ type: 'public-key', id: unb64(user.credId) }] } });
  if (!a) throw new Error('no assertion');
}

/* ---------- Google sign-in (Google Identity Services) ---------- */
const GCID = ((window.STACKSCAN_CONFIG || {}).googleClientId || '').trim();
let gsiP = null, googleCtx = null;
const gNonce = b64url(crypto.getRandomValues(new Uint8Array(18)));
const isDark = () => { const t = document.documentElement.getAttribute('data-theme') || 'dark'; return t === 'system' ? !matchMedia('(prefers-color-scheme: light)').matches : t !== 'light'; };
function loadGsi() {
  if (!GCID) return Promise.reject(new Error('not configured'));
  return gsiP ||= new Promise((res, rej) => {
    const sc = h('script', { src: 'https://accounts.google.com/gsi/client', async: true });
    sc.onload = () => {
      try { google.accounts.id.initialize({ client_id: GCID, callback: r => onGoogleCredential(r), nonce: gNonce, ux_mode: 'popup', auto_select: false, cancel_on_tap_outside: true, itp_support: true }); res(); }
      catch (e) { gsiP = null; rej(e); }
    };
    sc.onerror = () => { gsiP = null; sc.remove(); rej(new Error('load')); };
    document.head.append(sc);
  });
}
function parseJwt(t) {
  const p = t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(decodeURIComponent(escape(atob(p + '==='.slice((p.length + 3) % 4)))));
}
// Renders the official Google button. ctx: { intent: 'auth' | 'match' | 'link', user?, err?, remember? }
function googleButton(ctx) {
  if (!GCID) return null;
  const wrap = h('div', { class: 'gbtn' }, h('div', { class: 'gbtn-skel' }, h('span', { class: 'g-dot' }), 'Loading Google sign-in…'));
  loadGsi().then(() => {
    googleCtx = ctx;
    requestAnimationFrame(() => {
      wrap.textContent = '';
      google.accounts.id.renderButton(wrap, { type: 'standard', theme: isDark() ? 'filled_black' : 'outline', size: 'large', text: 'continue_with', shape: 'pill', logo_alignment: 'center', width: Math.max(220, Math.min(400, Math.round(wrap.clientWidth || 320))) });
    });
  }).catch(() => { wrap.textContent = ''; wrap.append(h('p', { class: 'help', style: 'text-align:center', text: 'Google sign-in needs an internet connection.' })); });
  return wrap;
}
async function pictureData(url) {
  if (!url) return null;
  try { const r = await fetch(url.replace(/=s\d+-c$/, '=s256-c')); if (!r.ok) throw new Error('pic'); return await blobToDataURL(await r.blob()); }
  catch (e) { return /^https:\/\//.test(url) ? url : null; }
}
// Checks the ID token's RS256 signature with Google's published keys (no server needed).
async function verifyGoogleJwt(token) {
  const [h64, p64, s64] = token.split('.');
  const header = JSON.parse(new TextDecoder().decode(unb64url(h64)));
  if (header.alg !== 'RS256' || !header.kid) throw new Error('alg');
  const r = await fetch('https://www.googleapis.com/oauth2/v3/certs', { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
  const jwk = ((await r.json()).keys || []).find(k => k.kid === header.kid && k.kty === 'RSA');
  if (!jwk) throw new Error('kid');
  const key = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, unb64url(s64), enc.encode(h64 + '.' + p64)))) throw new Error('sig');
}
async function onGoogleCredential(resp) {
  const ctx = googleCtx || { intent: 'auth' };
  const fail = msg => { if (ctx.err) showErr(ctx.err, msg); else toast(msg, 4500); };
  let p;
  try { p = parseJwt(resp.credential); } catch (e) { return fail('Google sign-in didn’t finish. Try again.'); }
  if (p.aud !== GCID || !/^(https:\/\/)?accounts\.google\.com$/.test(p.iss) || p.exp * 1000 < Date.now() || p.nonce !== gNonce || p.email_verified === false) return fail('Google sign-in couldn’t be confirmed. Try again.');
  try { await verifyGoogleJwt(resp.credential); }
  catch (e) { return fail(navigator.onLine ? 'Google sign-in couldn’t be verified. Try again.' : 'Google sign-in needs an internet connection.'); }
  const users = await DB.all('users');
  const gInfo = { sub: p.sub, email: p.email || '', picture: p.picture || '' };
  if (ctx.intent === 'link') {
    if (users.some(u => u.google && u.google.sub === p.sub && u.id !== me.id)) return fail('That Google account is already used by another account on this device.');
    me.google = gInfo; if (!me.email) me.email = gInfo.email;
    if (!me.avatar) me.avatar = await pictureData(p.picture);
    await saveMe(); if (modalCancel) modalCancel(); toast('Google account connected'); openProfile(); return;
  }
  if (ctx.intent === 'match') {
    if (!ctx.user.google || ctx.user.google.sub !== p.sub) return fail(`That’s a different Google account. Use ${ctx.user.google ? ctx.user.google.email : 'the one connected to this account'}.`);
    return signedIn(ctx.user, ctx.remember ? ctx.remember.checked : true);
  }
  let u = users.find(x => x.google && x.google.sub === p.sub);
  if (!u) {
    u = { id: newId(), name: p.name || p.given_name || gInfo.email.split('@')[0] || 'Google user', email: gInfo.email, avatar: await pictureData(p.picture),
      createdAt: Date.now(), lastLogin: Date.now(), pw: null, rec: null, credId: null, signature: null, google: gInfo, settings: { ...DEFAULTS } };
    await DB.put('users', u); await seedSample(u.id);
    toast(`Welcome to Stackscan, ${u.name.split(' ')[0]}!`, 3000);
  }
  await signedIn(u, true);
}

/* ---------- session & views ---------- */
let me = null, isLocked = false, viewBeforeLock = 'libraryView', appReady = false, curView = null;
const SKEY = 'stackscan.session';
function saveSession(id, remember) { try { localStorage.removeItem(SKEY); sessionStorage.removeItem(SKEY); (remember ? localStorage : sessionStorage).setItem(SKEY, id); } catch (e) {} }
function readSession() { try { return localStorage.getItem(SKEY) || sessionStorage.getItem(SKEY); } catch (e) { return null; } }
function clearSession() { try { localStorage.removeItem(SKEY); sessionStorage.removeItem(SKEY); } catch (e) {} }
const saveMe = () => DB.put('users', me);
function applyTheme(t) {
  t = t || 'dark';
  document.documentElement.setAttribute('data-theme', t);
  try { localStorage.setItem('stackscan.theme', t); } catch (e) {}
  const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = isDark() ? '#0A0D18' : '#EEF1F8';
}
function applyMotion(reduce) {
  document.documentElement.classList.toggle('reduce-motion', !!reduce);
  try { localStorage.setItem('stackscan.motion', reduce ? 'reduce' : ''); } catch (e) {}
}
const DEPTH = { authView: 0, libraryView: 1, docView: 2, profileView: 2 };
let animateNext = false;
function slideInd(ind, target, instant) {
  if (!ind || !target) return;
  const pr = ind.parentElement, r = target.getBoundingClientRect(), pr0 = pr.getBoundingClientRect();
  if (!r.width) return;
  if (instant) { ind.style.transition = 'none'; requestAnimationFrame(() => requestAnimationFrame(() => ind.style.transition = '')); }
  let left = r.left - pr0.left + pr.scrollLeft, w = r.width;
  if (ind.id === 'navInd') { const nw = Math.min(w - 24, 112); left += (w - nw) / 2; w = nw; }
  ind.style.left = left + 'px'; ind.style.width = w + 'px';
}
function setNav(id) {
  for (const b of ['navHome', 'navProfile']) $('#' + b).setAttribute('aria-current', b === id ? 'page' : 'false');
  requestAnimationFrame(() => slideInd($('#navInd'), $('#' + id), !$('#navInd').style.width));
}
function show(v) {
  const prev = curView;
  if (v !== 'libraryView' && typeof selecting !== 'undefined' && selecting) { selecting = false; selected.clear(); $('#selBar').hidden = true; }
  for (const id of ['authView', 'libraryView', 'docView', 'profileView']) $('#' + id).hidden = id !== v;
  $('#nav').hidden = !(v === 'libraryView' || v === 'profileView');
  $('#docBar').hidden = v !== 'docView';
  if (v === 'libraryView' || v === 'profileView') setNav(v === 'libraryView' ? 'navHome' : 'navProfile');
  if (prev !== v) {
    scrollTo(0, 0);
    const el = $('#' + v), dir = prev == null || v === 'authView' || prev === 'authView' ? 'fade' : DEPTH[v] >= DEPTH[prev] ? 'fwd' : 'back';
    el.classList.remove('enter-fwd', 'enter-back', 'enter-fade'); void el.offsetWidth; el.classList.add('enter-' + dir);
    animateNext = true;
  }
  curView = v;
}
function closeOverlays() {
  if (!$('#editor').hidden) closeEditor();
  for (const id of ['#sheet', '#ocrSheet', '#sigSheet', '#menu', '#iosHint']) closeSheet(id, true);
  if (!$('#modal').hidden && modalCancel) modalCancel();
}
const navPush = () => { try { history.pushState({ stackscan: 1 }, ''); } catch (e) {} };

/* ---------- sign in / sign up screens ---------- */
function field(label, input, help) {
  return h('div', { class: 'field' }, h('label', { for: input.id, text: label }), input, help ? h('p', { class: 'help', text: help }) : null);
}
const errEl = () => h('p', { class: 'form-err', hidden: true });
function showErr(el, msg) { el.textContent = msg; el.hidden = false; }

async function renderAuth(mode = 'auto', data = {}) {
  const users = (await DB.all('users')).sort((a, b) => (b.lastLogin || 0) - (a.lastLogin || 0));
  if (mode === 'auto') { mode = !users.length ? 'signup' : users.length === 1 ? 'signin' : 'accounts'; if (mode === 'signin') data.user = users[0]; }
  const card = $('#authCard'); card.textContent = '';
  show('authView');

  if (mode === 'accounts') {
    card.append(h('h2', { text: 'Welcome back' }), h('p', { class: 'sub', text: 'Choose your account.' }));
    const list = h('div', { class: 'acct-list' });
    let k = 0;
    for (const u of users) {
      const av = h('span', { class: 'avatar md' }); setAvatar(av, u);
      list.append(h('button', { class: 'acct stagger', style: `--i:${k++}`, type: 'button', onclick: () => renderAuth('signin', { user: u }) }, av,
        h('span', { class: 'who' }, h('b', { text: u.name }), h('small', { text: (u.google ? 'Google · ' : '') + (u.email || 'Account on this device') }))));
    }
    card.append(list);
    const g = googleButton({ intent: 'auth' });
    if (g) card.append(g, h('div', { class: 'or', text: 'or' }));
    card.append(h('button', { class: 'btn block', type: 'button', onclick: () => renderAuth('signup') }, 'Create a new account'));
    return;
  }

  if (mode === 'signin' || mode === 'locked') {
    const u = data.user, locked = mode === 'locked';
    const av = h('span', { class: 'avatar lg' }); setAvatar(av, u);
    card.append(h('div', { class: 'auth-user' }, av, h('b', { text: locked ? `Locked · ${u.name}` : `Hi, ${u.name.split(' ')[0]}` }), h('small', { class: 'mono-sm', text: locked ? 'ENTER YOUR PASSWORD TO CONTINUE' : (u.email || 'ACCOUNT ON THIS DEVICE') })));
    const form = h('form');
    const pw = h('input', { class: 'input', id: 'siPw', type: 'password', autocomplete: 'current-password', required: true });
    if (u.pw) form.append(field('Password', pw));
    let remember = null;
    if (!locked) { remember = h('input', { type: 'checkbox', id: 'siRem', checked: true }); form.append(h('label', { class: 'check', for: 'siRem', style: 'margin-bottom:14px' }, remember, 'Keep me signed in on this device')); }
    const err = errEl(), btn = h('button', { class: 'btn primary block', type: 'submit' }, locked ? 'Unlock' : 'Sign in');
    form.append(err);
    if (u.pw) form.append(btn);
    form.onsubmit = async e => {
      e.preventDefault(); btn.disabled = true;
      try {
        const fresh = (await DB.get('users', u.id)) || u;
        if (lockedFor(fresh)) return showErr(err, `Too many wrong attempts. Try again in ${waitText(lockedFor(fresh))}.`);
        if (await checkSecret(pw.value, fresh.pw)) {
          await clearFail(fresh);
          if (fresh.pw.iter < KDF_ITER) { fresh.pw = await makeSecret(pw.value); await DB.put('users', fresh); }
          await signedIn(fresh, remember ? remember.checked : true);
        } else { showErr(err, (await noteFail(fresh)) || 'That password isn’t right. Try again, or use “Forgot password?”.'); pw.value = ''; pw.focus(); }
      } finally { btn.disabled = false; }
    };
    card.append(form);
    let alt = !!u.pw;
    if (u.google) {
      const g = googleButton({ intent: 'match', user: u, err, remember });
      if (g) { if (alt) card.append(h('div', { class: 'or', text: 'or' })); card.append(g); alt = true; }
      else if (!u.pw) card.append(h('p', { class: 'help', text: 'This account uses Google sign-in, which isn’t set up in this copy of the app.' }));
    }
    if (u.credId && await bioAvailable) {
      const bio = h('button', { class: 'btn block', type: 'button', html: icon('i-finger') }, 'Use fingerprint or face');
      bio.onclick = async () => { try { await bioCheck(u); await signedIn(u, remember ? remember.checked : true); } catch (e) { showErr(err, 'The fingerprint or face check didn’t finish. Use your password instead.'); } };
      if (alt) card.append(h('div', { class: 'or', text: 'or' }));
      card.append(bio);
    }
    const links = h('div', { class: 'auth-links' }, u.pw ? h('button', { class: 'link', type: 'button', onclick: () => renderAuth('forgot', { user: u }) }, 'Forgot password?') : h('span'));
    if (locked) links.append(h('button', { class: 'link', type: 'button', onclick: signOut }, 'Sign out'));
    else if (users.length > 1) links.append(h('button', { class: 'link', type: 'button', onclick: () => renderAuth('accounts') }, 'Use another account'));
    else links.append(h('button', { class: 'link', type: 'button', onclick: () => renderAuth('signup') }, 'Create new account'));
    card.append(links);
    if (u.pw) setTimeout(() => pw.focus(), 80);
    return;
  }

  if (mode === 'signup') {
    card.append(h('h2', { text: users.length ? 'Create an account' : 'Create your account' }), h('p', { class: 'sub', text: 'Keep your scans private with a password. It takes 20 seconds.' }));
    const name = h('input', { class: 'input', id: 'suName', autocomplete: 'name', maxlength: 60, required: true });
    const email = h('input', { class: 'input', id: 'suEmail', type: 'email', autocomplete: 'email', maxlength: 120 });
    const pw = h('input', { class: 'input', id: 'suPw', type: 'password', autocomplete: 'new-password', required: true });
    const pw2 = h('input', { class: 'input', id: 'suPw2', type: 'password', autocomplete: 'new-password', required: true });
    const err = errEl(), btn = h('button', { class: 'btn primary block', type: 'submit' }, 'Create account');
    const form = h('form', {}, field('Your name', name), field('Email (optional)', email), field('Password', pw, `At least ${MIN_PW} characters.`), field('Confirm password', pw2), err, btn);
    const g = googleButton({ intent: 'auth', err });
    if (g) card.append(g, h('div', { class: 'or', text: 'or sign up with email' }));
    form.onsubmit = async e => {
      e.preventDefault();
      if (!name.value.trim()) return showErr(err, 'Enter your name.');
      if (pw.value.length < MIN_PW) return showErr(err, `Use a password with at least ${MIN_PW} characters.`);
      if (pw.value !== pw2.value) return showErr(err, 'The two passwords don’t match.');
      btn.disabled = true; btn.textContent = 'Creating account…';
      try {
        const u = { id: newId(), name: name.value.trim(), email: email.value.trim(), avatar: null, createdAt: Date.now(), lastLogin: Date.now(),
          pw: await makeSecret(pw.value), credId: null, signature: null, settings: { ...DEFAULTS, autolock: 15 } };
        const code = await setRecovery(u);
        await DB.put('users', u);
        await seedSample(u.id);
        renderAuth('code', { user: u, code, then: () => signedIn(u, true) });
      } catch (e2) { showErr(err, 'Couldn’t create the account. Check that this browser allows storage, then try again.'); btn.disabled = false; btn.textContent = 'Create account'; }
    };
    card.append(form);
    if (users.length) card.append(h('div', { class: 'auth-links' }, h('button', { class: 'link', type: 'button', onclick: () => renderAuth('auto') }, 'I already have an account')));
    if (!g) setTimeout(() => name.focus(), 80);
    return;
  }

  if (mode === 'code') {
    card.append(h('h2', { text: 'Save your recovery code' }),
      h('p', { class: 'sub', text: 'If you forget your password, this code is the only way back into your account. Write it down or keep a screenshot somewhere safe.' }),
      codeBlock(data.code));
    const ok = h('input', { type: 'checkbox', id: 'codeOk' });
    const btn = h('button', { class: 'btn primary block', type: 'button', disabled: true, onclick: data.then }, 'Continue');
    ok.onchange = () => btn.disabled = !ok.checked;
    card.append(h('label', { class: 'check', for: 'codeOk', style: 'margin:6px 0 14px' }, ok, 'I saved my recovery code'), btn);
    return;
  }

  if (mode === 'forgot') {
    const u = data.user;
    card.append(h('h2', { text: 'Reset your password' }), h('p', { class: 'sub', text: `Enter the recovery code you saved when you created the account for ${u.name}.` }));
    const code = h('input', { class: 'input', id: 'fgCode', autocomplete: 'off', placeholder: 'XXXX-XXXX-XXXX', style: 'font-family:var(--f-mono);letter-spacing:.06em;text-transform:uppercase' });
    const pw = h('input', { class: 'input', id: 'fgPw', type: 'password', autocomplete: 'new-password' });
    const pw2 = h('input', { class: 'input', id: 'fgPw2', type: 'password', autocomplete: 'new-password' });
    const err = errEl(), btn = h('button', { class: 'btn primary block', type: 'submit' }, 'Set new password');
    const form = h('form', {}, field('Recovery code', code), field('New password', pw, `At least ${MIN_PW} characters.`), field('Confirm new password', pw2), err, btn);
    form.onsubmit = async e => {
      e.preventDefault();
      if (pw.value.length < MIN_PW) return showErr(err, `Use a password with at least ${MIN_PW} characters.`);
      if (pw.value !== pw2.value) return showErr(err, 'The two passwords don’t match.');
      btn.disabled = true;
      try {
        const cur = (await DB.get('users', u.id)) || u;
        if (lockedFor(cur)) return showErr(err, `Too many wrong attempts. Try again in ${waitText(lockedFor(cur))}.`);
        if (!(await checkSecret(normCode(code.value), cur.rec))) return showErr(err, (await noteFail(cur)) || 'That recovery code doesn’t match this account. Check it and try again.');
        Object.assign(u, cur); delete u.fail;
        u.pw = await makeSecret(pw.value);
        const fresh = await setRecovery(u);
        await DB.put('users', u);
        renderAuth('code', { user: u, code: fresh, then: () => signedIn(u, true) });
        toast('Password changed. Your old recovery code no longer works.', 4000);
      } finally { btn.disabled = false; }
    };
    card.append(form, h('div', { class: 'auth-links' }, h('button', { class: 'link', type: 'button', onclick: () => renderAuth('signin', { user: u }) }, 'Back to sign in')));
    setTimeout(() => code.focus(), 80);
  }
}
function codeBlock(code) {
  const wrap = h('div');
  const c = h('div', { class: 'code', text: code });
  const copy = h('button', { class: 'btn block', type: 'button', html: icon('i-copy') }, 'Copy code');
  copy.onclick = async () => { if (await copyText(code)) toast('Recovery code copied'); };
  wrap.append(c, copy);
  return wrap;
}

async function signedIn(u, remember) {
  me = await DB.get('users', u.id) || u;
  me.settings = { ...DEFAULTS, ...(me.settings || {}) };
  if (!me.settings.themeV2) { me.settings.theme = 'dark'; me.settings.themeV2 = true; }
  if (!Array.isArray(me.folders)) me.folders = [];
  me.lastLogin = Date.now(); await saveMe();
  lastActive = Date.now();
  if (isLocked) {
    isLocked = false;
    if (appReady) { show(viewBeforeLock); if (viewBeforeLock === 'libraryView') renderLibrary(); return; }
  } else saveSession(me.id, remember);
  applyTheme(me.settings.theme); applyMotion(me.settings.reduceMotion);
  await migrateLegacy();
  appReady = true;
  await showLibrary();
  if (!me.settings.onboarded) setTimeout(showTour, 500);
  await consumeShared();
}
async function signOut() {
  if (currentDoc) await flushSave();
  closeOverlays();
  clearSession(); me = null; isLocked = false; appReady = false; currentDoc = null; pages = []; docs = [];
  applyTheme('dark'); applyMotion(false);
  renderAuth('auto');
}
function lock() {
  if (!me || isLocked || !appReady) return;
  isLocked = true; viewBeforeLock = curView && curView !== 'authView' ? curView : 'libraryView';
  if (currentDoc) flushSave();
  closeOverlays();
  renderAuth('locked', { user: me });
}
let lastActive = Date.now(), hiddenAt = 0;
['pointerdown', 'keydown', 'scroll'].forEach(ev => addEventListener(ev, () => lastActive = Date.now(), { passive: true }));
document.addEventListener('visibilitychange', () => { if (document.hidden) hiddenAt = Date.now(); else checkLock(Math.max(hiddenAt, 0) || lastActive); });
setInterval(() => checkLock(lastActive), 20000);
function checkLock(since) { const m = me && +me.settings.autolock; if (!m || isLocked) return; if (Date.now() - since > m * 60000) lock(); }

/* ---------- pages & documents ---------- */
function makeThumb(p) { p.thumb = I.render(p, p.small, 420).toDataURL('image/jpeg', .82); }
function makePage(src, o = {}) {
  const s = (me && me.settings) || DEFAULTS;
  const p = { id: newId(), src, small: I.downscale(src, SMALL), rot: 0, filter: o.filter || s.filter, sample: !!o.sample, blob: null, dirty: true };
  p.quad = (o.autocrop ?? s.autocrop) ? I.detect(p) : I.fullQuad(src);
  makeThumb(p);
  return p;
}
async function writePages(docId, list) {
  for (const p of list) {
    if (!p.blob) p.blob = await toBlob(p.src);
    await DB.put('pageStore', { id: p.id, docId, blob: p.blob, quad: p.quad, rot: p.rot, filter: p.filter, adj: p.adj || null, thumb: p.thumb, sample: p.sample });
    p.dirty = false;
  }
}
async function createDoc(name, list = [], extra = {}) {
  const d = { id: newId(), userId: extra.userId || me.id, name, createdAt: Date.now(), updatedAt: Date.now(), pageIds: list.map(p => p.id),
    starred: false, text: extra.text || '', cover: list[0] ? list[0].thumb : null, sample: !!extra.sample };
  await writePages(d.id, list);
  await DB.put('docs', d);
  return d;
}
async function seedSample(userId) {
  const list = I.sampleShots().map(c => makePage(c, { filter: 'magic', autocrop: true, sample: true }));
  await createDoc('Sample: café receipt & lecture notes', list, { userId, sample: true });
}
async function deleteDocData(d) {
  const keys = await DB.keysByIndex('pageStore', 'docId', d.id);
  for (const k of keys) await DB.del('pageStore', k);
  await DB.del('docs', d.id);
}
async function migrateLegacy() {
  try {
    if (await DB.get('meta', 'migrated')) return;
    await DB.put('meta', true, 'migrated');
    if (!(await DB.has('pages'))) return;
    const order = await DB.get('meta', 'order');
    if (!order || !order.length) return;
    const list = [];
    for (const id of order) {
      const r = await DB.get('pages', id);
      if (!r || r.sample) continue;
      const src = await canvasFromBlob(r.blob);
      const p = { id: newId(), src, small: I.downscale(src, SMALL), blob: r.blob, quad: r.quad, rot: r.rot || 0, filter: r.filter || 'magic', sample: false };
      makeThumb(p); list.push(p);
    }
    if (list.length) { await createDoc('My earlier scan', list); toast('Your pages from the previous version are in “My earlier scan”.', 4500); }
  } catch (e) {}
}

/* ---------- library ---------- */
let docs = [];
async function showLibrary() {
  docs = await DB.byIndex('docs', 'userId', me.id);
  const limit = Date.now() - 30 * 864e5;
  for (const d of docs.filter(x => x.deletedAt && x.deletedAt < limit)) await deleteDocData(d);
  docs = docs.filter(x => !(x.deletedAt && x.deletedAt < limit));
  show('libraryView'); renderLibrary();
}
function greeting() { const hr = new Date().getHours(); return hr >= 5 && hr < 12 ? 'Good morning' : hr >= 12 && hr < 18 ? 'Good afternoon' : 'Good evening'; }
const FOLDER_COLORS = ['#7D8DFF', '#FFD43B', '#4ADE9B', '#FF8A65', '#E879F9', '#38BDF8', '#F87171'];
let activeTab = 'all';
const folderById = id => (me && me.folders || []).find(f => f.id === id);
function renderLibrary() {
  setAvatar($('#avatarBtn'), me);
  $('#helloDate').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  $('#helloName').textContent = `${greeting()}, ${me.name.split(' ')[0]}`;
  const live = docs.filter(d => !d.deletedAt), trashed = docs.filter(d => d.deletedAt);
  const pc = live.reduce((a, d) => a + d.pageIds.length, 0);
  if (animateNext) { countUp($('#stDocsL'), live.length); countUp($('#stPagesL'), pc); countUp($('#stFoldersL'), me.folders.length); }
  else { $('#stDocsL').textContent = live.length; $('#stPagesL').textContent = pc; $('#stFoldersL').textContent = me.folders.length; }
  if (activeTab === 'trash' ? !trashed.length : activeTab !== 'all' && activeTab !== 'starred' && !folderById(activeTab)) activeTab = 'all';
  const inTrash = activeTab === 'trash';
  renderTabs();
  const listView = me.settings.libView === 'list';
  $('#vtGrid').setAttribute('aria-pressed', String(!listView)); $('#vtList').setAttribute('aria-pressed', String(listView));
  const q = $('#search').value.trim().toLowerCase(), sort = $('#sort').value;
  const inTab = d => inTrash ? !!d.deletedAt : !d.deletedAt && (activeTab === 'all' || (activeTab === 'starred' ? d.starred : d.folderId === activeTab));
  const list = docs.filter(d => inTab(d) && (!q || d.name.toLowerCase().includes(q) || (d.text || '').toLowerCase().includes(q)));
  if (inTrash) list.sort((a, b) => b.deletedAt - a.deletedAt); else list.sort(sort === 'name' ? (a, b) => a.name.localeCompare(b.name) : sort === 'oldest' ? (a, b) => a.createdAt - b.createdAt : sort === 'pages' ? (a, b) => b.pageIds.length - a.pageIds.length : (a, b) => b.updatedAt - a.updatedAt);
  $('#docCount').textContent = list.length;
  const box = $('#docs'); box.textContent = ''; box.classList.toggle('list', listView); box.classList.toggle('selecting', selecting);
  for (const id of [...selected]) if (!list.some(d => d.id === id)) selected.delete(id);
  updateSelBar(inTrash);
  $('#selectBtn').hidden = !list.length;
  const stag = animateNext; animateNext = false;
  const f = folderById(activeTab);
  if (inTrash) { const note = h('div', { class: 'trash-note' }, h('span', { text: 'Documents in Trash are deleted for good after 30 days.' })); const empty = h('button', { class: 'btn sm danger', type: 'button' }, 'Empty Trash'); empty.onclick = emptyTrash; note.append(empty); box.append(note); note.style.gridColumn = '1 / -1'; }
  if (!live.length && !inTrash) box.append(h('div', { class: 'empty' }, emptyArt(), h('h2', { text: 'No documents yet' }), h('p', { text: 'Tap the scan button to photograph a document, or Import to turn photos from your gallery into a PDF.' })));
  else if (!list.length) box.append(h('div', { class: 'empty' }, emptyArt(), h('h2', { text: q ? 'Nothing found' : f ? `“${f.name}” is empty` : 'No starred documents' }),
    h('p', { text: q ? `No document name or scanned text matches “${q}”.` : f ? 'Open a document’s menu (⋯) and choose “Move to folder”, or scan while this folder is selected.' : 'Tap the star under a document to keep it here.' })));
  list.forEach((d, idx) => {
    const cover = h('button', { class: 'cover', 'aria-label': selecting ? `Select ${d.name}` : `Open ${d.name}` });
    cover.onclick = () => { if (longPressed) { longPressed = false; return; } if (selecting) return toggleSel(d, cover.parentElement); if (inTrash) return trashMenu(d); openDoc(d, null, cover); };
    holdToSelect(cover, d);
    if (d.cover) cover.append(h('img', { src: d.cover, alt: '' })); else cover.append(h('span', { class: 'ph', html: icon('i-pdf') }));
    if (d.sample && !inTrash) cover.append(h('span', { class: 'badge', text: 'Sample' }));
    if (inTrash) cover.append(h('span', { class: 'gone', text: `${Math.max(1, 30 - Math.floor((Date.now() - d.deletedAt) / 864e5))} DAYS LEFT` }));
    cover.append(h('span', { class: 'sel-check', html: icon('i-check') }));
    const df = folderById(d.folderId);
    if (df && activeTab !== df.id) cover.append(h('span', { class: 'fold' }, h('i', { style: `background:${df.color}` }), df.name));
    cover.append(h('span', { class: 'stack', text: `${d.pageIds.length} p` }));
    const textHit = q && !d.name.toLowerCase().includes(q);
    const star = h('button', { class: 'icon-btn sm star', 'aria-pressed': String(!!d.starred), 'aria-label': d.starred ? `Unstar ${d.name}` : `Star ${d.name}`, html: icon('i-star') });
    star.onclick = async () => { d.starred = !d.starred; star.setAttribute('aria-pressed', String(d.starred)); star.classList.remove('pop'); void star.offsetWidth; star.classList.add('pop'); await DB.put('docs', d); setTimeout(renderLibrary, activeTab === 'starred' ? 350 : 0); };
    const more = h('button', { class: 'icon-btn sm', 'aria-label': `More options for ${d.name}`, html: icon('i-dots'), onclick: () => inTrash ? trashMenu(d) : docMenu(d) });
    if (inTrash) star.style.visibility = 'hidden';
    const sub = inTrash ? `Deleted ${fmtDate(d.deletedAt)}` : textHit ? 'Found in scanned text' : listView ? `${plural(d.pageIds.length, 'page')} · ${fmtDate(d.updatedAt)}${df ? ' · ' + df.name : ''}` : fmtDate(d.updatedAt);
    box.append(h('div', { class: 'doc-card' + (stag ? ' stagger' : '') + (selected.has(d.id) ? ' sel' : ''), 'data-id': d.id, style: `--i:${Math.min(idx, 12)}` }, cover,
      h('div', { class: 'doc-meta' }, h('div', { class: 't' }, h('b', { text: d.name }), h('small', { text: sub })), star, more)));
  });
  $('#camBtn').classList.toggle('pulse', !live.length);
}
function renderTabs() {
  const tabs = $('#tabs'), ind = $('#tabInd');
  tabs.querySelectorAll('.tab').forEach(t => t.remove());
  const mk = (id, label, extra, count) => {
    const t = h('button', { class: 'tab', role: 'tab', 'aria-selected': String(activeTab === id), 'data-id': id }, extra, label, count != null ? h('small', { text: count }) : null);
    t.onclick = () => { if (activeTab !== id) exitSelect(true); activeTab = id; animateNext = true; renderLibrary(); const sel = $('#tabs .tab[aria-selected="true"]'); if (sel) sel.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' }); };
    tabs.append(t); return t;
  };
  const live = docs.filter(d => !d.deletedAt), trashed = docs.length - live.length;
  mk('all', 'All', null, live.length);
  mk('starred', 'Starred', h('span', { html: icon('i-star'), style: 'display:contents' }), live.filter(d => d.starred).length);
  for (const f of me.folders) mk(f.id, f.name, h('i', { class: 'dot', style: `background:${f.color}` }), live.filter(d => d.folderId === f.id).length);
  if (trashed) mk('trash', 'Trash', h('span', { html: icon('i-del'), style: 'display:contents' }), trashed);
  const add = h('button', { class: 'tab add', html: icon('i-plus') }, 'Folder'); add.onclick = () => newFolder(); tabs.append(add);
  $('#folderMore').hidden = !folderById(activeTab);
  const sel = tabs.querySelector('.tab[aria-selected="true"]');
  requestAnimationFrame(() => slideInd(ind, sel, !ind.style.width));
}
async function newFolder(thenMove) {
  let color = FOLDER_COLORS[me.folders.length % FOLDER_COLORS.length];
  const pick = h('div', { class: 'color-pick', role: 'radiogroup', 'aria-label': 'Folder color' });
  FOLDER_COLORS.forEach(c => { const b = h('button', { type: 'button', style: `background:${c}`, 'aria-label': 'Folder color', 'aria-pressed': String(c === color) }); b.onclick = () => { color = c; pick.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); }; pick.append(b); });
  const r = await ask({ title: 'New folder', message: 'Group related documents, like “Receipts”, “Class notes” or “ID cards”.', fields: [{ label: 'Folder name', max: 40 }], extra: pick, ok: 'Create folder',
    validate: v => !v[0].trim() ? 'Enter a folder name.' : me.folders.some(f => f.name.toLowerCase() === v[0].trim().toLowerCase()) ? 'You already have a folder with that name.' : '' });
  if (!r) return null;
  const f = { id: newId(), name: r[0].trim(), color };
  me.folders.push(f); await saveMe();
  if (thenMove) await thenMove(f);
  else { activeTab = f.id; animateNext = true; if (curView === 'libraryView') renderLibrary(); toast(`Folder “${f.name}” created`); }
  return f;
}
async function moveToFolder(d) {
  const set = async f => { d.folderId = f ? f.id : null; await DB.put('docs', d); if (currentDoc === d) updateDocHeader(); if (curView === 'libraryView') renderLibrary(); toast(f ? `Moved to “${f.name}”` : 'Removed from folder'); };
  showMenu(`Move “${d.name}”`, [
    ...me.folders.map(f => ({ label: f.name, dot: f.color, on: d.folderId === f.id, fn: () => set(f) })),
    { label: 'No folder', icon: 'i-page', on: !d.folderId, fn: () => set(null) },
    { label: 'New folder…', icon: 'i-plus', fn: () => newFolder(set) }
  ]);
}
$('#folderMore').onclick = () => {
  const f = folderById(activeTab); if (!f) return;
  showMenu(f.name, [
    { label: 'Rename folder', icon: 'i-pen', fn: async () => {
      const r = await ask({ title: 'Rename folder', fields: [{ label: 'Folder name', value: f.name, max: 40 }], ok: 'Rename', validate: v => v[0].trim() ? '' : 'Enter a name.' });
      if (r) { f.name = r[0].trim(); await saveMe(); renderLibrary(); } } },
    { label: 'Delete folder', icon: 'i-del', danger: true, fn: async () => {
      const n = docs.filter(d => d.folderId === f.id);
      const ok = await ask({ title: `Delete “${f.name}”?`, message: n.length ? `The ${plural(n.length, 'document')} inside will stay in your library, just without a folder.` : 'The folder is empty.', ok: 'Delete folder', danger: true });
      if (!ok) return;
      for (const d of n) { d.folderId = null; await DB.put('docs', d); }
      me.folders = me.folders.filter(x => x.id !== f.id); await saveMe(); activeTab = 'all'; renderLibrary(); toast('Folder deleted'); } }
  ]);
};
function emptyArt() {
  return h('div', { class: 'doc-art sm', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i'), h('span', { class: 'beam' }));
}
$('#search').addEventListener('input', () => renderLibrary());
$('#sort').addEventListener('change', () => { animateNext = true; renderLibrary(); });
$('#vtGrid').onclick = () => { me.settings.libView = 'grid'; saveMe(); animateNext = true; renderLibrary(); };
$('#vtList').onclick = () => { me.settings.libView = 'list'; saveMe(); animateNext = true; renderLibrary(); };
$('#qaScan').onclick = () => $('#camInput').click();
$('#qaImport').onclick = () => $('#galInput').click();
$('#qaFolder').onclick = () => newFolder();
$('#qaBackup').onclick = () => { openProfile(); setTimeout(() => $('#backupBtn').click(), 450); };
$('#navHome').onclick = () => { if (curView === 'profileView') history.back(); };
$('#navProfile').onclick = () => { if (curView !== 'profileView') openProfile(); };
addEventListener('resize', () => {
  if (curView === 'libraryView') { slideInd($('#tabInd'), $('#tabs .tab[aria-selected="true"]'), true); slideInd($('#navInd'), $('#navHome'), true); }
  else if (curView === 'profileView') slideInd($('#navInd'), $('#navProfile'), true);
});
$('#avatarBtn').onclick = () => openProfile();

function docMenu(d) {
  showMenu(d.name, [
    { label: 'Open', icon: 'i-imgs', fn: () => openDoc(d) },
    { label: 'Export PDF', icon: 'i-down', fn: () => openDoc(d, openExport) },
    { label: 'Extract text', icon: 'i-text', fn: () => openDoc(d, openOcr) },
    { label: 'Move to folder', icon: 'i-folder', fn: () => moveToFolder(d) },
    { label: 'Rename', icon: 'i-pen', fn: () => renameDoc(d) },
    { label: 'Duplicate', icon: 'i-copy', fn: () => duplicateDoc(d) },
    { label: 'Move to Trash', icon: 'i-del', danger: true, fn: () => deleteDoc(d) }
  ]);
}
async function renameDoc(d) {
  const r = await ask({ title: 'Rename document', fields: [{ label: 'Name', value: d.name, max: 120 }], ok: 'Rename', validate: v => v[0].trim() ? '' : 'Enter a name.' });
  if (!r) return;
  d.name = r[0].trim(); d.updatedAt = Date.now(); await DB.put('docs', d);
  if (currentDoc === d) $('#docName').textContent = d.name;
  if (curView === 'libraryView') renderLibrary();
}
async function duplicateDoc(d) {
  const copy = { ...d, id: newId(), name: `${d.name} (copy)`, createdAt: Date.now(), updatedAt: Date.now(), pageIds: [], starred: false };
  for (const pid of d.pageIds) { const r = await DB.get('pageStore', pid); if (!r) continue; const nr = { ...r, id: newId(), docId: copy.id }; await DB.put('pageStore', nr); copy.pageIds.push(nr.id); }
  await DB.put('docs', copy); docs.push(copy); renderLibrary(); toast(`Made a copy: ${copy.name}`);
}
async function deleteDoc(d) {
  haptic(12);
  d.deletedAt = Date.now(); await DB.put('docs', d);
  if (currentDoc && currentDoc.id === d.id) { currentDoc = null; pages = []; history.back(); }
  else renderLibrary();
  toast('Moved to Trash', 5000, { label: 'Undo', fn: () => restoreDoc(d) });
}
async function restoreDoc(d, quiet) {
  delete d.deletedAt; await DB.put('docs', d);
  if (!docs.includes(d)) docs.push(d);
  if (curView === 'libraryView') renderLibrary();
  if (!quiet) toast(`Restored “${d.name}”`);
}
async function purgeDocs(list) {
  for (const d of list) await deleteDocData(d);
  const ids = new Set(list.map(d => d.id)); docs = docs.filter(d => !ids.has(d.id));
  renderLibrary();
}
function trashMenu(d) {
  showMenu(d.name, [
    { label: 'Restore', icon: 'i-restore', fn: () => restoreDoc(d) },
    { label: 'Delete forever', icon: 'i-del', danger: true, fn: async () => {
      const ok = await ask({ title: 'Delete forever?', message: `“${d.name}” will be removed from this device. This can’t be undone.`, ok: 'Delete forever', danger: true });
      if (ok) { await purgeDocs([d]); toast('Deleted forever'); } } }
  ]);
}
async function emptyTrash() {
  const t = docs.filter(d => d.deletedAt);
  const ok = await ask({ title: 'Empty Trash?', message: `${plural(t.length, 'document')} will be removed from this device for good.`, ok: 'Empty Trash', danger: true });
  if (!ok) return;
  await purgeDocs(t); activeTab = 'all'; renderLibrary(); toast('Trash emptied');
}

/* selection mode */
let selecting = false, longPressed = false;
const selected = new Set();
function holdToSelect(el, d) {
  let t;
  el.addEventListener('pointerdown', () => { if (selecting) return; t = setTimeout(() => { longPressed = true; haptic(20); enterSelect(); selected.add(d.id); renderLibrary(); }, 480); });
  ['pointerup', 'pointerleave', 'pointercancel', 'pointermove'].forEach(ev => el.addEventListener(ev, e => { if (ev === 'pointermove' && Math.abs(e.movementX) + Math.abs(e.movementY) < 4) return; clearTimeout(t); }));
  el.addEventListener('contextmenu', e => e.preventDefault());
}
function enterSelect() { selecting = true; selected.clear(); }
function exitSelect(silent) { selecting = false; selected.clear(); if (!silent && curView === 'libraryView') renderLibrary(); else updateSelBar(); }
function toggleSel(d, card) {
  haptic(6);
  if (selected.has(d.id)) selected.delete(d.id); else selected.add(d.id);
  card.classList.toggle('sel', selected.has(d.id));
  updateSelBar(activeTab === 'trash');
}
function updateSelBar(inTrash) {
  const on = selecting && curView === 'libraryView';
  $('#selBar').hidden = !on;
  if (curView === 'libraryView') $('#nav').hidden = on;
  $('#docs').classList.toggle('selecting', on);
  $('#selectLbl').textContent = on ? 'Done' : 'Select';
  if (!on) return;
  const n = selected.size;
  $('#selCount').textContent = n ? `${n} selected` : 'Tap to select';
  $('#selMove').hidden = $('#selMerge').hidden = !!inTrash; $('#selRestore').hidden = !inTrash;
  $('#selMove').disabled = $('#selDelete').disabled = $('#selRestore').disabled = !n;
  $('#selMerge').disabled = n < 2;
}
const selDocs = () => docs.filter(d => selected.has(d.id));
$('#selectBtn').onclick = () => { if (selecting) exitSelect(); else { enterSelect(); renderLibrary(); } };
$('#selCancel').onclick = () => exitSelect();
$('#selMove').onclick = () => {
  const list = selDocs(); if (!list.length) return;
  const set = async f => { for (const d of list) { d.folderId = f ? f.id : null; await DB.put('docs', d); } exitSelect(); toast(f ? `Moved ${plural(list.length, 'document')} to “${f.name}”` : `Removed ${plural(list.length, 'document')} from folders`); };
  showMenu(`Move ${plural(list.length, 'document')}`, [
    ...me.folders.map(f => ({ label: f.name, dot: f.color, fn: () => set(f) })),
    { label: 'No folder', icon: 'i-page', fn: () => set(null) },
    { label: 'New folder…', icon: 'i-plus', fn: () => newFolder(set) }
  ]);
};
$('#selMerge').onclick = async () => {
  const list = selDocs(); if (list.length < 2) return;
  const order = [...selected].map(id => list.find(d => d.id === id)).filter(Boolean);
  const r = await ask({ title: `Merge ${plural(order.length, 'document')}?`, message: 'The pages are combined in the order you selected them. Your original documents stay as they are.', fields: [{ label: 'Name of the new document', value: `${order[0].name} (merged)`, max: 120 }], ok: 'Merge', validate: v => v[0].trim() ? '' : 'Enter a name.' });
  if (!r) return;
  const nd = { id: newId(), userId: me.id, name: r[0].trim(), createdAt: Date.now(), updatedAt: Date.now(), pageIds: [], starred: false, text: order.map(d => d.text || '').filter(Boolean).join('\n\n'), cover: order[0].cover, folderId: order[0].folderId || null, sample: false };
  for (const d of order) for (const pid of d.pageIds) { const rec = await DB.get('pageStore', pid); if (!rec) continue; const c = { ...rec, id: newId(), docId: nd.id, sample: false }; await DB.put('pageStore', c); nd.pageIds.push(c.id); }
  await DB.put('docs', nd); docs.push(nd); exitSelect(true); animateNext = true; renderLibrary(); haptic(15);
  toast(`Merged into “${nd.name}” · ${plural(nd.pageIds.length, 'page')}`, 4000, { label: 'Open', fn: () => openDoc(nd) });
};
$('#selDelete').onclick = async () => {
  const list = selDocs(); if (!list.length) return;
  if (activeTab === 'trash') {
    const ok = await ask({ title: `Delete ${plural(list.length, 'document')} forever?`, message: 'They will be removed from this device. This can’t be undone.', ok: 'Delete forever', danger: true });
    if (!ok) return; exitSelect(true); await purgeDocs(list); toast('Deleted forever'); return;
  }
  for (const d of list) { d.deletedAt = Date.now(); await DB.put('docs', d); }
  exitSelect(); haptic(12);
  toast(`Moved ${plural(list.length, 'document')} to Trash`, 5000, { label: 'Undo', fn: async () => { for (const d of list) await restoreDoc(d, true); renderLibrary(); } });
};
$('#selRestore').onclick = async () => { const list = selDocs(); for (const d of list) await restoreDoc(d, true); exitSelect(); toast(`Restored ${plural(list.length, 'document')}`); };

/* ---------- document view ---------- */
let currentDoc = null, pages = [], saving = Promise.resolve(), saveT;
function zoomFrom(el) {
  const img = el && el.querySelector('img');
  if (!img || reducedMotion() || !img.animate) return;
  const r = img.getBoundingClientRect(), g = h('img', { class: 'zoom-ghost', src: img.src, alt: '' });
  Object.assign(g.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  document.body.append(g);
  const w = Math.min(innerWidth * .7, 420), hh = w * r.height / r.width;
  g.animate([{ left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', opacity: 1 },
    { left: (innerWidth - w) / 2 + 'px', top: Math.max(70, (innerHeight - hh) / 2 - 40) + 'px', width: w + 'px', height: hh + 'px', opacity: .95, offset: .65 },
    { left: (innerWidth - w * 1.08) / 2 + 'px', top: Math.max(60, (innerHeight - hh) / 2 - 50) + 'px', width: w * 1.08 + 'px', height: hh * 1.08 + 'px', opacity: 0 }],
    { duration: 560, easing: 'cubic-bezier(.16,1,.3,1)' }).onfinish = () => g.remove();
}
async function openDoc(d, then, fromEl) {
  if (currentDoc && currentDoc !== d) await flushSave();
  zoomFrom(fromEl);
  currentDoc = d; pages = [];
  if (curView !== 'docView') navPush();
  show('docView');
  $('#docName').textContent = d.name;
  $('#grid').innerHTML = '<div class="skel"></div><div class="skel"></div><div class="skel"></div>';
  syncDocTools(); updateDocHeader();
  for (const id of d.pageIds) {
    const r = await DB.get('pageStore', id); if (!r) continue;
    try {
      const src = await canvasFromBlob(r.blob);
      const p = { id: r.id, src, small: I.downscale(src, SMALL), blob: r.blob, quad: r.quad, rot: r.rot || 0, filter: r.filter || 'magic', adj: r.adj || null, sample: !!r.sample, thumb: r.thumb, dirty: false };
      if (!p.thumb) { makeThumb(p); p.dirty = true; }
      pages.push(p);
    } catch (e) {}
    if (currentDoc !== d) return;
  }
  renderGrid();
  if (then) then();
}
function syncDocTools() { $('#defFilter').value = me.settings.filter; $('#autoCrop').checked = !!me.settings.autocrop; }
$('#docFolder').onclick = () => currentDoc && moveToFolder(currentDoc);
$('#defFilter').onchange = e => { me.settings.filter = e.target.value; saveMe(); };
$('#autoCrop').onchange = e => { me.settings.autocrop = e.target.checked; saveMe(); };
function updateDocHeader() {
  const f = currentDoc && folderById(currentDoc.folderId);
  $('#docFolderName').textContent = f ? f.name : 'No folder';
  $('#docFolder').querySelector('svg').style.color = f ? f.color : '';
  $('#count').textContent = `${pages.length} PAGE${pages.length === 1 ? '' : 'S'}${currentDoc && currentDoc.text ? ' · TEXT' : ''}`;
  $('#openExport').disabled = !pages.length; $('#ocrBtn').disabled = !pages.length;
  $('#sampleBanner').hidden = !(pages.length && pages.every(p => p.sample));
}
function scheduleSave() { clearTimeout(saveT); saveT = setTimeout(flushSave, 500); }
function flushSave() {
  clearTimeout(saveT);
  const d = currentDoc, list = pages.slice();
  if (d) saving = saving.then(() => saveDoc(d, list)).catch(() => toast('Couldn’t save changes. Your device may be out of space.', 4000));
  return saving;
}
async function saveDoc(d, list) {
  const old = new Set(d.pageIds), ids = list.map(p => p.id);
  await writePages(d.id, list.filter(p => p.dirty || !old.has(p.id)));
  for (const id of old) if (!ids.includes(id)) await DB.del('pageStore', id);
  d.pageIds = ids; d.cover = list[0] ? list[0].thumb : null; d.updatedAt = Date.now(); d.sample = list.length > 0 && list.every(p => p.sample);
  await DB.put('docs', d);
}
function changed() { renderGrid(); scheduleSave(); }
async function leaveDoc() {
  await flushSave();
  const d = currentDoc;
  if (d && !pages.length) { await deleteDocData(d); toast('Empty document removed'); }
  currentDoc = null; pages = [];
  await showLibrary();
}
$('#docBack').onclick = () => history.back();
$('#docTitle').onclick = () => currentDoc && renameDoc(currentDoc);
$('#ocrBtn').onclick = () => openOcr();
$('#docMore').onclick = () => currentDoc && showMenu(currentDoc.name, [
  { label: 'Rename', icon: 'i-pen', fn: () => renameDoc(currentDoc) },
  { label: 'Move to folder', icon: 'i-folder', fn: () => moveToFolder(currentDoc) },
  { label: 'Extract text', icon: 'i-text', fn: openOcr },
  { label: 'Save pages as images', icon: 'i-imgs', fn: savePagesAsImages },
  { label: 'Move to Trash', icon: 'i-del', danger: true, fn: () => deleteDoc(currentDoc) }
]);
async function savePagesAsImages() {
  if (!pages.length) return;
  toast('Preparing images…', 0);
  for (let i = 0; i < pages.length; i++) {
    await tick();
    const blob = await toBlob(I.render(pages[i], pages[i].src, 2400), 'image/jpeg', .9);
    downloadBlob(blob, `${safeName(currentDoc.name)} - page ${i + 1}.jpg`);
    await new Promise(r => setTimeout(r, 350));
  }
  toast(`Saved ${plural(pages.length, 'image')}`);
}

const grid = $('#grid');
let pendingScans = 0;
function renderGrid() {
  const stag = animateNext; animateNext = false;
  grid.textContent = '';
  if (!pages.length && !pendingScans) grid.append(h('div', { class: 'empty' }, h('h2', { text: 'No pages in this document' }), h('p', { text: 'Tap Scan to take a photo, or Import images to add photos from your gallery.' })));
  pages.forEach((p, i) => {
    const th = h('button', { class: 'thumb', 'aria-label': `Edit page ${i + 1}` }, h('img', { src: p.thumb, alt: '' }));
    if (p.sample) th.append(h('span', { class: 'badge', text: 'Sample' }));
    th.onclick = () => openEditor(p);
    const rb = h('button', { class: 'icon-btn sm', html: icon('i-rot'), 'aria-label': `Rotate page ${i + 1}` });
    rb.onclick = () => {
      const im = th.querySelector('img');
      const done = () => { p.rot = (p.rot + 90) % 360; p.dirty = true; makeThumb(p); changed(); };
      if (reducedMotion() || !im.animate) return done();
      im.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(90deg) scale(.8)' }], { duration: 280, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards' }).onfinish = done;
    };
    const db = h('button', { class: 'icon-btn sm', html: icon('i-dots'), 'aria-label': `More options for page ${i + 1}` });
    db.onclick = () => pageMenu(p, db.closest('.card-p'));
    const cls = 'card-p' + (p.fresh ? ' pop' : stag ? ' stagger' : ''); p.fresh = false;
    grid.append(h('div', { class: cls, style: `--i:${Math.min(i, 12)}`, 'data-id': p.id }, th,
      h('div', { class: 'meta' }, h('span', { class: 'num', text: String(i + 1).padStart(2, '0') }), h('span', { class: 'ftag', text: SHORT[p.filter] }), rb, db)));
  });
  for (let k = 0; k < pendingScans; k++) grid.append(h('div', { class: 'card-p scanning-card', 'aria-hidden': 'true' }, h('div', { class: 'thumb scanning' }, h('span', { class: 'beam' })), h('div', { class: 'meta' }, h('span', { class: 'ftag', text: k ? 'Waiting…' : 'Scanning…' }))));
  if (pages.length) { const add = h('button', { class: 'add-tile', html: icon('i-plus') }, h('span', { text: 'Add pages' })); add.onclick = () => $('#galInput').click(); grid.append(add); }
  updateDocHeader();
}
function deletePage(p, card) {
  haptic(12);
  if (card) card.classList.add('leaving');
  setTimeout(() => {
    const idx = pages.indexOf(p); if (idx < 0) return;
    pages.splice(idx, 1); changed();
    toast('Page deleted', 4500, { label: 'Undo', fn: () => { pages.splice(Math.min(idx, pages.length), 0, p); p.dirty = true; p.fresh = true; changed(); } });
  }, card && !reducedMotion() ? 240 : 0);
}
function pageMenu(p, card) {
  const i = pages.indexOf(p);
  const move = to => { pages.splice(pages.indexOf(p), 1); pages.splice(to, 0, p); p.fresh = true; changed(); };
  showMenu(`Page ${i + 1}`, [
    { label: 'Crop & enhance', icon: 'i-crop', fn: () => openEditor(p) },
    { label: 'Duplicate page', icon: 'i-copy', fn: () => { const c = { ...p, id: newId(), dirty: true, fresh: true }; pages.splice(pages.indexOf(p) + 1, 0, c); changed(); toast('Page duplicated'); } },
    i > 0 ? { label: 'Move to first', icon: 'i-upload', fn: () => move(0) } : null,
    i < pages.length - 1 ? { label: 'Move to last', icon: 'i-down', fn: () => move(pages.length - 1) } : null,
    { label: 'Save as image', icon: 'i-imgs', fn: async () => { const b = await toBlob(I.render(p, p.src, 2400), 'image/jpeg', .9); downloadBlob(b, `${safeName(currentDoc.name)} - page ${pages.indexOf(p) + 1}.jpg`); } },
    { label: 'Delete page', icon: 'i-del', danger: true, fn: () => deletePage(p, card) }
  ].filter(Boolean));
}
if (window.Sortable) Sortable.create(grid, {
  animation: 160, draggable: '.card-p', filter: '.icon-btn', preventOnFilter: false,
  delay: 180, delayOnTouchOnly: true, ghostClass: 'ghost-drag',
  onEnd: () => { const ids = $$('#grid .card-p').map(c => c.dataset.id); pages.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); changed(); }
});

/* ---------- adding images ---------- */
let creatingDoc = false;
async function addFiles(files, docPrefix = 'Scan') {
  files = [...files].filter(f => (f.type || '').startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i.test(f.name || ''));
  if (!files.length || !me || isLocked) return;
  if (!currentDoc || curView !== 'docView') {
    if (creatingDoc) return; creatingDoc = true;
    try { const d = await createDoc(defaultDocName(docPrefix)); if (folderById(activeTab)) { d.folderId = activeTab; await DB.put('docs', d); } docs.push(d); await openDoc(d); } finally { creatingDoc = false; }
  }
  let failed = 0;
  pendingScans = files.length; renderGrid();
  for (let i = 0; i < files.length; i++) {
    await new Promise(r => setTimeout(r, 60));
    try { const p = makePage(await canvasFromBlob(files[i])); p.fresh = true; pages.push(p); } catch (e) { failed++; }
    pendingScans = files.length - i - 1;
    renderGrid();
  }
  pendingScans = 0;
  scheduleSave();
  toast(failed ? `${plural(failed, 'file')} couldn’t be opened. Try JPG or PNG (some HEIC photos aren’t supported by this browser).` : `Added ${plural(files.length - failed, 'page')}`, failed ? 5000 : 1800);
}
$('#camBtn').onclick = () => { haptic(); $('#camInput').click(); };
$('#dbCam').onclick = () => $('#camInput').click();
$('#galBtn').onclick = () => $('#galInput').click();
for (const id of ['#camInput', '#galInput']) $(id).addEventListener('change', e => { const f = [...e.target.files]; e.target.value = ''; addFiles(f); });
async function consumeShared() {
  if (!new URLSearchParams(location.search).has('shared') || !('caches' in window)) return;
  history.replaceState(history.state, '', location.pathname);
  try {
    const cache = await caches.open('stackscan-shared'), keys = await cache.keys(), files = [];
    for (const k of keys) { const r = await cache.match(k); const b = await r.blob(); files.push(new File([b], decodeURIComponent(k.url.split('/').pop()), { type: b.type || 'image/jpeg' })); await cache.delete(k); }
    if (files.length) await addFiles(files, 'Shared');
  } catch (e) {}
}
let dragDepth = 0;
const canDrop = () => me && !isLocked && (curView === 'libraryView' || curView === 'docView');
addEventListener('dragenter', e => { if (canDrop() && [...(e.dataTransfer?.types || [])].includes('Files')) { dragDepth++; $('#drop').hidden = false; } });
addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('#drop').hidden = true; } });
addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); });
addEventListener('drop', e => { e.preventDefault(); dragDepth = 0; $('#drop').hidden = true; if (canDrop() && e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files); });
addEventListener('paste', e => { const f = [...(e.clipboardData?.files || [])]; if (f.length && canDrop()) addFiles(f); });

/* ---------- page editor ---------- */
const ed = { page: null, quad: null, rot: 0, filter: 'magic', step: 'crop', drag: -1 };
const stage = $('#stage'), frame = $('#cropFrame'), edCanvas = $('#edCanvas'), svg = $('#edSvg'), loupe = $('#loupe'), preview = $('#edPreview');
const NS = 'http://www.w3.org/2000/svg';
function openEditor(p) {
  Object.assign(ed, { page: p, quad: p.quad.map(c => c.slice()), rot: p.rot, filter: p.filter, adj: { b: 0, c: 0, ...(p.adj || {}) }, step: 'crop' });
  syncAdj();
  edCanvas.width = p.small.width; edCanvas.height = p.small.height;
  edCanvas.getContext('2d').drawImage(p.small, 0, 0);
  svg.setAttribute('viewBox', `0 0 ${p.src.width} ${p.src.height}`);
  $('#editor').hidden = false; document.body.style.overflow = 'hidden';
  setStep('crop');
}
function closeEditor() { $('#editor').hidden = true; document.body.style.overflow = ''; ed.page = null; }
function fitCrop() {
  if (!ed.page) return;
  const r = stage.getBoundingClientRect(), pad = 34;
  const s = Math.min((r.width - pad * 2) / ed.page.src.width, (r.height - pad * 2) / ed.page.src.height);
  frame.style.width = ed.page.src.width * s + 'px'; frame.style.height = ed.page.src.height * s + 'px';
  drawQuad();
}
const handleR = () => 13 * ed.page.src.width / frame.getBoundingClientRect().width;
function drawQuad() {
  svg.textContent = '';
  const p = ed.page; if (!p) return;
  const hr = handleR(), q = ed.quad;
  const mask = document.createElementNS(NS, 'path');
  mask.setAttribute('d', `M0 0H${p.src.width}V${p.src.height}H0Z M${q.map(c => c.join(' ')).join(' L')} Z`);
  mask.setAttribute('fill', 'rgba(8,10,20,.55)'); mask.setAttribute('fill-rule', 'evenodd');
  const poly = document.createElementNS(NS, 'polygon');
  poly.setAttribute('points', q.map(c => c.join(',')).join(' '));
  poly.setAttribute('fill', 'none'); poly.setAttribute('stroke', '#FFD43B'); poly.setAttribute('stroke-width', hr * .22);
  poly.setAttribute('class', 'ants'); poly.style.setProperty('--dash', (hr * .7).toFixed(1));
  svg.append(mask, poly);
  q.forEach((c, i) => {
    const g = document.createElementNS(NS, 'circle');
    g.setAttribute('cx', c[0]); g.setAttribute('cy', c[1]); g.setAttribute('r', hr);
    g.setAttribute('fill', ed.drag === i ? '#FFD43B' : 'rgba(255,212,59,.25)'); g.setAttribute('stroke', '#FFD43B'); g.setAttribute('stroke-width', hr * .22);
    if (ed.introHandles) g.setAttribute('class', 'handle');
    svg.append(g);
  });
  ed.introHandles = false;
}
function toSrc(e) {
  const r = frame.getBoundingClientRect(), p = ed.page;
  return [Math.min(p.src.width, Math.max(0, (e.clientX - r.left) / r.width * p.src.width)), Math.min(p.src.height, Math.max(0, (e.clientY - r.top) / r.height * p.src.height))];
}
function drawLoupe(pt, e) {
  const p = ed.page, lx = loupe.getContext('2d'), span = 60 * p.src.width / frame.getBoundingClientRect().width;
  lx.fillStyle = '#000'; lx.fillRect(0, 0, 232, 232);
  lx.drawImage(p.src, pt[0] - span / 2, pt[1] - span / 2, span, span, 0, 0, 232, 232);
  lx.strokeStyle = '#FFD43B'; lx.lineWidth = 2; lx.beginPath(); lx.moveTo(116, 96); lx.lineTo(116, 136); lx.moveTo(96, 116); lx.lineTo(136, 116); lx.stroke();
  const sr = stage.getBoundingClientRect(), onLeft = e.clientX - sr.left < sr.width / 2;
  loupe.style.left = onLeft ? 'auto' : '14px'; loupe.style.right = onLeft ? '14px' : 'auto';
}
svg.addEventListener('pointerdown', e => {
  const pt = toSrc(e), hr = handleR() * 2.6;
  let best = -1, bd = Infinity;
  ed.quad.forEach((c, i) => { const d = I.dist(c, pt); if (d < bd) { bd = d; best = i; } });
  if (bd > hr * 1.6) return;
  ed.drag = best; svg.setPointerCapture(e.pointerId); loupe.hidden = false; drawQuad(); drawLoupe(ed.quad[best], e); e.preventDefault();
});
svg.addEventListener('pointermove', e => { if (ed.drag < 0) return; ed.quad[ed.drag] = toSrc(e); drawQuad(); drawLoupe(ed.quad[ed.drag], e); });
const endDrag = () => { if (ed.drag < 0) return; ed.drag = -1; loupe.hidden = true; drawQuad(); };
svg.addEventListener('pointerup', endDrag); svg.addEventListener('pointercancel', endDrag);
let previewToken = 0;
async function renderPreview() {
  const token = ++previewToken;
  $('#edBusy').hidden = false; await tick(); await tick();
  if (token !== previewToken || !ed.page) return;
  const c = I.render(ed.page, ed.page.small, 1000, { quad: ed.quad, rot: ed.rot, filter: ed.filter, adj: ed.adj });
  preview.width = c.width; preview.height = c.height; preview.getContext('2d').drawImage(c, 0, 0);
  fitPreview(); $('#edBusy').hidden = true;
}
function fitPreview() {
  const r = stage.getBoundingClientRect(), pad = 20;
  const s = Math.min((r.width - pad * 2) / preview.width, (r.height - pad * 2) / preview.height);
  preview.style.width = preview.width * s + 'px'; preview.style.height = preview.height * s + 'px';
}
function buildChips() {
  const wrap = $('#chips'); wrap.textContent = '';
  const k = ed.page.small.width / ed.page.src.width;
  const base = I.rotate(I.warp(ed.page.small, ed.quad.map(([x, y]) => [x * k, y * k]), 140), ed.rot);
  for (const [key, label] of I.FILTERS) {
    const b = h('button', { class: 'chip', 'aria-pressed': String(key === ed.filter) });
    const c = I.mk(116, 148), x = c.getContext('2d'); x.fillStyle = '#222842'; x.fillRect(0, 0, 116, 148);
    const f = I.mk(base.width, base.height); f.getContext('2d').drawImage(base, 0, 0); I.applyFilter(f, key);
    const s = Math.min(116 / f.width, 148 / f.height); x.drawImage(f, (116 - f.width * s) / 2, (148 - f.height * s) / 2, f.width * s, f.height * s);
    b.append(c, label);
    b.onclick = () => { ed.filter = key; $$('#chips .chip').forEach(n => n.setAttribute('aria-pressed', String(n === b))); renderPreview(); };
    wrap.append(b);
  }
}
function setStep(step) {
  ed.step = step; $('#editor').dataset.step = step;
  const crop = step === 'crop', idx = pages.indexOf(ed.page) + 1;
  if (crop) ed.introHandles = true;
  $('#edTitle').innerHTML = `Page <b>${idx}</b> of ${pages.length} · ${crop ? 'Crop' : 'Enhance'}`;
  frame.hidden = !crop; preview.hidden = crop; $('#footCrop').hidden = !crop; $('#footEnh').hidden = crop;
  $('#edNext').textContent = crop ? 'Next' : 'Done';
  if (crop) requestAnimationFrame(fitCrop); else { buildChips(); renderPreview(); }
}
$('#edNext').onclick = () => {
  if (ed.step === 'crop') return setStep('enhance');
  const p = ed.page; p.quad = ed.quad; p.rot = ed.rot; p.filter = ed.filter; p.adj = ed.adj.b || ed.adj.c ? { ...ed.adj } : null; p.dirty = true; haptic();
  makeThumb(p); closeEditor(); changed();
};
$('#edBack').onclick = () => setStep('crop');
$('#edCancel').onclick = closeEditor;
$('#edAuto').onclick = () => { ed.quad = I.detect(ed.page); drawQuad(); };
$('#edFull').onclick = () => { ed.quad = I.fullQuad(ed.page.src); drawQuad(); };
$('#edRotL').onclick = () => { ed.rot = (ed.rot + 270) % 360; buildChips(); renderPreview(); };
$('#edRotR').onclick = () => { ed.rot = (ed.rot + 90) % 360; buildChips(); renderPreview(); };
$('#edAll').onclick = async () => {
  toast('Applying to all pages…', 0); await tick();
  const adj = ed.adj.b || ed.adj.c ? { ...ed.adj } : null;
  for (const p of pages) if (p !== ed.page) { p.filter = ed.filter; p.adj = adj; p.dirty = true; makeThumb(p); }
  changed(); toast(`${FNAME[ed.filter]}${adj ? ' and adjustments' : ''} applied to all pages`);
};
function syncAdj() {
  $('#adjB').value = ed.adj.b; $('#adjC').value = ed.adj.c;
  $('#adjBv').textContent = (ed.adj.b > 0 ? '+' : '') + ed.adj.b; $('#adjCv').textContent = (ed.adj.c > 0 ? '+' : '') + ed.adj.c;
}
let adjT;
for (const [id, k] of [['#adjB', 'b'], ['#adjC', 'c']]) $(id).addEventListener('input', e => {
  ed.adj[k] = +e.target.value; syncAdj();
  clearTimeout(adjT); adjT = setTimeout(renderPreview, 90);
});
$('#edReset').onclick = () => { ed.adj = { b: 0, c: 0 }; syncAdj(); renderPreview(); };
addEventListener('resize', () => { if (!ed.page) return; ed.step === 'crop' ? fitCrop() : fitPreview(); });

/* ---------- PDF export ---------- */
const SIZES = { a4: [595.28, 841.89], letter: [612, 792], legal: [612, 1008] };
const QUAL = { high: [2400, .9], medium: [1700, .82], small: [1150, .7] };
const canShareFiles = (() => { try { return !!(navigator.canShare && navigator.canShare({ files: [new File([new Blob(['x'])], 'a.pdf', { type: 'application/pdf' })] })); } catch (e) { return false; } })();
$('#doShare').hidden = !canShareFiles;
function syncSheet() {
  const s = me.settings;
  for (const k of ['size', 'orient', 'margin', 'quality', 'sigWhere', 'sigPos', 'perSheet']) { const el = document.querySelector(`input[name="${k}"][value="${s[k]}"]`); if (el) el.checked = true; }
  $('#segOrient').classList.toggle('off', s.size === 'fit' && +s.perSheet === 1);
  const hasSig = !!me.signature;
  $('#segSig').classList.toggle('off', !hasSig); $('#segSigPos').classList.toggle('off', !hasSig || s.sigWhere === 'none');
  $('#sigNone').hidden = hasSig;
  $('#pageNums').checked = !!s.pageNumbers;
  const per = +s.perSheet || 1, sh = Math.ceil(pages.length / per);
  $('#sheetSub').textContent = `${plural(pages.length, 'page')}${per > 1 ? ` on ${plural(sh, 'sheet')}` : ''} · ${s.size === 'fit' && per === 1 ? 'page sized to each image' : (s.size === 'fit' ? 'A4' : s.size.toUpperCase())}`;
}
$$('#sheet .seg input').forEach(i => i.addEventListener('change', () => { me.settings[i.name] = i.value; saveMe(); syncSheet(); }));
$('#pageNums').onchange = e => { me.settings.pageNumbers = e.target.checked; saveMe(); };
function openExport() {
  if (!pages.length) return;
  $('#fname').value = safeName(currentDoc.name);
  $('#pdfPw').value = ''; setStatus('');
  syncSheet(); $('#expProg').hidden = true; openSheet('#sheet');
}
$('#openExport').onclick = openExport;
$('#sheetClose').onclick = () => closeSheet('#sheet');
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') closeSheet('#sheet'); });
$('#goSig').onclick = () => { closeSheet('#sheet', true); startSig(); };
function setStatus(msg, err, ok) {
  const s = $('#status'); s.textContent = msg; s.className = 'status' + (err ? ' err' : ok ? ' ok' : '');
  if (ok) s.prepend(h('span', { class: 'done-check', html: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="m7 12.5 3.2 3.2L17 9"/></svg>' }));
}
let built = null;
const exportKey = () => JSON.stringify([me.settings, $('#fname').value.trim(), $('#wmText').value, $('#pdfPw').value, (me.signature || '').length, pages.map(p => [p.id, p.quad, p.rot, p.filter, p.adj])]);
async function buildPdf() {
  const key = exportKey();
  if (built && built.key === key) return built;
  const s = me.settings, { jsPDF } = window.jspdf, [maxDim0, q] = QUAL[s.quality], m = +s.margin;
  const per = +s.perSheet || 1, maxDim = per === 1 ? maxDim0 : Math.round(maxDim0 * (per === 2 ? .75 : .6));
  const wm = $('#wmText').value.trim(), pw = $('#pdfPw').value, n = pages.length, sheets = Math.ceil(n / per);
  const sig = me.signature && s.sigWhere !== 'none' ? me.signature : null;
  const cols = per === 4 ? 2 : 1, rows = per === 1 ? 1 : 2, gap = per === 1 ? 0 : 16;
  let doc;
  for (let si = 0; si < sheets; si++) {
    const group = pages.slice(si * per, si * per + per), imgs = [];
    for (let k = 0; k < group.length; k++) {
      const idx = si * per + k;
      setStatus(`Building page ${idx + 1} of ${n}…`); $('#expProg').hidden = false; $('#expBar').style.width = Math.round((idx + .5) / n * 100) + '%'; await tick();
      imgs.push(I.render(group[k], group[k].src, maxDim));
    }
    let pw0, ph;
    if (per === 1) {
      const c = imgs[0];
      if (s.size === 'fit') { pw0 = 595.28; ph = (pw0 - 2 * m) * c.height / c.width + 2 * m; }
      else { [pw0, ph] = SIZES[s.size]; if (s.orient === 'landscape' || (s.orient === 'auto' && c.width > c.height)) [pw0, ph] = [ph, pw0]; }
    } else { [pw0, ph] = SIZES[s.size === 'fit' ? 'a4' : s.size]; if (s.orient === 'landscape') [pw0, ph] = [ph, pw0]; }
    const inner = per === 1 ? m : Math.max(m, 30), foot = s.pageNumbers && per > 1 ? 12 : 0;
    const cw = (pw0 - 2 * inner - gap * (cols - 1)) / cols, ch = (ph - 2 * inner - foot - gap * (rows - 1)) / rows;
    const orientation = pw0 > ph ? 'l' : 'p';
    if (!doc) {
      const opts = { unit: 'pt', format: [pw0, ph], orientation, compress: true };
      if (pw) opts.encryption = { userPassword: pw, ownerPassword: pw, userPermissions: ['print', 'modify', 'copy', 'annot-forms'] };
      doc = new jsPDF(opts);
    } else doc.addPage([pw0, ph], orientation);
    imgs.forEach((c, k) => {
      const col = k % cols, row = Math.floor(k / cols), sc = Math.min(cw / c.width, ch / c.height), dw = c.width * sc, dh = c.height * sc;
      doc.addImage(c.toDataURL('image/jpeg', q), 'JPEG', inner + col * (cw + gap) + (cw - dw) / 2, inner + row * (ch + gap) + (ch - dh) / 2, dw, dh, undefined, 'FAST');
    });
    if (wm) {
      const fs = Math.min(pw0, ph) / Math.max(4, wm.length * .62);
      doc.saveGraphicsState();
      try { doc.setGState(new doc.GState({ opacity: .16 })); } catch (e) {}
      doc.setFont('helvetica', 'bold'); doc.setFontSize(fs); doc.setTextColor(35, 64, 214);
      const w = doc.getTextWidth(wm), a = Math.PI / 4;
      doc.text(wm, pw0 / 2 - (w / 2) * Math.cos(a) + fs * .25, ph / 2 + (w / 2) * Math.sin(a) + fs * .25, { angle: 45 });
      doc.restoreGraphicsState();
    }
    if (s.pageNumbers) { doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(110, 116, 140); doc.text(`${si + 1} / ${sheets}`, pw0 / 2, ph - Math.max(12, inner * .45), { align: 'center' }); }
    if (sig && (s.sigWhere === 'every' || si === sheets - 1)) {
      const sw = Math.min(pw0 * .3, 170), sh = sw * (me.sigH || 1) / (me.sigW || 3), edge = Math.max(inner, 26);
      const x = s.sigPos === 'bl' ? edge : s.sigPos === 'bc' ? (pw0 - sw) / 2 : pw0 - edge - sw;
      doc.addImage(sig, 'PNG', x, ph - edge - sh - (s.pageNumbers ? 10 : 0), sw, sh);
    }
  }
  const title = safeName($('#fname').value || currentDoc.name);
  doc.setProperties({ title, author: me.name, creator: 'Stackscan' });
  const blob = doc.output('blob');
  built = { key, file: new File([blob], title + '.pdf', { type: 'application/pdf' }), mb: (blob.size / 1048576).toFixed(blob.size > 1048576 ? 1 : 2) };
  return built;
}
async function runExport(mode) {
  if (!pages.length) return;
  if (!window.jspdf) return setStatus('The PDF engine didn’t load. Reload the app and try again.', true);
  const btns = [$('#doExport'), $('#doShare')]; btns.forEach(b => b.disabled = true);
  const wasReady = built && built.key === exportKey();
  try {
    const { file, mb } = await buildPdf();
    const info = `${file.name} · ${plural(pages.length, 'page')} · ${mb} MB${$('#pdfPw').value ? ' · password protected' : ''}`;
    if (mode === 'share') {
      try { await navigator.share({ files: [file], title: file.name }); setStatus(`Shared ${info}`, false, true); }
      catch (err) {
        if (err && err.name === 'AbortError') setStatus('Sharing cancelled.');
        else if (!wasReady) setStatus(`PDF ready (${mb} MB). Tap Share again to send it.`);
        else setStatus('This device couldn’t share the file. Use Save PDF instead.', true);
      }
    } else { downloadBlob(file, file.name); setStatus(`Saved ${info}. Check your Downloads folder.`, false, true); haptic(15); }
  } catch (e) {
    console.error(e);
    setStatus('Something went wrong while building the PDF. Try Balanced or Compact quality.', true);
  } finally { btns.forEach(b => b.disabled = false); $('#expBar').style.width = '100%'; setTimeout(() => $('#expProg').hidden = true, 500); }
}
$('#doExport').onclick = () => runExport('save');
$('#doShare').onclick = () => runExport('share');

/* ---------- text extraction (OCR) ---------- */
const TESS = 'vendor/tesseract/tesseract.min.js';
function loadTesseract() {
  if (window.Tesseract) return Promise.resolve();
  return new Promise((res, rej) => { const s = h('script', { src: TESS }); s.onload = res; s.onerror = () => rej(new Error('load')); document.head.append(s); });
}
function openOcr() {
  if (!pages.length) return;
  $('#ocrLang').value = me.settings.ocrLang || 'eng';
  const has = !!(currentDoc.text || '').trim();
  $('#ocrOut').hidden = !has; $('#ocrText').value = currentDoc.text || '';
  $('#ocrCopy').hidden = $('#ocrSave').hidden = !has;
  $('#ocrStartLbl').textContent = has ? 'Extract text again' : 'Extract text from all pages';
  $('#ocrProg').hidden = true; $('#ocrMsg').textContent = '';
  openSheet('#ocrSheet');
}
$('#ocrLang').onchange = e => { me.settings.ocrLang = e.target.value; saveMe(); };
$('#ocrClose').onclick = () => closeSheet('#ocrSheet');
$('#ocrSheet').addEventListener('click', e => { if (e.target.id === 'ocrSheet') closeSheet('#ocrSheet'); });
$('#ocrStart').onclick = async () => {
  const btn = $('#ocrStart'), bar = $('#ocrBar'), st = $('#ocrStatus'), d = currentDoc, list = pages.slice(), n = list.length;
  btn.disabled = true; $('#ocrProg').hidden = false; bar.style.width = '2%'; $('#ocrMsg').textContent = '';
  st.textContent = 'Loading the text reader…';
  let worker, i = 0;
  try {
    await loadTesseract();
    st.textContent = 'Downloading language data (first time only)…';
    worker = await Tesseract.createWorker($('#ocrLang').value, 1, {
      workerPath: new URL('vendor/tesseract/worker.min.js', location.href).href,
      corePath: new URL('vendor/tesseract/core', location.href).href,
      workerBlobURL: false,
      logger: m => { if (m.status === 'recognizing text') { bar.style.width = Math.round(((i + m.progress) / n) * 100) + '%'; st.textContent = `Reading page ${i + 1} of ${n}…`; } }
    });
    const out = [];
    for (i = 0; i < n; i++) {
      const p = list[i];
      $('#ocrPeekImg').src = p.thumb;
      const c = I.render(p, p.src, 2000, { filter: p.filter === 'original' ? 'gray' : p.filter });
      const { data } = await worker.recognize(c);
      out.push(n > 1 ? `--- Page ${i + 1} ---\n${data.text.trim()}` : data.text.trim());
    }
    const text = out.join('\n\n');
    d.text = text; await DB.put('docs', d);
    $('#ocrText').value = text; $('#ocrOut').hidden = false; $('#ocrCopy').hidden = $('#ocrSave').hidden = false;
    bar.style.width = '100%'; st.textContent = text.replace(/---.*---/g, '').trim() ? `Done. Read ${plural(n, 'page')}.` : 'Done, but no text was found. Try a sharper photo or another language.';
    updateDocHeader();
  } catch (e) {
    $('#ocrProg').hidden = true;
    $('#ocrMsg').className = 'status err';
    $('#ocrMsg').textContent = navigator.onLine ? 'Couldn’t read the text. Try again, or choose a different language.' : 'Text extraction needs an internet connection the first time you use each language. Connect and try again.';
  } finally { btn.disabled = false; if (worker) worker.terminate(); }
};
let ocrSaveT;
$('#ocrText').addEventListener('input', () => { clearTimeout(ocrSaveT); ocrSaveT = setTimeout(() => { if (currentDoc) { currentDoc.text = $('#ocrText').value; DB.put('docs', currentDoc); } }, 600); });
$('#ocrCopy').onclick = async () => { $('#ocrMsg').className = 'status'; $('#ocrMsg').textContent = (await copyText($('#ocrText').value, $('#ocrText'))) ? 'Text copied.' : 'Text selected. Use your device’s Copy.'; };
$('#ocrSave').onclick = () => downloadBlob(new Blob([$('#ocrText').value], { type: 'text/plain;charset=utf-8' }), safeName(currentDoc.name) + '.txt');

/* ---------- profile ---------- */
async function openProfile(focus) {
  if (curView !== 'profileView') navPush();
  show('profileView');
  setAvatar($('#profAvatar'), me);
  $('#profName').textContent = me.name;
  $('#profSince').textContent = `${me.email ? me.email + ' · ' : ''}Member since ${new Date(me.createdAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}`;
  const s = me.settings;
  $('#setFilter').value = s.filter; $('#setAutocrop').checked = !!s.autocrop; $('#setSize').value = s.size; $('#setQuality').value = s.quality;
  $('#setPageNums').checked = !!s.pageNumbers; $('#setAutolock').value = String(s.autolock || 0);
  const th = document.querySelector(`input[name="theme"][value="${s.theme}"]`); if (th) th.checked = true;
  $('#bioRow').hidden = !(await bioAvailable); $('#setBio').checked = !!me.credId;
  $('#backupMsg').textContent = '';
  $('#appVersion').textContent = `${APP_VERSION} · ${standalone ? 'Installed app' : 'Web app'}`;
  refreshSig(); $('#setReduce').checked = !!s.reduceMotion; renderBadges();
  const all = (await DB.byIndex('docs', 'userId', me.id)).filter(d => !d.deletedAt);
  countUp($('#stDocs'), all.length); countUp($('#stPages'), all.reduce((a, d) => a + d.pageIds.length, 0));
  syncSecurity();
  try { const est = await navigator.storage.estimate(); $('#stSpace').textContent = fmtBytes(est.usage || 0); } catch (e) { $('#stSpace').textContent = '–'; }
  if (focus === 'sig') startSig();
}
function countUp(el, n) {
  if (reducedMotion() || n < 2) { el.textContent = n; return; }
  const t0 = performance.now(), dur = 700;
  const step = t => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(n * e); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function syncSecurity() {
  const g = me.google;
  $('#gRow').hidden = !GCID && !g;
  $('#gHelp').textContent = g ? `Connected: ${g.email}` : 'Sign in with your Google account';
  $('#gBtn').textContent = g ? 'Disconnect' : 'Connect';
  $('#chgPwBtn').textContent = me.pw ? 'Change' : 'Set password';
  $('#pwHelp').textContent = me.pw ? 'Change the password for this account' : 'Add a password so you can sign in without Google';
  $('#codeRow').hidden = !me.pw;
  const canLock = !!(me.pw || me.credId || (g && GCID));
  $('#setAutolock').disabled = !canLock; $('#lockNow').disabled = !canLock;
}
$('#gBtn').onclick = async () => {
  if (me.google) {
    if (!me.pw) return toast('Set a password first, so you can still sign in after disconnecting Google.', 4500);
    const ok = await ask({ title: 'Disconnect Google?', message: `You’ll sign in with your password instead of ${me.google.email}.`, ok: 'Disconnect', danger: true });
    if (!ok) return;
    me.google = null; await saveMe(); syncSecurity(); toast('Google account disconnected');
    return;
  }
  const g = googleButton({ intent: 'link' });
  if (!g) return;
  ask({ title: 'Connect Google', message: 'Choose the Google account you want to use to sign in to Stackscan.', extra: g, ok: 'Close', cancel: null });
};
$('#profBack').onclick = () => history.back();
$('#avatarEdit').onclick = () => $('#avatarInput').click();
$('#avatarInput').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const src = await canvasFromBlob(f, 1200), side = Math.min(src.width, src.height), c = I.mk(256, 256);
    c.getContext('2d').drawImage(src, (src.width - side) / 2, (src.height - side) / 2, side, side, 0, 0, 256, 256);
    me.avatar = c.toDataURL('image/jpeg', .85); await saveMe();
    setAvatar($('#profAvatar'), me); toast('Profile photo updated');
  } catch (err) { toast('That image couldn’t be opened. Try a JPG or PNG.'); }
};
function renderBadges() {
  const b = $('#profBadges'); b.textContent = '';
  if (me.google) b.append(h('span', { class: 'bdg' }, h('span', { class: 'g-logo' }), 'Google'));
  if (me.pw) b.append(h('span', { class: 'bdg', html: icon('i-key') }, 'Password'));
  if (me.credId) b.append(h('span', { class: 'bdg', html: icon('i-finger') }, 'Fingerprint'));
  if (me.signature) b.append(h('span', { class: 'bdg', html: icon('i-pen') }, 'Signature'));
}
$('#editProfile').onclick = async () => {
  const r = await ask({ title: 'Edit profile', ok: 'Save', fields: [{ label: 'Name', value: me.name, max: 60, autocomplete: 'name' }, { label: 'Email (optional)', value: me.email || '', type: 'email', max: 120, autocomplete: 'email' }],
    validate: v => v[0].trim() ? '' : 'Enter your name.' });
  if (!r) return;
  me.name = r[0].trim(); me.email = r[1].trim(); await saveMe();
  $('#profName').textContent = me.name; setAvatar($('#profAvatar'), me); openProfile(); toast('Profile updated');
};
$('#setReduce').onchange = e => { me.settings.reduceMotion = e.target.checked; applyMotion(e.target.checked); saveMe(); };
const bindSetting = (id, key, conv = v => v, prop = 'value') => $(id).addEventListener('change', e => { me.settings[key] = conv(e.target[prop]); saveMe(); });
bindSetting('#setFilter', 'filter'); bindSetting('#setSize', 'size'); bindSetting('#setQuality', 'quality');
bindSetting('#setAutocrop', 'autocrop', Boolean, 'checked'); bindSetting('#setPageNums', 'pageNumbers', Boolean, 'checked');
bindSetting('#setAutolock', 'autolock', Number);
$$('input[name="theme"]').forEach(i => i.addEventListener('change', () => { me.settings.theme = i.value; applyTheme(i.value); saveMe(); }));
$('#setBio').onchange = async e => {
  if (e.target.checked) {
    try { me.credId = await bioRegister(me); await saveMe(); renderBadges(); syncSecurity(); toast('Fingerprint / face unlock is on'); }
    catch (err) { e.target.checked = false; toast('Couldn’t turn it on. Make sure your device has a screen lock set up.', 4000); }
  } else { me.credId = null; await saveMe(); toast('Fingerprint / face unlock is off'); }
};
$('#chgPwBtn').onclick = async () => {
  if (!me.pw) {
    const r = await ask({ title: 'Set a password', message: 'You can then sign in with Google or with this password.', ok: 'Set password',
      fields: [{ label: 'New password', type: 'password', autocomplete: 'new-password' }, { label: 'Confirm password', type: 'password', autocomplete: 'new-password' }],
      validate: v => v[0].length < MIN_PW ? `Use at least ${MIN_PW} characters.` : v[0] !== v[1] ? 'The passwords don’t match.' : '' });
    if (!r) return;
    me.pw = await makeSecret(r[0]); const code = await setRecovery(me); await saveMe(); syncSecurity();
    await ask({ title: 'Save your recovery code', message: 'If you forget your password, this code lets you reset it.', extra: codeBlock(code), ok: 'I saved it', cancel: null });
    return;
  }
  const r = await ask({ title: 'Change password', ok: 'Change password',
    fields: [{ label: 'Current password', type: 'password', autocomplete: 'current-password' }, { label: 'New password', type: 'password', autocomplete: 'new-password' }, { label: 'Confirm new password', type: 'password', autocomplete: 'new-password' }],
    validate: async v => !(await checkSecret(v[0], me.pw)) ? 'Your current password isn’t right.' : v[1].length < MIN_PW ? `Use at least ${MIN_PW} characters.` : v[1] !== v[2] ? 'The new passwords don’t match.' : '' });
  if (!r) return;
  me.pw = await makeSecret(r[1]); await saveMe(); toast('Password changed');
};
$('#newCodeBtn').onclick = async () => {
  const r = await ask({ title: 'Make a new recovery code', message: 'Your old code will stop working.', ok: 'Continue',
    fields: [{ label: 'Password', type: 'password', autocomplete: 'current-password' }], validate: async v => (await checkSecret(v[0], me.pw)) ? '' : 'That password isn’t right.' });
  if (!r) return;
  const code = await setRecovery(me); await saveMe();
  await ask({ title: 'Your new recovery code', message: 'Keep it somewhere safe. You’ll need it if you forget your password.', extra: codeBlock(code), ok: 'I saved it', cancel: null });
};
$('#lockNow').onclick = () => lock();
$('#signOut').onclick = async () => { const ok = await ask({ title: 'Sign out?', message: 'Your documents stay on this device. Sign in again to see them.', ok: 'Sign out' }); if (ok) signOut(); };
$('#delAccount').onclick = async () => {
  const r = await ask({ title: 'Delete your account?', message: 'This removes your account and all its documents from this device. Save a backup first if you want to keep them.', ok: 'Delete account', danger: true,
    fields: [me.pw ? { label: 'Password', type: 'password', autocomplete: 'current-password' } : { label: 'Type DELETE to confirm' }],
    validate: async v => me.pw ? ((await checkSecret(v[0], me.pw)) ? '' : 'That password isn’t right.') : (v[0].trim().toUpperCase() === 'DELETE' ? '' : 'Type DELETE to confirm.') });
  if (!r) return;
  for (const d of await DB.byIndex('docs', 'userId', me.id)) await deleteDocData(d);
  await DB.del('users', me.id);
  currentDoc = null; pages = [];
  toast('Account deleted'); signOut();
};

/* signature pad */
const pad = $('#sigPad'), px = pad.getContext('2d');
let drawing = false, last = null, inked = false;
function refreshSig() {
  const pv = $('#sigPreview'); pv.textContent = '';
  if (me.signature) pv.append(h('img', { src: me.signature, alt: 'Your signature' }));
  $('#sigRemove').hidden = !me.signature;
}
function startSig() {
  px.clearRect(0, 0, pad.width, pad.height); inked = false;
  if (me.signature) { const im = new Image(); im.onload = () => px.drawImage(im, (pad.width - im.width) / 2, (pad.height - im.height) / 2); im.src = me.signature; }
  $('#sigRemove').hidden = !me.signature; openSheet('#sigSheet');
}
const padPt = e => { const r = pad.getBoundingClientRect(); return [(e.clientX - r.left) * pad.width / r.width, (e.clientY - r.top) * pad.height / r.height]; };
pad.addEventListener('pointerdown', e => { drawing = true; last = padPt(e); pad.setPointerCapture(e.pointerId); px.fillStyle = '#13227A'; px.beginPath(); px.arc(last[0], last[1], 2.4, 0, Math.PI * 2); px.fill(); inked = true; e.preventDefault(); });
pad.addEventListener('pointermove', e => {
  if (!drawing) return; const p = padPt(e);
  px.strokeStyle = '#13227A'; px.lineWidth = 5; px.lineCap = 'round'; px.lineJoin = 'round';
  px.beginPath(); px.moveTo(last[0], last[1]); px.lineTo(p[0], p[1]); px.stroke(); last = p;
});
['pointerup', 'pointercancel'].forEach(ev => pad.addEventListener(ev, () => drawing = false));
$('#sigOpen').onclick = startSig;
$('#sigSheet').addEventListener('click', e => { if (e.target.id === 'sigSheet') closeSheet('#sigSheet'); });
$('#sigClear').onclick = () => { px.clearRect(0, 0, pad.width, pad.height); inked = false; };
$('#sigCancel').onclick = () => closeSheet('#sigSheet');
$('#sigRemove').onclick = async () => { me.signature = null; await saveMe(); refreshSig(); renderBadges(); closeSheet('#sigSheet'); toast('Signature removed'); };
$('#sigSave').onclick = async () => {
  if (!inked) return me.signature ? closeSheet('#sigSheet') : toast('Draw your signature in the box first.');
  const d = px.getImageData(0, 0, pad.width, pad.height).data;
  let x0 = pad.width, y0 = pad.height, x1 = 0, y1 = 0;
  for (let y = 0; y < pad.height; y++) for (let x = 0; x < pad.width; x++) if (d[(y * pad.width + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const padd = 10; x0 = Math.max(0, x0 - padd); y0 = Math.max(0, y0 - padd); x1 = Math.min(pad.width - 1, x1 + padd); y1 = Math.min(pad.height - 1, y1 + padd);
  const c = I.mk(x1 - x0 + 1, y1 - y0 + 1); c.getContext('2d').drawImage(pad, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
  me.signature = c.toDataURL('image/png'); me.sigW = c.width; me.sigH = c.height; await saveMe();
  closeSheet('#sigSheet'); refreshSig(); renderBadges(); toast('Signature saved');
  if (curView === 'docView' && pages.length) setTimeout(openExport, 300);
};

/* backup & restore */
async function backupKey(password, salt, iter) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
$('#backupBtn').onclick = async () => {
  const r = await ask({ title: 'Protect your backup', message: 'Your backup is encrypted with this password. You’ll need it to restore. It can’t be recovered if you forget it.', ok: 'Save backup',
    fields: [{ label: 'Backup password', type: 'password', autocomplete: 'new-password' }, { label: 'Confirm password', type: 'password', autocomplete: 'new-password' }],
    validate: v => v[0].length < MIN_PW ? `Use at least ${MIN_PW} characters.` : v[0] !== v[1] ? 'The passwords don’t match.' : '' });
  if (!r) return;
  const msg = $('#backupMsg'); msg.className = 'status'; msg.textContent = 'Preparing backup…';
  try {
    const out = { app: 'stackscan', version: 2, exportedAt: new Date().toISOString(), profile: { name: me.name, email: me.email, avatar: me.avatar, signature: me.signature, sigW: me.sigW, sigH: me.sigH, settings: me.settings }, docs: [] };
    for (const d of await DB.byIndex('docs', 'userId', me.id)) {
      const pg = [];
      for (const id of d.pageIds) { const r = await DB.get('pageStore', id); if (r) pg.push({ image: await blobToDataURL(r.blob), quad: r.quad, rot: r.rot, filter: r.filter, adj: r.adj || null, thumb: r.thumb, sample: r.sample }); }
      if (d.deletedAt) continue;
      out.docs.push({ name: d.name, createdAt: d.createdAt, updatedAt: d.updatedAt, starred: d.starred, text: d.text, sample: d.sample, pages: pg });
    }
    msg.textContent = 'Encrypting backup…';
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await backupKey(r[0], salt, KDF_ITER), enc.encode(JSON.stringify(out)));
    const blob = new Blob([JSON.stringify({ app: 'stackscan', version: 3, enc: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', iter: KDF_ITER, salt: b64(salt), iv: b64(iv), data: b64(ct) })], { type: 'application/json' });
    downloadBlob(blob, `Stackscan backup ${new Date().toISOString().slice(0, 10)}.json`);
    msg.textContent = `Saved a backup of ${plural(out.docs.length, 'document')} (${fmtBytes(blob.size)}).`;
  } catch (e) { msg.className = 'status err'; msg.textContent = 'Couldn’t make the backup. Try again.'; }
};
$('#restoreBtn').onclick = () => $('#restoreInput').click();
$('#restoreInput').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const msg = $('#backupMsg'); msg.className = 'status'; msg.textContent = 'Restoring…';
  try {
    let data = JSON.parse(await f.text());
    if (data && data.app === 'stackscan' && data.enc === 'AES-256-GCM') {
      let plain = null;
      const r = await ask({ title: 'Backup password', message: 'Enter the password you chose when you saved this backup.', ok: 'Restore', fields: [{ label: 'Backup password', type: 'password', autocomplete: 'off' }],
        validate: async v => {
          try { plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(data.iv) }, await backupKey(v[0], unb64(data.salt), Math.min(+data.iter || KDF_ITER, 5e6)), unb64(data.data)); return ''; }
          catch (e2) { return 'That password doesn’t open this backup.'; }
        } });
      if (!r || !plain) { msg.textContent = 'Restore cancelled.'; return; }
      msg.textContent = 'Restoring…';
      data = JSON.parse(new TextDecoder().decode(plain));
    }
    if (data.app !== 'stackscan' || !Array.isArray(data.docs)) throw new Error('format');
    let count = 0;
    for (const bd of data.docs) {
      const d = { id: newId(), userId: me.id, name: String(bd.name || 'Restored scan').slice(0, 120), createdAt: bd.createdAt || Date.now(), updatedAt: bd.updatedAt || Date.now(), starred: !!bd.starred, text: String(bd.text || ''), sample: !!bd.sample, pageIds: [], cover: null };
      for (const bp of bd.pages || []) {
        if (typeof bp.image !== 'string' || !bp.image.startsWith('data:image/')) continue;
        const blob = await (await fetch(bp.image)).blob();
        const rec = { id: newId(), docId: d.id, blob, quad: bp.quad, rot: +bp.rot || 0, filter: FNAME[bp.filter] ? bp.filter : 'magic', adj: bp.adj && typeof bp.adj === 'object' ? { b: +bp.adj.b || 0, c: +bp.adj.c || 0 } : null, thumb: typeof bp.thumb === 'string' && bp.thumb.startsWith('data:image/') ? bp.thumb : null, sample: !!bp.sample };
        if (!Array.isArray(rec.quad) || rec.quad.length !== 4) { const c = await canvasFromBlob(blob); rec.quad = I.fullQuad(c); }
        await DB.put('pageStore', rec); d.pageIds.push(rec.id); if (!d.cover) d.cover = rec.thumb;
      }
      await DB.put('docs', d); count++;
    }
    const ps = data.profile && data.profile.signature;
    if (!me.signature && typeof ps === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(ps) && ps.length < 2e6) { me.signature = ps; me.sigW = Math.min(4000, +data.profile.sigW || 900); me.sigH = Math.min(4000, +data.profile.sigH || 300); await saveMe(); refreshSig(); }
    await openProfile();
    msg.textContent = `Restored ${plural(count, 'document')}. You’ll find them in your library.`;
  } catch (err) { msg.className = 'status err'; msg.textContent = 'That file isn’t a Stackscan backup, or it’s damaged.'; }
};

/* ---------- welcome tour ---------- */
let tourIdx = 0;
function showTour() {
  tourIdx = 0; $('#onboard').hidden = false; setTour(0);
}
function setTour(i) {
  tourIdx = i;
  $('#obTrack').style.transform = `translateX(${-100 * i}%)`;
  $$('#obTrack .ob-slide').forEach((sl, k) => sl.classList.toggle('on', k === i));
  $$('#obDots i').forEach((d, k) => d.classList.toggle('on', k === i));
  $('#obNext').textContent = i === 2 ? 'Get started' : 'Next';
}
async function endTour() {
  $('#onboard').hidden = true;
  if (me && !me.settings.onboarded) { me.settings.onboarded = true; await saveMe(); }
}
$('#obNext').onclick = () => { haptic(); tourIdx < 2 ? setTour(tourIdx + 1) : endTour(); };
$('#obSkip').onclick = endTour;
(() => {
  let x0 = null;
  $('#obTrack').addEventListener('pointerdown', e => { x0 = e.clientX; });
  $('#obTrack').addEventListener('pointerup', e => { if (x0 == null) return; const dx = e.clientX - x0; x0 = null; if (dx < -40 && tourIdx < 2) setTour(tourIdx + 1); else if (dx > 40 && tourIdx > 0) setTour(tourIdx - 1); });
})();
$('#tourBtn').onclick = showTour;

/* ---------- navigation (system back button) ---------- */
addEventListener('popstate', () => {
  if (!me || isLocked) { navPush(); return; }
  const overlayOpen = !$('#editor').hidden || !$('#sheet').hidden || !$('#ocrSheet').hidden || !$('#sigSheet').hidden || !$('#menu').hidden || !$('#modal').hidden;
  if (!$('#onboard').hidden) { endTour(); navPush(); return; }
  if (selecting && curView === 'libraryView') { exitSelect(); navPush(); return; }
  if (overlayOpen) { closeOverlays(); navPush(); return; }
  if (curView === 'docView') leaveDoc();
  else if (curView === 'profileView') { if (currentDoc) { show('docView'); renderGrid(); } else showLibrary(); }
});
addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (!$('#modal').hidden && modalCancel) modalCancel();
  else if (!$('#editor').hidden) closeEditor();
  else for (const id of ['#menu', '#sheet', '#ocrSheet', '#sigSheet', '#iosHint']) if (!$(id).hidden) { closeSheet(id); break; }
});

/* ---------- install ---------- */
let installEvt = null;
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('#installBtn').hidden = false; });
addEventListener('appinstalled', () => { $('#installBtn').hidden = true; toast('Stackscan installed. Open it from your home screen or app list.', 4000); });
if (isIOS && !standalone) $('#installBtn').hidden = false;
$('#installBtn').onclick = async () => {
  if (installEvt) { installEvt.prompt(); await installEvt.userChoice; installEvt = null; $('#installBtn').hidden = true; }
  else $('#iosHint').hidden = false;
};
$('#iosHintClose').onclick = () => $('#iosHint').hidden = true;
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(reg => {
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      if (w) w.addEventListener('statechange', () => { if (w.state === 'activated' && hadController) toast('A new version of Stackscan is ready.', 0, { label: 'Reload', fn: () => location.reload() }); });
    });
    setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
  }).catch(() => {});
}

/* ---------- start ---------- */
(async function boot() {
  let users;
  try { users = await DB.all('users'); }
  catch (e) {
    show('authView');
    $('#authCard').append(h('h2', { text: 'Storage is blocked' }), h('p', { class: 'sub', text: 'Stackscan needs to save data on this device. Turn off private browsing or allow site data, then reload.' }));
    return;
  }
  try { history.replaceState({ stackscan: 0 }, ''); } catch (e) {}
  const sid = readSession(), u = sid && users.find(x => x.id === sid);
  if (u) {
    me = u; me.settings = { ...DEFAULTS, ...(me.settings || {}) };
    if (!me.settings.themeV2) { me.settings.theme = 'dark'; me.settings.themeV2 = true; }
    if (!Array.isArray(me.folders)) me.folders = [];
    applyTheme(me.settings.theme); applyMotion(me.settings.reduceMotion);
    if (+me.settings.autolock > 0) { isLocked = true; appReady = false; viewBeforeLock = 'libraryView'; renderAuth('locked', { user: me }); return; }
    await signedIn(u, true);
  } else renderAuth('auto');
})();
})();
