// محرّك العالم الورقي: كل شي غير صور الأغراض مرسوم من هون (سما، شمس، ورق ممزق، شرائط، طوابع، انتقالات). كل رسم دالة نقية بالوقت (لا Math.random ولا Date)
const cv = document.querySelector('canvas'); cv.width = W; cv.height = H;
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); c.g = c.getContext('2d'); return c; };
const OUT = cv.getContext('2d'); let X = OUT;
// الهوية: window.THEME = { accent, ink, char, paper } قبل هالملف. deep و mid بينحسبوا من accent
const THM = { accent: '#00FF84', ink: '#121212', char: '#2C2C2C', paper: '#F4F3EE', ...(window.THEME || {}) };
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), mix = (a, b, u) => '#' + hex(a).map((v, i) => Math.round(v + (hex(b)[i] - v) * u).toString(16).padStart(2, '0')).join('');
const own = k => window.THEME && THEME[k] && THEME[k].toUpperCase() !== { accent: '#00FF84', ink: '#121212', char: '#2C2C2C', paper: '#F4F3EE' }[k];
const C = { ink: THM.ink, char: THM.char, neon: THM.accent, white: THM.paper, deep: own('accent') ? mix(THM.accent, '#101010', .72) : '#0B4A2E', mid: own('accent') ? mix(THM.accent, '#101010', .5) : '#0E7A48', grey: '#CFCEC8' };
const glow = a => `rgba(${hex(THM.accent)},${a})`;   // هالة بلون الهوية: sky('ink', [540, 900, 1000, glow(.24)])

// ---------- حساب ----------
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, u) => a + (b - a) * u, rad = d => d * Math.PI / 180, S = Math.sin;
const pr = (t, a, d) => clamp((t - a) / d), cub = u => 1 - (1 - u) ** 3, expo = u => u >= 1 ? 1 : 1 - 2 ** (-10 * u), inq = u => u * u * u, io = u => u < .5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2;
const back = (u, k = 1.6) => 1 + (k + 1) * (u - 1) ** 3 + k * (u - 1) ** 2;
const rnd = s => { const v = Math.sin(s * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
const vn = (x, s) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(rnd(i + s * 57.3), rnd(i + 1 + s * 57.3), u) - .5; };
const rough = (x, s) => vn(x / 90, s) * 26 + vn(x / 23, s + 3) * 13 + vn(x / 6, s + 7) * 7;   // حافة ورق ممزق

const WD = DATA.words, T0 = i => WD[i].start, clean = s => s.replace(/[.،,:؛]/g, '');
const idx = (w, n = 1) => { const f = WD.map((v, i) => [clean(v.w), i]).filter(v => v[0] === clean(w))[n - 1]; if (!f) throw new Error(`ما لقيت كلمة «${w}» رقم ${n} بالصوت`); return f[1]; };   // رقم الكلمة
const when = (w, n = 1) => T0(idx(w, n)), SEEN = new Set();
const CUES = new Map(); let LOG = [];
function cue(k, t, db, o = {}) { const id = k + t.toFixed(2); if (!CUES.has(id)) CUES.set(id, { k, t: +t.toFixed(3), db, ...o }); }

// ---------- ورق ----------
const TEX = {}, A = {}, IM = {};
function noiseCanvas(w, h, seed, lo = 0, hi = 255) { const c = mk(w, h), d = c.g.createImageData(w, h); for (let i = 0; i < w * h; i++) { const v = lo + (hi - lo) * rnd(i * .7531 + seed * 13.7); d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v; d.data[i * 4 + 3] = 255; } c.g.putImageData(d, 0, 0); return c; }
function makeTex(col, k = 1, seed = 1) {
  const c = mk(1300, 2200), g = c.g; g.fillStyle = col; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'overlay'; g.imageSmoothingQuality = 'high';
  for (const [w, a] of [[7, .34], [26, .3], [110, .22], [420, .16]]) { g.globalAlpha = a * k; g.drawImage(noiseCanvas(w, Math.round(w * 1.7), seed + w), 0, 0, c.width, c.height); }
  g.globalAlpha = .16 * k; g.drawImage(noiseCanvas(1300, 2200, seed + 5), 0, 0);
  g.globalCompositeOperation = 'source-over';   // ألياف ونقط
  for (let i = 0; i < 420; i++) { const x = rnd(i + seed) * 1300, y = rnd(i * 3.1 + seed) * 2200, a = rnd(i * 7.7) * 6.28, l = 5 + 16 * rnd(i * 1.9); g.globalAlpha = .1 * k * rnd(i * 5.3); g.strokeStyle = i % 2 ? '#fff' : '#000'; g.lineWidth = 1.1; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l * Math.cos(a), y + l * S(a), x + l * 1.5 * Math.cos(a + .7), y + l * 1.5 * S(a + .7)); g.stroke(); }
  return c;
}
const pat = (n, mid) => { const p = X.createPattern(TEX[n], 'repeat'); p.setTransform(new DOMMatrix().translate(mid ? -650 : -110, mid ? -1100 : -140)); return p; };   // mid: شكل مرسوم حول الصفر، مشان خط الوصل ما يقطعه

