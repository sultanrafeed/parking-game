// Watches the drive and records assessable events.
// Criteria follow the NSW 'Driving Test: Testing Officer's Manual' (Version 3) and the 'Guide to
// the Driving Test': five performance areas, 90% to pass, 19 numbered fail items. Fail items do
// not end the drive. How moments are counted into a percentage is this simulator's own.
import { distBox, wrap, clamp } from './util.js';

export const AREAS = ['Speed management', 'Road positioning', 'Decision making', 'Responding to hazards', 'Vehicle control'];
const [SPEED, POS, DEC, HAZ, CTRL] = AREAS;
const deg = Math.PI / 180;
// Three or more errors from either group is a fail item in its own right (12 and 19).
const SIGNAL_ERRORS = new Set(['signal', 'exit-signal', 'lc-signal', 'off-signal', 'park-signal', 'leftOn']);
const CHECK_ERRORS = new Set(['off-blind', 'lc-blind', 'merge', 'lights-look', 'manoeuvre-obs']);
export const FAIL_ITEMS = { 1: 'Disobeying signs, signals or road markings', 2: 'Failing to give way', 3: 'Colliding with a vehicle, pedestrian or object, or mounting the kerb', 4: 'Illegal act or manoeuvre', 5: 'Exceeding the speed limit', 6: 'Testing officer had to intervene', 8: 'Failing to maintain control', 12: 'Frequently not signalling', 14: 'Not following directions', 17: 'Not parking to the required standard', 18: 'Unsafe following distance', 19: 'Frequently not performing observation checks' };

export class Assessor {
  constructor(ses) {
    Object.assign(this, { ses, net: ses.net, traffic: ses.traffic, car: ses.car, t: 0, items: [], trail: [], maxKmh: 0 });
    this.seen = {}; this.dwell = {}; this.looks = {}; this.cool = {};
    this.sig = { dir: null, t0: 0, s0: 0 }; this.lastSig = { dir: null, t0: 0, t1: -99 };
    this.app = null; this.limit = 50; this.tim = {}; this.lane = null; this.exercise = null; this.parked = true; this.notes = {}; this.nSig = this.nObs = 0; this.settled = { dir: null, t: 0 };
  }
  // ---- Recording -----------------------------------------------------------
  mark(area, key, ok, text, o = {}) {
    if (!ok && o.cool) { if ((this.cool[key] ?? -99) > this.t - o.cool) return; this.cool[key] = this.t; }
    const it = { t: this.t, x: this.car.x, z: this.car.z, area, key, ok, text, kmh: Math.round(this.car.kmh), street: this.street || '', fail: !!o.fail && !ok, failNo: ok ? 0 : o.no || 0, tally: !!o.tally, kind: o.kind || 'driving' };
    this.items.push(it);
    if (ok) return;
    this.ses.onError?.(it);
    if (SIGNAL_ERRORS.has(key) && ++this.nSig === 3) this.failItem(12, DEC, 'signals3', 'Three signalling errors in one drive', { kind: 'rule', tally: true });
    if (CHECK_ERRORS.has(key) && ++this.nObs === 3) this.failItem(19, HAZ, 'checks3', 'Three missed observation checks in one drive', { kind: 'obs', tally: true });
  }
  note(key, text) { (this.notes[key] ||= { text, n: 0 }).n++; } // coaching only, never scored
  failItem(no, area, key, text, o = {}) { this.mark(area, key, false, text, { cool: 6, ...o, fail: true, no }); }
  ago(k) { return this.t - (this.seen[k] ?? -99); }
  saw(keys, secs) { return keys.some(k => this.ago(k) < secs); }
  hold(k, on, dt) { return (this.tim[k] = on ? (this.tim[k] || 0) + dt : 0); }

  _gaze(g, dt) {
    const y = g.yaw / deg, p = g.pitch / deg, z = {
      mirrorC: y > 18 && y < 46 && p > 3, mirrorL: y > 44 && y < 80 && p < 3, mirrorR: y < -24 && y > -60,
      shoulderL: y > 88, shoulderR: y < -88, lookL: y > 30 && !(y < 46 && p > 3), lookR: y < -24, back: Math.abs(y) > 140,
    };
    for (const k in z) {
      this.dwell[k] = z[k] ? (this.dwell[k] || 0) + dt : 0;
      if (this.dwell[k] > 0.18) { if (this.ago(k) > 0.4) this.looks[k] = (this.looks[k] || 0) + 1; this.seen[k] = this.t; }
    }
  }
  sigFor(dir) { return this.sig.dir === dir ? this.t - this.sig.t0 : this.lastSig.dir === dir && this.t - this.lastSig.t1 < 2.5 ? this.lastSig.t1 - this.lastSig.t0 : 0; }

