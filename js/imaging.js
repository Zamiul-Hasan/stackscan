// Stackscan imaging: perspective warp, scan filters, edge detection, sample photos.
(() => {
const tick = () => new Promise(r => setTimeout(r, 0));
const FILTERS = [['original','Original'],['magic','Magic color'],['gray','Grayscale'],['bw','Black & white']];
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
/* ---------- geometry ---------- */
function homography(q) {
  const [[x0,y0],[x1,y1],[x2,y2],[x3,y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  let g = 0, h = 0;
  if (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9) {
    const det = dx1 * dy2 - dx2 * dy1;
    g = (dx3 * dy2 - dx2 * dy3) / det;
    h = (dx1 * dy3 - dx3 * dy1) / det;
  }
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h];
}
const fullQuad = c => [[0,0],[c.width,0],[c.width,c.height],[0,c.height]];
const isFull = (q, w, h) => { const f = [[0,0],[w,0],[w,h],[0,h]]; return q.every((p, i) => Math.abs(p[0]-f[i][0]) < 1.5 && Math.abs(p[1]-f[i][1]) < 1.5); };
const dist = (a, b) => Math.hypot(a[0]-b[0], a[1]-b[1]);

function warp(src, q, maxDim) {
  let W = Math.max(dist(q[0],q[1]), dist(q[3],q[2])), H = Math.max(dist(q[0],q[3]), dist(q[1],q[2]));
  const k = Math.min(1, maxDim / Math.max(W, H));
  W = Math.max(1, Math.round(W * k)); H = Math.max(1, Math.round(H * k));
  const out = mk(W, H), octx = out.getContext('2d');
  if (isFull(q, src.width, src.height)) { octx.imageSmoothingQuality = 'high'; octx.drawImage(src, 0, 0, W, H); return out; }
  const sw = src.width, sh = src.height;
  const sd = src.getContext('2d').getImageData(0, 0, sw, sh).data;
  const od = octx.createImageData(W, H), o = od.data;
  const [a,b,c,d,e,f,g,h] = homography(q);
  const mx = sw - 1.001, my = sh - 1.001, row = sw * 4;
  let j = 0;
  for (let y = 0; y < H; y++) {
    const t = (y + .5) / H;
    for (let x = 0; x < W; x++, j += 4) {
      const s = (x + .5) / W, z = g*s + h*t + 1;
      let sx = (a*s + b*t + c) / z - .5, sy = (d*s + e*t + f) / z - .5;
      if (sx < 0) sx = 0; else if (sx > mx) sx = mx;
      if (sy < 0) sy = 0; else if (sy > my) sy = my;
      const ix = sx | 0, iy = sy | 0, fx = sx - ix, fy = sy - iy;
      const i0 = (iy * sw + ix) * 4, i1 = i0 + 4, i2 = i0 + row, i3 = i2 + 4;
      const w0 = (1-fx)*(1-fy), w1 = fx*(1-fy), w2 = (1-fx)*fy, w3 = fx*fy;
      o[j]   = sd[i0]*w0 + sd[i1]*w1 + sd[i2]*w2 + sd[i3]*w3;
      o[j+1] = sd[i0+1]*w0 + sd[i1+1]*w1 + sd[i2+1]*w2 + sd[i3+1]*w3;
      o[j+2] = sd[i0+2]*w0 + sd[i1+2]*w1 + sd[i2+2]*w2 + sd[i3+2]*w3;
      o[j+3] = 255;
    }
  }
  octx.putImageData(od, 0, 0);
  return out;
}

function rotate(c, rot) {
  if (!rot) return c;
  const sw = rot % 180 !== 0;
  const out = mk(sw ? c.height : c.width, sw ? c.width : c.height), x = out.getContext('2d');
  x.translate(out.width / 2, out.height / 2); x.rotate(rot * Math.PI / 180);
  x.drawImage(c, -c.width / 2, -c.height / 2);
  return out;
}

/* ---------- enhancement filters ---------- */
function boxBlur(arr, w, h, r) {
  const tmp = new Float32Array(arr.length);
  for (let y = 0; y < h; y++) { // horizontal
    let acc = 0; const o = y * w;
    for (let x = -r; x <= r; x++) acc += arr[o + Math.min(w-1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[o + x] = acc / (2*r + 1);
      acc += arr[o + Math.min(w-1, x + r + 1)] - arr[o + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) { // vertical
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[Math.min(h-1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      arr[y * w + x] = acc / (2*r + 1);
      acc += tmp[Math.min(h-1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
}
function maxFilter(arr, w, h, r) {
  const tmp = new Float32Array(arr.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let m = 0; for (let k = Math.max(0, x-r); k <= Math.min(w-1, x+r); k++) m = Math.max(m, arr[y*w+k]); tmp[y*w+x] = m;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let m = 0; for (let k = Math.max(0, y-r); k <= Math.min(h-1, y+r); k++) m = Math.max(m, tmp[k*w+x]); arr[y*w+x] = m;
  }
}
// Paper-white background estimate on a small grid: text removed by a max filter, then blurred.
function background(canvas) {
  const s = Math.min(1, 220 / Math.max(canvas.width, canvas.height));
  const gw = Math.max(4, Math.round(canvas.width * s)), gh = Math.max(4, Math.round(canvas.height * s));
  const g = mk(gw, gh), gx = g.getContext('2d');
  gx.imageSmoothingQuality = 'high'; gx.drawImage(canvas, 0, 0, gw, gh);
  const d = gx.getImageData(0, 0, gw, gh).data, arr = new Float32Array(gw * gh);
  for (let i = 0; i < arr.length; i++) arr[i] = .299*d[i*4] + .587*d[i*4+1] + .114*d[i*4+2];
  maxFilter(arr, gw, gh, Math.max(2, Math.round(Math.max(gw, gh) / 45)));
  const r = Math.max(2, Math.round(Math.max(gw, gh) / 16));
  boxBlur(arr, gw, gh, r); boxBlur(arr, gw, gh, r);
  return { arr, gw, gh };
}
const GAMMA = new Uint8Array(256).map((_, i) => Math.round(255 * Math.pow(i / 255, 1.45)));
function applyFilter(canvas, filter) {
  if (filter === 'original') return canvas;
  const w = canvas.width, h = canvas.height, ctx = canvas.getContext('2d');
  const { arr, gw, gh } = background(canvas);
  const img = ctx.getImageData(0, 0, w, h), d = img.data;
  const fxs = new Float32Array(w), ixs = new Int32Array(w);
  for (let x = 0; x < w; x++) { let gx = (x + .5) * gw / w - .5; gx = Math.max(0, Math.min(gw - 1.001, gx)); ixs[x] = gx | 0; fxs[x] = gx - (gx | 0); }
  let p = 0;
  for (let y = 0; y < h; y++) {
    let gy = (y + .5) * gh / h - .5; gy = Math.max(0, Math.min(gh - 1.001, gy));
    const iy = gy | 0, fy = gy - iy, r0 = iy * gw, r1 = r0 + gw;
    for (let x = 0; x < w; x++, p += 4) {
      const ix = ixs[x], fx = fxs[x];
      const bg = (arr[r0+ix]*(1-fx) + arr[r0+ix+1]*fx)*(1-fy) + (arr[r1+ix]*(1-fx) + arr[r1+ix+1]*fx)*fy;
      const k = 250 / Math.max(bg, 50);
      let R = d[p]*k, G = d[p+1]*k, B = d[p+2]*k;
      if (filter === 'magic') {
        R = R > 255 ? 255 : R; G = G > 255 ? 255 : G; B = B > 255 ? 255 : B;
        const L = .299*R + .587*G + .114*B; // gentle saturation lift
        R = L + (R - L) * 1.25; G = L + (G - L) * 1.25; B = L + (B - L) * 1.25;
        d[p] = GAMMA[R < 0 ? 0 : R > 255 ? 255 : R | 0]; d[p+1] = GAMMA[G < 0 ? 0 : G > 255 ? 255 : G | 0]; d[p+2] = GAMMA[B < 0 ? 0 : B > 255 ? 255 : B | 0];
      } else {
        let L = .299*R + .587*G + .114*B;
        if (filter === 'gray') { L = L > 255 ? 255 : L; d[p] = d[p+1] = d[p+2] = GAMMA[L | 0]; }
        else { L = (L - 160) * (255 / 60); d[p] = d[p+1] = d[p+2] = L < 0 ? 0 : L > 255 ? 255 : L; }
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function render(page, src, maxDim, o = {}) {
  const quad = o.quad || page.quad, rot = o.rot ?? page.rot, filter = o.filter || page.filter;
  const s = src.width / page.src.width;
  const q = quad.map(([x, y]) => [x * s, y * s]);
  return adjust(applyFilter(rotate(warp(src, q, maxDim), rot), filter), o.adj || page.adj);
}
// Brightness / contrast, each -100..100. Applied after the scan filter.
function adjust(canvas, adj) {
  if (!adj || (!adj.b && !adj.c)) return canvas;
  const b = (adj.b || 0) * 1.28, c = (adj.c || 0) / 100, k = c >= 0 ? 1 + c * 1.5 : 1 + c * .8;
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) lut[i] = (i - 128) * k + 128 + b;
  const ctx = canvas.getContext('2d'), img = ctx.getImageData(0, 0, canvas.width, canvas.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) { d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]]; }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/* ---------- edge detection: brightest large region, corners from extremes ---------- */
function detect(page) {
  const src = page.small, S = Math.min(1, 300 / Math.max(src.width, src.height));
  const w = Math.max(8, Math.round(src.width * S)), h = Math.max(8, Math.round(src.height * S));
  const c = mk(w, h), x = c.getContext('2d'); x.drawImage(src, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data, n = w * h, L = new Float32Array(n);
  for (let i = 0; i < n; i++) L[i] = .299*d[i*4] + .587*d[i*4+1] + .114*d[i*4+2];
  boxBlur(L, w, h, 1);
  const hist = new Float64Array(256); for (let i = 0; i < n; i++) hist[L[i] | 0]++;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sB = 0, wB = 0, best = 0, thr = 128;
  for (let t = 0; t < 256; t++) { wB += hist[t]; if (!wB) continue; const wF = n - wB; if (!wF) break; sB += t * hist[t];
    const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) ** 2; if (v > best) { best = v; thr = t; } }
  const seen = new Uint8Array(n), queue = new Int32Array(n);
  let top = null;
  for (let i = 0; i < n; i++) {
    if (seen[i] || L[i] <= thr) continue;
    let qh = 0, qt = 0; queue[qt++] = i; seen[i] = 1;
    const r = { count: 0, tl: [1e9,0,0], br: [-1e9,0,0], tr: [-1e9,0,0], bl: [1e9,0,0] };
    while (qh < qt) {
      const p = queue[qh++], px = p % w, py = (p / w) | 0; r.count++;
      const s1 = px + py, s2 = px - py;
      if (s1 < r.tl[0]) r.tl = [s1, px, py]; if (s1 > r.br[0]) r.br = [s1, px, py];
      if (s2 > r.tr[0]) r.tr = [s2, px, py]; if (s2 < r.bl[0]) r.bl = [s2, px, py];
      const nb = [px > 0 ? p - 1 : -1, px < w - 1 ? p + 1 : -1, py > 0 ? p - w : -1, py < h - 1 ? p + w : -1];
      for (const q of nb) if (q >= 0 && !seen[q] && L[q] > thr) { seen[q] = 1; queue[qt++] = q; }
    }
    if (!top || r.count > top.count) top = r;
  }
  const W = page.src.width, H = page.src.height;
  if (!top || top.count < n * .12) return fullQuad(page.src);
  const k = W / w;
  const quad = [top.tl, top.tr, top.br, top.bl].map(([, px, py]) => [Math.min(W, Math.max(0, (px + .5) * k)), Math.min(H, Math.max(0, (py + .5) * k))]);
  // sanity: convex and big enough
  let area = 0, sign = 0, ok = true;
  for (let i = 0; i < 4; i++) {
    const a = quad[i], b = quad[(i+1)%4], c2 = quad[(i+2)%4];
    area += a[0]*b[1] - b[0]*a[1];
    const cr = (b[0]-a[0])*(c2[1]-b[1]) - (b[1]-a[1])*(c2[0]-b[0]);
    if (cr !== 0) { if (!sign) sign = Math.sign(cr); else if (Math.sign(cr) !== sign) ok = false; }
  }
  if (!ok || Math.abs(area / 2) < W * H * .1) return fullQuad(page.src);
  return quad;
}

function downscale(c, max) {
  const s = Math.min(1, max / Math.max(c.width, c.height));
  if (s === 1) return c;
  const o = mk(c.width * s, c.height * s), x = o.getContext('2d');
  x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, o.width, o.height);
  return o;
}
/* ---------- sample pages: photos of paper on a desk, drawn in canvas ---------- */
function paperReceipt() {
  const W = 700, H = 1040, c = mk(W, H), x = c.getContext('2d');
  x.fillStyle = '#F7F5EF'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#1d1d1d'; x.textAlign = 'center';
  x.font = 'bold 44px "Courier New", monospace'; x.fillText('JUNIPER STREET CAFÉ', W / 2, 110);
  x.font = '26px "Courier New", monospace';
  x.fillText('214 Juniper St · Open 7–19', W / 2, 155); x.fillText('30 Nov 2026     08:42', W / 2, 195);
  x.fillText('- - - - - - - - - - - - - - - - -', W / 2, 245);
  const rows = [['Oat flat white', '4.20'], ['Almond croissant', '3.80'], ['Sourdough toast', '5.50'], ['Fresh orange juice', '3.90']];
  x.textAlign = 'left'; let y = 300;
  for (const [a, b] of rows) { x.fillText(a, 70, y); x.textAlign = 'right'; x.fillText(b, W - 70, y); x.textAlign = 'left'; y += 52; }
  x.textAlign = 'center'; x.fillText('- - - - - - - - - - - - - - - - -', W / 2, y); y += 55; x.textAlign = 'left';
  for (const [a, b, bold] of [['Subtotal', '17.40'], ['Tax 8%', '1.39'], ['TOTAL', '18.79', 1]]) {
    x.font = (bold ? 'bold 34px' : '26px') + ' "Courier New", monospace'; x.fillText(a, 70, y); x.textAlign = 'right'; x.fillText(b, W - 70, y); x.textAlign = 'left'; y += 52;
  }
  x.font = '26px "Courier New", monospace'; x.textAlign = 'center';
  x.fillText('Card •••• 4021   APPROVED', W / 2, y + 30); x.fillText('Thank you, see you tomorrow!', W / 2, y + 110);
  for (let i = 0; i < 46; i++) { x.fillRect(150 + i * 9, y + 160, i % 3 ? 3 : 6, 90); }
  return c;
}
function paperNotes() {
  const W = 820, H = 1060, c = mk(W, H), x = c.getContext('2d');
  x.fillStyle = '#FBFBF6'; x.fillRect(0, 0, W, H);
  x.strokeStyle = '#9DB6E0'; x.lineWidth = 2;
  for (let y = 150; y < H - 40; y += 52) { x.beginPath(); x.moveTo(0, y); x.lineTo(W, y); x.stroke(); }
  x.strokeStyle = '#E39A9A'; x.beginPath(); x.moveTo(95, 0); x.lineTo(95, H); x.stroke();
  x.fillStyle = '#1F2A6B'; x.font = 'italic bold 40px Georgia, serif'; x.fillText('Thermodynamics, Lecture 4', 120, 128);
  x.font = 'italic 30px Georgia, serif';
  const lines = ['First law:  ΔU = Q − W', 'Isothermal: ΔU = 0, so Q = W', 'Ideal gas work: W = nRT ln(V₂/V₁)', 'Adiabatic: PV^γ = constant', 'γ = Cp / Cv ≈ 1.4 for air', 'Carnot: η = 1 − Tc / Th', 'Exam: problems 4.2, 4.7, 4.11'];
  lines.forEach((l, i) => x.fillText(l, 120, 190 + i * 52));
  // P–V sketch
  const ox = 170, oy = 900; x.strokeStyle = '#1F2A6B'; x.lineWidth = 3;
  x.beginPath(); x.moveTo(ox, oy - 260); x.lineTo(ox, oy); x.lineTo(ox + 470, oy); x.stroke();
  x.font = 'italic 26px Georgia, serif'; x.fillText('P', ox - 34, oy - 240); x.fillText('V', ox + 480, oy + 8);
  x.strokeStyle = '#B3262E'; x.beginPath();
  for (let v = 0; v <= 1; v += .02) { const px = ox + 40 + v * 400, py = oy - 30 - 210 / (1 + v * 4); v ? x.lineTo(px, py) : x.moveTo(px, py); } x.stroke();
  x.fillStyle = '#B3262E'; x.fillText('isotherm', ox + 330, oy - 90);
  return c;
}
function deskShot(paper, corners, seed) {
  const W = 1200, H = 1600, c = mk(W, H), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#4A3A2C'); g.addColorStop(1, '#2C2219');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  let r = seed; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 90; i++) { x.strokeStyle = `rgba(${rnd() > .5 ? '255,220,180' : '0,0,0'},${.03 + rnd() * .05})`; x.lineWidth = 1 + rnd() * 3; const y = rnd() * H; x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(W * .3, y + rnd() * 30, W * .7, y - rnd() * 30, W, y + rnd() * 20); x.stroke(); }
  const [p0, p1, , p3] = corners, pw = paper.width, ph = paper.height;
  x.save(); x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = 40; x.shadowOffsetY = 14;
  x.setTransform((p1[0] - p0[0]) / pw, (p1[1] - p0[1]) / pw, (p3[0] - p0[0]) / ph, (p3[1] - p0[1]) / ph, p0[0], p0[1]);
  x.drawImage(paper, 0, 0); x.restore();
  // uneven lighting + phone shadow, the kind Magic color removes
  x.globalCompositeOperation = 'multiply';
  const lg = x.createRadialGradient(W * .25, H * .2, 100, W * .5, H * .6, H * .95);
  lg.addColorStop(0, 'rgba(255,250,240,1)'); lg.addColorStop(1, 'rgba(150,140,128,1)');
  x.fillStyle = lg; x.fillRect(0, 0, W, H);
  x.fillStyle = 'rgba(120,115,110,.55)'; x.beginPath(); x.ellipse(W * .82, H * .92, 420, 260, -.5, 0, Math.PI * 2); x.fill();
  x.globalCompositeOperation = 'source-over';
  return c;
}
function sampleShots() {
  return [
    deskShot(paperReceipt(), [[300, 170], [930, 215], [905, 1330], [255, 1295]], 7),
    deskShot(paperNotes(), [[150, 230], [1035, 140], [1085, 1335], [205, 1420]], 13)
  ];
}
window.Img = { mk, warp, rotate, applyFilter, adjust, render, detect, downscale, fullQuad, isFull, dist, sampleShots, FILTERS };
})();
