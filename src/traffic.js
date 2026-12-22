// Traffic signals, AI vehicles and pedestrians.
import { rng, clamp, headingOf, distBox, smooth, wrap } from './util.js';
import { CAR_TYPES, PAINTS } from './layout.js';

const GREEN = [14, 11], AMBER = 3.6, ALLRED = 2.2, CYCLE = GREEN[0] + GREEN[1] + 2 * (AMBER + ALLRED);

export class Traffic {
  constructor(net, layout, seed = 1, density = 1) {
    this.net = net; this.layout = layout; this.R = rng(seed); this.density = density;
    this.time = 0; this.cars = []; this.peds = []; this.crossings = []; this.crossById = {}; this.nextId = 1;
    this.lanes = Object.values(net.dirs).flatMap(D => D.lanes);
    for (const n of Object.values(net.nodes)) n.off = this.R() * CYCLE;
    this._crossings(); this._people();
    this.pulls = layout.pull.map(p => ({ ...p, car: null }));
  }

  // ---- Signals -------------------------------------------------------------
  phase(n) {
    let t = (this.time + n.off) % CYCLE;
    for (let g = 0; g < 2; g++) {
      if (t < GREEN[g]) return { g, c: 'green', t }; t -= GREEN[g];
      if (t < AMBER) return { g, c: 'amber', t }; t -= AMBER;
      if (t < ALLRED) return { g, c: 'red', t }; t -= ALLRED;
    }
    return { g: 0, c: 'red', t: 0 };
  }
  light(n, group) { const p = this.phase(n); return p.g === group ? p.c : 'red'; }

  // ---- Pedestrians ---------------------------------------------------------
  _crossings() {
    const add = c => { c.peds = []; this.crossings.push(c); this.crossById[c.id] = c; };
    for (const e of this.net.edges) for (const z of e.zebra) {
      const p = e.centre.at(z * e.len); add({ id: `${e.id}:${z}`, kind: 'zebra', edge: e, s: z * e.len, x: p.x, z: p.z, nx: p.dz, nz: -p.dx, hw: e.hw });
    }
    for (const n of Object.values(this.net.nodes)) if (n.ctl === 'lights') for (const g of n.legs) {
      const s = g.end === 'a' ? g.trim + 2.3 : g.edge.len - g.trim - 2.3, p = g.edge.centre.at(s);
      add({ id: `${n.id}/${g.to}`, kind: 'signal', node: n, leg: g, edge: g.edge, s, x: p.x, z: p.z, nx: p.dz, nz: -p.dx, hw: g.edge.hw });
    }
  }
  _people() {
    const R = this.R, looks = () => ({ skin: Math.floor(R() * 5), top: Math.floor(R() * 8), legs: Math.floor(R() * 5), h: 0.92 + R() * 0.16, sp: 1.15 + R() * 0.45, ph: R() * 6 });
    for (const c of this.crossings) for (let i = 0, k = c.kind === 'zebra' ? 2 : R() < 0.75 ? 1 : 0; i < k; i++) {
      const p = { ...looks(), kind: 'cross', c, side: R() < 0.5 ? 1 : -1, state: 'wait', t: 2 + R() * 14, off: (R() - 0.5) * 1.8, walk: 0 };
      p.lat = p.side * (c.hw + 1.6); c.peds.push(p); this.peds.push(p); this._poseCross(p, 0);
    }
    const sides = Object.values(this.net.dirs).filter(D => (D.fwd ? D.edge.L : D.edge.R) !== 'trees');
    for (let i = 0; i < 22; i++) {
      const D = sides[Math.floor(R() * sides.length)], a = D.start + 6, b = D.edge.len - (D.fwd ? D.edge.trimb : D.edge.trima) - 6;
      this.peds.push({ ...looks(), kind: 'stroll', D, a, b, s: a + R() * (b - a), dir: R() < 0.5 ? 1 : -1, o: D.edge.hw + 2.6 + R() * 0.8, walk: 1 });
    }
  }
  _poseCross(p, face) {
    const c = p.c; p.x = c.x + c.nx * p.lat - c.nz * p.off; p.z = c.z + c.nz * p.lat + c.nx * p.off; p.yaw = headingOf(-c.nx * p.side, -c.nz * p.side);
  }
  // Would a pedestrian on this crossing still conflict with traffic at lateral offset `lat` (edge a->b frame)?
  crossBlocked(c, lat, wants = true) {
    return c.peds.some(p => (p.state === 'cross' && (p.lat - lat) * p.side > -1.9) || (wants && p.state === 'want'));
  }
  _safeToCross(c, agents) {
    for (const o of agents) {
      const dx = o.x - c.x, dz = o.z - c.z, d = Math.hypot(dx, dz);
      if (d > 60) continue;
      const v = o.v, to = -(dx * -Math.sin(o.yaw) + dz * -Math.cos(o.yaw)); // + when still approaching
      if (Math.abs(dx * c.nx + dz * c.nz) > c.hw) continue;
      if (to < -3) continue;
      if (v > 1.2 && to - 4 < v * 1.3 + v * v / 6.4) return false;
      if (v <= 1.2 && to < 2.6) return false;
    }
    return true;
  }
  _stepPeds(dt, agents) {
    for (const p of this.peds) {
      if (p.fall) { p.walk = 0; continue; }
      if (p.kind === 'stroll') {
        p.s += p.dir * p.sp * dt; if (p.s > p.b) p.dir = -1; if (p.s < p.a) p.dir = 1;
        const q = p.D.line.at(p.s); p.x = q.x + q.dz * p.o; p.z = q.z - q.dx * p.o; p.yaw = headingOf(q.dx * p.dir, q.dz * p.dir); p.ph += dt * p.sp * 4.6; continue;
      }
      const c = p.c;
      if (p.state === 'wait') { p.walk = 0; if ((p.t -= dt) < 0) p.state = 'want'; }
      else if (p.state === 'want') {
        p.walk = 0;
        let go;
        if (c.kind === 'signal') { const ph = this.phase(c.node); go = ph.c === 'green' && ph.g !== c.leg.group && ph.t < 3.5; p.waitT = 0; }
        else { go = this._safeToCross(c, agents); }
        if (go) p.state = 'cross';
      } else {
        p.walk = 1; p.ph += dt * p.sp * 4.6; p.lat -= p.side * p.sp * (c.kind === 'signal' ? 1.25 : 1) * dt;
        if (p.lat * p.side < -(c.hw + 1.6)) { p.side = -p.side; p.state = 'wait'; p.t = (c.kind === 'zebra' ? 9 : 6) + this.R() * 22; }
      }
      this._poseCross(p);
    }
  }