  // ---- Per-frame -----------------------------------------------------------
  update(dt, gaze) {
    const { car, traffic, net } = this, v = car.v, av = Math.abs(v), kmh = car.kmh, tr = car.track, ex = this.exercise;
    this.t += dt; this.maxKmh = Math.max(this.maxKmh, kmh);
    this._gaze(gaze, dt);
    if (car.ind !== this.sig.dir) { if (this.sig.dir) this.lastSig = { dir: this.sig.dir, t0: this.sig.t0, t1: this.t }; this.sig = { dir: car.ind, t0: this.t, odo: car.odo }; }
    if (!this.trail.length || Math.hypot(car.x - this.trail[this.trail.length - 1].x, car.z - this.trail[this.trail.length - 1].z) > 5) this.trail.push({ x: +car.x.toFixed(1), z: +car.z.toFixed(1) });
    if (tr) { this.street = tr.edge.name; this._limit(tr); }

    // Speed.
    const over = kmh - this.limit;
    if (over < 0.5) this.speeding = false;
    if (this.hold('over', over > 2, dt) > 0.7 && !this.speeding) { this.speeding = true; this.failItem(5, SPEED, 'speeding', `Exceeded the ${this.limit} km/h limit${this.inSchool ? ' in an active school zone' : ''}, reaching at least ${Math.round(kmh)} km/h`, { cool: 0, kind: 'rule' }); }
    if (this.speeding) { const it = this.items.findLast(i => i.key === 'speeding'); if (it && kmh > it.kmh) { it.kmh = Math.round(kmh); it.text = it.text.replace(/\d+ km\/h$/, `${it.kmh} km/h`); } }

    const lead = this._leader(tr), clearRoad = tr && !ex && tr.side === 'lane' && tr.toStop > 75 && tr.s > tr.D.start + 45 && !lead && !this._pedNear(45);
    const bend = Math.abs(car.r) > 0.06; // slow driving is not assessed in streets of 50 km/h or less
    if (this.hold('slow', clearRoad && !bend && this.limit > 50 && kmh < this.limit - 20 && kmh > 3 && !this.ses.instructor?.busy, dt) > 6) { this.tim.slow = -12; this.mark(SPEED, 'slow', false, `Drove well below the ${this.limit} km/h limit on a clear road`); }
    if (this.hold('cruise', kmh > 20, dt) > 16) { this.tim.cruise = 0; if (!this.speeding && !this.items.some(i => !i.ok && i.area === SPEED && this.t - i.t < 16)) this.mark(SPEED, 'cruise', true, 'Held an appropriate speed'); }

    // Mirrors while cruising.
    if (this.hold('mir', kmh > 25 && !ex, dt) > 20) { this.tim.mir = 0; const ok = this.saw(['mirrorC', 'mirrorL', 'mirrorR'], 20); this.mark(HAZ, 'mirrors', ok, ok ? 'Checked mirrors regularly' : 'No mirror check for more than 20 seconds', { kind: 'obs' }); }

    // Following distance.
    if (lead && v > 5.6) {
      // Three seconds is the standard. Not counted while the gap is being rebuilt or both are slowing for a stop.
      const tg = lead.gap / v, steady = lead.o.v > v - 0.4 ? lead.o.v - v < 0.5 : car.ax > -0.4; this.minGap = Math.min(this.minGap ?? 9, tg);
      if (this.hold('close', tg < 1, dt) > 1.2 && lead.o.v < v + 0.3) { this.tim.close = -10; this.tim.tail = -10; this.failItem(18, HAZ, 'tooclose', `Followed less than one second behind the vehicle ahead (${tg.toFixed(1)} s)`); }
      if (this.hold('tail', tg < 2.7 && steady && car.ax > -0.5, dt) > 3.5) { this.tim.tail = -12; this.mark(HAZ, 'following', false, `Followed ${tg.toFixed(1)} seconds behind the vehicle ahead (keep at least 3)`); }
      if (this.hold('gapok', tg >= 2.7, dt) > 10) { this.tim.gapok = 0; this.mark(HAZ, 'following', true, 'Kept a safe following distance'); }
    }

    this._position(tr, dt, ex);
    this._junction(tr, dt, ex);
    this._peds(tr, dt);
    this._giveWay();
    this._control(dt, lead);
    this._events();
    this._movingOff(tr, dt, ex);
  }

