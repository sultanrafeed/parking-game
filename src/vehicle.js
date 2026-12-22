// Player car: planar rigid body with a bicycle tyre model, automatic gearbox,
// load transfer, gradients, kerbs and collisions.
import { clamp, lerp, boxHit } from './util.js';

const G = 9.81, M = 1380, IZ = 2150, LF = 1.18, LR = 1.42, WB = LF + LR, CF = 88000, CR = 98000;
export const MAX_STEER = 0.62, KERB_H = 0.14;

export class Vehicle {
  constructor(net, layout) {
    this.net = net; this.layout = layout;
    this.hl = 2.15; this.hw = 0.89;
    this.x = this.z = this.yaw = this.vx = this.vy = this.r = 0;
    this.steer = 0; this.throttle = 0; this.brake = 0; this.handbrake = true; this.gear = 'P';
    this.pitch = this.roll = this.pv = this.rv = 0; this.y = 0; this.gradP = this.gradR = 0;
    this.ax = 0; this.ay = 0; this.rpm = 800; this.ratio = 1; this.mu = 0.95; this.odo = 0;
    this.ind = null; this.wheelRot = 0; this.wheelKerb = [0, 0, 0, 0]; this.brush = [0, 0, 0, 0]; this.events = [];
  }
  get v() { return this.vx; }
  get kmh() { return Math.abs(this.vx) * 3.6; }
  place(x, z, yaw) { this.x = x; this.z = z; this.yaw = yaw; this.vx = this.vy = this.r = 0; this._ground(1); }
  _ground(k) {
    const { net } = this, sn = Math.sin(this.yaw), cs = Math.cos(this.yaw), h = [];
    // wheels: front-left, front-right, rear-left, rear-right
    [[1.3, 0.76], [1.3, -0.76], [-1.3, 0.76], [-1.3, -0.76]].forEach(([f, l], i) => {
      const wx = this.x - sn * f - cs * l, wz = this.z - cs * f + sn * l;
      const up = net.locate(wx, wz) ? 0 : 1;
      if (up !== this.wheelKerb[i]) { this.wheelKerb[i] = up; if (k !== 1) { this.events.push({ t: 'kerb', up, v: Math.hypot(this.vx, this.vy) }); this.pv += (i < 2 ? 1 : -1) * 0.25 * Math.min(1, Math.abs(this.vx) / 4 + 0.2); } }
      const l2 = Math.sign(l) * 0.88, touch = !up && !net.locate(this.x - sn * f - cs * l2, this.z - cs * f + sn * l2);
      if (touch && !this.brush[i] && k !== 1) this.events.push({ t: 'brush', v: Math.hypot(this.vx, this.vy) }); this.brush[i] = touch;
      h.push(net.H(wx, wz) + up * KERB_H);
    });
    const p = Math.atan2((h[0] + h[1] - h[2] - h[3]) / 2, 2.6), r = Math.atan2((h[1] + h[3] - h[0] - h[2]) / 2, 1.52), y = (h[0] + h[1] + h[2] + h[3]) / 4;
    this.gradP = lerp(this.gradP, p, k); this.gradR = lerp(this.gradR, r, k); this.y = lerp(this.y, y, k);
    this.slope = p;
  }
  step(dt, others) {
    const n = Math.max(1, Math.ceil(dt / 0.0084)), h = dt / n;
    for (let i = 0; i < n; i++) this._sub(h);
    this._ground(clamp(dt * 14, 0, 1));
    this._collide(others);
  }
  _sub(h) {
    const v = this.vx, av = Math.abs(v), drive = this.gear === 'D' ? 1 : this.gear === 'R' ? -1 : 0;
    // Drivetrain: torque-limited, then power-limited, with torque-converter creep.
    let F = 0;
    if (drive) {
      const pow = 92000 * this.throttle, dirV = v * drive;
      F = drive * Math.min(5400 * this.throttle, pow / Math.max(av, 3)) * (drive < 0 && dirV > 7 ? 0 : 1);
      const creep = clamp((1.9 - dirV) * 900, -350, 1100) * (1 - this.throttle);
      F += drive * creep * (this.brake > 0.25 ? 0.25 : 1);
    }
    F -= 0.42 * v * av + 14 * v + clamp(v * 400, -190, 190);
    F -= M * G * Math.sin(this.slope || 0);
    const cap = this.mu * M * G;
    let B = Math.min(this.brake * M * 9.8, cap) + (this.handbrake ? 5200 : 0) + (this.gear === 'P' ? 14000 : 0);
    // Brakes oppose motion and can hold the car still.
    let nv = v + clamp(F, -cap, cap) / M * h;
    const db = B / M * h;
    nv = Math.abs(nv) <= db ? 0 : nv - Math.sign(nv) * db;
    const ax = (nv - v) / h;
    // Lateral: dynamic tyre model blended with kinematics at walking pace.
    const d = this.steer, lt = ax * M * 0.55 / WB, Nf = M * G * LR / WB - lt, Nr = M * G * LF / WB + lt;
    const u = Math.max(av, 2.5), sg = v < 0 ? -1 : 1;
    const use = clamp(Math.abs(ax) / (this.mu * G), 0, 0.95), fr = Math.sqrt(1 - use * use) * this.mu;
    const Fyf = clamp(-CF * (Math.atan2(this.vy + LF * this.r, u) - d * sg), -fr * Nf, fr * Nf);
    const Fyr = clamp(-CR * Math.atan2(this.vy - LR * this.r, u), -fr * Nr, fr * Nr);
    const dvy = (Fyf * Math.cos(d) + Fyr) / M - nv * this.r, dr = (LF * Fyf * Math.cos(d) - LR * Fyr) / IZ;
    const rk = nv * Math.tan(d) / WB, k = v < 2 ? 0 : clamp((av - 2) / 3, 0, 1);
    this.vy = lerp(rk * LR, this.vy + dvy * h, k); this.r = lerp(rk, this.r + dr * h, k);
    this.slip = Math.abs(Math.atan2(this.vy - LR * this.r, u));
    this.vx = nv;
    this.yaw += this.r * h;
    const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw);
    this.x += (-sn * this.vx - cs * this.vy) * h; this.z += (-cs * this.vx + sn * this.vy) * h;
    this.odo += av * h; this.wheelRot += nv * h / 0.32;
    this.ax = lerp(this.ax, ax, clamp(h * 9, 0, 1)); this.ay = lerp(this.ay, nv * this.r, clamp(h * 9, 0, 1));
    // Sprung body.
    this.pv += (this.ax * 0.0052 - this.pitch) * 70 * h - this.pv * 9 * h; this.pitch += this.pv * h;
    this.rv += (-this.ay * 0.0075 - this.roll) * 80 * h - this.rv * 9 * h; this.roll += this.rv * h;
    // Audible engine speed from a six-speed automatic.
    const gears = [3.6, 9, 15, 21, 28, 60]; let gi = gears.findIndex(q => av < q * (0.75 + this.throttle * 0.5)); if (gi < 0) gi = 5;
    const lo = gi ? gears[gi - 1] * 0.6 : 0, tgt = 780 + (drive ? clamp((av - lo) / (gears[gi] * 1.25 - lo), 0, 1.1) * 2400 : 0) + this.throttle * (drive ? 700 : 3200);
    this.rpm = lerp(this.rpm, tgt, clamp(h * 6, 0, 1));
  }
  _collide(others) {
    const hit = (o, moving) => {
      const c = boxHit(this, o); if (!c) return;
      const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw);
      let wx = -sn * this.vx - cs * this.vy, wz = -cs * this.vx + sn * this.vy;
      const ox = moving ? -Math.sin(o.yaw) * o.v : 0, oz = moving ? -Math.cos(o.yaw) * o.v : 0;
      const vn = (wx - ox) * c.nx + (wz - oz) * c.nz;
      this.x += c.nx * c.depth; this.z += c.nz * c.depth;
      if (vn < 0) {
        const j = -vn * (moving ? 0.62 : 1.12); wx += c.nx * j; wz += c.nz * j;
        this.vx = (-sn * wx - cs * wz) * 0.96; this.vy = (-cs * wx + sn * wz) * 0.6; this.r *= 0.5;
        if (-vn > 0.15) { this.events.push({ t: 'crash', v: -vn, kind: o.kind || 'car', o }); this.pv -= Math.min(1.2, -vn * 0.15); }
        if (moving) { o.v = Math.max(0, o.v - 2 * -vn); o.shock = 6; }
      }
    };
    for (const o of this.layout.near(this.x, this.z)) hit(o, false);
    for (const o of others) if (Math.abs(o.x - this.x) < 9 && Math.abs(o.z - this.z) < 9) hit(o, true);
  }
  // Point in car-local axes (forward, left) to world.
  local(f, l) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw); return { x: this.x - s * f - c * l, z: this.z - c * f + s * l }; }
}