// ---------- كاميرا بعمق ----------
let CAM = { z: 1, x: 0, y: 0, r: 0 };
const cam = (z, x = 0, y = 0, r = 0) => { CAM = { z, x, y, r }; };
function L(d = 1) { const z = 1 + (CAM.z - 1) * d; X.setTransform(BASE); X.translate(W / 2, H / 2); X.rotate(CAM.r * d); X.scale(z, z); X.translate(-W / 2 - CAM.x * d, -H / 2 - CAM.y * d); }
let BASE = new DOMMatrix(); const flat = () => X.setTransform(BASE);
function sky(n, glow) { L(.15); X.fillStyle = pat(n); X.fillRect(-110, -140, 1300, 2200); if (glow) { const g = X.createRadialGradient(glow[0], glow[1], 60, glow[0], glow[1], glow[2]); g.addColorStop(0, glow[3]); g.addColorStop(1, 'rgba(0,0,0,0)'); X.fillStyle = g; X.fillRect(-120, -140, 1320, 2200); } }
const shade = (k, x = 9, y = 16) => { X.shadowColor = `rgba(0,0,0,${Math.min(.62, .5 * k)})`; X.shadowBlur = 26 * k; X.shadowOffsetX = x * k; X.shadowOffsetY = y * k; };
// قطعة: x,y مكان نقطة الارتكاز (ax,ay نسبة من القطعة)
function spr(n, o = {}) {
  const c = A[n], { x = 540, y = 960, s = 1, sx = 1, sy = 1, r = 0, ax = .5, ay = .5, sh = .8, a = 1 } = o; if (a <= 0 || s <= 0) return; if (![x, y, s, r].every(Number.isFinite)) throw new Error('NaN ' + n);
  X.save(); X.globalAlpha *= a; X.translate(x, y); X.rotate(rad(r)); X.scale(s * sx, s * sy); if (sh) shade(sh); X.drawImage(c, -c.width * ax, -c.height * ay); X.restore();
}
function sun(x, y, r, n = 'neon', t = 0, ring = C.neon) {
  if (r <= 1) return; X.save(); X.translate(x, y); X.save(); shade(.7, 0, 0); X.beginPath(); for (let i = 0; i <= 180; i++) { const a = i / 180 * 6.2832, q = r + vn(i / 3, 9) * r * .008; X.lineTo(q * Math.cos(a), q * S(a)); } X.fillStyle = pat(n, 1); X.fill(); X.restore();
  X.strokeStyle = ring; X.lineWidth = 2.5; X.globalAlpha = .75; X.beginPath(); X.arc(0, 0, r * 1.07, 0, 7); X.stroke(); X.rotate(t * .12); for (let i = 0; i < 40; i++) { X.rotate(6.2832 / 40); X.lineWidth = i % 5 ? 2 : 5; X.beginPath(); X.moveTo(r * 1.1, 0); X.lineTo(r * (i % 5 ? 1.13 : 1.17), 0); X.stroke(); } X.restore();
}
function edgeY(y, seed, amp = 1) { return x => y + rough(x, seed) * amp; }
// أرض أو طبقة ورق لآخر الشاشة، بحافة بيضا ممزقة
function ground(y, n, seed, slope = 0, rim = 'white') {
  const P = (dy, s) => { X.beginPath(); X.moveTo(-160, H + 200); for (let x = -160; x <= W + 160; x += 7) X.lineTo(x, y + dy + slope * (x - 540) + rough(x, s)); X.lineTo(W + 160, H + 200); X.closePath(); };
  X.save(); shade(1, 0, -10); P(-9, seed + .5); X.fillStyle = pat(rim); X.fill(); X.shadowColor = 'transparent'; P(0, seed); X.fillStyle = pat(n); X.fill(); X.restore();
}
function sheetPath(w, h, seed, g) { const st = 8, k = .42; X.beginPath(); for (let x = -w / 2; x < w / 2; x += st) X.lineTo(x, -h / 2 - g + rough(x, seed) * k); for (let y = -h / 2; y < h / 2; y += st) X.lineTo(w / 2 + g + rough(y, seed + 11) * k, y); for (let x = w / 2; x > -w / 2; x -= st) X.lineTo(x, h / 2 + g + rough(x, seed + 23) * k); for (let y = h / 2; y > -h / 2; y -= st) X.lineTo(-w / 2 - g + rough(y, seed + 37) * k, y); X.closePath(); }
function sheet(x, y, w, h, { n = 'white', r = 0, seed = 1, rim = 'white', sh = 1, sx = 1, s = 1 } = {}) { if (sx <= 0 || s <= 0) return; X.save(); X.translate(x, y); X.rotate(rad(r)); X.scale(s * sx, s); shade(sh); sheetPath(w, h, seed + 2, 5); X.fillStyle = pat(rim, 1); X.fill(); X.shadowColor = 'transparent'; sheetPath(w, h, seed, 0); X.fillStyle = pat(n, 1); X.fill(); X.restore(); }