  _limit(tr) {
    const D = tr.D, e = tr.edge; let L = tr.s > D.start + 12 || !this.prevD ? D.limit : this.limit;
    this.inSchool = !!(e.school && this.traffic.schoolActive && tr.s > D.start + 34 && tr.s < D.stop - 14);
    if (this.inSchool) L = Math.min(L, 40);
    // Slowing into a lower limit: the sign is the boundary.
    this.limit = L; this.prevD = D;
  }
  _leader(tr) {
    if (!tr || tr.side !== 'lane') return null;
    let best = null;
    for (const o of this.traffic.cars) {
      if (o.parked || o.path.kind !== 'lane' || o.path.D !== tr.D || o.path.i !== tr.lane) continue;
      const gap = o.s + o.path.D.start - tr.s - o.hl - this.car.hl;
      if (gap > -1 && gap < 60 && (!best || gap < best.gap)) best = { o, gap };
    }
    return best;
  }
  _pedNear(r) { return this.traffic.peds.some(p => p.kind === 'cross' && p.state !== 'wait' && Math.hypot(p.x - this.car.x, p.z - this.car.z) < r); }

  _position(tr, dt, ex) {
    const { car } = this, onRoad = tr || car.node;
    if (this.hold('off', !onRoad && car.kmh > 2, dt) > 0.6 && !this.wasOff) { this.wasOff = true; this.failItem(8, POS, 'offroad', 'Left the roadway'); }
    if (onRoad) this.wasOff = false;
    if (!tr) { this.lane = null; return; }
    const inside = tr.s > tr.D.start + 6;
    if (this.hold('wrong', tr.side === 'wrong' && ex?.type !== 'three' && car.v > 1.5 && inside, dt) > 0.9 && !this.wasWrong) { this.wasWrong = true; this.failItem(4, POS, 'wrongside', 'Crossed onto the wrong side of the road', { kind: 'rule' }); }
    if (tr.side !== 'wrong') this.wasWrong = false;
    if (this.hold('posok', tr.side === 'lane' && car.kmh > 20 && !ex, dt) > 18) { this.tim.posok = 0; this.mark(POS, 'position', true, 'Kept a good position in the lane'); }
    if (this.hold('drift', tr.side === 'parking' && !ex && car.kmh > 25, dt) > 3) { this.tim.drift = -8; this.mark(POS, 'drift', false, 'Drove in the kerbside parking lane'); }
    // Lane changes.
    const L = tr.D.lanes.length;
    if (L > 1 && tr.side === 'lane') {
      const off = tr.lat - tr.D.lanes[tr.lane].off;
      if (this.lane && this.lane.D === tr.D && this.lane.i !== tr.lane && inside) {
        const dir = tr.lane < this.lane.i ? 'left' : 'right', S = dir === 'left' ? 'L' : 'R';
        if (Math.abs(off) < tr.edge.lw * 0.36) {
          const sig = this.lane.sig, mir = this.lane.mir, sh = this.lane.sh;
          this.mark(DEC, 'lc-signal', sig >= 2, sig >= 2 ? 'Signalled before changing lanes' : `Changed to the ${dir} lane without signalling long enough first`, { kind: sig >= 2 ? 'driving' : 'rule' });
          this.mark(HAZ, 'lc-mirror', mir, mir ? 'Checked mirrors before changing lanes' : `No mirror check before moving to the ${dir} lane`, { kind: 'obs' });
          this.mark(HAZ, 'lc-blind', sh, sh ? 'Checked the blind spot before changing lanes' : `No ${dir} blind-spot check before changing lanes`, { kind: 'obs' });
          this.ses.instructor?.laneChanged?.(tr.lane); this.lane = { D: tr.D, i: tr.lane }; this.settled = { dir, t: this.t };
        } else if (this.lane.sig === undefined) { this.lane.sig = this.sigFor(dir); this.lane.mir = this.saw(['mirrorC', 'mirror' + S], 9); this.lane.sh = this.saw(['shoulder' + S], 7); }
      } else if (!this.lane || this.lane.D !== tr.D || this.lane.i === tr.lane) this.lane = { D: tr.D, i: tr.lane };
      if (this.hold('straddle', Math.abs(off) > tr.edge.lw * 0.36 && car.kmh > 15 && !car.ind && inside && tr.toStop > 10, dt) > 4) { this.tim.straddle = -10; this.mark(POS, 'straddle', false, 'Straddled two lanes'); }
    }
    // Indicator left on.
    const st = this.settled, stale = car.ind && car.ind === st.dir && this.sig.t0 < st.t;
    if (this.hold('leftOn', stale && car.kmh > 15 && !ex, dt) > 5) { this.tim.leftOn = -30; this.mark(DEC, 'leftOn', false, 'Left the indicator on more than five seconds after completing the change', { kind: 'rule' }); }
    if (this.hold('idleSig', car.ind && !stale && car.kmh > 25 && tr.toStop > 100 && !ex, dt) > 18) { this.tim.idleSig = -30; this.mark(DEC, 'leftOn', false, 'Signalled with no turn or lane change', { kind: 'rule' }); }
  }

