// Soak test: runs AI traffic without a player and reports overlaps, jams and pedestrian strikes.
// Usage: node tests/traffic.test.mjs <map> <seed> [minutes]
import { MAPS } from '../src/maps.js';
import { buildNetwork } from '../src/network.js';
import { buildLayout } from '../src/layout.js';
import { Traffic } from '../src/traffic.js';
import { boxHit } from '../src/util.js';
const [, , id = 'bankstown', seed = '1', mins = '8'] = process.argv;
const net = buildNetwork(MAPS[id]), lay = buildLayout(net), T = new Traffic(net, lay, +seed, 1.2);
const player = { x: 0, z: 9000, yaw: 0, v: 0, hl: 2, hw: 0.9 };
T.populate(player, 24);
const hits = new Map(), peds = new Map(), jams = new Map(); let dist = 0;
const d = q => q.path.kind === 'conn' ? `conn@${q.path.node.id}/${q.path.D.id}>${q.path.O.to}/${q.path.turn}` : q.path.D.id + (q.latT < 1 ? 'LC' : '');
for (let i = 0; i < 1800 * mins; i++) {
  T.step(1 / 30, player);
  T.cars.forEach((A, a) => {
    dist += A.v / 30;
    if (A.stuck > 40) jams.set(A.id, `${d(A)} why=${A.why} s${A.s.toFixed(0)}/${A.path.len.toFixed(0)} t${T.time.toFixed(0)}`);
    for (let b = a + 1; b < T.cars.length; b++) { const B = T.cars[b]; if (boxHit(A, B)) { const k = A.id + '-' + B.id; if (!hits.has(k)) hits.set(k, `${d(A)} v${A.v.toFixed(1)} x ${d(B)} v${B.v.toFixed(1)} t${T.time.toFixed(0)}`); } }
    for (const p of T.peds) if (A.v > 0.5 && Math.hypot(p.x - A.x, p.z - A.z) < 1) peds.set(A.id + '/' + p.ph, `${d(A)} ${p.kind} ${p.c && p.c.id}`);
  });
}
console.log(`${id}#${seed}: cars ${T.cars.length} km ${(dist / 1000).toFixed(1)} overlaps ${hits.size} pedStrikes ${peds.size} jams ${jams.size} | props h${lay.houses.length} s${lay.shops.length} b${lay.blocks.length} t${lay.trees.length} p${lay.parked.length}`);
console.log([...hits.values()].slice(0, 5).join('\n'), [...peds.values()].slice(0, 3).join('\n'), [...jams.values()].slice(0, 5).join('\n'));
if (hits.size > 2 || peds.size || dist < 20000) process.exitCode = 1;
