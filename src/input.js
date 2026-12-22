// Touch, keyboard and gamepad controls, all feeding one set of driver inputs.
import { clamp, lerp } from './util.js';
const $ = id => document.getElementById(id), deg = Math.PI / 180;
export const LOOK = { C: [33, 11], L: [57, -5], R: [-37, -9], SL: [112, -4], SR: [-112, -4], B: [172, 2] };
export class Input {
  constructor(cb) {
    this.cb = cb; this.keys = new Set(); this.hand = 0; this.grab = null; this.gas = 0; this.brk = 0; this.looks = new Set(); this.glance = null; this.free = null; this.head = { yaw: 0, pitch: 0 }; this.pad = {};
    const w = $('wheel'), ang = e => { const r = w.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2); };
    w.addEventListener('pointerdown', e => { w.setPointerCapture(e.pointerId); this.grab = { id: e.pointerId, a: ang(e) }; e.preventDefault(); });
    w.addEventListener('pointermove', e => { if (this.grab?.id !== e.pointerId) return; const a = ang(e); let d = a - this.grab.a; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; this.grab.a = a; this.hand = clamp(this.hand - d / 3.6, -1, 1); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) w.addEventListener(t, e => { if (this.grab?.id === e.pointerId) this.grab = null; });
    for (const [id, k] of [['gas', 'gas'], ['brake', 'brk']]) { const p = $(id), set = e => { const r = p.getBoundingClientRect(); this[k] = clamp(0.2 + 0.9 * (r.bottom - e.clientY) / r.height, 0.15, 1); }; let pid = null; p.addEventListener('pointerdown', e => { pid = e.pointerId; p.setPointerCapture(pid); set(e); e.preventDefault(); }); p.addEventListener('pointermove', e => { if (e.pointerId === pid) set(e); }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) p.addEventListener(t, e => { if (e.pointerId === pid) { pid = null; this[k] = 0; } }); }
    document.querySelectorAll('[data-look]').forEach(b => this._hold(b, on => this.look(b.dataset.look, on)));
    this._hold($('horn'), on => cb('horn', on));
    document.querySelectorAll('[data-g]').forEach(b => b.addEventListener('pointerdown', () => cb('gear', b.dataset.g)));
    const tap = (id, ...a) => $(id).addEventListener('pointerdown', () => cb(...a)); tap('indL', 'ind', 'left'); tap('indR', 'ind', 'right'); tap('hb', 'handbrake'); tap('cam', 'camera'); $('pause').addEventListener('click', () => cb('pause'));
    const v = $('view'); v.addEventListener('pointerdown', e => { v.setPointerCapture?.(e.pointerId); this.free = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: this.head.yaw, pitch: this.head.pitch }; }); v.addEventListener('pointermove', e => { const f = this.free; if (f?.id !== e.pointerId) return; f.tx = clamp(f.yaw + (e.clientX - f.x) * 0.0065, -3, 3); f.ty = clamp(f.pitch + (e.clientY - f.y) * 0.004, -0.6, 0.6); }); for (const t of ['pointerup', 'pointercancel']) v.addEventListener(t, e => { if (this.free?.id === e.pointerId) this.free = null; });
    addEventListener('contextmenu', e => { if (this.live) e.preventDefault(); });
    const M = { q: 'L', e: 'R', f: 'C', z: 'SL', c: 'SR', b: 'B' }, G = { 1: 'P', 2: 'R', 3: 'N', 4: 'D' };
    addEventListener('keydown', e => { const k = e.key.toLowerCase(); if (!this.live) { if (k === 'escape') cb('pause'); return; } if (e.repeat) { if (k === ' ' || k.startsWith('arrow')) e.preventDefault(); return; } this.keys.add(k); if (M[k]) this.look(M[k], true); else if (G[k]) cb('gear', G[k]); else if (k === ',' || k === '<') cb('ind', 'left'); else if (k === '.' || k === '>') cb('ind', 'right'); else if (k === ' ') cb('handbrake'); else if (k === 'h') cb('horn', true); else if (k === 'v') cb('camera'); else if (k === 'escape' || k === 'p') cb('pause'); if (k === ' ' || k.startsWith('arrow')) e.preventDefault(); });
    addEventListener('keyup', e => { const k = e.key.toLowerCase(); this.keys.delete(k); if (M[k]) this.look(M[k], false); if (k === 'h') cb('horn', false); }); addEventListener('blur', () => this.reset());
  }
  reset() { this.keys.clear(); this.looks.clear(); this.gas = this.brk = 0; this.grab = null; this.free = null; document.querySelectorAll('[data-look].on').forEach(b => b.classList.remove('on')); this.cb('horn', false); }
  _hold(b, fn) { b.addEventListener('pointerdown', e => { b.setPointerCapture(e.pointerId); b.classList.add('on'); fn(true); e.preventDefault(); }); for (const t of ['pointerup', 'pointercancel']) b.addEventListener(t, () => { b.classList.remove('on'); fn(false); }); }
  look(k, on) { if (on) { this.looks.add(k); this.glance = { k, t: 0.55 }; } else this.looks.delete(k); }
  // Returns {steer, throttle, brake} and updates head direction.
  frame(dt, v) {
    const K = this.keys, has = (...k) => k.some(q => K.has(q)), kmh = Math.abs(v) * 3.6; let thr = this.gas, brk = this.brk;
    if (has('w', 'arrowup')) thr = Math.max(thr, kmh < 12 ? 0.42 : 0.62); if (has('s', 'arrowdown')) brk = Math.max(brk, has('shift') ? 1 : 0.42);
    const gp = [...(navigator.getGamepads?.() || [])].find(Boolean); let axis = null;
    if (gp) { const b = i => gp.buttons[i]?.value || 0, edge = (i, ...a) => { const on = b(i) > 0.5; if (on && !this.pad[i]) this.cb(...a); this.pad[i] = on; }; const x = gp.axes[0] || 0; if (Math.abs(x) > 0.06) axis = -Math.sign(x) * (Math.abs(x) - 0.06) / 0.94; thr = Math.max(thr, b(7)); brk = Math.max(brk, b(6)); edge(4, 'ind', 'left'); edge(5, 'ind', 'right'); edge(0, 'gear', 'D'); edge(1, 'gear', 'R'); edge(3, 'handbrake'); edge(9, 'pause'); const rx = gp.axes[2] || 0; if (Math.abs(rx) > 0.3) this.padLook = -rx * 2.4; else this.padLook = 0; }
    const l = has('a', 'arrowleft'), r = has('d', 'arrowright');
    if (axis !== null) this.hand = lerp(this.hand, axis, clamp(dt * 10, 0, 1));
    else if (l !== r) { const rate = kmh < 15 ? 1.15 : 0.95; this.hand = clamp(this.hand + (l ? 1 : -1) * rate * dt * (Math.sign(this.hand) === (l ? -1 : 1) ? 2.2 : 1), -1, 1); }
    else if (!this.grab) { const back = dt * (0.35 + Math.min(kmh, 40) * 0.05); this.hand = Math.abs(this.hand) < back ? 0 : this.hand - Math.sign(this.hand) * back; }
    const a = Math.abs(this.hand), steer = Math.sign(this.hand) * a ** 1.35 * 0.62 / (1 + (v / 7.5) ** 2 * 0.62);
    let ty = 0, tp = 0; if (this.glance) { this.glance.t -= dt; if (this.glance.t < 0 && !this.looks.has(this.glance.k)) this.glance = null; } const g = this.glance?.k || [...this.looks].pop(); if (g) { ty = LOOK[g][0] * deg; tp = LOOK[g][1] * deg; } else if (this.free && this.free.tx !== undefined) { ty = this.free.tx; tp = this.free.ty; } else if (this.padLook) ty = this.padLook;
    const k = clamp(dt * 13, 0, 1); this.head.yaw = lerp(this.head.yaw, ty, k); this.head.pitch = lerp(this.head.pitch, tp, k);
    return { steer, throttle: thr, brake: brk };
  }
}
