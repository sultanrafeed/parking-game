// Vehicles and pedestrians, drawn with instancing to keep draw calls low on phones.
import * as T from '../../vendor/three.module.min.js';
import { CAR_TYPES } from '../layout.js';
import { headingOf } from '../util.js';

class Geo {
  constructor() { this.p = []; this.c = []; this.i = []; }
  add(g, col, m) { const q = g.toNonIndexed ? (g.index ? g.toNonIndexed() : g) : g; if (m) q.applyMatrix4(m); const a = q.attributes.position.array, c = new T.Color(col); for (let k = 0; k < a.length; k += 3) { this.p.push(a[k], a[k + 1], a[k + 2]); this.c.push(c.r, c.g, c.b); } return this; }
  box(x, y, z, w, h, d, col, rx = 0, ry = 0) { const g = new T.BoxGeometry(w, h, d); const m = new T.Matrix4().makeRotationFromEuler(new T.Euler(rx, ry, 0)); m.setPosition(x, y, z); return this.add(g, col, m); }
  beam(a, b, w, col) { const A = new T.Vector3(...a), D = new T.Vector3(...b).sub(A), l = D.length(), g = new T.BoxGeometry(w, w, l), m = new T.Matrix4().lookAt(new T.Vector3(), D, new T.Vector3(0, 1, 0)); m.setPosition(A.addScaledVector(D, 0.5)); return this.add(g, col, m); }
  // Skin a tube through cross-sections (each an array of [x,y]) at depths z.
  tube(st, col) {
    const n = st[0].pts.length, c = new T.Color(col), v = (s, k) => [st[s].pts[k % n][0], st[s].pts[k % n][1], st[s].z], tri = (...q) => q.forEach(w => { this.p.push(...w); this.c.push(c.r, c.g, c.b); });
    for (let s = 0; s < st.length - 1; s++) for (let k = 0; k < n; k++) { const a = v(s, k), b = v(s, k + 1), d = v(s + 1, k), e = v(s + 1, k + 1); tri(a, e, b); tri(a, d, e); }
    for (const [s, f] of [[0, 1], [st.length - 1, 0]]) for (let k = 1; k < n - 1; k++) f ? tri(v(s, 0), v(s, k), v(s, k + 1)) : tri(v(s, 0), v(s, k + 1), v(s, k));
    return this;
  }
  done(smooth) {
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3)); g.computeVertexNormals();
    if (smooth) { // average normals of near-parallel faces that share a vertex
      const m = new Map(), P = this.p, N = g.attributes.normal.array, key = i => `${P[i].toFixed(3)},${P[i + 1].toFixed(3)},${P[i + 2].toFixed(3)}`; for (let i = 0; i < P.length; i += 3) { const k = key(i); if (!m.has(k)) m.set(k, []); m.get(k).push(i); }
      const O = N.slice(); for (const l of m.values()) for (const i of l) { let x = 0, y = 0, z = 0; for (const j of l) if (O[i] * O[j] + O[i + 1] * O[j + 1] + O[i + 2] * O[j + 2] > 0.55) { x += O[j]; y += O[j + 1]; z += O[j + 2]; } const q = Math.hypot(x, y, z) || 1; N[i] = x / q; N[i + 1] = y / q; N[i + 2] = z / q; }
    }
    return g;
  }
}
const low = (z, w, yb, yt) => ({ z, pts: [[-w * 0.9, yb], [-w * 0.985, yb + 0.12], [-w, (yb + yt) / 2 + 0.03], [-w * 0.965, yt - 0.09], [-w * 0.86, yt], [w * 0.86, yt], [w * 0.965, yt - 0.09], [w, (yb + yt) / 2 + 0.03], [w * 0.985, yb + 0.12], [w * 0.9, yb]] });
const cab = (z, wb, wt, y0, y1) => ({ z, pts: [[-wb, y0], [-wt, y1 - 0.07], [-wt * 0.88, y1], [wt * 0.88, y1], [wt, y1 - 0.07], [wb, y0]] });
const SHAPE = {
  hatch: { hood: 0.92, nose: 0.74, belt: 0.93, tail: 0.93, c: [-1.05, -0.28, 1.25, 1.88] }, sedan: { hood: 0.9, nose: 0.72, belt: 0.92, tail: 0.96, c: [-1.0, -0.2, 0.95, 1.72] },
  suv: { hood: 1.05, nose: 0.9, belt: 1.05, tail: 1.05, c: [-1.1, -0.4, 1.65, 2.14] }, ute: { hood: 1.1, nose: 0.98, belt: 1.12, tail: 1.12, c: [-1.15, -0.5, 0.55, 0.78] }, van: { hood: 1.12, nose: 0.98, belt: 1.12, tail: 1.12, c: [-2.0, -1.25, 2.35, 2.46] },
};
export const WHEEL_R = 0.33;
function carGeo(type) {
  const { l, w, h } = CAR_TYPES[type], S = SHAPE[type], hl = l / 2, hw = w / 2, body = new Geo(), glass = new Geo(), trim = new Geo(), wheels = new Geo(), [c0, c1, c2, c3] = S.c;
  body.tube([low(-hl, hw * 0.78, 0.36, S.nose - 0.14), low(-hl + 0.1, hw * 0.9, 0.25, S.nose - 0.02), low(-hl + 0.5, hw * 0.98, 0.2, S.nose + 0.06), low(c0, hw, 0.2, S.hood), low(0, hw, 0.2, S.belt), low(Math.min(c3, hl - 0.4), hw, 0.2, S.belt), low(hl - 0.3, hw * 0.97, 0.22, S.tail), low(hl - 0.06, hw * 0.9, 0.3, S.tail - 0.05), low(hl, hw * 0.82, 0.4, S.tail - 0.16)], 0xffffff);
  const wt = hw * 0.74, wb = hw * 0.9, G = type === 'van' ? body : glass, by = S.belt - 0.03;
  G.tube([cab(c0, wb, wt * 1.08, by, by + 0.02), cab(c1, wb, wt, by, h - 0.02), cab((c1 + c2) / 2, wb, wt, by, h), cab(c2, wb, wt, by, h - 0.03), cab(c3, wb, wt * 1.02, by, by + (type === 'van' ? h - by - 0.12 : 0.03))], 0x141b20);
  if (type === 'van') { body.c.fill(1); const y0 = by + 0.08, t = f => [c0 + (c1 - c0) * f - 0.02, by + (h - by) * f]; glass.tube([{ z: t(0.12)[0] - 0.02, pts: [[-wb * 0.93, t(0.12)[1]], [wb * 0.93, t(0.12)[1]], [wb * 0.93, t(0.12)[1] + 0.02], [-wb * 0.93, t(0.12)[1] + 0.02]] }, { z: t(0.88)[0] - 0.02, pts: [[-wt * 0.93, t(0.88)[1]], [wt * 0.93, t(0.88)[1]], [wt * 0.93, t(0.88)[1] + 0.02], [-wt * 0.93, t(0.88)[1] + 0.02]] }], 0x141b20); for (const q of [-1, 1]) glass.box(q * (wb - 0.04), y0 + 0.25, c1 + 0.35, 0.06, 0.42, 0.95, 0x141b20); glass.box(0, y0 + 0.33, c3 - 0.03, wt * 1.5, 0.42, 0.06, 0x141b20); }
  else {
    const top = z => ({ z, pts: [[-wt * 0.99, h - 0.075], [-wt * 0.88, h + 0.012], [wt * 0.88, h + 0.012], [wt * 0.99, h - 0.075]] }); body.tube([{ z: c1 - 0.06, pts: [[-wt * 0.99, h - 0.1], [-wt * 0.86, h - 0.03], [wt * 0.86, h - 0.03], [wt * 0.99, h - 0.1]] }, top(c1 + 0.12), top(c2 - 0.1), { z: c2 + 0.08, pts: [[-wt * 0.99, h - 0.12], [-wt * 0.86, h - 0.05], [wt * 0.86, h - 0.05], [wt * 0.99, h - 0.12]] }], 0xffffff);
    for (const q of [-1, 1]) { body.beam([q * wb * 0.99, by, c0 + 0.03], [q * wt * 0.99, h - 0.05, c1], 0.075, 0xffffff); body.beam([q * wb * 0.99, by, c3 - 0.03], [q * wt * 0.99, h - 0.07, c2], 0.12, 0xffffff); trim.beam([q * wb * 1.0, by, (c0 + c2) / 2 + 0.35], [q * wt * 1.0, h - 0.06, (c0 + c2) / 2 + 0.35], 0.07, 0x0d0f11); if (type === 'suv' || type === 'hatch') body.beam([q * wb, by, c2 - 0.12], [q * wt, h - 0.06, c2 - 0.12], 0.09, 0xffffff); }
  }
  if (type === 'ute') trim.box(0, S.tail + 0.005, (c3 + hl) / 2 + 0.02, w * 0.82, 0.02, hl - c3 - 0.2, 0x1a1c1f);
  // Lights, grille, bumpers, plates, mirrors, handles.
  for (const q of [-1, 1]) {
    trim.box(q * hw * 0.66, S.nose - 0.12, -hl + 0.06, 0.36, 0.13, 0.12, 0xe9eef0, 0, -q * 0.22); trim.box(q * hw * 0.74, S.tail - 0.2, hl - 0.06, 0.28, 0.16, 0.1, 0x5c0d10, 0, q * 0.2);
    trim.box(q * (hw + 0.09), S.belt + 0.06, c0 + 0.45, 0.2, 0.14, 0.11, 0x16181b); for (const z of [0.1, 1.05]) if (z < c2) trim.box(q * hw * 0.99, S.belt - 0.14, z, 0.03, 0.03, 0.16, 0x2a2d31);
    for (const z of [-l * 0.285, l * 0.285]) trim.add(new T.CylinderGeometry(WHEEL_R + 0.055, WHEEL_R + 0.055, 0.05, 12), 0x08090a, new T.Matrix4().makeRotationZ(Math.PI / 2).setPosition(q * (hw - 0.012), WHEEL_R + 0.02, z));
    trim.box(q * hw * 0.99, 0.27, 0, 0.04, 0.1, l * 0.36, 0x1b1d20);
  }
  trim.box(0, S.nose - 0.17, -hl + 0.005, w * 0.42, 0.12, 0.05, 0x0c0d0f); trim.box(0, 0.4, -hl + 0.02, w * 0.6, 0.14, 0.06, 0x101215); trim.box(0, 0.46, -hl - 0.01, 0.37, 0.1, 0.03, 0xf4d23a); trim.box(0, S.tail - 0.24, hl + 0.005, 0.37, 0.1, 0.03, 0xf4d23a); trim.box(0, 0.36, hl - 0.03, w * 0.75, 0.14, 0.06, 0x15171a); trim.box(0, 0.24, 0, w * 0.9, 0.06, l * 0.9, 0x0b0c0d);
  const pos = []; for (const q of [-1, 1]) for (const z of [-l * 0.285, l * 0.285]) { pos.push([q * (hw - 0.1), WHEEL_R, z]); wheelInto(wheels, new T.Matrix4().setPosition(q * (hw - 0.1), WHEEL_R, z)); }
  return { body: body.done(true), glass: glass.done(), trim: trim.done(), wheels: wheels.done(), pos, tail: { x: hw * 0.74, y: S.tail - 0.2, z: hl - 0.0 }, front: { x: hw * 0.86, y: S.nose - 0.12, z: -hl + 0.06 } };
}
function wheelInto(g, m) {
  const R = new T.Matrix4().makeRotationZ(Math.PI / 2); g.add(new T.CylinderGeometry(WHEEL_R, WHEEL_R, 0.21, 14), 0x141416, m.clone().multiply(R)); g.add(new T.CylinderGeometry(0.21, 0.21, 0.225, 10), 0x8f959a, m.clone().multiply(R));
  for (let k = 0; k < 5; k++) g.add(new T.BoxGeometry(0.236, 0.17, 0.05), 0xd4d8db, m.clone().multiply(new T.Matrix4().makeRotationX(k * 1.2566)).multiply(new T.Matrix4().makeTranslation(0, 0.11, 0)));
}

