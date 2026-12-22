// Static world: terrain, roads, markings, buildings, vegetation, signs and signals.
import * as T from '../../vendor/three.module.min.js';
import { makeTextures, signTexture, nameSign } from './textures.js';
import { rng, headingOf, lerp } from '../util.js';
import { VERGE } from '../network.js';
const KH = 0.14;

class Build {
  constructor() { this.m = {}; }
  b(k) { return this.m[k] || (this.m[k] = { p: [], n: [], u: [], c: [], i: [] }); }
  quad(k, a, b, c, d, uv, col, nrm) { // counter-clockwise seen from the front
    const g = this.b(`${k}|${Math.floor(a[0] / 300)},${Math.floor(a[2] / 300)}`), o = g.p.length / 3; g.p.push(...a, ...b, ...c, ...d); g.u.push(...uv);
    let n = nrm; if (!n) { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]; n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(...n) || 1; n = n.map(q => q / l); }
    const cc = col || [1, 1, 1]; for (let q = 0; q < 4; q++) { g.n.push(...n); g.c.push(...cc); }
    g.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  mesh(mats, scene) {
    for (const [k, g] of Object.entries(this.m)) {
      const q = new T.BufferGeometry(); q.setAttribute('position', new T.Float32BufferAttribute(g.p, 3)); q.setAttribute('normal', new T.Float32BufferAttribute(g.n, 3)); q.setAttribute('uv', new T.Float32BufferAttribute(g.u, 2)); q.setAttribute('color', new T.Float32BufferAttribute(g.c, 3)); q.setIndex(g.i);
      const key = k.split('|')[0], m = new T.Mesh(q, mats[key]); m.name = key; m.receiveShadow = true; m.castShadow = /brick|roof|shop|facade|metal|plain/.test(key); m.matrixAutoUpdate = false; scene.add(m);
    }
  }
}
const UP = [0, 1, 0];
const rgb = h => { const c = new T.Color(h); return [c.r, c.g, c.b]; };