  // ---- Vehicles ------------------------------------------------------------
  _spawnAt(lane, s, v) {
    const R = this.R, type = ['hatch', 'sedan', 'sedan', 'suv', 'suv', 'ute', 'van'][Math.floor(R() * 7)], t = CAR_TYPES[type];
    const c = { id: this.nextId++, type, color: PAINTS[Math.floor(R() * PAINTS.length)], hl: t.l / 2, hw: t.w / 2, path: lane, prev: null, s, v, acc: 0, latOff: 0, latFrom: 0, latT: 1, ind: null, factor: 0.9 + R() * 0.09, wait: 0, stopped: false, lcT: 6 + R() * 25, shock: 0, stuck: 0, kind: 'car', enter: 0 };
    this._choose(c); this._pose(c); this.cars.push(c); return c;
  }
  _choose(c) { c.next = c.path.kind === 'lane' ? c.path.outs[Math.floor(this.R() * c.path.outs.length)] : c.path.to; c.stopped = false; }
  _pose(c) {
    const at = s => s < 0 && c.prev ? c.prev.at(c.prev.len + s) : s > c.path.len ? c.next.at(s - c.path.len) : c.path.at(s);
    const f = at(c.s + 1.3), r = at(c.s - 1.3), m = c.latOff;
    c.x = (f.x + r.x) / 2 + (f.dz + r.dz) / 2 * m; c.z = (f.z + r.z) / 2 - (f.dx + r.dx) / 2 * m;
    const drift = c.latT < 1 ? -c.latFrom * 6 * c.latT * (1 - c.latT) / (c.latDur || 3) : 0; // lateral speed
    c.yaw = headingOf(f.x - r.x, f.z - r.z) + (c.v > 0.5 ? Math.atan2(drift, Math.max(c.v, 3)) : 0);
  }
  populate(player, n) { for (let i = 0; i < 600 && this.cars.length < n; i++) this._trySpawn(player, 45); }
  _trySpawn(player, min) {
    const lane = this.lanes[Math.floor(this.R() * this.lanes.length)], s = 8 + this.R() * (lane.len - 30), p = lane.at(s);
    if (lane.len < 40 || Math.hypot(p.x - player.x, p.z - player.z) < min) return;
    if (this.cars.some(o => Math.hypot(o.x - p.x, o.z - p.z) < 14)) return;
    this._spawnAt(lane, s, lane.vmax * 0.6);
  }
  // Time until a vehicle reaches distance d at its present speed.
  _eta(d, v) { return d <= 0 ? 0 : v < 0.4 ? 99 : d / v; }
  // May `c` pass the line onto connector k? dist = metres from front bumper to the line.
  canEnter(c, k, dist, player) {
    const n = k.node, D = k.D;
    if (n.ctl === 'lights') {
      const col = this.light(n, D.leg.group);
      if (col === 'red') return false;
      if (col === 'amber' && dist > c.v * c.v / 6.5 + 0.5) return false;
    }
    if (D.leg.sign === 'stop' && !c.stopped) return false;
    const accT = d => c.v > 3 ? d / c.v : (Math.sqrt(c.v * c.v + 2 * 1.7 * d) - c.v) / 1.7;
    for (const q of k.conf) {
      const reach = accT(Math.max(0, dist + q.a0)), clear = accT(Math.max(0, dist + q.a1 + c.hl * 2 + 1));
      const zip = n.ctl === 'merge' || q.o.D === D; // two lanes becoming one
      for (const o of this.cars) {
        if (o === c) continue;
        if (o.path === q.o) {
          if (o.s - o.hl > q.b1) continue;                         // already past
          if (zip) return false;
          if (n.ctl === 'roundabout') { const e0 = this._eta(q.b0 - o.s - o.hl, o.v); if (e0 < clear + 0.8 || o.s + o.hl > q.b0) return false; continue; }
          return false;
        }
        if (o.path === q.o.from && o.next === q.o) {
          const dO = o.path.len - o.s - o.hl;
          if (n.ctl === 'roundabout') { if (dO < 4 && o.v > 2 && c.v < 1.5) return false; continue; }
          if (zip) { if (dO < dist - 0.5 && dO > dist - 9) return false; continue; }
          if (q.o.rank < k.rank || (q.o.rank === k.rank && (o.wait < c.wait || (o.wait === c.wait && o.id > c.id)))) continue;
          if (n.ctl === 'lights') { const lc = this.light(n, q.o.D.leg.group); if (lc === 'red') continue; if (o.v < 0.4 && dO < 3 && lc === 'green' && Math.sqrt(2 * (dO + q.b0) / 1.7) < clear + 1) return false; }
          else if (o.v < 0.4 && dO < 3) { if (c.wait > 3) continue; }
          const ta = this._eta(dO + q.b0, o.v), tb = this._eta(dO + q.b1 + o.hl * 2, o.v);
          if (ta < clear + 2.5 && tb > reach - 0.6) return false;
        }
      }
      // The player: consistent with where they are and what they are signalling.
      if (player && player.D && this._playerOn(player, q.o)) {
        const p = q.o.nearest(player.x, player.z), inBox = !player.track;
        const dP = inBox ? q.b0 - p.s - player.hl : player.track.toStop - player.hl + q.b0;
        if (inBox && p.s - player.hl > q.b1) continue;
        if (n.ctl === 'roundabout') { if (inBox ? (this._eta(dP, player.v) < clear + 1 || dP < 0) : false) return false; continue; }
        if (zip) { if (dP < dist) return false; continue; }
        if (inBox && (p.dist < 2.5) && (dP < 3 || player.v > 1)) return false;
        if (!inBox && q.o.rank >= k.rank && !(n.ctl === 'lights' && this.light(n, q.o.D.leg.group) === 'red') && this._eta(dP, player.v) < clear + 1.8) return false;
      }
    }
    // Keep the junction clear if the exit is full.
    const out = k.to;
    for (const o of this.cars) if (o !== c && o.path === out && o.s < 9 + c.hl && o.v < 1.5) return false;
    return true;
  }
  _playerOn(player, k) {
    if (player.track) {
      if (player.track.D !== k.D || player.track.toStop > 90) return false;
      if (player.ind === 'left') return k.turn === 'left'; if (player.ind === 'right') return k.turn === 'right';
      return true;
    }
    return player.node === k.node && k.nearest(player.x, player.z).dist < 2.6;
  }
  step(dt, player) {
    this.time += dt;
    const all = [...this.cars, player];
    this._stepPeds(dt, all);
    // Density drifts through the session so quiet spells turn busy and back again.
    const target = Math.round((15 + 7 * Math.sin(this.time / 75) + 3 * Math.sin(this.time / 23)) * this.density);
    this.target = target;
    if (this.cars.length < target) this._trySpawn(player, 130);
    this._pulls(player);
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const c = this.cars[i], d = Math.hypot(c.x - player.x, c.z - player.z);
      if ((this.cars.length > target + 3 && d > 170 && !c.parked) || (c.stuck > 45 && d > 60)) { this.cars.splice(i, 1); continue; }
      this._drive(c, dt, player);
    }
  }
  _pulls(player) {
    for (const p of this.pulls) {
      const q = p.D.line.at(p.s), d = Math.hypot(q.x - player.x, q.z - player.z);
      if (!p.car && d < 190 && d > 110 && !p.used) {
        const lane = p.D.lanes[0], c = this._spawnAt(lane, p.s - p.D.start, 0);
        c.latOff = p.D.edge.hw - 0.3 - c.hw - lane.off; c.parked = true; c.latFrom = c.latOff; this._pose(c); p.car = c; p.used = true; p.nerve = this.R();
      }
      const c = p.car; if (!c || !c.parked) continue;
      const t = player.track, gap = t && t.D === p.D ? p.s - t.s : 1e9;
      if (gap < 75 && gap > 0) c.ind = 'right';
      c.sig = c.ind ? (c.sig || 0) + 1 : 0;
      const others = this.cars.some(o => o !== c && o.path === c.path && o.s < c.s + 6 && o.s > c.s - 40);
      const go = !others && (p.nerve > 0.45 ? gap > 24 + player.v * 0.9 && gap < 24 + player.v * 1.9 && c.sig > 60 : gap < -12);
      if (go) { c.parked = false; c.latT = 0; c.latDur = 3.2; c.ind = 'right'; c.hazard = true; }
    }
  }
  _drive(c, dt, player) {
    if (c.parked) { c.v = 0; return; }
    if (c.shock > 0) { c.shock -= dt; c.v = Math.max(0, c.v - 8 * dt); c.acc = -8; c.s += c.v * dt; this._pose(c); return; }
    const P = c.path, front = P.len - c.s - c.hl;
    let vmax = P.vmax * c.factor; c.why = null;
    // Slow for bends ahead.
    if (P.kind === 'lane') {
      if (P.D.edge.school && this.schoolActive) vmax = Math.min(vmax, 40 / 3.6 * c.factor);
      const a = P.at(clamp(c.s + 4, 0, P.len)), b = P.at(clamp(c.s + 16, 0, P.len)), k = Math.abs(wrap(headingOf(a.dx, a.dz) - headingOf(b.dx, b.dz))) / 12;
      if (k > 0.004) vmax = Math.min(vmax, Math.sqrt(2.2 / k));
      const nv = c.next.vmax * (c.next.turn === 'straight' ? 1 : c.factor); if (nv < vmax) vmax = Math.min(vmax, Math.sqrt(nv * nv + 2 * 1.6 * Math.max(0, front)));
    }
    let gap = 1e9, vl = 0;
    const obstacle = (g, v, why) => { if (g < gap) { gap = g; vl = v; c.why = why; } };
    // Stop line.
    if (P.kind === 'lane' && front < c.v * c.v / 4 + 14) {
      if (front < 2.5 && c.v < 0.3) { c.stopT = (c.stopT || 0) + dt; if (c.stopT > 0.9) c.stopped = true; } else c.stopT = 0;
      if (front > -0.5 && !this.canEnter(c, c.next, front, player)) {
        if (!(front < c.v * c.v / 13)) obstacle(front - 0.3, 0, 'line');
      }
    }
    // Zebra crossings.
    if (P.kind === 'lane') for (const z of P.zebras) {
      const d = z.s - c.s - c.hl - 3; if (d < -1.5 || d > c.v * c.v / 4 + 12) continue;
      const cr = this.crossById[z.id], lat = P.D.fwd ? P.off : -P.off;
      if (this.crossBlocked(cr, lat) && d > c.v * c.v / 14) obstacle(d, 0, 'ped');
    }
    // Anything physically on the path ahead.
    const reach = clamp(c.v * c.v / 5 + c.v * 1.4 + 7, 8, 55), near = [];
    const consider = (o, w) => { const dx = o.x - c.x, dz = o.z - c.z; if (dx * dx + dz * dz < (reach + 8) ** 2) near.push({ o, w }); };
    for (const o of this.cars) if (o !== c) consider(o, c.hw + 0.3);
    consider(player, c.hw + 0.35);
    const pn = []; for (const p of this.peds) if (p.kind === 'cross' && p.state === 'cross') { const dx = p.x - c.x, dz = p.z - c.z; if (dx * dx + dz * dz < (reach + 4) ** 2) pn.push(p); }
    if (near.length || pn.length) {
      let path = P, s = c.s + c.hl, next = c.next;
      for (let d = 0; d < reach; d += 1.2) {
        while (s > path.len && next) { s -= path.len; const was = path; path = next; next = path.kind === 'conn' ? path.to : was.kind === 'conn' ? null : null; if (path.kind === 'conn') next = path.to; }
        if (s > path.len) break;
        const q = path.at(s), lo = path === P ? c.latOff * (c.latT < 1 ? Math.max(0, 1 - d / 14) : 1) : 0, x = q.x + q.dz * lo, z = q.z - q.dx * lo;
        for (const { o, w } of near) if (distBox(o, x, z) < w) {
          const along = -Math.sin(o.yaw) * q.dx - Math.cos(o.yaw) * q.dz, back = (o.x - c.x) * -Math.sin(c.yaw) + (o.z - c.z) * -Math.cos(c.yaw);
          if (back < 0) continue;
          obstacle(d - 0.4, Math.max(0, o.v * along), o === player ? 'player' : 'car'); if (c.why) c.block = o;
        }
        for (const p of pn) if (Math.hypot(p.x - x, p.z - z) < c.hw + 0.7) obstacle(d - 1, 0, 'ped');
        if (gap < d) break;
        s += 1.2;
      }
    }
    // Intelligent-driver model.
    const A = 1.9, B = 2.4, dv = c.v - vl, want = 1.8 + Math.max(0, c.v * 1.3 + c.v * dv / (2 * Math.sqrt(A * B)));
    let a = A * (1 - (c.v / Math.max(vmax, 0.5)) ** 4);
    if (c.v > vmax) a = Math.max(a, -2.5);
    if (gap < 1e8) a = Math.min(a, A * (1 - (want / Math.max(gap, 0.3)) ** 2));
    if (gap < 0.7) a = -8;
    a = clamp(a, -8, A); c.acc = a;
    c.v = Math.max(0, c.v + a * dt);
    c.wait = c.v < 0.3 ? c.wait + dt : front > 15 ? 0 : c.wait;
    c.stuck = c.v < 0.2 ? c.stuck + dt : 0;
    // Two vehicles nose-to-nose inside a junction: the longer-waiting one edges out.
    if (c.stuck > 9 && P.kind === 'conn' && c.why === 'car' && c.block && c.block.stuck > 0 && c.block.block === c && c.block.stuck <= c.stuck) c.v = 1.4;
    c.s += c.v * dt;
    if (c.latT < 1) { c.latT = Math.min(1, c.latT + dt * (c.v > 1 ? 1 : 0.3) / (c.latDur || 3)); c.latOff = c.latFrom * (1 - smooth(c.latT)); if (c.latT >= 1) { c.ind = null; c.latOff = 0; } }
    else this._signals(c, front, dt, player);
    if (c.s >= P.len) {
      c.s -= P.len; c.prev = P; c.path = c.next; c.latOff = 0; c.latT = 1; c.wait = 0; c.enter = this.time; this._choose(c);
    }
    this._pose(c);
  }
  _signals(c, front, dt, player) {
    const P = c.path;
    if (P.kind === 'conn') { const rb = P.node.ctl === 'roundabout'; c.ind = rb ? (P.len - c.s < 13 ? 'left' : P.turn === 'right' ? 'right' : null) : P.turn === 'straight' ? null : P.turn; return; }
    if (front < 45 && c.next.turn !== 'straight') { c.ind = c.next.turn; c.lc = null; return; }
    if (c.lc) {
      c.ind = c.lc.dir; c.lc.t -= dt;
      if (c.lc.t < 0) {
        const to = c.lc.to, busy = o => { const q = to.nearest(o.x, o.z); return q.dist < 2.4 && q.s > c.s - 11 - o.v * 0.8 && q.s < c.s + 11; };
        if (!this.cars.some(o => o !== c && busy(o)) && !busy(player)) { c.latOff = c.latFrom = P.off - to.off; c.latT = 0; c.latDur = 3.4; c.path = to; c.prev = null; this._choose(c); }
        c.lc = null;
      }
      return;
    }
    c.ind = null;
    if (P.D.lanes.length > 1 && front > 110 && c.v > 7 && (c.lcT -= dt) < 0) {
      c.lcT = 14 + this.R() * 30; const to = P.D.lanes[P.i ? 0 : 1]; c.lc = { to, dir: P.i ? 'left' : 'right', t: 2.6 };
    }
  }
}