export function buildActors(ses, scene, env) {
  const { net, layout, traffic } = ses, H = net.H, MAX = 44, types = Object.keys(CAR_TYPES), G = {}, D = {};
  const paint = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.32, metalness: 0.25, envMap: env, envMapIntensity: 0.8 }), glassM = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.6, envMap: env, envMapIntensity: 1.3 }), trimM = new T.MeshLambertMaterial({ vertexColors: true });
  const M = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(0, 0, 0, 'YXZ'), P = new T.Vector3(), ONE = new T.Vector3(1, 1, 1), C = new T.Color(), L4 = new T.Matrix4(), HIDE = new T.Matrix4().makeScale(0, 0, 0);
  const im = (g, m, n, sh = true) => { const q = new T.InstancedMesh(g, m, n); q.castShadow = sh; q.frustumCulled = false; scene.add(q); return q; };
  const pose = (x, z, yaw, y, p, r) => { P.set(x, y, z); E.set(p, yaw, r); Q.setFromEuler(E); return M.compose(P, Q, ONE); };
  const tilt = (x, z, yaw) => { const s = Math.sin(yaw), c = Math.cos(yaw), f = H(x - s * 1.3, z - c * 1.3), b = H(x + s * 1.3, z + c * 1.3), l = H(x - c * 0.8, z + s * 0.8), r = H(x + c * 0.8, z - s * 0.8); return [Math.atan2(f - b, 2.6), Math.atan2(r - l, 1.6), (f + b + l + r) / 4]; };
  const shadowG = new T.PlaneGeometry(1, 1); shadowG.rotateX(-Math.PI / 2);
  const sc = document.createElement('canvas'); sc.width = sc.height = 64; { const g = sc.getContext('2d'), d = g.createRadialGradient(32, 32, 12, 32, 32, 32); d.addColorStop(0, 'rgba(0,0,0,.62)'); d.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = d; g.fillRect(0, 0, 64, 64); }
  const shM = new T.MeshBasicMaterial({ map: new T.CanvasTexture(sc), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }), blobP = im(shadowG, shM, layout.parked.length, false), blobM = im(shadowG, shM, MAX + 60, false);
  const blob = (m, i, x, z, yaw, w, l, t) => { P.set(x, t[2] + 0.03, z); E.set(t[0], yaw, t[1]); Q.setFromEuler(E); m.setMatrixAt(i, L4.compose(P, Q, new T.Vector3(w, 1, l))); };
  const parkedSets = []; let lx = 1e9, lz = 1e9;
  // Parked cars: shells within 260 m, full detail within 75 m.
  const lod = (x, z) => { if (Math.hypot(x - lx, z - lz) < 8) return; lx = x; lz = z; for (const { pk, S } of parkedSets) { let far = 0, near = 0; for (const c of pk) { const d = Math.hypot(c.x - x, c.z - z); if (d > 260) continue; S[0].setMatrixAt(far, c.m); S[1].setMatrixAt(far, c.m); S[0].setColorAt(far++, C.setHex(c.color)); if (d < 75) { S[2].setMatrixAt(near, c.m); S[3].setMatrixAt(near++, c.m); } } S[0].count = S[1].count = far; S[2].count = S[3].count = near; for (const m of S) m.instanceMatrix.needsUpdate = true; S[0].instanceColor.needsUpdate = true; } };
  for (const t of types) {
    G[t] = carGeo(t); const pk = layout.parked.filter(c => c.type === t), n = Math.max(1, pk.length), S = [im(G[t].body, paint, n), im(G[t].glass, glassM, n, false), im(G[t].trim, trimM, n, false), im(G[t].wheels, trimM, n, false)];
    pk.forEach(c => { const q = tilt(c.x, c.z, c.yaw); c.m = pose(c.x, c.z, c.yaw, q[2], q[0], q[1]).clone(); }); S[0].setColorAt(0, C.setHex(0xffffff)); S.forEach(m => { m.count = 0; }); parkedSets.push({ pk, S });
    D[t] = [im(G[t].body, paint, MAX), im(G[t].glass, glassM, MAX, false), im(G[t].trim, trimM, MAX, false)]; D[t][0].setColorAt(0, C.setHex(0xffffff));
  }
  layout.parked.forEach((c, i) => blob(blobP, i, c.x, c.z, c.yaw, c.hw * 2.5, c.hl * 2.25, tilt(c.x, c.z, c.yaw)));
  const wg = new Geo(); wheelInto(wg, new T.Matrix4()); const wheels = im(wg.done(), trimM, MAX * 4, false);
  const lampM = new T.MeshBasicMaterial({ toneMapped: false }), lamps = im(new T.BoxGeometry(0.2, 0.11, 0.05), lampM, MAX * 6, false); lamps.setColorAt(0, C.setHex(0xffffff));
  const RED = new T.Color(0xff2015), AMB = new T.Color(0xff9a00), W4 = new T.Matrix4(), LM = new T.Matrix4();

  // Pedestrians.
  const N = traffic.peds.length, skins = [0xf0c8a4, 0xd9a577, 0xa8744a, 0x7a4e30, 0xe8b88f], tops = [0x2b4a78, 0xb03a35, 0xe5e2da, 0x3b3f45, 0x5d7a4c, 0xd59b2f, 0x7a4b86, 0x17181b], legsC = [0x23262d, 0x39465c, 0x6b6253, 0x1a1a1c, 0x4a5a6d], hair = [0x1a1410, 0x3a2618, 0x0e0c0b, 0x6a5138, 0x8c8a86];
  const lam = new T.MeshLambertMaterial({ color: 0xffffff }), cap = (r, l, y) => { const g = new T.CapsuleGeometry(r, l, 3, 8); g.translate(0, y, 0); return g; };
  const tg = cap(0.155, 0.32, 1.14); tg.scale(1.15, 1, 0.75); const hg = new T.SphereGeometry(0.108, 10, 8); hg.scale(0.92, 1.12, 1); hg.translate(0, 1.6, 0); const kg = new T.SphereGeometry(0.116, 10, 6, 0, 6.3, 0, 1.75); kg.scale(0.95, 1.1, 1.05); kg.translate(0, 1.625, 0.012);
  const ped = { torso: im(tg, lam, N), head: im(hg, lam, N, false), hair: im(kg, lam, N, false), leg: im(cap(0.075, 0.68, -0.42), lam, N * 2), arm: im(cap(0.048, 0.5, -0.26), lam, N * 2, false), shoe: im((() => { const g = new T.BoxGeometry(0.1, 0.08, 0.25); g.translate(0, -0.85, -0.05); return g; })(), lam, N * 2, false) };
  traffic.peds.forEach((p, i) => { ped.torso.setColorAt(i, C.setHex(tops[p.top])); ped.head.setColorAt(i, C.setHex(skins[p.skin])); ped.hair.setColorAt(i, C.setHex(hair[(p.skin + p.top) % 5])); for (const s of [0, 1]) { ped.leg.setColorAt(i * 2 + s, C.setHex(legsC[p.legs])); ped.arm.setColorAt(i * 2 + s, C.setHex(p.legs % 2 ? tops[p.top] : skins[p.skin])); ped.shoe.setColorAt(i * 2 + s, C.setHex(p.legs % 2 ? 0xe8e8e4 : 0x18181a)); } });
  const B4 = new T.Matrix4(), J = new T.Matrix4(), SC = new T.Vector3();

  return {
    update(t, showPlayer) {
      const cnt = Object.fromEntries(types.map(k => [k, 0])); let wi = 0, li = 0, bi = 0; const blink = t % 0.72 < 0.38;
      const list = traffic.cars.slice(0, MAX - 1), me = ses.car; lod(me.x, me.z); if (showPlayer) list.push({ type: 'hatch', color: 0xe9ebec, x: me.x, z: me.z, yaw: me.yaw, s: me.wheelRot * 0.32, acc: me.brake > 0.05 ? -2 : 0, ind: me.ind, hl: 2.02, hw: 0.87, me, steer: me.steer });
      for (const c of list) {
        const g = G[c.type], i = cnt[c.type]++, q = tilt(c.x, c.z, c.yaw), dive = (c.acc || 0) * 0.004;
        if (c.me) pose(c.x, c.z, c.yaw, me.y, me.gradP + me.pitch, me.gradR + me.roll); else pose(c.x, c.z, c.yaw, q[2], q[0] + dive, q[1]);
        for (const m of D[c.type]) m.setMatrixAt(i, M); D[c.type][0].setColorAt(i, C.setHex(c.color)); blob(blobM, bi++, c.x, c.z, c.yaw, c.hw * 2.5, c.hl * 2.25, q);
        c.roll = (c.roll || 0) + (c.v || 0) * 0; const spin = -(c.me ? me.wheelRot : (c.odo = (c.odo || 0) + (c.v || 0) * (t - (c.lt || t))) / WHEEL_R); c.lt = t;
        g.pos.forEach((p, k) => { E.set(spin, k % 2 === 0 ? (c.steer || 0) : 0, 0); W4.makeRotationFromEuler(E); W4.setPosition(p[0], p[1], p[2]); wheels.setMatrixAt(wi++, LM.multiplyMatrices(M, W4)); });
        const lamp = (x, y, z, col) => { W4.makeTranslation(x, y, z); lamps.setMatrixAt(li, LM.multiplyMatrices(M, W4)); lamps.setColorAt(li++, col); };
        if (c.acc < -0.7 || c.v < 0.2) for (const s of [-1, 1]) lamp(s * g.tail.x, g.tail.y + 0.02, g.tail.z, RED);
        if (c.ind && blink) { const s = c.ind === 'left' ? -1 : 1; lamp(s * g.tail.x, g.tail.y - 0.12, g.tail.z, AMB); lamp(s * g.front.x, g.front.y - 0.02, g.front.z, AMB); }
      }
      for (const k of types) for (const m of D[k]) { m.count = cnt[k]; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
      wheels.count = wi; wheels.instanceMatrix.needsUpdate = true; lamps.count = li; lamps.instanceMatrix.needsUpdate = true; lamps.instanceColor.needsUpdate = true;
      traffic.peds.forEach((p, i) => {
        if (Math.abs(p.x - me.x) > 170 || Math.abs(p.z - me.z) > 170) { ped.torso.setMatrixAt(i, HIDE); ped.head.setMatrixAt(i, HIDE); ped.hair.setMatrixAt(i, HIDE); for (const s of [0, 1]) { ped.leg.setMatrixAt(i * 2 + s, HIDE); ped.arm.setMatrixAt(i * 2 + s, HIDE); ped.shoe.setMatrixAt(i * 2 + s, HIDE); } return; }
        const road = net.locate(p.x, p.z), y = H(p.x, p.z) + (road ? 0 : 0.15), a = p.walk ? Math.sin(p.ph) * 0.52 : 0, bob = p.walk ? Math.abs(Math.cos(p.ph)) * 0.03 : 0;
        P.set(p.x, y + bob, p.z); E.set(0, p.yaw, 0); Q.setFromEuler(E); SC.setScalar(p.h); B4.compose(P, Q, SC); ped.torso.setMatrixAt(i, B4); ped.head.setMatrixAt(i, B4); ped.hair.setMatrixAt(i, B4);
        for (const s of [0, 1]) { const k = s ? 1 : -1; J.makeRotationX(a * k); J.setPosition(k * 0.085, 0.89, 0); J.premultiply(B4); ped.leg.setMatrixAt(i * 2 + s, J); ped.shoe.setMatrixAt(i * 2 + s, J); J.makeRotationX(-a * k * 0.8); J.setPosition(k * 0.215, 1.36, 0); J.premultiply(B4); ped.arm.setMatrixAt(i * 2 + s, J); }
        blob(blobM, bi++, p.x, p.z, 0, 0.75, 0.75, [0, 0, y]);
      });
      for (const m of Object.values(ped)) m.instanceMatrix.needsUpdate = true; blobM.count = Math.min(bi, MAX + 60); blobM.instanceMatrix.needsUpdate = true;
    },
  };
}
export { Geo };
