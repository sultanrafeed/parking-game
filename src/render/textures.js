// Procedural canvas textures; the game ships no image files.
import * as T from '../../vendor/three.module.min.js';
import { rng } from '../util.js';
const R = rng(77);
export const FONT = '"Overpass","Highway Gothic","Arial Narrow",Arial,sans-serif';
export function canvas(w, h, fn) { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); return c; }
export function tex(c, rep = true) { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; return t; }
const speck = (g, w, h, n, cols, a = 0.5, s = 2) => { for (let i = 0; i < n; i++) { g.globalAlpha = a * R(); g.fillStyle = cols[Math.floor(R() * cols.length)]; const q = 0.6 + R() * s; g.fillRect(R() * w, R() * h, q, q); } g.globalAlpha = 1; };
const blotch = (g, w, h, n, cols, a, r) => { for (let i = 0; i < n; i++) { const x = R() * w, y = R() * h, q = r * (0.4 + R()), c = cols[Math.floor(R() * cols.length)]; for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { const d = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, q); d.addColorStop(0, c); d.addColorStop(1, 'transparent'); g.globalAlpha = a; g.fillStyle = d; g.fillRect(x + ox - q, y + oy - q, q * 2, q * 2); } } g.globalAlpha = 1; };

export function makeTextures() {
  const X = {};
  X.asphalt = tex(canvas(512, 512, (g, w, h) => {
    g.fillStyle = '#62646a'; g.fillRect(0, 0, w, h); blotch(g, w, h, 16, ['#54565b', '#6e7075'], 0.5, 120);
    speck(g, w, h, 26000, ['#3f4145', '#85878c', '#a5a5a3', '#4b4c50'], 0.75, 1.6);
    g.strokeStyle = '#46474b'; g.lineWidth = 1.6; for (let i = 0; i < 5; i++) { g.globalAlpha = 0.5; let x = R() * w, y = R() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 14; k++) { x += (R() - 0.5) * 34; y += R() * 20; g.lineTo(x, y); } g.stroke(); } g.globalAlpha = 1;
  }));
  X.concrete = tex(canvas(256, 256, (g, w, h) => { g.fillStyle = '#b9b6ae'; g.fillRect(0, 0, w, h); blotch(g, w, h, 8, ['#a9a69e', '#c6c3bb'], 0.5, 70); speck(g, w, h, 5000, ['#8f8c85', '#d4d1ca'], 0.5, 1.4); g.fillStyle = '#8b8881'; g.fillRect(0, 0, w, 3); g.fillRect(0, 0, 3, h); }));
  X.paving = tex(canvas(256, 256, (g, w, h) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const v = 165 + R() * 22; g.fillStyle = `rgb(${v},${v - 6},${v - 16})`; g.fillRect(i * 64, j * 64, 62, 62); } speck(g, w, h, 4000, ['#87827a', '#c9c4bb'], 0.4, 1.4); }));
  X.grass = tex(canvas(512, 512, (g, w, h) => { g.fillStyle = '#6f8447'; g.fillRect(0, 0, w, h); blotch(g, w, h, 34, ['#8b9455', '#5d7a3d', '#9a9a62', '#64803f'], 0.45, 90); for (let i = 0; i < 15000; i++) { g.globalAlpha = 0.45 * R(); g.strokeStyle = ['#4f6a32', '#93a35c', '#a9a86a', '#5e7a3a'][i % 4]; const x = R() * w, y = R() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 4, y - 3 - R() * 4); g.stroke(); } g.globalAlpha = 1; }));
  const brick = (base, vary, mortar) => tex(canvas(256, 256, (g, w, h) => { g.fillStyle = mortar; g.fillRect(0, 0, w, h); for (let r = 0; r < 16; r++) for (let c = -1; c < 5; c++) { const k = (R() - 0.5) * vary; g.fillStyle = `rgb(${base.map(v => Math.round(v + k)).join()})`; g.fillRect(c * 52 + (r % 2 ? 26 : 0) + 1, r * 16 + 1, 49, 13); } speck(g, w, h, 2500, ['#00000055', '#ffffff44'], 0.4, 1.4); }));
  X.bricks = [brick([158, 84, 62], 34, '#b9ab9b'), brick([188, 160, 122], 24, '#cfc4b0'), brick([122, 74, 60], 30, '#a79c90'), brick([206, 198, 184], 14, '#d9d3c8')];
  X.roof = tex(canvas(256, 256, (g, w, h) => { for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { const v = 205 + R() * 40; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(c * 32, r * 32, 32, 32); const d = g.createLinearGradient(0, r * 32, 0, r * 32 + 32); d.addColorStop(0, '#0000'); d.addColorStop(0.8, '#0002'); d.addColorStop(1, '#0009'); g.fillStyle = d; g.fillRect(c * 32, r * 32, 32, 32); g.fillStyle = '#0003'; g.fillRect(c * 32, r * 32, 3, 32); } }));
  X.metal = tex(canvas(128, 128, (g, w, h) => { g.fillStyle = '#dcdcdc'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 16) { g.fillStyle = '#a9a9a9'; g.fillRect(x, 0, 3, h); g.fillStyle = '#f4f4f4'; g.fillRect(x + 4, 0, 3, h); } }));
  X.window = tex(canvas(128, 128, (g, w, h) => { g.fillStyle = '#eceae4'; g.fillRect(0, 0, w, h); const d = g.createLinearGradient(0, 0, w, h); d.addColorStop(0, '#8fa9b8'); d.addColorStop(0.45, '#4d6472'); d.addColorStop(1, '#2c3a44'); g.fillStyle = d; g.fillRect(7, 7, 114, 114); g.fillStyle = '#ffffff1c'; g.fillRect(7, 7, 40, 114); g.fillStyle = '#eceae4'; g.fillRect(61, 0, 6, h); }), false);
  X.facade = tex(canvas(256, 256, (g, w, h) => { // one apartment bay, one floor
    g.fillStyle = '#e4e0d8'; g.fillRect(0, 0, w, h); speck(g, w, h, 1500, ['#cfcac0'], 0.5); g.fillStyle = '#c4beb3'; g.fillRect(0, 0, w, 10);
    g.fillStyle = '#2f3940'; g.fillRect(24, 34, 130, 200); const d = g.createLinearGradient(24, 34, 154, 234); d.addColorStop(0, '#7f98a6'); d.addColorStop(1, '#33424c'); g.fillStyle = d; g.fillRect(28, 38, 60, 192); g.fillRect(92, 38, 58, 192);
    g.fillStyle = '#4c5d68'; g.fillRect(184, 70, 50, 80); g.fillStyle = '#ffffff55'; g.fillRect(12, 150, 156, 92); g.fillStyle = '#565b60'; g.fillRect(12, 146, 156, 6); for (let x = 12; x < 170; x += 12) g.fillRect(x, 150, 2, 92); g.fillStyle = '#9d978c'; g.fillRect(6, 240, 170, 14);
  }));
  const names = [['HOT BREAD', '#b3261e', '#fff'], ['CHEMIST', '#0a6fb8', '#fff'], ['PHỞ HOUSE', '#f4d35e', '#8a1c12'], ['CHARCOAL CHICKEN', '#d9480f', '#fff'], ['NEWSAGENCY', '#123c7c', '#ffd43b'], ['FRUIT MARKET', '#2b7a3d', '#fff'], ['BARBER', '#1c1c1e', '#fff'], ['SWEETS & NUTS', '#6d2077', '#ffe8a3'], ['PHONE REPAIRS', '#0f766e', '#fff'], ['DENTAL CARE', '#e9f3f7', '#17637f'], ['CAFE', '#e8dfd0', '#3d2b1f'], ['BUTCHER', '#8f1d2c', '#fff']];
  X.shops = tex(canvas(2048, 1536, (g) => names.forEach(([n, bg, fg], i) => {
    const x = (i % 4) * 512, y = Math.floor(i / 4) * 512; g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, 512, 512); g.clip();
    g.fillStyle = '#8d8880'; g.fillRect(0, 0, 512, 512); g.fillStyle = bg; g.fillRect(0, 0, 512, 118); g.fillStyle = fg; g.font = `700 ${n.length > 11 ? 50 : 66}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, 256, 62);
    const d = g.createLinearGradient(0, 170, 512, 512); d.addColorStop(0, '#6d7f88'); d.addColorStop(0.5, '#39464d'); d.addColorStop(1, '#232b30'); g.fillStyle = d; g.fillRect(16, 168, 320, 290); g.fillRect(356, 168, 140, 330);
    for (let k = 0; k < 26; k++) { g.fillStyle = ['#d9a441', '#c0503a', '#e6e2d6', '#6a9a57', '#4b77a8'][k % 5]; g.globalAlpha = 0.55; g.fillRect(28 + (k % 13) * 23, 330 + Math.floor(k / 13) * 52, 17, 30 + R() * 14); } g.globalAlpha = 1;
    g.fillStyle = bg; g.globalAlpha = 0.85; g.fillRect(40, 196, 130, 54); g.globalAlpha = 1; g.fillStyle = fg; g.font = `600 28px ${FONT}`; g.fillText('OPEN', 105, 224); g.strokeStyle = '#d8d8d4'; g.lineWidth = 7; g.strokeRect(16, 168, 320, 290); g.strokeRect(356, 168, 140, 330); g.fillStyle = '#d8d8d4'; g.fillRect(372, 330, 6, 60); g.restore();
  })), false);
  X.leaf = [['#5f7a48', '#7f9560', '#8da173', '#4c6640'], ['#3f6b2e', '#5a8a3c', '#2f5524', '#6f9a49']].map(cs => tex(canvas(256, 256, (g) => {
    for (let i = 0; i < 620; i++) { const a = R() * 6.283, r = Math.sqrt(R()) * 112 * (0.72 + 0.28 * Math.sin(a * 5 + 1)), x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r; g.save(); g.translate(x, y); g.rotate(R() * 6.28); g.fillStyle = cs[Math.floor(R() * 4)]; g.beginPath(); g.ellipse(0, 0, 9 + R() * 6, 3.4 + R() * 2.2, 0, 0, 7); g.fill(); g.restore(); }
  }), false));
  X.arrow = {}; for (const k of ['left', 'right', 'straight', 'left+straight', 'straight+right', 'left+right']) X.arrow[k] = tex(canvas(128, 256, (g) => {
    g.strokeStyle = g.fillStyle = '#f3f3ef'; g.lineWidth = 15; const head = (x, y, a) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, -34); g.lineTo(24, 10); g.lineTo(-24, 10); g.fill(); g.restore(); };
    g.beginPath(); g.moveTo(64, 250); g.lineTo(64, k.includes('straight') ? 50 : 130); g.stroke(); if (k.includes('straight')) head(64, 44, 0);
    for (const [n, s] of [['left', -1], ['right', 1]]) if (k.includes(n)) { g.beginPath(); g.moveTo(64, 180); g.quadraticCurveTo(64, 120, 64 + s * 26, 120); g.stroke(); head(64 + s * 30, 120, s * Math.PI / 2); }
  }), false);
  X.forty = tex(canvas(128, 256, g => { g.fillStyle = '#f3f3ef'; g.font = `800 120px ${FONT}`; g.textAlign = 'center'; g.save(); g.translate(64, 215); g.scale(0.92, 2); g.fillText('40', 0, 0); g.restore(); }), false);
  return X;
}

// Road signs, drawn to NSW conventions.
export function signTexture(kind, v) {
  const S = 256, tcen = g => { g.textAlign = 'center'; g.textBaseline = 'middle'; };
  const tri = (g, col, r) => { g.fillStyle = col; g.beginPath(); g.moveTo(128, 228 - (12 - r) * 0.2); g.lineTo(128 - r * 9.6, 128 - r * 7.6); g.lineTo(128 + r * 9.6, 128 - r * 7.6); g.closePath(); g.fill(); };
  const rnd = (g, x, y, w, h, r, f, s) => { g.beginPath(); g.roundRect(x, y, w, h, r); if (f) { g.fillStyle = f; g.fill(); } if (s) { g.strokeStyle = s; g.stroke(); } };
  const d = {
    speed: [0.6, 0.75, 256, 320, g => { rnd(g, 4, 4, 248, 312, 16, '#fff', '#222'); g.strokeStyle = '#d3131b'; g.lineWidth = 24; g.beginPath(); g.arc(128, 134, 98, 0, 7); g.stroke(); g.fillStyle = '#111'; g.font = `800 118px ${FONT}`; tcen(g); g.fillText(v, 128, 143); }],
    stop: [0.75, 0.75, S, S, g => { const oct = (r, f) => { g.fillStyle = f; g.beginPath(); for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + i * Math.PI / 4; g.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); } g.fill(); }; oct(127, '#fff'); oct(117, '#c8102e'); g.fillStyle = '#fff'; g.font = `800 84px ${FONT}`; tcen(g); g.fillText('STOP', 128, 135); }],
    giveway: [0.95, 0.95, S, S, g => { tri(g, '#c8102e', 13); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(128, 186); g.lineTo(42, 48); g.lineTo(214, 48); g.fill(); g.fillStyle = '#111'; g.font = `800 34px ${FONT}`; tcen(g); g.fillText('GIVE', 128, 74); g.fillText('WAY', 128, 110); }],
    roundabout: [0.95, 0.95, S, S, g => { tri(g, '#c8102e', 13); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(128, 186); g.lineTo(42, 48); g.lineTo(214, 48); g.fill(); g.strokeStyle = g.fillStyle = '#111'; g.lineWidth = 10; for (let i = 0; i < 3; i++) { const a = i * 2.094 - 0.5; g.beginPath(); g.arc(128, 95, 28, a, a + 1.45); g.stroke(); const e = a + 1.6; g.save(); g.translate(128 + Math.cos(e) * 28, 95 + Math.sin(e) * 28); g.rotate(e + Math.PI / 2); g.beginPath(); g.moveTo(15, 0); g.lineTo(-7, -14); g.lineTo(-7, 14); g.fill(); g.restore(); } }],
    zebra: [0.7, 0.7, S, S, g => { g.fillStyle = '#fff'; g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill(); g.fillStyle = '#ffce00'; g.beginPath(); g.arc(128, 128, 116, 0, 7); g.fill(); g.strokeStyle = '#111'; g.lineCap = 'round'; g.lineWidth = 22; const l = (...p) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); }; l(118, 60, 140, 118, 190, 196); l(134, 112, 100, 152, 74, 200); }],
    school: [0.75, 1.3, 256, 448, g => { rnd(g, 3, 3, 250, 442, 12, '#fff', '#222'); g.fillStyle = '#ffce00'; g.fillRect(8, 8, 240, 96); g.fillStyle = '#111'; tcen(g); g.font = `800 42px ${FONT}`; g.fillText('SCHOOL', 128, 38); g.fillText('ZONE', 128, 80); g.strokeStyle = '#d3131b'; g.lineWidth = 20; g.beginPath(); g.arc(128, 206, 78, 0, 7); g.stroke(); g.font = `800 92px ${FONT}`; g.fillText('40', 128, 214); g.font = `700 33px ${FONT}`; g.fillText('8 - 930 AM', 128, 322); g.fillText('230 - 4 PM', 128, 362); g.fillText('SCHOOL DAYS', 128, 406); }],
    schoolend: [0.6, 0.95, 256, 400, g => { rnd(g, 3, 3, 250, 394, 12, '#fff', '#222'); g.fillStyle = '#111'; tcen(g); g.font = `800 36px ${FONT}`; g.fillText('END SCHOOL', 128, 42); g.fillText('ZONE', 128, 84); g.strokeStyle = '#d3131b'; g.lineWidth = 22; g.beginPath(); g.arc(128, 246, 94, 0, 7); g.stroke(); g.font = `800 110px ${FONT}`; g.fillText(v, 128, 254); }],
    merge: [0.85, 0.85, S, S, g => { g.translate(128, 128); g.rotate(Math.PI / 4); rnd(g, -88, -88, 176, 176, 12, '#111'); rnd(g, -82, -82, 164, 164, 10, '#ffce00'); g.rotate(-Math.PI / 4); g.strokeStyle = '#111'; g.lineWidth = 13; g.beginPath(); g.moveTo(-34, 74); g.lineTo(-34, -70); g.moveTo(40, 74); g.lineTo(40, 18); g.lineTo(6, -22); g.lineTo(6, -70); g.stroke(); }],
  }[kind];
  return { w: d[0], h: d[1], map: tex(canvas(d[2], d[3], d[4]), false) };
}
export const nameSign = t => tex(canvas(512, 96, g => { g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 96); g.strokeStyle = '#1d1d1f'; g.lineWidth = 6; g.strokeRect(5, 5, 502, 86); g.fillStyle = '#1d1d1f'; g.font = `700 50px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 256, 52, 480); }), false);
export function skyCanvas(rain) {
  return canvas(1024, 512, (g, w, h) => {
    const d = g.createLinearGradient(0, 0, 0, h * 0.52); (rain ? [[0, '#77828b'], [0.7, '#9aa4ab'], [1, '#b4bbbf']] : [[0, '#2f6fb7'], [0.55, '#75abda'], [1, '#d3e4ee']]).forEach(([a, c]) => d.addColorStop(a, c)); g.fillStyle = d; g.fillRect(0, 0, w, h);
    g.fillStyle = rain ? '#a7afb2' : '#c9d6d2'; g.fillRect(0, h * 0.52, w, h);
    for (let i = 0; i < (rain ? 60 : 17); i++) { const x = R() * w, y = h * (0.14 + R() * 0.3), s = 20 + R() * 44; for (let k = 0; k < 16; k++) { const px = x + (R() - 0.5) * s * 3.4, py = y + (R() - 0.6) * s * 0.5, r = s * (0.25 + R() * 0.45); for (const o of [-w, 0, w]) { const q = g.createRadialGradient(px + o, py, 0, px + o, py, r); q.addColorStop(0, rain ? '#8d979daa' : '#ffffffb0'); q.addColorStop(1, '#ffffff00'); g.fillStyle = q; g.fillRect(px + o - r, py - r, r * 2, r * 2); } } }
  });
}
