// One practice drive: world state, instructor and assessor, independent of rendering.
import { MAPS } from './maps.js';
import { buildNetwork } from './network.js';
import { buildLayout } from './layout.js';
import { Traffic } from './traffic.js';
import { Vehicle } from './vehicle.js';
import { Assessor } from './assess.js';
import { headingOf, rng, clamp, wrap } from './util.js';

export class Instructor {
  constructor(ses, route) {
    this.ses = ses; this.net = ses.net; this.free = !route; this.R = rng(ses.seed + 5);
    this.steps = (route || [ses.net.map.start[0]]).map(s => { const [id, task] = s.split(':'); return { id, task }; });
    this.i = 0; this.D = null; this.announced = null; this.nextTurn = null; this.task = null; this.wrong = 0; this.t = 0; this.last = 0; this.quiet = 0;
  }
  get busy() { return !!(this.task && !this.task.over); }
  say(text) { this.ses.say(text); this.last = this.t; }
  _enter(D) {
    const was = this.D; this.D = D;
    const planned = this.path && this.path[1];
    if (was && planned && D.id !== planned && !(this.task && this.task.type === 'three')) {
      const u = D.id === `${was.to}>${was.from}`;
      this.wrong++; this.say(this.wrong > 1 ? 'Okay, we went a different way again. I\'ll adjust the route.' : 'That\'s alright, we\'ll go another way.');
      if (!u) this.ses.assess.note('direction', 'Went a different way from the instruction. An occasional misunderstanding is not scored, but repeated ones are a fail item.');
      if (this.wrong === 3) this.ses.assess.failItem(14, 'Decision making', 'directions', 'Repeatedly did not follow directions');
    }
    this.announced = null; this.straightSaid = false; this.nextTurn = null;
    // Reaching any later step counts; skipped exercises are simply not assessed.
    const s = this.steps[this.i];
    if (s && s.id === D.id) { this._start(s); this.i++; }
    else if (this.i === 0) this.i = 0;
    if (this.free) while (this.steps.length < this.i + 2) { const from = this.net.dirs[this.steps[this.steps.length - 1].id], o = from.outs.filter(q => q.dir.to !== from.from); const p = o[Math.floor(this.R() * o.length)].dir; this.steps.push({ id: p.id, task: p.lanes.length > 1 ? 'lane' : undefined }); }
    const nx = this.steps[this.i]; this.path = null;
    if (nx) {
      this.path = nx.id === `${D.to}>${D.from}` ? null : this.net.plan(D.id, nx.id);
      if (!this.path && !(this.task && this.task.type === 'three')) this.path = this.net.plan(D.id, nx.id);
    }
    this._turn();
  }
  _turn() { if (this.path && this.path[1]) { const o = this.D.outs.find(q => q.dir.id === this.path[1]); this.nextTurn = o ? o.turn : null; this.out = o; } else { this.nextTurn = null; this.out = null; } }
  _start(s) {
    if (!s.task) { this.task = null; return; }
    const clear = this.net.map.clear.find(c => c[0] === s.id);
    this.task = { type: s.task, state: 'wait', a: clear ? clear[1] * this.D.edge.len : 0, b: clear ? clear[2] * this.D.edge.len : 0 };
  }
  laneChanged(i) { const t = this.task; if (t && t.type === 'lane' && t.state === 'go' && i === t.want) { t.over = true; this.ses.assess.mark('Decision making', 'lanetask', true, 'Changed lanes when asked'); } }
  update(dt) {
    this.t += dt;
    const { ses } = this, { car, assess } = ses, tr = car.track;
    assess.tickExercise(dt);
    if (tr && tr.s > tr.D.start + 1 && tr.D !== this.D && tr.side !== 'wrong' && !(this.task && !this.task.over && this.task.type === 'three' && tr.D.edge === this.D?.edge)) this._enter(tr.D);
    if (this.t < 6 && !this.hello) { if (this.t > 1.2) { this.hello = true; this.say('Hi, I\'m your instructor today. When you\'re ready, pull out from the kerb and drive straight ahead.'); } return; }
    if (!this.D) return;
    if (this.task && !this.task.over) this._task(tr, dt, car, assess);
    if (this.busy && this.task.type !== 'lane') { if (this.task.state === 'go' || this.task.type === 'finish') return; }
    // Upcoming direction.
    if (!tr || tr.D !== this.D || !this.out) return;
    const n = this.net.nodes[this.D.to], lead = Math.max(95, this.D.limit / 3.6 * (this.D.lanes.length > 1 ? 13 : 9));
    if (this.announced !== this.out.dir.id && tr.toStop < lead && (tr.toStop > 25 || !this.announced)) {
      if (this.busy && this.task.type === 'kerb' && this.task.state === 'wait') return;
      this.announced = this.out.dir.id;
      const turn = this.nextTurn, end = !this.D.outs.some(o => o.turn === 'straight');
      if (n.ctl === 'merge') { if (this.D.lanes.length > 1) this.say('Continue straight ahead.'); return; }
      const where = n.ctl === 'lights' ? 'At the traffic lights, ' : n.ctl === 'roundabout' ? 'At the roundabout, ' : end ? 'At the end of the road, ' : 'At the next intersection, ';
      this.say(where + (turn === 'straight' ? 'continue straight ahead.' : `turn ${turn}.`));
      return;
    }
    if (!this.busy && !this.straightSaid && this.t - this.last > 14 && tr.toStop > lead + 50 && car.v > 6) { this.straightSaid = true; this.say('Continue straight ahead.'); }
  }
  _task(tr, dt, car, assess) {
    const T = this.task, still = Math.abs(car.v) < 0.08; T.still = still ? (T.still || 0) + dt : 0;
    const secured = car.gear === 'P' || car.handbrake, L = this.D.edge.len;
    if (T.type === 'lane') {
      if (T.state === 'wait') {
        if (!tr || tr.D !== this.D || tr.side !== 'lane' || tr.s < this.D.start + 12) return;
        const need = this.nextTurn === 'left' ? 0 : this.nextTurn === 'right' ? this.D.lanes.length - 1 : null;
        const want = need ?? (tr.lane ? 0 : this.D.lanes.length - 1);
        if (want === tr.lane) { T.over = true; return; }
        T.want = want; T.state = 'go'; this.say(`When safe, change to the ${want ? 'right' : 'left'} lane.`);
      } else if ((tr && tr.D === this.D && tr.toStop < 25) || (tr && tr.D !== this.D)) { T.over = true; if (!tr || tr.lane !== T.want) assess.mark('Decision making', 'lanetask', false, 'Did not change lanes when asked'); }
      return;
    }
    if (T.type === 'kerb' || T.type === 'finish') {
      if (T.state === 'wait') { if (tr && tr.D === this.D && tr.s > T.a - 45 && tr.s > this.D.start + 6) { T.state = 'go'; T.t = this.t; assess.begin(T.type); this.say(T.type === 'finish' ? 'We\'re nearly done. Please park on the left when it\'s safe, and secure the car.' : 'Please park on the left when it\'s safe.'); } return; }
      if (T.still > 1 && secured && tr && (tr.side === 'parking' || tr.kerb - car.hw < 1.3)) {
        assess.endExercise(true); T.over = true;
        if (T.type === 'finish') { this.say('Thank you. That\'s the end of the drive.'); this.ses.finish('complete', 4); } else this.say('Thank you. When you\'re ready, drive on.');
      } else if (T.still > 6 && !secured && !T.hint) { T.hint = true; this.say('Secure the car please.'); }
      else if ((tr && tr.D === this.D && tr.s > T.b + 50) || (tr && tr.D !== this.D)) {
        assess.endExercise(false); T.over = true;
        if (T.type === 'finish') { this.say('We\'ll leave it there. That\'s the end of the drive.'); this.ses.finish('complete', 4); } else this.say('We\'ll leave that one. Continue straight ahead.');
      }
      return;
    }
    if (T.type === 'reverse') {
      const G = this.ses.layout.gap, mid = (G.s0 + G.s1) / 2;
      if (T.state === 'wait') { if (tr && tr.D === G.D && tr.s > G.s0 - 65) { T.state = 'go'; T.t = this.t; assess.begin('reverse'); this.say('See the blue car parked on the left? Please reverse park into the space behind it.'); } return; }
      if (T.still > 1 && secured && tr && tr.D.edge === G.D.edge && Math.abs(tr.s - mid) < 2.6 && tr.side === 'parking') { assess.endExercise(true); T.over = true; this.say('Good, thank you. When you\'re ready, drive on.'); }
      else if (T.still > 6 && !secured && tr && Math.abs(tr.s - mid) < 2.6 && tr.side === 'parking' && !T.hint) { T.hint = true; this.say('Secure the car when you\'re happy with it.'); }
      else if (this.t - T.t > 150 || (tr && (tr.D.edge !== G.D.edge || tr.s > G.s1 + 45))) { assess.endExercise(false); T.over = true; this.say('We\'ll leave that one. Drive on when it\'s safe.'); }
      return;
    }
    if (T.type === 'three') {
      if (T.state === 'wait') { if (tr && tr.s > this.D.start + 50 && tr.s < this.D.stop - 110) { T.state = 'go'; T.t = this.t; assess.begin('three'); this.say('When it\'s safe, please turn the car around using a three-point turn.'); } return; }
      const o = tr && tr.D.edge === this.D.edge && tr.D !== this.D;
      if (o && tr.side !== 'wrong' && car.v > 1 && Math.abs(wrap(car.yaw - tr.heading)) < 0.35) { assess.endExercise(true); T.over = true; this.say('Thank you. Drive on.'); this._enter(tr.D); }
      else if (this.t - T.t > 150 || !tr && !car.node && this.t - T.t > 150 || (tr && tr.D === this.D && tr.toStop < 40)) { assess.endExercise(false); T.over = true; this.say('We\'ll leave that one and keep going.'); this.i++; const nx = this.steps[this.i]; this.path = nx && this.net.plan(this.D.id, nx.id); this._turn(); }
    }
  }
}

