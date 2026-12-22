// Scripted driver for tests: steers the real vehicle physics along the route using only
// the same controls a player has (steer, pedals, gear, indicator, gaze).
import { clamp, wrap, headingOf } from '../src/util.js';
const deg = Math.PI / 180;
export class Pilot {
  constructor(ses, { careless = false } = {}) { this.s = ses; this.careless = careless; this.gaze = { yaw: 0, pitch: 0 }; this.q = []; this.t = 0; this.state = 'off'; this.odo = {}; this.scan = 0; this.stopped = 0; }
  look(...names) { const G = { C: [33, 12], L: [60, -5], R: [-37, -10], SL: [115, 0], SR: [-110, 0], B: [170, 0] }; for (const n of names) this.q.push({ yaw: G[n][0] * deg, pitch: G[n][1] * deg, t: 0.35 }); }
  aim(x, z, v) { // pure pursuit
    const c = this.s.car, dx = x - c.x, dz = z - c.z, sn = Math.sin(c.yaw), cs = Math.cos(c.yaw), f = -sn * dx - cs * dz, l = -cs * dx + sn * dz, d2 = f * f + l * l;
    return clamp(Math.atan(2 * 2.6 * l / d2) , -0.62, 0.62);
  }
  update(dt) {
    const { s } = this, c = s.car, tr = c.track, I = s.instructor; this.t += dt;
    if (this.careless) this.q = []; else if (this.t - this.scan > 9 && !this.q.length && c.v > 5) { this.scan = this.t; this.look('C'); }
    if (this.q.length) { const g = this.q[0]; this.gaze.yaw = g.yaw; this.gaze.pitch = g.pitch; if ((g.t -= dt) < 0) this.q.shift(); } else this.gaze.yaw = this.gaze.pitch = 0;
    const ctl = { steer: this.steer || 0, throttle: 0, brake: 0 };
    let want = 0, target = null;
    const T = I.task && !I.task.over ? I.task : null;
    if (this.state === 'off') { // move off from the kerb
      if (this.t < 2.5 && !this.go) { ctl.brake = 1; return ctl; }
      if (!this.go) { this.go = this.t; c.gear = 'D'; c.handbrake = false; c.ind = 'right'; this.lane = null; this.look('C', 'R', 'SR'); }
      if (this.t - this.go > 5.4) {
        const D = tr && tr.D, L = D && D.lanes[0]; if (!L) { ctl.brake = 1; return ctl; }
        const q = L.nearest(c.x, c.z);
        if (!this.rolling) { const busy = s.traffic.cars.some(o => { const p = L.nearest(o.x, o.z); return p.dist < 2.2 && p.s < q.s + 8 && p.s > q.s - 14 - o.v * 4.5; }); if (busy) { ctl.brake = 1; return ctl; } this.look('SR'); this.rolling = true; }
        const G = s.layout.gap, sD = tr.s;
        if (D === G.D && sD > G.s0 && sD < G.s1 && tr.side === 'parking') {
          if (!this.backed) { c.gear = 'R'; this.steer = 0; if (!this.q.length) this.look('B'); this.speed(ctl, 0.8); if (sD < G.s0 + 2.8) { ctl.brake = 0.6; ctl.throttle = 0; if (Math.abs(c.v) < 0.04) { this.backed = true; c.gear = 'D'; this.look('R', 'SR'); } } return ctl; }
          const rel = wrap(c.yaw - tr.heading), w = clamp(-0.62, -0.62, 0.62); this.steer = ctl.steer = rel < -0.75 ? 0 : w; this.speed(ctl, 1.3); return ctl;
        }
        this.backed = false;
        this.path = L; this.state = 'drive'; this.rolling = false; this.go = null; this.offAt = this.t;
      } else { ctl.brake = 1; return ctl; }
    }
    if (this.state === 'park') return this.park(ctl, T, tr, dt);
    // Path choice.
    if (tr && tr.side !== 'wrong') {
      const D = tr.D; if (!this.path || this.path.D !== D || this.path.kind !== 'lane') { this.path = D.lanes[tr.lane]; this.conn = null; this.lineOk = false; this.lc = null; this.stopped = 0; }
      if (T && T.type === 'lane' && T.state === 'go' && !this.lc) { this.lc = { t: this.t, want: T.want }; c.ind = T.want ? 'right' : 'left'; this.look('C', T.want ? 'R' : 'L', T.want ? 'SR' : 'SL'); }
      if (!this.lc && I.out && tr.toStop > 45 && tr.s > D.start + 15 && !this.offAt && !(T && T.type === 'lane') && !this.path.outs.some(k => k.O === I.out.dir)) {
        const w = D.lanes.findIndex(l => l.outs.some(k => k.O === I.out.dir)); if (w >= 0) { this.lc = { t: this.t, want: w }; c.ind = w > this.path.i ? 'right' : 'left'; this.look('C', w > this.path.i ? 'R' : 'L', w > this.path.i ? 'SR' : 'SL'); } }
      if (this.lc && !this.lc.done && this.t - this.lc.t > 3 && tr.toStop > 25) { const L = D.lanes[this.lc.want], q = L.nearest(c.x, c.z); if (!s.traffic.cars.some(o => { const p = L.nearest(o.x, o.z); return p.dist < 2.2 && Math.abs(p.s - q.s) < 13; })) { this.path = L; this.lc.done = this.t; this.look(this.lc.want ? 'SR' : 'SL'); } }
      if (this.lc && this.lc.done && this.t - this.lc.done > 3 && !this.lc.off) { this.lc.off = true; c.ind = null; }
      if (this.offAt && this.t - this.offAt > 3) { c.ind = null; this.offAt = 0; }
      const turn = I.nextTurn || 'straight', opts = this.path.outs; this.conn = opts.find(k => k.turn === turn && I.out && k.O === I.out.dir) || opts[0];
      if (tr.toStop < 60 && !(this.lc && !this.lc.off)) { if (!this.appr) { this.appr = true; c.ind = turn === 'straight' ? null : turn; this.look('C'); } } else this.appr = tr.toStop < 60;
      if (T && T.state === 'go' && ['kerb', 'finish', 'reverse'].includes(T.type)) { this.state = 'park'; this.pk = { type: T.type, phase: 0, t: this.t }; c.ind = 'left'; this.look('C', 'L', 'SL'); return this.park(ctl, T, tr, dt); }
      if (T && T.state === 'go' && T.type === 'three') { this.state = 'park'; this.pk = { type: 'three', phase: 0, t: this.t, D }; this.look('C', 'R', 'SR'); return this.park(ctl, T, tr, dt); }
    }
    const P = this.path, k = this.conn, inConn = !tr;
    const cur = inConn && k ? k : P, q = cur.nearest(c.x, c.z), Ld = inConn || tr.toStop < 8 ? 2.6 + c.v * 0.3 : clamp(3.2 + c.v * 0.45, 3.5, 11);
    let sA = q.s + Ld, pth = cur; if (sA > cur.len) { const nx = cur.kind === 'lane' ? k : cur.to; if (nx) { sA -= cur.len; pth = nx; if (sA > nx.len && nx.kind === 'conn') { sA -= nx.len; pth = nx.to; } } }
    target = pth.at(sA); const st = this.aim(target.x, target.z);
    this.steer = ctl.steer = clamp(st, this.steer - 1.2 * dt, (this.steer || 0) + 1.2 * dt); if (!Number.isFinite(ctl.steer)) this.steer = ctl.steer = st;
    // Speed choice.
    want = s.assess.limit / 3.6 * 0.93;
    if (inConn && k) want = Math.min(want, k.vmax * 0.95);
    if (inConn && k && k.node.ctl === 'roundabout' && k.len - q.s < 15) c.ind = 'left';
    if (tr && !this.appr && !this.lc && !this.offAt && !this.careless) c.ind = null;
    const bend = (s0, g) => { const a = P.at(clamp(s0 + g, 0, P.len)), b = P.at(clamp(s0 + g + 10, 0, P.len)); return Math.abs(wrap(headingOf(a.dx, a.dz) - headingOf(b.dx, b.dz))) / 10; };
    if (!inConn) for (const g of [0, 8, 18, 30]) { const kk = bend(q.s, g); if (kk > 0.003) want = Math.min(want, Math.sqrt(1.9 / kk) + g * 0.12); }
    let gap = 1e9, vl = 0; const ob = (g, v = 0) => { if (g < gap) { gap = g; vl = v; } };
    if (tr && k) {
      const d = tr.toStop - c.hl; want = Math.min(want, Math.sqrt((k.vmax * 0.95) ** 2 + 2 * 1.4 * Math.max(0, d)));
      if (tr.D.leg.sign && d < 22 && !this.scanned) { this.scanned = true; this.look('L', 'R'); } if (d > 30) this.scanned = false;
      if (tr.D.leg.group !== undefined && k.node.ctl === 'lights' && c.v < 0.1 && d < 8 && this.t - (this.rescan || 0) > 2.5) { this.rescan = this.t; this.look('R', 'L'); }
      if (k.node.ctl === 'merge' && d < 30 && !this.mg) { this.mg = true; this.look('C', 'SL', 'SR'); } else if (d > 40) this.mg = false;
      if (tr.D.leg.sign && c.v < 1.5 && d < 6 && this.t - (this.rescan || 0) > 4) { this.rescan = this.t; this.look('R', 'L'); }
      if (d > -0.4 && d < c.v * c.v / 4 + 12) {
        if (d < 3 && c.v < 0.1) this.stopped += dt;
        const me = { path: P, hl: c.hl, v: c.v, wait: this.stopped > 4 ? 99 : 0, stopped: this.stopped > 0.8, id: 0 };
        const ok = this.careless ? true : s.traffic.canEnter(me, k, Math.max(d, 0), null);
        if (!ok && !(d < c.v * c.v / 11)) ob(d + 0.6);
      }
      for (const z of tr.D.lanes[0].zebras) { const cr = s.traffic.crossById[z.id], dz = z.s + tr.D.start - tr.s - c.hl - 3; if (dz > -2.9 && dz < c.v * c.v / 4 + 12 && s.traffic.crossBlocked(cr, tr.D.fwd ? tr.lat : -tr.lat) && !this.careless) ob(dz); }
    }
    // Obstacles along the intended path.
    let pp = cur, ss = q.s + c.hl;
    for (let d = 0; d < clamp(c.v * c.v / 4 + c.v * 2 + 6, 8, 60); d += 1.5) {
      while (ss > pp.len) { ss -= pp.len; const nx = pp.kind === 'lane' ? (pp === P ? k : null) : pp.to; if (!nx) { pp = null; break; } pp = nx; } if (!pp) break;
      const p = pp.at(ss);
      for (const o of s.traffic.cars) { const dx = o.x - p.x, dz = o.z - p.z; if (dx * dx + dz * dz < 9) { const f = Math.abs(-Math.sin(o.yaw) * dx - Math.cos(o.yaw) * dz), l = Math.abs(-Math.cos(o.yaw) * dx + Math.sin(o.yaw) * dz); if (f < o.hl + 0.3 && l < o.hw + 1.1) ob(d - 1, o.v * Math.max(0, Math.cos(o.yaw - headingOf(p.dx, p.dz)))); } }
      for (const w of s.traffic.peds) if (w.kind === 'cross' && w.state === 'cross' && [0, 0.8, 1.6, 2.4].some(h => Math.hypot(w.x - Math.sin(w.yaw) * h * w.sp - p.x, w.z - Math.cos(w.yaw) * h * w.sp - p.z) < 1.9) && !this.careless) ob(d - 1.5);
      if (gap < d) break; ss += 1.5;
    }
    this.gap = gap; this.speed(ctl, want, gap, vl); return ctl;
  }
  speed(ctl, want, gap = 1e9, vl = 0) {
    const c = this.s.car, v = Math.abs(c.v); let a = clamp((want - v) * 0.9, -2.6, 1.6);
    if (gap < 1e8) { const sg = 1.4 + Math.max(0, v * 3.1 + v * (v - vl) / (2 * 1.9)); a = Math.min(a, 1.7 * (1 - (sg / Math.max(gap, 0.3)) ** 2)); if (gap < 0.8) a = -4; }
    a = clamp(a, -7, 1.7);
    const slope = 9.81 * Math.sin(c.slope || 0) * (c.gear === 'R' ? -1 : 1), hold = a + slope + 0.15;
    if (hold > 0.1 && want > 0) ctl.throttle = clamp(hold * 1380 / Math.min(5400, 92000 / Math.max(v, 3)), 0, 1); else ctl.brake = clamp(-hold / 9.8, 0, 1);
    if (v < 0.3 && (want === 0 || gap < 1.6) || want === 0 && v < 3) { ctl.brake = 0.35; ctl.throttle = 0; }
  }
  park(ctl, T, tr, dt) {
    const c = this.s.car, k = this.pk, s = this.s; ctl.steer = this.steer || 0;
    const steerTo = a => { this.steer = ctl.steer = clamp(a, this.steer - 1.4 * dt, this.steer + 1.4 * dt); };
    const follow = off => { const D = k.D || (k.D = tr.D), q = D.line.nearest(c.x, c.z), p = D.line.at(q.s + 5 + c.v * 0.4); steerTo(this.aim(p.x + p.dz * off, p.z - p.dx * off)); return q; };
    const finish = () => { c.gear = 'P'; c.handbrake = true; c.ind = null; ctl.brake = 1; ctl.throttle = 0; if (!T) { this.state = 'off'; this.go = null; this.t = 0; this.scan = this.rescan = this.stopped = 0; this.scanned = this.appr = false; this.q = []; this.steer = 0; } };
    if (!T) { if (k.type === 'three') { this.state = 'drive'; this.path = null; c.ind = null; return ctl; } finish(); return ctl; }
    if (this.t - k.t > 1 && !k.looked) { k.looked = true; }
    if (k.type === 'kerb' || k.type === 'finish') {
      const D = k.D || (k.D = tr.D), a = T.a + 4, park = D.edge.hw - 0.3 - c.hw, q0 = D.line.nearest(c.x, c.z).s;
      const q = follow(q0 > a ? park : D.lanes[0].off), left = a + 26 - q.s;
      if (left < 0.6 || k.stop) { k.stop = true; ctl.brake = 0.5; if (Math.abs(c.v) < 0.05) finish(); return ctl; }
      this.speed(ctl, Math.min(q0 > a - 12 ? 5 : 11, Math.sqrt(2 * 1.3 * left)), this.lead(D)); return ctl;
    }
    if (k.type === 'reverse') {
      const G = s.layout.gap, D = G.D, off = D.edge.hw - 0.3 - c.hw, mid = (G.s0 + G.s1) / 2, q = D.line.nearest(c.x, c.z), hdg = headingOf(D.line.at(q.s).dx, D.line.at(q.s).dz), rel = wrap(c.yaw - hdg);
      if (k.phase === 0) { const goal = G.s1 + 2.4; follow(D.lanes[0].off - 0.15); if (goal - q.s < 0.5 || k.st) { k.st = true; ctl.brake = 0.5; if (Math.abs(c.v) < 0.04) { k.phase = 1; c.gear = 'R'; this.look('B', 'L', 'SL', 'B', 'L', 'B', 'SL', 'B', 'L', 'B', 'L', 'B'); } } else this.speed(ctl, Math.min(7, Math.sqrt(2 * 1.2 * (goal - q.s))), this.lead(D)); return ctl; }
      if (k.phase === 1) { // reverse S-path into the bay
        const lat = q.lat, need = off - lat, sB = q.s - 0, goal = mid + 0.55;
        const wantRel = clamp(-(need - 0.12) * 0.42, -0.7, 0.1); // nose out to the right while tail goes left
        steerTo(clamp((rel - wantRel) * 4, -0.62, 0.62)); this.speed(ctl, 0.8); ctl.throttle = Math.min(ctl.throttle, 0.25);
        if (sB < G.s0 + 3.75) { ctl.brake = 0.6; ctl.throttle = 0; if (Math.abs(c.v) < 0.04) { k.phase = 2; c.gear = 'D'; } }
        else if (Math.abs(need) < 0.12 && Math.abs(rel) < 0.025 && sB < goal + 0.4) { ctl.brake = 0.6; ctl.throttle = 0; if (Math.abs(c.v) < 0.04) k.phase = 3; }
        return ctl;
      }
      if (k.phase === 2) { const need = off - q.lat; steerTo(clamp(((q.s < mid ? clamp(need * 0.5, -0.1, 0.1) : 0) - rel) * 8, -0.62, 0.62)); this.speed(ctl, 0.8); if (q.s > mid + 0.7 || q.s > mid + 0.2 && Math.abs(rel) < 0.02) { ctl.brake = 0.6; ctl.throttle = 0; if (Math.abs(c.v) < 0.04) k.phase = 3; } return ctl; }
      finish(); return ctl;
    }
    // three-point turn
    const D = k.D, q = D.line.nearest(c.x, c.z), hdg = headingOf(D.line.at(q.s).dx, D.line.at(q.s).dz), rel = wrap(c.yaw - hdg), e = D.edge, sn = Math.sin(c.yaw), cs = Math.cos(c.yaw);
    const cornerRoom = dir => { let m = 9; for (const l of [-0.89, 0.89]) for (const f of [dir * 2.15]) { const p = c.local(f, l), w = D.line.nearest(p.x, p.z); m = Math.min(m, e.hw - Math.abs(w.lat)); } return m; };
    c.ind = 'right';
    if (k.phase === 0) { this.speed(ctl, 0); if (Math.abs(c.v) < 0.05 && this.t - k.t > 3) { k.phase = 1; k.n = 0; this.look('R', 'SR', 'L'); } return ctl; }
    if (k.phase === 1) { const done = Math.abs(rel) > 2.6; steerTo(done ? 0 : -0.62); if (Math.abs(this.steer + 0.62) > 0.3 && k.n === 0 && c.v < 0.1) { ctl.brake = 1; return ctl; } this.speed(ctl, 1.6); if (Math.abs(rel) > 2.3 && q.lat < 0) { k.phase = 3; return ctl; } if (cornerRoom(1) < 0.75) { ctl.brake = 0.8; ctl.throttle = 0; if (Math.abs(c.v) < 0.05) { c.gear = 'R'; k.phase = 2; this.look('B', 'SL', 'B', 'SR', 'B'); } } return ctl; }
    if (k.phase === 2) { steerTo(0.62); if (this.steer < 0.3) { ctl.brake = 1; return ctl; } this.speed(ctl, 1.4); if (cornerRoom(-1) < 0.75) { ctl.brake = 0.8; ctl.throttle = 0; if (Math.abs(c.v) < 0.05) { c.gear = 'D'; k.phase = 1; k.n++; } } return ctl; }
    const O = s.net.dirs[`${D.to}>${D.from}`], L = O.lanes[0], w = L.nearest(c.x, c.z), p = L.at(w.s + 6); steerTo(this.aim(p.x, p.z)); this.speed(ctl, 3); c.ind = null; return ctl;
  }
  lead(D) { const c = this.s.car, q = D.line.nearest(c.x, c.z); let g = 1e9; for (const o of this.s.traffic.cars) { const w = D.line.nearest(o.x, o.z); if (w.s > q.s && w.s < q.s + 40 && Math.abs(w.lat - q.lat) < 1.8) g = Math.min(g, w.s - q.s - c.hl - o.hl); } return g; }
}
