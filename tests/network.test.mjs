import assert from 'node:assert';
import { MAPS } from '../src/maps.js';
import { buildNetwork } from '../src/network.js';
for (const map of Object.values(MAPS)) {
  const net = buildNetwork(map);
  for (const n of Object.values(net.nodes)) {
    assert(n.legs.length >= 2);
    for (const g of n.legs) assert(g.trim < 40 && g.trim > 5, `${n.id} trim ${g.trim}`);
  }
  for (const D of Object.values(net.dirs)) {
    assert(D.stop - D.start > 50, `${D.id} too short ${D.stop - D.start}`);
    for (const l of D.lanes) {
      assert(l.outs.length, `${D.id} lane ${l.i} dead-ends`);
      const p = l.at(l.len / 2), t = net.track(p.x, p.z, Math.atan2(-p.dx, -p.dz));
      assert(t && t.D === D && t.lane === l.i && t.side === 'lane', `${D.id} lane lookup`);
      const line = D.line.at(D.line.len / 2); // left-hand traffic: lanes sit left of the centreline
      assert(l.off > 0);
      for (const c of l.outs) c.pts.forEach(q => assert(net.locate(q.x, q.z), `${D.id}->${c.O.id} leaves the road`));
    }
  }
  for (const [r, steps] of Object.entries(map.routes)) {
    const ids = steps.map(s => s.split(':')[0]);
    ids.forEach((id, i) => {
      assert(net.dirs[id], `${map.id} ${r}: unknown ${id}`);
      if (!i) return;
      const prevTask = steps[i - 1].split(':')[1], [a, b] = ids[i - 1].split('>');
      if (prevTask === 'three') assert.equal(id, `${b}>${a}`);
      else assert(net.dirs[ids[i - 1]].outs.some(o => o.dir.id === id), `${map.id} ${r}: ${ids[i - 1]} !-> ${id}`);
    });
  }
  console.log(map.id, 'ok', Object.values(net.nodes).map(n => `${n.id}:${n.legs.map(g => g.trim.toFixed(0) + (g.minor ? 'm' : ''))}`).join(' '));
}