export class Session {
  constructor({ map = 'bankstown', route = 'full', seed = 1, density = 1, rain = false, school = true, mode = 'lesson' } = {}) {
    this.map = MAPS[map]; this.seed = seed; this.mode = mode; this.rain = rain; this.route = route;
    this.net = buildNetwork(this.map); this.layout = buildLayout(this.net);
    this.traffic = new Traffic(this.net, this.layout, seed, density); this.traffic.schoolActive = school;
    this.clock = school ? 8.4 * 3600 : 11.1 * 3600;
    this.car = new Vehicle(this.net, this.layout); this.car.mu = rain ? 0.62 : 0.95;
    const [id, f] = this.map.start, D = this.net.dirs[id], p = D.line.at(f * D.edge.len), o = D.edge.hw - 0.25 - this.car.hw;
    this.car.place(p.x + p.dz * o, p.z - p.dx * o, headingOf(p.dx, p.dz));
    this.car.ind = null; this._track();
    this.assess = new Assessor(this);
    this.instructor = new Instructor(this, this.map.routes[route]);
    this.traffic.populate(this.car, Math.round(18 * density));
    this.intervene = 0; this.over = false; this.lines = [];
  }
  say(text) { this.lines.push({ t: this.assess.t, text }); this.onSay?.(text); }
  finish(reason, delay = 1.8) { if (!this.ending) this.ending = { reason, t: delay }; }
  _track() { const q = this.net.track(this.car.x, this.car.z, this.car.yaw); this.car.track = q && !q.node ? q : null; this.car.node = q && q.node ? q.node : null; this.car.D = true; }
  // controls: {steer:-1..1 (left +), throttle, brake}; gear/ind/handbrake are set on the car directly.
  step(dt, ctl, gaze) {
    if (this.over) return;
    const c = this.car; this.clock += dt;
    let { throttle, brake } = ctl;
    if (this.intervene > 0) { this.intervene -= dt; throttle = 0; brake = 1; }
    if (this.ending) { throttle = 0; brake = Math.max(brake, 0.6); }
    c.throttle += clamp(throttle - c.throttle, -dt * 7, dt * 3.5); c.brake += clamp(brake - c.brake, -dt * 8, dt * 6);
    c.steer = ctl.steer;
    c.step(dt, this.traffic.cars);
    this._track();
    this.traffic.step(dt, c);
    this.assess.update(dt, gaze); this.instructor.update(dt);
    if (this.ending && (this.ending.t -= dt) < 0) { this.over = true; this.result = this.assess.report(this.ending.reason); this.onEnd?.(this.result); }
  }
}