// شريط بزخرفة مربعات. غيّر شبكة D لتطلع زخرفتك
function makeRibbon(bg, a, b) {
  const c = mk(2600, 170), g = c.g; g.drawImage(TEX[bg], 0, 0, 2600, 4400); const q = 10; const D = ['....a....', '...a.a...', '..a.b.a..', '.a.bbb.a.', 'a.bb.bb.a', '.a.bbb.a.', '..a.b.a..', '...a.a...', '....a....'];
  for (let x = 0; x < 2600; x += 130) { D.forEach((row, j) => [...row].forEach((ch, i) => { if (ch !== '.') { g.fillStyle = ch === 'a' ? a : b; g.fillRect(x + 5 + i * q, 40 + j * q, q - 1.5, q - 1.5); } })); g.fillStyle = b; g.fillRect(x + 107, 80, q - 1, q - 1); g.fillStyle = a; g.fillRect(x + 107, 62, q - 1, q - 1); g.fillRect(x + 107, 98, q - 1, q - 1); }
  for (const y of [8, 22, 143, 157]) for (let x = 0; x < 2600; x += y % 2 ? 26 : 13) { g.fillStyle = y === 8 || y === 157 ? a : b; g.fillRect(x, y, y === 8 || y === 157 ? 9 : 7, 4); } g.globalAlpha = .18; g.globalCompositeOperation = 'overlay'; g.drawImage(TEX.grey, 0, 0, 2600, 400); return c;
}
function ribbon(x, y, r, s = 1, n = 'rib', shift = 0, sh = .8) { X.save(); X.translate(x, y); X.rotate(rad(r)); X.scale(s, s); shade(sh); X.drawImage(A[n], -1300 + shift, -85); X.restore(); }