  _junction(tr, dt, ex) {
    const { car, traffic } = this;
    if (tr && tr.toStop > -1 && (!this.app || this.app.D !== tr.D) && tr.side !== 'wrong') {
      if (this.app && this.app.crossed) this._exit(tr.D);
      if (tr.toStop < 110) this.app = { D: tr.D, n: this.net.nodes[tr.D.to], t0: this.t, minV: 99, stopGap: null, crossed: false };
    }
    const a = this.app; if (!a) return;
    const lead = this._leader(tr);
    if (tr && tr.D === a.D && !a.crossed) {
      const d = tr.toStop - car.hl; // front bumper to line
      if (d < 7) a.minV = Math.min(a.minV, Math.abs(car.v));
      if (Math.abs(car.v) < 0.12 && d < 5 && d > -2.5) { a.stopGap = d; a.stopT = (a.stopT || 0) + dt; if (d > -0.15) a.stopOk = d; if (a.light === 'red' && !lead) a.redFront = true; } 
      a.lane = tr.lane;
      if (a.n.ctl === 'lights') {
        const c = traffic.light(a.n, a.D.leg.group);
        if (c === 'amber' && a.light === 'green') a.amberD = { d, need: car.v * car.v / (2 * 3.3) + car.v * 0.9 };
        a.light = c;
        if (this.hold('greenwait', c === 'green' && Math.abs(car.v) < 0.3 && d < 8 && (!lead || lead.gap > 12) && this._turn() !== 'right' && !this._pedNear(20), dt) > 5) { this.tim.greenwait = -20; this.mark(DEC, 'greenwait', false, 'Did not move off promptly on a green light'); }
      } else if (a.D.leg.sign && a.stopT > 1) {
        const k = this._conn(a), me = { path: a.D.lanes[a.lane], hl: car.hl, v: 0, wait: 99, stopped: true, id: 0 };
        if (this.hold('hesitate', k && Math.abs(car.v) < 0.3 && d < 6 && !this._pedNear(18) && traffic.canEnter(me, k, Math.max(d, 0), null), dt) > 6) { this.tim.hesitate = -25; this.mark(DEC, 'hesitate', false, 'Waited through a safe gap'); }
      }
      if (d < -0.5 && car.v > 0.3) this._line(a);
    } else if (!tr && car.node === a.n && !a.crossed && car.v > 0.3) this._line(a);
    if (a.crossed && car.node) {
      if (a.n.ctl === 'roundabout' && car.ind === 'left') a.exitSig = true;
      a.maxLat = Math.max(a.maxLat || 0, Math.abs(car.ay));
    }
    if (a.crossed && tr && tr.D !== a.D && tr.side !== 'wrong') this._exit(tr.D);
  }
  _turn() { const p = this.ses.instructor?.nextTurn; if (this.car.ind) return this.car.ind; return p || 'straight'; }
  _conn(a) { const t = a.turn || this._turn(); return a.n.conns.find(c => c.D === a.D && c.turn === t) || a.n.conns.find(c => c.D === a.D); }
  _line(a) {
    const { car } = this; a.crossed = true; a.tLine = this.t;
    a.sigL = this.sigFor('left'); a.sigR = this.sigFor('right'); a.ind = car.ind;
    a.sigDist = car.ind ? car.odo - this.sig.odo : 0;
    a.mir = this.saw(['mirrorC', 'mirrorL', 'mirrorR'], Math.max(12, this.t - a.t0 + 4)); // waiting at the line does not expire it
    a.L = this.saw(['lookL'], 6); a.R = this.saw(['lookR'], 6);
    a.side = { left: this.saw(['mirrorL', 'shoulderL'], 8), right: this.saw(['mirrorR', 'shoulderR', 'mirrorC'], 8) };
    if (a.n.ctl === 'merge') { a.blind = this.saw([a.lane ? 'shoulderL' : 'shoulderR'], 10); return; }
    if (a.n.ctl === 'lights') {
      if (a.light === 'red') this.failItem(1, DEC, 'redlight', 'Drove through a red light', { kind: 'rule' });
      else {
        const late = a.light === 'amber' && a.amberD && a.amberD.d > a.amberD.need;
        if (late) this.failItem(1, DEC, 'lights', 'Entered on amber when there was room to stop', { kind: 'rule' }); else this.mark(DEC, 'lights', true, 'Obeyed the traffic lights');
      }
    }
    if (a.D.leg.sign === 'stop') {
      const ok = a.stopGap !== null && a.stopT > 0.1;
      if (!ok) this.failItem(1, DEC, 'stopsign', 'Did not come to a complete stop at a stop sign', { kind: 'rule' });
      else { this.mark(DEC, 'stopsign', true, 'Stopped completely at the stop sign'); if (a.stopOk > 1.5) this.mark(POS, 'stopgap', false, `Stopped ${a.stopOk.toFixed(1)} m short of the stop line (aim for within 1 m)`); }
    }
    const hardAmber = a.amberD && a.amberD.d <= a.amberD.need;
    if (a.stopGap !== null && a.stopGap < -0.3 && a.stopOk === undefined && (a.D.leg.sign === 'stop' || a.redFront && !hardAmber)) this.failItem(1, POS, 'overline', 'Stopped with the car over the line', { kind: 'rule' });
    if (a.D.leg.sign) {
      const need = a.n.ctl === 'roundabout' ? a.R : a.L && a.R;
      this.mark(HAZ, 'scan', need, need ? 'Looked for traffic before entering the intersection' : a.n.ctl === 'roundabout' ? 'Did not look right before entering the roundabout' : `Did not look ${!a.L && !a.R ? 'left and right' : a.L ? 'right' : 'left'} before entering the intersection`, { kind: 'obs' });
    }
  }
  _exit(O) {
    const a = this.app; this.app = null;
    const o = a.D.outs.find(q => q.dir === O); this.settled = { dir: a.n.ctl === 'roundabout' ? 'left' : o?.turn, t: this.t }; this.exited = { a, t: this.t, conn: a.n.conns.find(c => c.D === a.D && c.O === O) };
    if (!o || a.n.ctl === 'merge') { if (a.n.ctl === 'merge') { const ok = a.blind; this.mark(HAZ, 'merge', ok, ok ? 'Checked the blind spot before the lanes merged' : 'No blind-spot check before the lanes merged', { kind: 'obs' }); } return; }
    const rb = a.n.ctl === 'roundabout';
    if (a.D.lanes.length > 1 && a.lane !== undefined) { const ok = a.D.lanes[a.lane].outs.some(k => k.O === O); if (ok) this.mark(POS, 'turnlane', true, 'Used the correct lane at the intersection'); else this.failItem(1, POS, 'turnlane', `Went ${o.turn} from a lane marked for another direction`, { kind: 'rule' }); }
    if (a.redFront) { const ok = this.saw(['lookL', 'lookR'], this.t - a.tLine + 5); this.mark(HAZ, 'lights-look', ok, ok ? 'Looked before moving off at the lights' : 'Did not turn to check it was clear when the light went green', { kind: 'obs' }); }
    if (o.turn === 'straight') {
      if (!rb && a.ind) this.mark(DEC, 'signal', false, `Signalled ${a.ind} but continued straight`, { kind: 'rule' });
    } else {
      const s = o.turn === 'left' ? a.sigL : a.sigR, ok = s >= 3 || a.sigDist > 28 && a.ind === o.turn;
      this.mark(DEC, 'signal', ok, ok ? `Signalled the ${o.turn} turn in good time` : s > 0 ? `Signalled the ${o.turn} turn too late` : `Turned ${o.turn} without signalling`, { kind: ok ? 'driving' : 'rule' });
      this.mark(HAZ, 'turn-mirror', a.mir, a.mir ? 'Checked mirrors before turning' : 'No mirror check before slowing to turn', { kind: 'obs' });
    }
    const multi = a.D.lanes.length > 1 || O.lanes.length > 1; // the only case the test scores
    if (rb && !multi && !a.exitSig) this.note('exit-signal', 'Left a single-lane roundabout without a left signal. The test does not score this, but the road rules ask for it where practicable.');
    if (rb && multi) this.mark(DEC, 'exit-signal', !!a.exitSig, a.exitSig ? 'Signalled left to leave the roundabout' : 'Did not signal left when leaving the roundabout', { kind: a.exitSig ? 'driving' : 'rule' });
    const fast = a.maxLat > 4.4; this.mark(CTRL, 'turnspeed', !fast, fast ? 'Took the intersection too fast for a smooth turn' : 'Controlled the car smoothly through the intersection');
  }

