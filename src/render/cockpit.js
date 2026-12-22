// Right-hand-drive interior with working instruments and live rendered mirrors.
import * as T from '../../vendor/three.module.min.js';
import { canvas, FONT } from './textures.js';
import { Geo } from './actors.js';
export const EYE = new T.Vector3(0.37, 1.18, 0.14);

export function buildCockpit(ses, env, quality) {
  const S = new T.Scene(), dark = 0x24272c, mid = 0x30343a, light = 0x8f8b82;
  S.add(new T.HemisphereLight(0xdfe9f2, 0x4a463f, ses.rain ? 1.3 : 1.7)); const sun = new T.DirectionalLight(0xfff2dd, ses.rain ? 0.3 : 1.2); sun.position.set(0.5, 2, 0.6); S.add(sun);
  const mat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), g = new Geo();
  const prof = (pts, x0, x1, col) => { const s = new T.Shape(pts.map(p => new T.Vector2(p[0], p[1]))), e = new T.ExtrudeGeometry(s, { depth: x1 - x0, bevelEnabled: false }); const m = new T.Matrix4().makeRotationY(Math.PI / 2); m.setPosition(x0, 0, 0); g.add(e, col, m); }; // shape x -> -z
  prof([[1.06, 0.4], [1.06, 0.925], [0.86, 0.965], [0.6, 0.955], [0.53, 0.915], [0.52, 0.84], [0.6, 0.62], [0.66, 0.4]], -0.76, 0.76, dark);
  prof([[0.62, 0.955], [0.56, 1.0], [0.47, 1.005], [0.45, 0.985], [0.52, 0.945]], 0.17, 0.57, 0x16181b); // instrument hood
  g.box(-0.42, 0.8, -0.535, 0.62, 0.02, 0.03, 0x8a8f94); g.box(0, 0.62, -0.2, 0.22, 0.3, 0.75, mid); g.box(0, 0.78, -0.12, 0.05, 0.09, 0.05, 0x111214); g.box(0, 0.83, -0.12, 0.06, 0.05, 0.08, 0x2d3035);
  for (const x of [-0.62, -0.17, 0.12, 0.62]) { g.box(x, 0.885, -0.522, 0.13, 0.05, 0.02, 0x0b0c0d); g.box(x, 0.885, -0.512, 0.12, 0.006, 0.01, 0x6c7176); }
  for (const q of [-1, 1]) {
    g.box(q * 0.78, 0.66, -0.3, 0.07, 0.56, 1.34, mid); g.box(q * 0.755, 0.945, -0.3, 0.09, 0.03, 1.34, dark); g.box(q * 0.73, 0.72, -0.12, 0.08, 0.05, 0.42, dark); g.box(q * 0.78, 0.68, 0.9, 0.07, 0.6, 1.0, mid); g.box(q * 0.755, 0.975, 0.9, 0.09, 0.03, 1.0, dark);
    g.beam([q * 0.755, 0.94, -1.02], [q * 0.6, 1.43, -0.3], 0.045, light); g.beam([q * 0.6, 1.43, -0.3], [q * 0.585, 1.45, 1.3], 0.06, light); g.beam([q * 0.75, 0.95, 0.42], [q * 0.6, 1.44, 0.4], 0.1, light); g.beam([q * 0.75, 0.96, 1.35], [q * 0.58, 1.43, 1.2], 0.2, light);
  }
  g.box(0, 1.462, 0.5, 1.24, 0.03, 1.65, 0xb6b1a6); g.box(0, 1.445, -0.3, 1.24, 0.045, 0.07, light); for (const x of [-0.33, 0.33]) g.box(x, 1.435, -0.2, 0.44, 0.02, 0.17, 0xa8a398); g.box(0, 0.98, 1.6, 1.4, 0.05, 0.5, dark); g.box(0, 1.42, 1.32, 1.2, 0.06, 0.1, light);
  const seat = (x, z) => { g.box(x, 0.52, z - 0.1, 0.5, 0.16, 0.52, 0x34383f); g.box(x, 0.85, z + 0.24, 0.48, 0.62, 0.13, 0x34383f, 0.2); g.box(x, 0.85, z + 0.16, 0.3, 0.52, 0.06, 0x454a52, 0.2); g.box(x, 1.24, z + 0.32, 0.26, 0.17, 0.1, 0x2c3036, 0.15); };
  seat(-0.37, 0.24); seat(0.37, 0.34); g.box(0, 0.8, 1.3, 1.3, 0.6, 0.16, 0x34383f, 0.2); g.box(0, 0.5, 0.95, 1.3, 0.16, 0.5, 0x34383f); for (const x of [-0.38, 0.38]) g.box(x, 1.14, 1.4, 0.24, 0.14, 0.08, 0x2c3036);
  S.add(new T.Mesh(g.done(), mat));
  // Bonnet.
  const bg = new T.PlaneGeometry(1.52, 1.08, 12, 10), bp = bg.attributes.position; for (let i = 0; i < bp.count; i++) { const x = bp.getX(i), f = (bp.getY(i) + 0.54) / 1.08; bp.setXYZ(i, x * (1 - 0.13 * f * f), 0.918 - 0.05 * f - 0.09 * f * f * f - 0.05 * (x / 0.76) ** 4 + (Math.abs(Math.abs(x) - 0.42) < 0.07 ? 0.008 : 0), -1.0 - f * 1.05); } bg.computeVertexNormals();
  S.add(new T.Mesh(bg, new T.MeshStandardMaterial({ color: 0xdfe3e6, roughness: 0.3, metalness: 0.3, envMap: env, envMapIntensity: 0.75, side: T.DoubleSide })));
  // Steering wheel.
  const wheel = new T.Group(), wm = new T.MeshLambertMaterial({ color: 0x17181b }), sm = new T.MeshLambertMaterial({ color: 0x3a3e44 }); wheel.add(new T.Mesh(new T.TorusGeometry(0.183, 0.0165, 10, 40), wm)); const hub = new T.Mesh(new T.CylinderGeometry(0.062, 0.07, 0.05, 20), wm); hub.rotation.x = Math.PI / 2; wheel.add(hub);
  for (const a of [0, Math.PI, -Math.PI / 2]) { const s = new T.Mesh(new T.BoxGeometry(0.125, 0.034, 0.018), sm); s.position.set(Math.cos(a) * 0.118, Math.sin(a) * 0.118, 0); s.rotation.z = a; wheel.add(s); }
  const col = new T.Group(); col.position.set(0.37, 0.865, -0.33); col.rotation.x = -0.42; col.add(wheel); const stalk = new T.Mesh(new T.BoxGeometry(0.15, 0.014, 0.014), sm); stalk.position.set(-0.13, 0.03, -0.07); col.add(stalk); S.add(col);
  // Instruments.
  const cv = canvas(640, 240, () => {}), cg = cv.getContext('2d'), ct = new T.CanvasTexture(cv); ct.colorSpace = T.SRGBColorSpace; const cl = new T.Mesh(new T.PlaneGeometry(0.33, 0.124), new T.MeshBasicMaterial({ map: ct, toneMapped: false })); cl.position.set(0.37, 0.925, -0.505); cl.lookAt(EYE); S.add(cl);
  const sv = canvas(320, 200, () => {}), sg = sv.getContext('2d'), st = new T.CanvasTexture(sv); st.colorSpace = T.SRGBColorSpace; const scr = new T.Mesh(new T.PlaneGeometry(0.21, 0.13), new T.MeshBasicMaterial({ map: st, toneMapped: false })); scr.position.set(-0.025, 0.965, -0.52); scr.lookAt(0.2, 1.15, 0.2); S.add(scr);
  // Mirrors.
  const mk = (w, h, px, py, pos, look, dir, fov) => {
    const rt = new T.WebGLRenderTarget(px, py, { samples: quality.msaa }); rt.texture.colorSpace = T.SRGBColorSpace; rt.texture.wrapS = T.RepeatWrapping; rt.texture.repeat.x = -1; rt.texture.offset.x = 1;
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: rt.texture, toneMapped: false })), b = new T.Mesh(new T.BoxGeometry(w + 0.03, h + 0.025, 0.05), wm), G = new T.Group(); b.position.z = -0.029; G.add(m, b); G.position.set(...pos); G.lookAt(EYE); S.add(G); const cam = new T.PerspectiveCamera(fov, w / h, 0.5, 420); return { rt, cam, pos: new T.Vector3(...pos), dir };
  };
  const k = quality.mirror, mirrors = { C: mk(0.25, 0.066, Math.round(512 * k), Math.round(136 * k), [0.05, 1.35, -0.46], 0, [0, -0.03, 1], 13.5), L: mk(0.21, 0.135, Math.round(320 * k), Math.round(206 * k), [-0.93, 1.03, -0.6], 0, [-0.16, -0.055, 1], 24), R: mk(0.21, 0.135, Math.round(320 * k), Math.round(206 * k), [0.95, 1.03, -0.6], 0, [0.16, -0.055, 1], 24) };
  const stem = new T.Mesh(new T.CylinderGeometry(0.01, 0.01, 0.1), wm); stem.position.set(0.05, 1.42, -0.47); S.add(stem);
  const wipers = ses.rain ? [-0.3, 0.42].map(x => { const w = new T.Group(), b = new T.Mesh(new T.BoxGeometry(0.62, 0.012, 0.012), new T.MeshBasicMaterial({ color: 0x0c0d0e })); b.position.x = -0.31; w.add(b); w.position.set(x, 0.955, -0.99); w.rotation.order = 'XZY'; w.rotation.x = -0.96; S.add(w); return w; }) : null;
  let last = 0; const V = new T.Vector3(), A = new T.Vector3();
  return {
    scene: S, mirrors,
    aimMirror(m, mtx) { V.copy(m.pos); if (m === mirrors.C) V.set(0, 1.4, 2.25); else V.x *= 1.06; V.applyMatrix4(mtx); m.cam.position.copy(V); A.set(...m.dir).transformDirection(mtx).add(V); m.cam.up.set(0, 1, 0).transformDirection(mtx); m.cam.lookAt(A); },
    update(t, blink) {
      const c = ses.car; wheel.rotation.z = (ses.hand || 0) * 3.6;
      if (wipers) wipers.forEach(w => { w.rotation.z = -0.05 - 0.75 * (1 - Math.cos(t * 4.2)); });
      if (t - last < 0.05) return; last = t;
      const q = cg; q.fillStyle = '#0a0c0f'; q.fillRect(0, 0, 640, 240); q.textAlign = 'center'; q.textBaseline = 'middle';
      const dial = (x, max, step, val, lab, dv = 1) => { q.lineCap = 'butt'; for (let v = 0; v <= max; v += step / 2) { const a = 2.36 + v / max * 4.71, maj = v % step === 0; q.strokeStyle = maj ? '#e8ecef' : '#7e868d'; q.lineWidth = maj ? 4 : 2; q.beginPath(); q.moveTo(x + Math.cos(a) * 104, 122 + Math.sin(a) * 104); q.lineTo(x + Math.cos(a) * (maj ? 88 : 95), 122 + Math.sin(a) * (maj ? 88 : 95)); q.stroke(); if (maj) { q.fillStyle = '#dfe4e8'; q.font = `600 19px ${FONT}`; q.fillText(v / dv, x + Math.cos(a) * 70, 124 + Math.sin(a) * 70); } } const a = 2.36 + Math.min(val, max) / max * 4.71; q.strokeStyle = '#ff5a36'; q.lineWidth = 6; q.beginPath(); q.moveTo(x, 122); q.lineTo(x + Math.cos(a) * 92, 122 + Math.sin(a) * 92); q.stroke(); q.fillStyle = '#23272c'; q.beginPath(); q.arc(x, 122, 15, 0, 7); q.fill(); q.fillStyle = '#8f989f'; q.font = `600 16px ${FONT}`; q.fillText(lab, x, 200); };
      dial(124, 7000, 1000, c.rpm, 'x1000 rpm', 1000); dial(516, 180, 20, c.kmh, 'km/h');
      q.fillStyle = '#fff'; q.font = `700 66px ${FONT}`; q.fillText(Math.round(c.kmh), 320, 108); q.font = `600 34px ${FONT}`; ['P', 'R', 'N', 'D'].forEach((n, i) => { q.fillStyle = c.gear === n ? '#ffd21f' : '#59626a'; q.fillText(n, 260 + i * 40, 172); });
      const arrow = (x, s, on) => { q.fillStyle = on ? '#35e05a' : '#1c2a20'; q.beginPath(); q.moveTo(x + s * 24, 38); q.lineTo(x, 18); q.lineTo(x, 30); q.lineTo(x - s * 20, 30); q.lineTo(x - s * 20, 46); q.lineTo(x, 46); q.lineTo(x, 58); q.fill(); }; arrow(258, -1, c.ind === 'left' && blink); arrow(382, 1, c.ind === 'right' && blink); if (c.handbrake) { q.fillStyle = '#ff3b30'; q.font = `700 22px ${FONT}`; q.fillText('(P) BRAKE', 320, 214); }
      ct.needsUpdate = true;
      const h = Math.floor(ses.clock / 3600), m = Math.floor(ses.clock / 60) % 60; sg.fillStyle = '#11161b'; sg.fillRect(0, 0, 320, 200); sg.fillStyle = '#fff'; sg.textAlign = 'center'; sg.textBaseline = 'middle'; sg.font = `700 84px ${FONT}`; sg.fillText(`${h}:${String(m).padStart(2, '0')}`, 160, 88); sg.font = `600 28px ${FONT}`; sg.fillStyle = '#9fb0bd'; sg.fillText(h < 12 ? 'AM' : 'PM', 160, 154); st.needsUpdate = true;
    },
  };
}