// طابع بريد: مشهد صغير بحواف مخرّمة
function makeStamp(bg, sn, piece, ps, px, py, sx = 150, sy = 170, sr = 88) {
  const c = mk(320, 400), keep = X; X = c.g; X.fillStyle = pat('white'); X.fillRect(0, 0, 320, 400); X.save(); X.beginPath(); X.rect(26, 26, 268, 348); X.clip(); X.fillStyle = pat(bg); X.fillRect(0, 0, 320, 400); X.fillStyle = pat(sn); X.beginPath(); X.arc(sx, sy, sr, 0, 7); X.fill(); const q = A[piece]; X.translate(px, py); X.scale(ps, ps); X.drawImage(q, -q.width / 2, -q.height / 2); X.restore();
  X.globalCompositeOperation = 'destination-out'; for (let i = 0; i <= 16; i++) for (const y of [0, 400]) { X.beginPath(); X.arc(i * 20, y, 6.5, 0, 7); X.fill(); } for (let i = 0; i <= 20; i++) for (const x of [0, 320]) { X.beginPath(); X.arc(x, i * 20, 6.5, 0, 7); X.fill(); } X = keep; return c;
}
// ختم حبر دائري
function seal(text, x, y, r, rot, u, col = C.neon) { if (u <= 0) return; X.save(); X.translate(x, y); X.rotate(rad(rot)); const s = lerp(2.4, 1, expo(u)); X.scale(s, s); X.globalAlpha *= clamp(u * 4); X.strokeStyle = X.fillStyle = col; X.lineWidth = 9; X.beginPath(); X.arc(0, 0, r, 0, 7); X.stroke(); X.lineWidth = 3; X.beginPath(); X.arc(0, 0, r * .86, 0, 7); X.stroke(); for (let i = 0; i < 36; i++) { X.save(); X.rotate(i / 36 * 6.2832); X.fillRect(r * .9, -3, 7, 7); X.restore(); } X.font = `${r * .62}px KEY`; X.textAlign = 'center'; X.textBaseline = 'alphabetic'; X.direction = 'rtl'; const w = X.measureText(text).width, k = Math.min(1, r * 1.5 / w); X.scale(k, k); X.fillText(text, 0, r * .2); X.restore(); }

