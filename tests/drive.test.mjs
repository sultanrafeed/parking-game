// Full drives with the scripted driver. Usage: node tests/drive.test.mjs [map] [route] [seed] [careless]
import { Session } from '../src/session.js';
import { FAIL_ITEMS } from '../src/assess.js';
import { Pilot } from './pilot.mjs';
const [, , map = 'bankstown', route = 'full', seed = '1', careless] = process.argv;
const s = new Session({ map, route, seed: +seed }), p = new Pilot(s, { careless: !!careless }), log = process.env.LOG;
s.onSay = t => log && console.log(`  [${s.assess.t.toFixed(0)}s] "${t}"`);
s.onError = e => log && console.log(`  [${e.t.toFixed(0)}s] ${e.fail ? 'FAIL ITEM' : 'error'}: ${e.text} (${e.street}, ${e.kmh})`);
const dt = 1 / 60; let i = 0, still = 0;
for (; i < 60 * 1000 && !s.over; i++) { const ctl = p.update(dt); s.step(dt, ctl, p.gaze); still = Math.abs(s.car.v) < 0.05 ? still + dt : 0; if (still > 120) break; }
if (!s.over) { const c = s.car, I = s.instructor; console.log(`${map}/${route}#${seed} STUCK t=${s.assess.t.toFixed(0)} at ${c.track ? c.track.D.id + ' toStop ' + c.track.toStop.toFixed(1) : c.node?.id} step ${I.i} task ${I.task?.type}/${I.task?.state} pilot ${p.state} ${JSON.stringify(p.pk?.phase)} gap ${p.gap}`); process.exit(1); }
const r = s.result, checks = r.fails.filter(f => !FAIL_ITEMS[f.failNo]).map(f => 'no fail item number for ' + f.key);
if (careless) { if (!r.fails.length || r.pass) checks.push('careless driving was not failed'); }
else { if (r.reason !== 'complete') checks.push('did not complete'); if (r.fails.length) checks.push(`unexpected fail items: ${r.fails.map(f => f.text + ' @' + f.street + ' t' + f.t.toFixed(0)).join('; ')}`); if (r.score < 90) checks.push('score ' + r.score); }
console.log(`${map}/${route}#${seed}${careless ? ' careless' : ''}: ${r.reason} ${r.mins.toFixed(1)}min ${r.km.toFixed(1)}km score ${r.score} fails ${r.fails.length} n ${r.items.length} | ${r.groups.map(g => g.key + 'x' + g.n).join(' ')}${checks.length ? '\n  PROBLEM: ' + checks.join(' | ') : ''}`);
process.exitCode = checks.length ? 1 : 0;