  // Priority vehicles forced to brake for the player.
  _giveWay() {
    const { car, traffic } = this, a = this.app?.crossed ? this.app : this.exited && this.t - this.exited.t < 2.5 ? this.exited.a : null;
    if (!a || a.n.ctl === 'merge' || a.gw) return;
    const mine = this.app?.crossed ? this._conn(a) : this.exited.conn; if (!mine) return;
    for (const c of traffic.cars) {
      if (c.why !== 'player' || c.acc > -2.3 || c.v < 2.2 || c.parked) continue;
      const k = c.path.kind === 'conn' ? c.path : c.path.D.to === a.n.id ? c.next : c.prev && c.prev.kind === 'conn' && c.prev.node === a.n ? c.prev : null;
      if (!k || k.node !== a.n || k.D === a.D) continue;
      const rb = a.n.ctl === 'roundabout', inBox = c.path === k;
      const had = rb ? inBox && c.enter < a.tLine - 0.2 : k.rank > mine.rank;
      if (!had || (!rb && c.path.D !== undefined && c.path.kind === 'lane' && a.n.ctl === 'lights' && c.path.D.to === a.n.id && traffic.light(a.n, c.path.D.leg.group) === 'red')) continue;
      a.gw = true; this.failItem(2, DEC, 'giveway', rb ? 'Did not give way to a vehicle already in the roundabout' : 'Did not give way: another driver had to brake', { kind: 'rule' });
      return;
    }
  }
  _peds(tr, dt) {
    const { car, traffic } = this;
    for (const p of traffic.peds) { // instructor's dual brake
      if (p.kind !== 'cross' || p.state !== 'cross' || car.v < 2) continue;
      const dx = p.x - car.x, dz = p.z - car.z, sn = Math.sin(car.yaw), cs = Math.cos(car.yaw), f = -sn * dx - cs * dz - car.hl, l = -cs * dx + sn * dz;
      if (f > -0.5 && f < 0.6 + car.v * car.v / 17 + car.v * 0.08 && Math.abs(l) < 1.25) { if (!(this.ses.intervene > 0)) this.failItem(6, HAZ, 'intervention', 'The instructor had to brake to protect a pedestrian'); this.ses.intervene = 1.6; }
    }
    if (!tr) return;
    for (const c of traffic.crossings) {
      if (c.edge !== tr.edge) continue;
      const s = tr.D.fwd ? c.s : tr.edge.len - c.s, d = s - tr.s - car.hl, lat = tr.D.fwd ? tr.lat : -tr.lat;
      if (d > 0 && d < 40 && traffic.crossBlocked(c, lat, false)) c.due = this.t;
      if (d < 1 && d > -1.5 && car.v > 0.8 && c.passT !== undefined && this.t - c.passT < 3) continue;
      if (d < 1 && d > -1.5 && car.v > 0.8) {
        c.passT = this.t;
        if (traffic.crossBlocked(c, lat, false)) this.failItem(2, HAZ, 'pedestrian', 'Did not give way to a pedestrian on a crossing', { kind: 'rule' });
        else if (c.due && this.t - c.due < 15) { this.mark(HAZ, 'pedestrian', true, 'Gave way to a pedestrian'); c.due = 0; }
      }
    }
  }
  _control(dt, lead) {
    const { car } = this;
    const reason = (lead && lead.gap < 14) || this._pedNear(25) || this.ses.intervene > 0;
    if (this.hold('harsh', car.ax < -6.2 && car.v > 2, dt) > 0.3) { this.tim.harsh = -3; if (!reason) this.mark(CTRL, 'harsh', false, 'Braked harshly', { cool: 5 }); else this.mark(HAZ, 'latebrake', false, 'Reacted late to a hazard and braked hard', { cool: 8 }); }
    if (this.hold('skid', car.slip > 0.12 && car.kmh > 15, dt) > 0.3) { this.tim.skid = -4; this.mark(CTRL, 'skid', false, 'Lost grip while turning', { cool: 8 }); }
    if (this.hold('smooth', car.kmh > 20, dt) > 25) { this.tim.smooth = 0; if (!this.items.some(i => !i.ok && i.area === CTRL && this.t - i.t < 25)) this.mark(CTRL, 'smooth', true, 'Smooth steering, braking and acceleration'); }
    if (car.gear === 'D' && car.v < -0.05) { this.roll = (this.roll || 0) - car.v * dt; if (this.roll > 0.5) { this.roll = -5; this.failItem(8, CTRL, 'rollback', 'Rolled back more than half a metre while moving off', { cool: 10 }); } } else if (car.v > 0) this.roll = 0;
  }
  _events() {
    for (const e of this.car.events.splice(0)) {
      if (e.t === 'kerb' && e.up) { this.failItem(3, POS, 'kerb', 'Mounted the kerb', { cool: 4 }); this.ses.onBump?.(e.v); }
      if (e.t === 'brush') { this.ses.onBump?.(0.6); if (e.v > 1.4) this.mark(POS, 'brush', false, 'Hit the kerb with a tyre', { cool: 4 }); } // light brushing is allowed
      if (e.t === 'crash') {
        const what = e.kind === 'car' ? 'another vehicle' : e.kind === 'building' ? 'a building' : `a ${e.kind === 'pole' ? 'pole or sign' : e.kind}`;
        this.failItem(3, CTRL, 'collision', `Collided with ${what}`, { cool: 4 }); this.ses.onBump?.(e.v + 3, true);
        if (e.v > 5.5) this.ses.finish('crash');
      }
    }
  }
  _movingOff(tr, dt, ex) {
    const { car } = this, av = Math.abs(car.v);
    if (tr && tr.side === 'parking' && av < 0.1) { this.stillT = (this.stillT || 0) + dt; if (this.stillT > 1) { this.parked = true; this.moveT = null; } } else this.stillT = 0;
    if (this.parked && av > 0.3 && this.moveT == null) { this.moveT = this.t; this.moveSig = this.sigFor('right'); }
    if (this.parked && tr && tr.side === 'lane' && car.v > 0.8 && !(ex && ex.type === 'reverse' && !ex.done)) {
      this.parked = false; this.settled = { dir: 'right', t: this.t };
      const now = this.sigFor('right'), sig = now >= 6 ? now : this.moveSig || 0, sh = this.saw(['shoulderR'], 9), mir = this.saw(['mirrorR', 'mirrorC'], 14);
      this.mark(DEC, 'off-signal', sig >= 4.8, sig >= 4.8 ? 'Signalled for five seconds before moving off' : sig > 0 ? 'Moved off after signalling for less than five seconds' : 'Moved off from the kerb without signalling', { kind: sig >= 4.8 ? 'driving' : 'rule' });
      this.mark(HAZ, 'off-blind', sh, sh ? 'Checked the right blind spot before moving off' : 'No right blind-spot check before moving off', { kind: 'obs' });
      this.mark(HAZ, 'off-mirror', mir, mir ? 'Checked mirrors before moving off' : 'No mirror check before moving off', { kind: 'obs' });
    }
  }