// ---------- كلام: كل كلمة بتنكشف من اليمين على وقتها بالصوت ----------
const TC = new Map(), TMP = mk(1200, 520);
function textCanvas(words, size, font, col) {
  const key = words.join(' ') + size + font + col; if (TC.has(key)) return TC.get(key); const c = mk(10, 10); c.g.font = `${size}px ${font}`; const pad = size * .35, wid = words.map((_, i) => c.g.measureText(words.slice(0, i + 1).join(' ')).width), w = wid[wid.length - 1] + pad * 2, h = size * 1.75; c.width = Math.ceil(w); c.height = Math.ceil(h); const g = c.g; g.font = `${size}px ${font}`; g.direction = 'rtl'; g.textAlign = 'right'; g.textBaseline = 'alphabetic'; g.fillStyle = col; g.fillText(words.join(' '), w - pad, size * 1.12); const v = { c, w, h, pad, stops: wid.map(q => w - pad - q) }; TC.set(key, v); return v;
}
// line(من كلمة, لكلمة, {...}) بترجع مكان راس الكشف (للقلم)
function line(t, i0, i1, { x = 540, y = 300, size = 110, font = 'KEY', col = C.white, bg, r = 0, seed = i0 + 1, sh = .5, max = 960, words, dur = .3, slow, over = true } = {}) {
  const ws = words || WD.slice(i0, i1 + 1).map(v => clean(v.w)), v = textCanvas(ws, size, font, col), k = Math.min(1, max / (v.w - v.pad * 2)), st = T0(i0) - .06; if (t < st - .14) return null; if (!words) for (let q = i0; q <= i1; q++) SEEN.add(q); X.save(); X.translate(x, y); X.rotate(rad(r));
  if (bg) { const u = pr(t, st - .14, .3); sheet(0, 0, (v.w - v.pad * 2) * k + size * .9, size * 1.42 * k, { n: bg, seed, sx: back(u, 1.2), rim: bg === 'white' ? 'grey' : 'white', sh: .9 }); }
  let e = v.w; for (let j = 0; j < ws.length; j++) { const a = T0(i0 + j) - .05, d = Math.min(slow || dur, Math.max(.12, (WD[i0 + j + 1] || { start: 99 }).start - T0(i0 + j))), u = pr(t, a, slow || d), from = j ? v.stops[j - 1] : v.w - v.pad * .5; if (t >= a) e = lerp(from, v.stops[j] - (j === ws.length - 1 ? 60 : 0), slow ? u : cub(u)); }
  const g = TMP.g; g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, TMP.width, TMP.height); const q = Math.min(1, TMP.width / v.w); g.drawImage(v.c, 0, 0, v.w * q, v.h * q); if (e > v.stops[ws.length - 1] - 59) { g.globalCompositeOperation = 'destination-in'; const G = g.createLinearGradient((e - 8) * q, 0, (e + 46) * q, 0); G.addColorStop(0, 'rgba(0,0,0,0)'); G.addColorStop(1, '#000'); g.fillStyle = G; g.fillRect(0, 0, TMP.width, TMP.height); }
  const sc = k / q; X.scale(sc, sc); if (sh && !bg) { X.shadowColor = 'rgba(0,0,0,.45)'; X.shadowBlur = 14; X.shadowOffsetY = 6; } X.drawImage(TMP, 0, 0, v.w * q, v.h * q, -v.w * q / 2, -size * q * .84, v.w * q, v.h * q); X.shadowColor = 'transparent'; X.restore();
  if (over) { const m = X.getTransform(), hw = (v.w / 2 - v.pad) * k; LOG.push({ n: ws.join(' '), b: [m.a * (x - hw) + m.e, m.d * (y - size * .55 * k) + m.f, m.a * (x + hw) + m.e, m.d * (y + size * .55 * k) + m.f] }); }
  return { x: x + (e - v.w / 2) * k, y: y + size * .2 * k };
}
function burst(x, y, t, t0, col = C.neon, r = 120, n = 14) { const u = pr(t, t0, .4); if (t < t0 || u >= 1) return; X.save(); X.strokeStyle = col; X.lineCap = 'round'; X.lineWidth = 11 * (1 - u); for (let i = 0; i < n; i++) { const a = i / n * 6.2832 + .1, a0 = r * (.7 + .9 * cub(u)), a1 = a0 + r * .5 * (1 - u); X.beginPath(); X.moveTo(x + a0 * Math.cos(a), y + a0 * S(a)); X.lineTo(x + a1 * Math.cos(a), y + a1 * S(a)); X.stroke(); } X.restore(); }
function confetti(x, y, t, t0, seed = 1, n = 26, cols = [C.neon, C.white, C.char]) { const d = t - t0; if (d < 0 || d > 1.3) return; for (let i = 0; i < n; i++) { const a = rnd(i + seed) * 6.28, v = 300 + 800 * rnd(i * 2.3 + seed), q = 12 + 18 * rnd(i * 5.1); X.save(); X.translate(x + Math.cos(a) * v * d * (1 - .3 * d), y + S(a) * v * d * .8 + 900 * d * d); X.rotate(a + d * 9 * (rnd(i) - .5)); X.scale(1, Math.cos(d * 11 + i)); X.fillStyle = cols[i % cols.length]; X.fillRect(-q / 2, -q / 2, q, q); X.restore(); } }

const thread = (x0, y0, x1, y1, col = C.white, w = 4) => { X.save(); X.strokeStyle = col; X.lineWidth = w; X.beginPath(); X.moveTo(x0, y0); X.lineTo(x1, y1); X.stroke(); X.restore(); };