export function buildWorld(ses, scene, quality) {
  const { net, layout: L } = ses, H = net.H, X = makeTextures(), B = new Build(), R = rng(5);
  const wet = ses.rain;
  const lam = (o) => new T.MeshLambertMaterial({ vertexColors: true, ...o });
  const mats = {
    asphalt: wet ? new T.MeshStandardMaterial({ map: X.asphalt, color: 0x8b8f96, roughness: 0.28, metalness: 0.1, envMapIntensity: 0.9 }) : lam({ map: X.asphalt }),
    concrete: lam({ map: X.concrete }), paving: lam({ map: X.paving }), grass: lam({ map: X.grass }), roof: lam({ map: X.roof }), metal: lam({ map: X.metal }), window: lam({ map: X.window }), facade: lam({ map: X.facade }), shop: lam({ map: X.shops }), plain: lam({}),
    paint: lam({ polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
  };
  X.bricks.forEach((t, i) => mats['brick' + i] = lam({ map: t }));

  // ---- Ground surfaces
  const V = (x, z, y) => [x, H(x, z) + y, z];
  const ribbon = (k, path, o1, o2, y1, y2, uv, col, step = 3.5, s0 = 0, s1 = path.len) => { // o = offset to the left
    const n = Math.max(1, Math.ceil((s1 - s0) / step)); let pa, pb, ps;
    for (let i = 0; i <= n; i++) {
      const s = lerp(s0, s1, i / n), q = path.at(s), q2 = path.at(Math.max(0, s - 0.6)), dx = (q.dx + q2.dx) / 2, dz = (q.dz + q2.dz) / 2;
      const a = [q.x + dz * o1, q.z - dx * o1], b = [q.x + dz * o2, q.z - dx * o2];
      if (i) { const u = uv ? [ps / uv, 0, s / uv, 0, s / uv, (o2 - o1) / uv, ps / uv, (o2 - o1) / uv] : [pa[0] / 6, pa[1] / 6, a[0] / 6, a[1] / 6, b[0] / 6, b[1] / 6, pb[0] / 6, pb[1] / 6];
        B.quad(k, V(...pa, y1), V(...a, y1), V(...b, y2), V(...pb, y2), u, col, y1 === y2 || Math.abs(o2 - o1) > 0.2 ? UP : null); }
      pa = a; pb = b; ps = s;
    }
  };
  const verge = (path, paved) => {
    ribbon('concrete', path, -0.38, 0, 0.012, 0.012, 2, [0.86, 0.86, 0.86]);
    ribbon('concrete', path, 0, 0.04, 0.0, KH, 2, [0.8, 0.8, 0.8]); ribbon('concrete', path, 0.04, 0.3, KH, KH, 2);
    if (paved) ribbon('paving', path, 0.3, VERGE + 0.4, KH, KH, 1.6);
    else { ribbon('grass', path, 0.3, 2.1, KH, KH + 0.02, 0); ribbon('concrete', path, 2.1, 3.45, KH + 0.03, KH + 0.03, 1.5); ribbon('grass', path, 3.45, VERGE + 0.6, KH, KH, 0); ribbon('grass', path, VERGE + 0.6, VERGE + 3, KH, -0.3, 0); }
  };
  const paved = z => z === 'shops';
  for (const e of net.edges) {
    const p = e.centre.slice(e.trima, e.len - e.trimb, 3);
    ribbon('asphalt', p, -e.hw, 0, 0, 0, 0); ribbon('asphalt', p, 0, e.hw, 0, 0, 0);
    verge(p.offset(e.hw), paved(e.L)); verge(p.reversed().offset(e.hw), paved(e.R));
    if (e.median) { const a = p.slice(2, p.len - 2, 3), w = e.median / 2 - 0.15; ribbon('concrete', a, w - 0.02, w, KH, 0, 2); ribbon('concrete', a, -w, w, KH, KH, 2); ribbon('concrete', a, -w, -w + 0.02, 0, KH, 2); }
  }
  for (const n of Object.values(net.nodes)) {
    const rings = [0, 0.3, 0.55, 0.8, 1], P = n.poly;
    P.forEach((a, i) => { const b = P[(i + 1) % P.length]; for (let r = 0; r < 4; r++) { const q = (p, f) => [n.x + (p.x - n.x) * f, n.z + (p.z - n.z) * f], v = [q(a, rings[r]), q(b, rings[r]), q(b, rings[r + 1]), q(a, rings[r + 1])]; B.quad('asphalt', ...[v[0], v[3], v[2], v[1]].map(w => V(...w, 0)).reverse(), [v[1], v[2], v[3], v[0]].flatMap(w => [w[0] / 6, w[1] / 6]), null, UP); } });
    for (const c of n.corners) { const z = g => { const fwd = g.end === 'a'; return g === c.legs[0] ? (fwd ? g.edge.R : g.edge.L) : (fwd ? g.edge.L : g.edge.R); }; const pts = c.pts; verge(new (n.legs[0].edge.centre.constructor)(pts), paved(z(c.legs[0])) || paved(z(c.legs[1]))); }
    if (n.ctl === 'roundabout') {
      const ring = (r0, r1, y0, y1, k, col) => { for (let i = 0; i < 40; i++) { const a = i / 40 * 6.2832, b = (i + 1) / 40 * 6.2832, q = (t, r) => [n.x + Math.cos(t) * r, n.z + Math.sin(t) * r], v = [q(a, r0), q(b, r0), q(b, r1), q(a, r1)]; B.quad(k, V(...v[0], y0), V(...v[1], y0), V(...v[2], y1), V(...v[3], y1), v.flatMap(w => [w[0] / 3, w[1] / 3]), col, UP); } };
      const I = n.island; ring(I - 0.02, I, 0.12, 0, 'concrete'); ring(I - 1.3, I, 0.16, 0.12, 'concrete', [0.8, 0.62, 0.55]); ring(I - 1.5, I - 1.3, 0.3, 0.16, 'concrete'); ring(0, I - 1.5, 0.75, 0.3, 'grass');
    }
  }
  { // Terrain grid, sunk beneath the road corridors.
    const xs = Object.values(net.nodes).map(n => n.x), zs = Object.values(net.nodes).map(n => n.z), line = (a, b) => { const o = []; for (const d of [900, 500, 300, 190, 120]) o.push(a - d); for (let v = a - 80; v <= b + 80; v += 7) o.push(v); for (const d of [120, 190, 300, 500, 900]) o.push(b + d); return o; };
    const gx = line(Math.min(...xs) - 20, Math.max(...xs) + 20), gz = line(Math.min(...zs) - 20, Math.max(...zs) + 20), g = B.b('grass'), o = g.p.length / 3;
    gz.forEach((z, j) => gx.forEach((x, i) => { const y = H(x, z) + (net.roadDist(x, z) < 10 ? -0.32 : 0.02); g.p.push(x, y, z); g.n.push(0, 1, 0); g.u.push(x / 6, z / 6); const v = 0.9 + 0.12 * Math.sin(x * 0.07) * Math.cos(z * 0.05); g.c.push(v, v, v * 0.96); if (i && j) { const w = gx.length, a = o + j * w + i; g.i.push(a - w - 1, a - 1, a, a - w - 1, a, a - w); } }));
  }
  // ---- Markings
  const W = [0.93, 0.93, 0.9], mark = (path, off, s0, s1, w) => ribbon('paint', path, off - w / 2, off + w / 2, 0.02, 0.02, 1, W, 3, s0, s1);
  const dash = (path, off, s0, s1, on, gap, w) => { for (let s = s0; s < s1; s += on + gap) mark(path, off, s, Math.min(s + on, s1), w); };
  const decal = (map, D, s, off, w, l) => { const c = D.line.at(s), q = (f, a) => { const x = c.x + c.dx * f + c.dz * a, z = c.z + c.dz * f - c.dx * a; return [x, H(x, z) + 0.025, z]; }; const k = 'decal' + map.id; mats[k] = mats[k] || new T.MeshLambertMaterial({ map, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }); B.quad(k, q(-l / 2, off + w / 2), q(-l / 2, off - w / 2), q(l / 2, off - w / 2), q(l / 2, off + w / 2), [0, 0, 1, 0, 1, 1, 0, 1], null, UP); };
  for (const e of net.edges) {
    const a = e.trima, b = e.len - e.trimb, c = e.centre, za = e.zebra.map(z => z * e.len), gapZ = (f) => { let s = a; for (const z of za) { f(s, z - 9); s = z + 9; } f(s, b); };
    const sa = e.stopa, sb = e.len - e.stopb;
    if (e.median) for (const k of [-1, 1]) mark(c, k * e.median / 2, a, b, 0.12);
    else if (e.lanes > 1) for (const k of [-0.14, 0.14]) mark(c, k, sa, sb, 0.11);
    else gapZ((s, t) => { if (s === a) { mark(c, 0, sa, Math.min(sa + 26, t), 0.12); s = sa + 32; } const end = t === b ? sb - 26 : t; dash(c, 0, s, end, 3, 6, 0.11); if (t === b) mark(c, 0, Math.max(sb - 26, s), sb, 0.12); });
    for (const z of za) { for (let o = -e.hw + 0.5; o < e.hw - 0.4; o += 1.2) mark(c, o + 0.3, z - 1.8, z + 1.8, 0.6); for (const k of [-1, 1]) for (let q = 0; q < 1; q++) ribbon('paint', c, k > 0 ? 0.2 : -e.hw + 0.4, k > 0 ? e.hw - 0.4 : -0.2, 0.02, 0.02, 1, W, 3, z - k * 3.4 - 0.15, z - k * 3.4 + 0.15); }
  }
  for (const D of Object.values(net.dirs)) {
    const e = D.edge, n = net.nodes[D.to], st = D.stop, l0 = e.median / 2 + 0.15, l1 = e.median / 2 + e.lanes * e.lw + (e.park ? 0.2 : 0);
    for (let i = 1; i < e.lanes; i++) { const o = e.median / 2 + i * e.lw; dash(D.line, o, D.start, st - 30, 3, 9, 0.11); mark(D.line, o, st - 30, st, 0.11); }
    if (e.park) dash(D.line, e.median / 2 + e.lanes * e.lw + 0.1, D.start + 12, st - 12, 1, 3, 0.08);
    if (n.ctl === 'lights' || D.leg.sign === 'stop') ribbon('paint', D.line, l0, l1, 0.02, 0.02, 1, W, 3, st, st + 0.4);
    else if (D.leg.sign) for (let o = l0; o < l1 - 0.3; o += 1.1) ribbon('paint', D.line, o, Math.min(o + 0.65, l1), 0.02, 0.02, 1, W, 3, st, st + 0.32);
    if (n.ctl === 'lights') for (const k of [0.9, 3.7]) ribbon('paint', D.line, -e.hw + 0.5, e.hw - 0.5, 0.02, 0.02, 1, W, 3, e.len - D.leg.trim - k - 0.08, e.len - D.leg.trim - k + 0.08);
    if (e.lanes > 1 && n.ctl === 'lights') for (const ln of D.lanes) { const t = ['left', 'straight', 'right'].filter(q => ln.outs.some(c => c.turn === q)).join('+'); if (X.arrow[t]) for (const s of [14, 46]) decal(X.arrow[t], D, st - s, ln.off, 1.7, 4.6); }
    if (e.school) { decal(X.forty, D, D.start + 40, D.lanes[0].off, 2, 4.5); for (let s = D.start + 34; s < D.start + 48; s += 2.4) for (const [o, k] of [[0.5, 1], [D.lanes[0].off + e.lw / 2 - 0.2, -1]]) { const c = D.line.at(s), q = (f, a) => { const x = c.x + c.dx * f + c.dz * a, z = c.z + c.dz * f - c.dx * a; return V(x, z, 0.02); }; const v = [q(0, o), q(1.6, o), q(0.8, o + 0.75 * k), q(0.8, o + 0.75 * k)]; B.quad('paint', ...(k > 0 ? v : [v[1], v[0], v[2], v[3]]), [0, 0, 1, 0, 1, 1, 0, 1], W, UP); } }
  }
  // Driveways.
  for (const d of L.drives) { const p = d.D.line, h = d.D.edge.hw; ribbon('concrete', p, h - 0.02, h + 0.5, 0.03, KH + 0.035, 1.5, null, 3, d.s - d.w / 2 - 0.3, d.s + d.w / 2 + 0.3); ribbon('concrete', p, h + 0.5, h + VERGE + 0.4, KH + 0.036, KH + 0.036, 1.5, null, 3, d.s - d.w / 2, d.s + d.w / 2); ribbon('concrete', p, h + VERGE + 0.4, h + VERGE + 6.6, KH + 0.036, 0.1, 1.5, null, 3, d.s - d.w / 2, d.s + d.w / 2); }

  // ---- Buildings
  const local = (o, y0) => { const c = Math.cos(o.yaw), s = Math.sin(o.yaw); return (x, y, z) => [o.x + x * c + z * s, y0 + y, o.z - x * s + z * c]; };
  const box = (k, f, x, y, z, w, h, d, uv = 1, col, faces = 'fblrt') => {
    const x0 = x - w / 2, x1 = x + w / 2, y1 = y + h, z0 = z - d / 2, z1 = z + d / 2, u = (a, b) => uv ? [0, 0, a / uv, 0, a / uv, b / uv, 0, b / uv] : [0, 0, 1, 0, 1, 1, 0, 1];
    if (faces.includes('f')) B.quad(k, f(x1, y, z0), f(x0, y, z0), f(x0, y1, z0), f(x1, y1, z0), u(w, h), col);
    if (faces.includes('b')) B.quad(k, f(x0, y, z1), f(x1, y, z1), f(x1, y1, z1), f(x0, y1, z1), u(w, h), col);
    if (faces.includes('l')) B.quad(k, f(x0, y, z0), f(x0, y, z1), f(x0, y1, z1), f(x0, y1, z0), u(d, h), col);
    if (faces.includes('r')) B.quad(k, f(x1, y, z1), f(x1, y, z0), f(x1, y1, z0), f(x1, y1, z1), u(d, h), col);
    if (faces.includes('t')) B.quad(k, f(x0, y1, z1), f(x1, y1, z1), f(x1, y1, z0), f(x0, y1, z0), u(w, d), col);
    if (faces.includes('u')) B.quad(k, f(x0, y, z0), f(x1, y, z0), f(x1, y, z1), f(x0, y, z1), u(w, d), col);
  };
  const hip = (f, w, d, y, col) => {
    const a = w / 2 + 0.55, b = d / 2 + 0.55, m = Math.min(a, b), h = m * 0.46, rx = a - m, rz = b - m, y1 = y + h, u = l => [0, 0, l / 1.6, 0, l / 1.6 * 0.6, m * 1.1 / 1.6, l / 1.6 * 0.4, m * 1.1 / 1.6];
    B.quad('roof', f(a, y, -b), f(-a, y, -b), f(-rx, y1, -rz), f(rx, y1, -rz), u(2 * a), col); B.quad('roof', f(-a, y, b), f(a, y, b), f(rx, y1, rz), f(-rx, y1, rz), u(2 * a), col);
    B.quad('roof', f(-a, y, -b), f(-a, y, b), f(-rx, y1, rz), f(-rx, y1, -rz), u(2 * b), col); B.quad('roof', f(a, y, b), f(a, y, -b), f(rx, y1, -rz), f(rx, y1, rz), u(2 * b), col);
    box('plain', f, 0, y - 0.18, 0, 2 * a, 0.18, 2 * b, 1, [0.9, 0.89, 0.86], 'fblru');
  };
  const roofs = [0x9c4a35, 0x7a3b2e, 0x4c4f55, 0x6b5a4c].map(rgb), white = [0.94, 0.93, 0.9], doors = [0x5a2d22, 0x24413a, 0x26313f, 0xd8d4ca].map(rgb), garages = [0xe4dfd3, 0xb9b2a4, 0x6a6f74].map(rgb);
  for (const h of L.houses) {
    const f = local(h, H(h.x, h.z) + 0.25), { w, d } = h, k = 'brick' + h.brick, fz = -d / 2, H1 = h.h; const s = h.side;
    box(k, f, 0, -2, 0, w, H1 + 2, d, 2.1, null, 'fblr');
    const gx = s * (w / 2 - 1.9); // local x: right of the house as seen from inside; mirrored to match the driveway
    const X1 = -gx; box('metal', f, X1, -0.15, fz - 0.03, 2.7, 2.25, 0.06, 2.6, garages[h.roof % 3], 'flrt');
    const dx = X1 - Math.sign(X1) * 3; box('plain', f, dx, 0, fz - 0.04, 0.95, 2.1, 0.06, 1, doors[h.brick], 'flrt'); box('concrete', f, dx, -0.6, fz - 0.7, 1.8, 0.55, 1.4, 1.5);
    for (const wx of [dx - Math.sign(X1) * 2.4, dx - Math.sign(X1) * 5.3]) if (Math.abs(wx) < w / 2 - 1) { box('window', f, wx, 0.75, fz - 0.04, 1.9, 1.35, 0.07, 0, null, 'f'); box('plain', f, wx, 0.63, fz - 0.08, 2.1, 0.1, 0.18, 1, white); }
    for (const q of [-1, 1]) for (const wz of [-d / 4, d / 4]) { const sx = q * (w / 2 + 0.03); B.quad('window', ...(q > 0 ? [f(sx, 0.8, wz + 0.8), f(sx, 0.8, wz - 0.8), f(sx, 2.0, wz - 0.8), f(sx, 2.0, wz + 0.8)] : [f(sx, 0.8, wz - 0.8), f(sx, 0.8, wz + 0.8), f(sx, 2.0, wz + 0.8), f(sx, 2.0, wz - 0.8)]), [0, 0, 1, 0, 1, 1, 0, 1]); }
    if (h.two) { const w2 = w * 0.72, off = X1 > 0 ? (w - w2) / 2 : -(w - w2) / 2, g = (x, y, z) => f(x + off, y, z + 0.6); hip(f, w, d, H1, roofs[h.roof]); box(k, g, 0, H1, 0, w2, 2.9, d * 0.8, 2.1, null, 'fblr'); for (const wx of [-w2 / 4, w2 / 4]) box('window', g, wx, H1 + 1.15, -d * 0.4 - 0.04, 1.9, 1.3, 0.07, 0, null, 'f'); hip(g, w2, d * 0.8, H1 + 2.9, roofs[h.roof]); }
    else hip(f, w, d, H1, roofs[h.roof]);
  }
  for (const s of L.shops) {
    const f = local(s, H(s.x, s.z) + KH), k = 'brick' + (s.tone % 4), i = s.n, u0 = (i % 4) / 4 + 0.002, u1 = (i % 4 + 1) / 4 - 0.002, v1 = 1 - Math.floor(i / 4) / 3 - 0.002, v0 = 1 - (Math.floor(i / 4) + 1) / 3 + 0.002, hw = s.w / 2, z = -s.d / 2;
    box(k, f, 0, -1.5, 0, s.w, s.h + 1.5, s.d, 2.1, null, 'blrt'); B.quad('shop', f(hw, 0, z), f(-hw, 0, z), f(-hw, 4.2, z), f(hw, 4.2, z), [u0, v0, u1, v0, u1, v1, u0, v1]);
    box(k, f, 0, 4.2, -s.d / 2 + 0.15, s.w, s.h - 4.2 + 0.7, 0.3, 2.1, null, 'fblrt');
    if (s.h > 6) for (const wx of [-hw / 2, hw / 2]) box('window', f, wx, 5.2, z - 0.05, 1.7, 1.5, 0.08, 0, null, 'f');
    const tone = [0x8c2f28, 0x24526b, 0x5d6b52, 0xcfc8ba, 0x3c3f44].map(rgb)[s.tone]; box('metal', f, 0, 3.05, z - 1.75, s.w, 0.16, 3.4, 2, tone, 'flrtu');
    { const t = v1 - 118 / 512 / 3 + 0.003, za = z - 3.47; B.quad('shop', f(hw, 2.95, za), f(-hw, 2.95, za), f(-hw, 3.75, za), f(hw, 3.75, za), [u0, t, u1, t, u1, v1, u0, v1]); B.quad('plain', f(-hw, 2.95, za + 0.05), f(hw, 2.95, za + 0.05), f(hw, 3.75, za + 0.05), f(-hw, 3.75, za + 0.05), [0, 0, 1, 0, 1, 1, 0, 1], [0.5, 0.5, 0.5]); }
    for (const q of [-hw + 0.15]) box('plain', f, q, 0, z - 3.3, 0.09, 3.05, 0.09, 1, white, 'fblr');
  }
  const tones = [0xf2ebdf, 0xcfd3d4, 0xe2c9a8, 0xb9a593, 0xd8a06e].map(rgb);
  for (const b of L.blocks) {
    const f = local(b, H(b.x, b.z) + 0.1), nx = Math.round(b.w / 3.6), nz = Math.round(b.d / 3.6), q = (n, a, c, d2, e) => B.quad('facade', a, c, d2, e, [0, 0, n, 0, n, b.floors, 0, b.floors], tones[b.tone]), hw = b.w / 2, hd = b.d / 2, y = b.h - 0.6;
    if (b.kind === 'school') { box('brick0', f, 0, -1.5, 0, b.w, b.h + 1.5, b.d, 2.1, null, 'fblr'); for (let fl = 0; fl < b.floors; fl++) for (let x = -hw + 2.2; x < hw - 1.5; x += 3.1) box('window', f, x, 1 + fl * 3.3, -hd - 0.04, 2.4, 1.5, 0.08, 0, null, 'f'); hip(f, b.w, b.d, b.h, rgb(0x5c6a70)); continue; }
    q(nx, f(hw, 0, -hd), f(-hw, 0, -hd), f(-hw, y, -hd), f(hw, y, -hd)); q(nx, f(-hw, 0, hd), f(hw, 0, hd), f(hw, y, hd), f(-hw, y, hd)); q(nz, f(-hw, 0, -hd), f(-hw, 0, hd), f(-hw, y, hd), f(-hw, y, -hd)); q(nz, f(hw, 0, hd), f(hw, 0, -hd), f(hw, y, -hd), f(hw, y, hd));
    box('concrete', f, 0, y, 0, b.w + 0.5, 0.9, b.d + 0.5, 3, null, 'fblrtu'); box('metal', f, b.w * 0.2, y + 0.9, 0, 4, 2.2, 4, 2, [0.75, 0.76, 0.78]); box('concrete', f, 0, -1.6, 0, b.w + 0.1, 1.9, b.d + 0.1, 3, [0.6, 0.6, 0.6], 'fblr');
  }
  for (const c of L.fences) { const o = c.D.edge.hw + VERGE + 0.35, h = [0.75, 0.95, 1.75][c.kind], k = ['brick1', 'metal', 'metal'][c.kind], col = [null, white, rgb(0x7b8a7a)][c.kind]; for (const [a, b] of [[c.s0, c.gap - 1.9], [c.gap + 1.9, c.s1]]) if (b - a > 1) { ribbonWall(c.D.line, o, a, b, h, k, col); } }
  function ribbonWall(path, o, a, b, h, k, col) { const n = Math.ceil((b - a) / 4); let p; for (let i = 0; i <= n; i++) { const q = path.at(lerp(a, b, i / n)), v = [q.x + q.dz * o, q.z - q.dx * o], y = H(...v) + 0.05; if (i) { const l = Math.hypot(v[0] - p[0], v[1] - p[1]), r = 2.1, u = [0, 0, l / r, 0, l / r, h / r, 0, h / r]; const A = [p[0], p[2], p[1]], C = [v[0], y, v[1]], A1 = [p[0], p[2] + h, p[1]], C1 = [v[0], y + h, v[1]]; B.quad(k, C, A, A1, C1, u, col); B.quad(k, A, C, C1, A1, u, col); } p = [...v, y]; } }
  if (net.map.rail) {
    const z = net.map.rail.z, f = (x, y, q) => [x, y + 0.4, z + q]; box('concrete', f, 0, 5.9, 0, 1700, 1.3, 9, 4, [0.92, 0.92, 0.9], 'fbtu'); for (const q of [-4.4, 4.4]) box('concrete', f, 0, 7.2, q, 1700, 0.9, 0.2, 4, null, 'fbt');
    for (const p of L.piers || []) box('concrete', (x, y, q) => [p.x + x, y - 0.6, p.z + q], 0, 0, 0, 1.4, 7, 4.4, 3, [0.85, 0.85, 0.83], 'fblr');
  }
  B.mesh(mats, scene);

  // ---- Instanced scenery
  const M4 = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), P3 = new T.Vector3(), S3 = new T.Vector3();
  const inst = (geo, mat, list, fn, shadow = true) => { if (!list.length) return null; const m = new T.InstancedMesh(geo, mat, list.length); list.forEach((o, i) => { const r = fn(o, i); P3.set(r[0], r[1], r[2]); E.set(r[6] || 0, r[3], 0, 'YXZ'); Q.setFromEuler(E); const s = r[4] ?? 1; S3.set(s, r[5] ?? s, s); m.setMatrixAt(i, M4.compose(P3, Q, S3)); }); m.castShadow = shadow; m.computeBoundingSphere(); scene.add(m); return m; };
  const leafGeo = kind => { // leaf cards wrapped around several clumps
    const p = [], n = [], u = [], ix = [], clumps = kind ? [[0, 4.6, 0, 2.5], [1.2, 3.9, 0.6, 1.8], [-1.1, 4, -0.7, 1.8]] : [[0, 9.4, 0, 2.3], [2.2, 7.6, 0.7, 1.9], [-2, 7.9, -0.9, 2], [0.5, 6.6, -1.9, 1.6], [-0.6, 10.6, 0.8, 1.5]], r = rng(kind + 3);
    for (const [cx, cy, cz, s] of clumps) for (let i = 0; i < 6; i++) { const e = new T.Euler(r() * 3, r() * 6.3, r() * 3), a = new T.Vector3(1, 0, 0).applyEuler(e), b = new T.Vector3(0, 1, 0).applyEuler(e), o = [cx + (r() - 0.5) * s, cy + (r() - 0.5) * s * 0.7, cz + (r() - 0.5) * s], k = p.length / 3; for (const [q, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const v = [o[0] + (a.x * q + b.x * w) * s, o[1] + (a.y * q + b.y * w) * s, o[2] + (a.z * q + b.z * w) * s]; p.push(...v); const nn = new T.Vector3(v[0], (v[1] - cy) + 1.6, v[2]).normalize(); n.push(nn.x, nn.y, nn.z); u.push((q + 1) / 2, (w + 1) / 2); } ix.push(k, k + 1, k + 2, k, k + 2, k + 3); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(u, 2)); g.setIndex(ix); return g;
  };
  const trees = quality.trees < 1 ? L.trees.filter((_, i) => i % 10 < quality.trees * 10) : L.trees;
  for (const kind of [0, 1]) {
    const th = kind ? 3.6 : 8.4, tg = new T.CylinderGeometry(kind ? 0.1 : 0.12, kind ? 0.2 : 0.3, th, 6, 1); tg.translate(0, th / 2, 0);
    const tm = new T.MeshLambertMaterial({ color: kind ? 0x6f5a48 : 0xb9ab9b }), lm = new T.MeshLambertMaterial({ map: X.leaf[kind], alphaTest: 0.5, side: T.DoubleSide });
    const pos = t => [t.x, H(t.x, t.z) - 0.1, t.z, (t.x * 7 + t.z * 3) % 6.28, t.s]; const lg = leafGeo(kind), cells = {}; for (const t of trees) if (t.kind === kind) { const k = `${Math.floor(t.x / 220)},${Math.floor(t.z / 220)}`; (cells[k] = cells[k] || []).push(t); } for (const l of Object.values(cells)) { inst(tg, tm, l, pos); inst(lg, lm, l, pos); }
  }
  const grey = new T.MeshLambertMaterial({ color: 0x9aa0a3 }), wood = new T.MeshLambertMaterial({ color: 0x6e5b4a });
  { const pl = L.poles.flat(), g = new T.CylinderGeometry(0.11, 0.16, 9.2, 7); g.translate(0, 4.6, 0); inst(g, wood, pl, p => [p.x, H(p.x, p.z), p.z, 0]); const c = new T.BoxGeometry(0.1, 0.12, 2.2); c.translate(0, 8.6, 0); inst(c, wood, pl, p => [p.x, H(p.x, p.z), p.z, p.yaw + Math.PI / 2]);
    const v = []; for (const run of L.poles) for (let i = 1; i < run.length; i++) { const a = run[i - 1], b = run[i]; for (const o of [-0.95, 0, 0.95]) { let last; for (let k = 0; k <= 6; k++) { const t = k / 6, x = lerp(a.x - Math.sin(a.yaw) * o, b.x - Math.sin(b.yaw) * o, t), z = lerp(a.z - Math.cos(a.yaw) * o, b.z - Math.cos(b.yaw) * o, t), y = lerp(H(a.x, a.z), H(b.x, b.z), t) + 8.7 - 2.2 * t * (1 - t); if (last) v.push(...last, x, y, z); last = [x, y, z]; } } }
    const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(v, 3)); scene.add(new T.LineSegments(lg, new T.LineBasicMaterial({ color: 0x2c2f33, transparent: true, opacity: 0.6 }))); }
  { const g = new T.BoxGeometry(0.55, 0.95, 0.65); g.translate(0, 0.5, 0); inst(g, new T.MeshLambertMaterial({ color: 0x2f5a3a }), L.bins, p => [p.x, H(p.x, p.z) + KH, p.z, p.yaw]); inst(new T.BoxGeometry(0.58, 0.07, 0.7), new T.MeshLambertMaterial({ color: 0xb3261e }), L.bins, p => [p.x, H(p.x, p.z) + KH + 1, p.z, p.yaw]); }
  // Signs.
  const kinds = {}; for (const s of L.signs) { const k = s.kind + (s.v || ''); (kinds[k] = kinds[k] || []).push(s); }
  const pg = new T.CylinderGeometry(0.03, 0.03, 2.6, 6); pg.translate(0, 1.3, 0); inst(pg, grey, L.signs, s => [s.x, H(s.x, s.z), s.z, 0]);
  for (const [k, l] of Object.entries(kinds)) {
    if (k === 'name') { for (const s of l) s.names.forEach((q, i) => { const m = new T.Mesh(new T.PlaneGeometry(1.5, 0.28), nameMat(q.text)); m.position.set(s.x, H(s.x, s.z) + 2.55 + i * 0.32, s.z); m.rotation.y = q.yaw + Math.PI / 2; m.updateMatrix(); m.matrixAutoUpdate = false; scene.add(m); const b = m.clone(); b.rotation.y += Math.PI; b.updateMatrix(); scene.add(b); }); continue; }
    const t = signTexture(l[0].kind, l[0].v), g = new T.PlaneGeometry(t.w, t.h), y = l[0].kind === 'school' ? 2 : 2.35;
    // Plane faces +z; headingOf points the sign's face back toward approaching traffic.
    const f = off => s => [s.x + Math.sin(s.yaw) * -off, H(s.x, s.z) + y, s.z + Math.cos(s.yaw) * -off, s.yaw + Math.PI];
    inst(g, new T.MeshLambertMaterial({ map: t.map, alphaTest: 0.5, emissive: 0xffffff, emissiveMap: t.map, emissiveIntensity: 0.18 }), l, f(0.05)); inst(g, new T.MeshLambertMaterial({ map: t.map, alphaTest: 0.5, color: 0x2b2d30, side: T.BackSide }), l, f(0.04), false);
  }
  var nameCache; function nameMat(t) { nameCache = nameCache || {}; return nameCache[t] || (nameCache[t] = new T.MeshLambertMaterial({ map: nameSign(t) })); }
  // Traffic signals.
  const sg = new T.CylinderGeometry(0.06, 0.08, 3.4, 8); sg.translate(0, 1.7, 0); inst(sg, new T.MeshLambertMaterial({ color: 0xd8b52c }), L.signals, s => [s.x, H(s.x, s.z), s.z, 0]);
  const at = (s, y, f) => [s.x - Math.sin(s.yaw) * f, H(s.x, s.z) + y, s.z - Math.cos(s.yaw) * f, s.yaw];
  inst(new T.BoxGeometry(0.62, 1.35, 0.05), new T.MeshLambertMaterial({ color: 0xf1f1ee }), L.signals, s => at(s, 3.3, 0.08)); inst(new T.BoxGeometry(0.54, 1.27, 0.07), new T.MeshLambertMaterial({ color: 0x101113 }), L.signals, s => at(s, 3.3, 0.09)); inst(new T.BoxGeometry(0.32, 1.05, 0.2), new T.MeshLambertMaterial({ color: 0x17181a }), L.signals, s => at(s, 3.3, 0.16));
  const lampG = new T.CircleGeometry(0.125, 16); lampG.rotateY(Math.PI); const heads = L.signals.flatMap(s => [0, 1, 2].map(i => ({ s, i }))), lamps = inst(lampG, new T.MeshBasicMaterial({ toneMapped: false }), heads, o => at(o.s, 3.64 - o.i * 0.34, 0.27), false);
  const on = [0xff2a1c, 0xffb300, 0x19e07a].map(h => new T.Color(h)), offc = [0x3a0f0c, 0x3a2a08, 0x0a3220].map(h => new T.Color(h)); let lastKey = '';
  if (lamps) heads.forEach((h, i) => lamps.setColorAt(i, offc[h.i]));
  // Train.
  let train = null; if (net.map.rail) { train = new T.Group(); const cg = new T.BoxGeometry(19.4, 3.4, 2.9), cm = new T.MeshStandardMaterial({ color: 0xc8ccd0, metalness: 0.6, roughness: 0.35 }), wm = new T.MeshLambertMaterial({ color: 0x1b2126 }), ym = new T.MeshLambertMaterial({ color: 0xf0a400 }); for (let i = 0; i < 8; i++) { const c = new T.Mesh(cg, cm); c.position.x = i * 20; const w = new T.Mesh(new T.BoxGeometry(18, 0.8, 2.96), wm); w.position.set(i * 20, 0.75, 0); const w2 = w.clone(); w2.position.y = -0.6; const y = new T.Mesh(new T.BoxGeometry(19.45, 0.25, 2.97), ym); y.position.set(i * 20, -1.4, 0); train.add(c, w, w2, y); } train.position.set(-900, 9.5, net.map.rail.z + 1.8); scene.add(train); }

  return {
    update(t) {
      let key = ''; const tr = ses.traffic, st = {}; for (const n of Object.values(net.nodes)) if (n.ctl === 'lights') for (const g of [0, 1]) key += (st[n.id + g] = tr.light(n, g))[0];
      if (key !== lastKey && lamps) { lastKey = key; heads.forEach((h, i) => { const c = st[h.s.node + h.s.group], lit = c === ['red', 'amber', 'green'][h.i]; lamps.setColorAt(i, (lit ? on : offc)[h.i]); }); lamps.instanceColor.needsUpdate = true; }
      if (train) { const q = (t * 17) % 2600; train.position.x = 900 - q; train.visible = q < 1960; }
    },
  };
}