  // ---- Exercises (started by the instructor) -------------------------------
  begin(type) { this.exercise = { type, t: this.t, gears: 0, kerbs: 0, gear: this.car.gear, lookT: 0, revT: 0, sig: false }; }
  tickExercise(dt) {
    const x = this.exercise, { car } = this; if (!x) return;
    if (car.gear !== x.gear) { if ('DR'.includes(car.gear) && 'DR'.includes(x.lastDR || 'D') && car.gear !== (x.lastDR || 'D')) x.gears++; if ('DR'.includes(car.gear)) x.lastDR = car.gear; x.gear = car.gear; }
    if (x.type === 'reverse' && car.track && car.v < -0.1) x.back = Math.max(x.back || 0, this.ses.layout.gap.s1 - (car.track.s - car.hl));
    if (car.v < -0.15) { x.revT += dt; if (this.saw(['back', 'shoulderL', 'shoulderR', 'mirrorL', 'mirrorR'], 1.2)) x.lookT += dt; }
    if (car.ind) x.sig = x.sig || car.ind;
  }
  endExercise(ok, why) {
    const x = this.exercise, { car } = this; this.exercise = null; if (!x) return;
    this.parked = x.type !== 'three'; this.moveT = null;
    const names = { kerb: 'kerbside stop', finish: 'kerbside stop', reverse: 'reverse park', three: 'three-point turn' }, name = names[x.type];
    if (!ok) { this.mark(CTRL, x.type, false, why || `Did not complete the ${name}`); return; }
    const tr = car.track;
    if (x.type !== 'three') {
      const gap = tr ? tr.kerb - car.hw : 9, ang = tr ? Math.abs(wrap(car.yaw - tr.heading)) / deg : 90;
      if (gap >= 1) this.failItem(17, POS, 'kerbgap', `Parked ${gap.toFixed(1)} m from the kerb, obstructing traffic`);
      else this.mark(POS, 'kerbgap', gap <= 0.5, `Parked ${Math.max(0, Math.round(gap * 100))} cm from the kerb${gap > 0.5 ? ' (the limit is 50 cm)' : ''}`);
      const skew = Math.round(260 * Math.sin(ang * deg)), par = skew <= 10; // wheelbase 2.6 m, 100 mm allowed
      this.mark(POS, 'parallel', par, par ? 'Parked parallel to the kerb' : `Front and rear wheels finished ${skew} cm different from the kerb (10 cm is allowed)`);
      if (x.type === 'reverse' && tr) {
        const G = this.ses.layout.gap, front = G.s1 - tr.s - car.hl, fok = front >= 0.9 && front <= 2.1;
        this.mark(POS, 'parkgap', fok, `Parked ${front.toFixed(1)} m behind the car in front${fok ? '' : ' (1 to 2 m is required)'}`);
        if (x.back > 7) this.failItem(17, POS, 'overreverse', 'Reversed more than seven metres behind the parked car');
      }
      this.mark(DEC, 'park-signal', x.sig === 'left', x.sig === 'left' ? 'Signalled before pulling over' : 'Pulled over without signalling left', { kind: x.sig === 'left' ? 'driving' : 'rule' });
    }
    if (x.type === 'reverse' || x.type === 'three') {
      const lim = 4; this.mark(CTRL, 'moves', x.gears <= lim, x.gears <= lim ? `Completed the ${name} in a reasonable number of moves` : `Took ${x.gears} direction changes for the ${name}`);
    }
    // Several missed checks in one manoeuvre are recorded as a single error.
    const miss = [];
    if (x.type === 'three') { if (!this.looks0(['lookL'], x.t) || !this.looks0(['lookR'], x.t)) miss.push('no look both ways before turning'); }
    else if (!this.looks0(['shoulderL'], x.t)) miss.push('no left blind-spot check');
    if (x.revT > 1 && x.lookT / x.revT < 0.4) miss.push('not enough looking behind while reversing');
    this.mark(HAZ, 'manoeuvre-obs', !miss.length, miss.length ? `Missed checks in the ${name}: ${miss.join(', ')}` : `Made the checks needed for the ${name}`, { kind: 'obs' });
    this.mark(CTRL, x.type, true, `Completed the ${name}`);
  }
  looks0(keys, since) { return keys.some(k => (this.seen[k] ?? -99) > since - 4); }

  report(reason) {
    const all = this.items, its = all.filter(i => !i.tally), n = its.length, good = its.filter(i => i.ok).length, fails = all.filter(i => i.fail);
    const score = n ? Math.round(100 * good / n) : 0;
    const areas = AREAS.map(a => { const q = its.filter(i => i.area === a); return { area: a, n: q.length, ok: q.filter(i => i.ok).length, pct: q.length ? Math.round(100 * q.filter(i => i.ok).length / q.length) : null }; });
    const bad = all.filter(i => !i.ok), enough = this.car.odo > 1500 && n >= 25;
    const groups = {}; for (const i of bad) (groups[i.key] = groups[i.key] || { key: i.key, area: i.area, n: 0, fail: false, text: i.text }).n++, groups[i.key].fail ||= i.fail;
    return { reason, score, fails, areas, items: its, notes: Object.values(this.notes), signalErrors: this.nSig, checkErrors: this.nObs, bad, enough, pass: enough && score >= 90 && !fails.length && reason === 'complete', groups: Object.values(groups).sort((a, b) => b.fail - a.fail || b.n - a.n), looks: this.looks, trail: this.trail, km: this.car.odo / 1000, mins: this.t / 60, maxKmh: this.maxKmh, minGap: this.minGap };
  }
}