// ---------- الانتقالات ----------
const B1 = mk(W, H), B2 = mk(W, H), B3 = mk(W, H), B4 = mk(W, H);
const into = (c, fn) => { const k = X, b = BASE; X = c.g; BASE = new DOMMatrix(); X.setTransform(1, 0, 0, 1, 0, 0); X.globalAlpha = 1; X.globalCompositeOperation = 'source-over'; X.clearRect(0, 0, c.width, c.height); X.save(); fn(); X.restore(); X = k; BASE = b; };
// ضبابية حركة حقيقية: معدّل عدة لحظات من نفس الحركة
function blur(fn, u, du, n = 7) { into(B4, () => { }); for (let i = 0; i < n; i++) { into(B3, () => fn(u + du * (i / n - .5))); const g = B4.g; g.globalCompositeOperation = 'lighter'; g.globalAlpha = 1 / n; g.drawImage(B3, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; } X.drawImage(B4, 0, 0); }
const TR = {
  tear(u, a, b, o) { const y = v => lerp(H + 380, -520, io(v)); X.drawImage(a, 0, 0); const e = y(u); X.save(); X.beginPath(); X.moveTo(-10, H + 10); for (let x = -10; x <= W + 10; x += 8) X.lineTo(x, e + 260 - .12 * (x - 540) + rough(x, 5)); X.lineTo(W + 10, H + 10); X.clip(); X.drawImage(b, 0, 0); X.restore(); blur(v => { const k = y(v); for (const [n, d0, d1, s] of [[o.c2 || 'ink', -70, 200, 31], ['white', -8, 268, 44], [o.c1 || 'neon', 0, 260, 45]]) { X.beginPath(); for (let x = -10; x <= W + 10; x += 8) X.lineTo(x, k + d0 - .12 * (x - 540) + rough(x, s)); for (let x = W + 10; x >= -10; x -= 8) X.lineTo(x, k + d1 - .12 * (x - 540) + rough(x, s + 3)); X.closePath(); X.save(); if (n !== 'white') shade(.6, 0, 6); X.fillStyle = pat(n); X.fill(); X.restore(); } X.save(); X.globalAlpha = .9; ribbon(540, k + 130, -6.9, .8, o.rib || 'rib', 0, 0); X.restore(); }, u, .045, 12); },
  stamps(u, a, b) { const p = v => lerp(-560, W + 560, io(v)); const k = p(u); X.drawImage(a, 0, 0); X.save(); X.beginPath(); X.moveTo(-10, -10); X.lineTo(k + 150, -10); X.lineTo(k - 150, H + 10); X.lineTo(-10, H + 10); X.clip(); X.drawImage(b, 0, 0); X.restore(); blur(v => { const q = p(v); for (let i = 0; i < 14; i++) { const y = -40 + (i % 7) * 330 + 60 * (rnd(i) - .5), x = q + 150 - y * .156 + (i < 7 ? -120 : 130) + 90 * (rnd(i * 3) - .5); X.save(); X.translate(x, y); X.rotate(rad(-28 + 60 * rnd(i * 7) + v * 60 * (rnd(i * 2) - .5))); X.scale(1.25, 1.25); shade(.9); const s = A['st' + i % NST]; X.drawImage(s, -160, -200); X.restore(); } }, u, .06, 14); },
  ribbon(u, a, b, o) { const p = v => lerp(W + 760, -760, io(v)), k = p(u); X.drawImage(a, 0, 0); X.save(); X.beginPath(); X.moveTo(k + 200, -10); X.lineTo(W + 10, -10); X.lineTo(W + 10, H + 10); X.lineTo(k - 200, H + 10); X.closePath(); X.clip(); X.drawImage(b, 0, 0); X.restore(); blur(v => { const q = p(v); X.save(); X.translate(q, 960); X.rotate(rad(101.8)); shade(1); X.fillStyle = pat(o.c1 || 'neon'); X.fillRect(-1200, -190, 2400, 380); X.restore(); ribbon(q - 260, 960, 101.8, 1.5, 'rib'); ribbon(q + 260, 960, 101.8, 1.5, 'rib2'); }, u, .06, 14); },
  iris(u, a, b, o) { const r = 1180 * inq(clamp(u * 1.02)) + 1180 * .25 * u * (1 - u), x = o.x || 540, y = o.y || 900; X.drawImage(a, 0, 0); X.save(); X.beginPath(); X.arc(x, y, r, 0, 7); X.clip(); X.drawImage(b, 0, 0); X.restore(); for (const [d, w, c] of [[8, 22, C.white], [34, 30, C.ink], [62, 18, C.neon]]) { X.strokeStyle = c; X.lineWidth = w; X.beginPath(); X.arc(x, y, r + d, 0, 7); X.stroke(); } },
};
let SHOTS = [], NST = 7;
function drawShot(s, t) { X.save(); cam(1); flat(); s.fn(t); X.restore(); }
function finishLook(f) { flat(); X.save(); X.drawImage(IM.vig, 0, 0); X.globalCompositeOperation = 'overlay'; X.globalAlpha = .13; const g = Math.floor(f / 2); X.drawImage(IM.grain, -Math.floor(rnd(g) * 200), -Math.floor(rnd(g + .5) * 200)); X.restore(); }
function render(f, target) {
  f = clamp(Math.round(f), 0, NF - 1); const t = f / FPS; LOG = []; X = target || OUT; BASE = new DOMMatrix(); X.setTransform(1, 0, 0, 1, 0, 0); X.globalAlpha = 1; X.globalCompositeOperation = 'source-over'; X.imageSmoothingQuality = 'high'; X.fillStyle = C.ink; X.fillRect(0, 0, W, H);
  let i = SHOTS.length - 1; while (i && t < SHOTS[i].at + (SHOTS[i].tr ? SHOTS[i].d / 2 : 0)) i--; const n = SHOTS[i + 1];
  if (n && n.tr && t > n.at - n.d / 2) { into(B1, () => drawShot(SHOTS[i], t)); into(B2, () => drawShot(n, t)); LOG = []; const u = (t - n.at + n.d / 2) / n.d; TR[n.tr](u, B1, B2, n); } else drawShot(SHOTS[i], t);
  X.setTransform(1, 0, 0, 1, 0, 0); finishLook(f); return i;
}
function lint() {
  const R = new Map(), hit = (k, t) => { const r = R.get(k); r ? r[1] = t : R.set(k, [t, t]); };
  for (let f = 0; f < NF; f += 3) { const i = render(f), t = f / FPS; LOG.forEach((a, j) => { if (a.b[0] < 40 || a.b[2] > W - 40 || a.b[1] < 150 || a.b[3] > H - 290) hit(`لقطة ${i + 1}: «${a.n}» خارج المنطقة الآمنة`, t); LOG.slice(j + 1).forEach(b => { if (Math.min(a.b[2], b.b[2]) - Math.max(a.b[0], b.b[0]) > 6 && Math.min(a.b[3], b.b[3]) - Math.max(a.b[1], b.b[1]) > 30) hit(`لقطة ${i + 1}: «${a.n}» فوق «${b.n}»`, t); }); }); }
  SHOTS.forEach(s => { if (!s.tr) return; const w = { tear: 'page', stamps: 'swish3', ribbon: 'swish2', iris: 'swish1' }[s.tr]; const q = s.quiet || 0; cue(w, s.at - (q ? .12 : 0), (w === 'page' ? -13 : -17) - q, { peak: 1 }); if (s.tr === 'stamps') cue('page', s.at + .05, -19 - q, { peak: 1 }); });
  WD.forEach((v, i) => { if (!SEEN.has(i)) R.set(`كلمة «${v.w}» ما انكتبت عالشاشة`, [v.start, v.end]); });
  return { issues: [...R].map(([k, [a, b]]) => `${a.toFixed(2)}–${b.toFixed(2)}  ${k}`), cues: { dur: NF / FPS, cues: [...CUES.values()].filter(c => c.t >= 0 && c.t < NF / FPS).sort((a, b) => a.t - b.t) } };
}
const load = s => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('صورة ناقصة ' + s)); i.src = s; });
// DATA.long: قطع كمّها مقصوص عند طرفها اليمين، فبيكمّل لبرا الشاشة
function rimmed(i, r = 3.5) { const m = 6, c = mk(i.width + 2 * m, i.height + 2 * m), g = c.g; for (let k = 0; k < 16; k++) g.drawImage(i, m + r * Math.cos(k * Math.PI / 8), m + r * S(k * Math.PI / 8)); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#EDECE6'; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'source-over'; g.drawImage(i, m, m); return c; }
// يلوّن بقعة غامقة من القطعة بلون الهوية (ختم شمع مثلاً)
function tint(c, x, y, r) { const ac = hex(THM.accent), g = c.g, d = g.getImageData(0, 0, c.width, c.height), p = d.data; for (let j = Math.max(0, y - r | 0); j < y + r; j++) for (let i = Math.max(0, x - r | 0); i < x + r; i++) { const k = (j * c.width + i) * 4, q = Math.hypot(i - x, j - y); if (q < r && p[k] < 150) { const v = p[k] / 110; for (let q = 0; q < 3; q++) p[k + q] = Math.min(255, ac[q] * (.27 + .78 * v) + 14 * v); } } g.putImageData(d, 0, 0); }
// صور مصغّرة من المقطع نفسه بـIM.th (لوحة المشاهد وشريط الفيلم). تنحط داخل prep
function thumbs(times) { IM.th = times.map(() => mk(270, 480)); const big = mk(W, H); times.forEach((t, i) => { render(Math.round(t * FPS), big.g); IM.th[i].g.imageSmoothingQuality = 'high'; IM.th[i].g.drawImage(big, 0, 0, 270, 480); }); X = OUT; }
// o: { logo: 'img/logo.png', tints: { قطعة: [x, y, r] }, stamps: [وسائط makeStamp…], prep: () => thumbs([…]) }
async function start(shots, o = {}) {
  await Promise.all(['KEY', 'CAP'].map(n => document.fonts.load(`50px ${n}`, 'كلمة')));
  TEX.ink = makeTex(own('ink') ? mix(C.ink, '#ffffff', .04) : '#1b1c1c', 1.1, 1); TEX.char = makeTex(own('char') ? mix(C.char, '#ffffff', .02) : '#303231', 1.1, 2); TEX.deep = makeTex(own('accent') ? C.deep : '#0d5534', 1.2, 3); TEX.mid = makeTex(own('accent') ? C.mid : '#0f8a51', 1.1, 4); TEX.neon = makeTex(own('accent') ? C.neon : '#00f580', .75, 5); TEX.white = makeTex(own('paper') ? C.white : '#f1f0ea', .55, 6); TEX.grey = makeTex('#c9c8c2', .8, 7);
  await Promise.all(Object.keys(DATA.pieces).map(async n => { let i = await load(`pieces/${n}.png`); if ((DATA.long || []).includes(n)) { const c = mk(i.width + 2600, i.height); c.g.drawImage(i, 0, 0); c.g.drawImage(i, i.width - 7, 0, 5, i.height, i.width - 2, 0, 2602, i.height); i = c; } A[n] = rimmed(i, (DATA.soft || []).includes(n) ? 0 : 3.5); }));
  if (o.logo) IM.logo = await load(o.logo); IM.grain = noiseCanvas(1300, 2140, 77, 20, 235); IM.vig = mk(W, H); { const g = IM.vig.g, r = g.createRadialGradient(540, 900, 620, 540, 960, 1320); r.addColorStop(0, 'rgba(0,0,0,0)'); r.addColorStop(1, 'rgba(0,0,0,.42)'); g.fillStyle = r; g.fillRect(0, 0, W, H); }
  for (const [n, v] of Object.entries(o.tints || {})) if (A[n]) tint(A[n], ...v);
  A.rib = makeRibbon('deep', C.white, C.neon); A.rib2 = makeRibbon('ink', C.neon, C.white); A.rib3 = makeRibbon('white', C.ink, C.mid);
  const BG = [['ink', 'neon'], ['deep', 'white'], ['neon', 'ink'], ['white', 'neon'], ['char', 'neon'], ['deep', 'neon'], ['ink', 'white']], big = Object.keys(DATA.pieces).filter(n => !(DATA.soft || []).includes(n));   // طوابع لحالها من أول 7 قطع
  const ST = o.stamps || BG.map((b, i) => { const n = big[i % big.length], q = A[n]; return [...b, n, Math.min(270 / q.width, 290 / q.height), 160, 225]; }); ST.forEach((q, i) => A['st' + i] = makeStamp(...q)); NST = ST.length;
  SHOTS = shots.map(s => ({ d: .5, ...s })); if (o.prep) await o.prep(); window.READY = true;
  if (!/render/.test(location.search)) { const z = performance.now(); (function loop() { render(((performance.now() - z) / 1000 * FPS) % NF); requestAnimationFrame(loop); })(); }
}
