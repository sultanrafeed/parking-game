// Deterministic placement of buildings, trees, street furniture, signs and parked cars.
import { rng, headingOf, boxHit, lerp } from './util.js';
import { VERGE } from './network.js';

export const CAR_TYPES = {
  hatch: { l: 4.05, w: 1.75, h: 1.48 }, sedan: { l: 4.7, w: 1.82, h: 1.44 }, suv: { l: 4.6, w: 1.88, h: 1.7 },
  ute: { l: 5.2, w: 1.88, h: 1.78 }, van: { l: 5.0, w: 1.95, h: 2.0 },
};
export const PAINTS = [0xf2f3f4, 0xf2f3f4, 0xc9ccd0, 0x8d9297, 0x2b2d31, 0x17181b, 0x7d1f22, 0x1f3f66, 0x5b6b58, 0xb9a88a];

export function buildLayout(net) {
  const R = rng(net.map.seed), pick = a => a[Math.floor(R() * a.length)];
  const L = { houses: [], shops: [], blocks: [], trees: [], poles: [], parked: [], signs: [], drives: [], fences: [], signals: [], colliders: [], pull: [], gap: null, bins: [] };
  const solid = (x, z, yaw, hl, hw, kind) => { const o = { x, z, yaw, hl, hw, kind }; L.colliders.push(o); return o; };
  const placed = [];
  const tryBuild = (x, z, yaw, w, d, pad = 0.6) => {
    const o = { x, z, yaw, hl: d / 2 + pad, hw: w / 2 + pad };
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [0, 1], [0, -1], [1, 0], [-1, 0]]) {
      if (net.roadDist(x + fx * a * d / 2 + fz * b * w / 2, z + fz * a * d / 2 - fx * b * w / 2) < VERGE - 0.7) return false;
    }
    if (net.map.rail && Math.abs(z - net.map.rail.z) < d / 2 + w / 2 + 3) return false;
    if (placed.some(p => boxHit(o, p))) return false;
    placed.push(o); solid(x, z, yaw, d / 2, w / 2, 'building');
    return true;
  };
  const offRoad = (x, z, dx, dz, clear = 0.8) => { for (let i = 0; i < 60; i++) { if (net.roadDist(x, z) >= clear && !net.locate(x, z)) break; x += dx * 0.5; z += dz * 0.5; } return { x, z }; };

  // Reserved kerb space for parking exercises.
  const reserved = net.map.clear.map(([id, a, b]) => ({ D: net.dirs[id], a, b }));
  const [gid, gf] = net.map.gap, gD = net.dirs[gid];

  // Signs and signals first so other props keep clear.
  for (const n of Object.values(net.nodes)) for (const g of n.legs) {
    const D = net.dirs[`${g.to}>${n.id}`], hw = g.edge.hw;
    const p = D.line.at(D.stop), lx = p.dz, lz = -p.dx, yaw = headingOf(-p.dx, -p.dz);
    const near = { x: p.x + lx * (hw + 0.9), z: p.z + lz * (hw + 0.9) };
    if (n.ctl === 'lights') {
      const add = q => { L.signals.push({ ...q, yaw, node: n.id, group: g.group }); solid(q.x, q.z, 0, 0.12, 0.12, 'pole'); };
      add(near);
      const f = D.line.at(D.edge.len - 0.01);
      add(offRoad(f.x + p.dx * n.r * 0.6 - lx * (hw + 1.2), f.z + p.dz * n.r * 0.6 - lz * (hw + 1.2), p.dx * 0.8 - lx * 0.6, p.dz * 0.8 - lz * 0.6, 1));
    } else if (g.sign) { L.signs.push({ ...near, yaw, kind: g.sign }); solid(near.x, near.z, 0, 0.08, 0.08, 'pole'); }
    const c = n.corners.find(c => c.legs[0] === g);
    if (n.ctl !== 'merge' && c) {
      const m = c.pts[Math.floor(c.pts.length / 2)], l = Math.hypot(m.x - n.x, m.z - n.z);
      L.signs.push({ x: m.x + (m.x - n.x) / l * 1.6, z: m.z + (m.z - n.z) / l * 1.6, yaw, kind: 'name', names: c.legs.map(q => ({ text: q.edge.name, yaw: headingOf(q.d.x, q.d.z) })) });
    }
  }
  for (const D of Object.values(net.dirs)) {
    const e = D.edge, put = (s, kind, extra = {}, side = 1) => {
      const p = D.line.at(s), o = (e.hw + 0.8) * side;
      const q = { x: p.x + p.dz * o, z: p.z - p.dx * o, yaw: headingOf(-p.dx, -p.dz), kind, ...extra };
      L.signs.push(q); solid(q.x, q.z, 0, 0.08, 0.08, 'pole');
    };
    const into = Object.values(net.dirs).filter(q => q.outs.some(o => o.dir === D));
    if (into.some(q => q.limit !== D.limit) || e.len > 330) put(D.start + 12, 'speed', { v: D.limit });
    if (e.school) { put(D.start + 34, 'school'); put(D.stop - 14, 'schoolend', { v: D.limit }); }
    e.zebra.forEach(z => { const s = (D.fwd ? z : 1 - z) * e.len; put(s - 3, 'zebra'); put(s - 3, 'zebra', {}, -1); });
    if (net.nodes[D.to].ctl === 'merge' && e.lanes === 2) put(D.stop - 45, 'merge');
  }

  // Parked cars.
  const park = (D, s, type, color, extra = {}) => {
    const p = D.line.at(s), t = CAR_TYPES[type], o = D.edge.hw - 0.3 - t.w / 2;
    const c = { x: p.x + p.dz * o, z: p.z - p.dx * o, yaw: headingOf(p.dx, p.dz) + (R() - 0.5) * 0.03, type, color, hl: t.l / 2, hw: t.w / 2, kind: 'car', ...extra };
    L.parked.push(c); L.colliders.push(c); return c;
  };
  for (const D of Object.values(net.dirs)) {
    const e = D.edge; if (!e.park) continue;
    const busy = e.L === 'shops' || e.R === 'shops';
    let pulls = 0;
    for (let s = D.start + 20; s < D.stop - 20; s += 6.4 + R() * 1.6) {
      if (e.zebra.some(z => Math.abs((D.fwd ? z : 1 - z) * e.len - s) < 17)) continue;
      if (reserved.some(r => r.D === D && s > r.a * e.len - 8 && s < r.b * e.len + 8)) continue;
      if (D === gD && Math.abs(s - gf * e.len) < 22) continue;
      const roll = R();
      if (!pulls && s > D.start + 90 && s < D.stop - 70 && roll > 0.3) { pulls++; L.pull.push({ D, s }); s += 3; continue; }
      if (roll < (busy ? 0.72 : 0.36)) park(D, s, pick(['hatch', 'sedan', 'suv', 'suv', 'ute', 'van', 'sedan']), pick(PAINTS));
    }
  }
  { // Reverse-parking space between two parked cars (front one is blue).
    const s = gf * gD.edge.len, half = 4.2;
    park(gD, s + half + CAR_TYPES.hatch.l / 2, 'hatch', 0x1457c8, { yaw: headingOf(gD.line.at(s).dx, gD.line.at(s).dz) });
    park(gD, s - half - CAR_TYPES.sedan.l / 2, 'sedan', 0xf2f3f4);
    L.gap = { D: gD, s0: s - half, s1: s + half };
  }

  // Land use along both sides of every edge.
  for (const e of net.edges) for (const fwd of [true, false]) {
    const D = net.dirs[fwd ? `${e.a}>${e.b}` : `${e.b}>${e.a}`], zone = fwd ? e.L : e.R, line = D.line, a = D.start + 4, b = e.len - (fwd ? e.trimb : e.trima) - 4;
    const at = (s, off) => { const p = line.at(s), o = e.hw + off; return { x: p.x + p.dz * o, z: p.z - p.dx * o, yaw: headingOf(-p.dz, p.dx) }; };
    let s = a;
    const each = (wMin, wMax, fn) => { while (s < b - wMin) { const w = Math.min(lerp(wMin, wMax, R()), b - s); fn(s + w / 2, w); s += w; } };
    if (zone === 'houses' || zone === 'yards') each(15, 19, (m, w) => {
      const hw = w - 3.5, d = 10 + R() * 3, q = at(m, VERGE + 6 + d / 2);
      if (!tryBuild(q.x, q.z, q.yaw, hw, d)) return;
      const side = R() < 0.5 ? 1 : -1;
      L.houses.push({ ...q, w: hw, d, brick: Math.floor(R() * 4), roof: Math.floor(R() * 4), side, two: R() < 0.22, h: 2.8 });
      L.drives.push({ D, s: m + side * (hw / 2 - 1.9), w: 3 });
      if (R() < 0.65) L.fences.push({ D, s0: m - w / 2, s1: m + w / 2, gap: m + side * (hw / 2 - 1.9), kind: zone === 'yards' ? 2 : Math.floor(R() * 2) });
      if (R() < 0.55) { const t = at(m - side * hw * 0.28, VERGE + 2.8); L.trees.push({ ...t, s: 0.45 + R() * 0.3, kind: 1 }); }
      if (R() < 0.3) { const t = at(m + side * (hw / 2 - 4.6), 0.75); L.bins.push(t); }
      const g = at(m + (R() - 0.5) * 10, VERGE + d + 14 + R() * 6);
      if (net.roadDist(g.x, g.z) > 9) L.trees.push({ ...g, s: 0.9 + R() * 0.7, kind: R() < 0.7 ? 0 : 1 });
    });
    if (zone === 'shops') each(7, 10, (m, w) => {
      const h = R() < 0.55 ? 4.6 : 7.8, d = 15, q = at(m, VERGE + d / 2 - 0.6);
      if (tryBuild(q.x, q.z, q.yaw, w - 0.05, d, -0.05)) L.shops.push({ ...q, w, d, h, n: Math.floor(R() * 12), tone: Math.floor(R() * 5) });
    });
    if (zone === 'apartments') each(24, 34, (m, w) => {
      const d = 16, q = at(m, VERGE + 5 + d / 2), n = 3 + Math.floor(R() * 5);
      if (tryBuild(q.x, q.z, q.yaw, w - 6, d)) { L.blocks.push({ ...q, w: w - 6, d, h: n * 3.1 + 0.8, floors: n, tone: Math.floor(R() * 4), kind: 'apartments' }); L.drives.push({ D, s: m + w / 2 - 2, w: 4 }); }
    });
    if (zone === 'school') { const m = (a + b) / 2; for (const k of [-34, 0, 34]) { const q = at(m + k, VERGE + 16); if (tryBuild(q.x, q.z, q.yaw, 28, 13)) L.blocks.push({ ...q, w: 28, d: 13, h: k ? 4.2 : 7.4, floors: k ? 1 : 2, tone: 4, kind: 'school' }); } L.fences.push({ D, s0: a, s1: b, gap: m + 17, kind: 2 }); }
    // Street trees and power poles.
    for (let t = a + 6 + R() * 8; t < b - 4; t += zone === 'shops' ? 24 : zone === 'park' || zone === 'trees' ? 11 + R() * 7 : 17 + R() * 14) {
      if (t > D.stop - 34 || t < D.start + 9) continue; // keep signs and signals visible
      if (L.drives.some(q => q.D === D && Math.abs(q.s - t) < 3.4)) continue;
      if (e.zebra.some(z => Math.abs((fwd ? z : 1 - z) * e.len - t) < 13)) continue;
      const q = at(t, 1.25); L.trees.push({ ...q, s: zone === 'shops' ? 0.5 : 0.6 + R() * 0.45, kind: R() < 0.5 ? 0 : 1 }); solid(q.x, q.z, 0, 0.2, 0.2, 'tree');
      if (zone === 'park' || zone === 'trees') for (let k = 0; k < 2; k++) { const g = at(t + R() * 9, 9 + R() * 40); if (net.roadDist(g.x, g.z) > 8 && !placed.some(p => Math.hypot(p.x - g.x, p.z - g.z) < 13)) { L.trees.push({ ...g, s: 0.8 + R() * 0.9, kind: R() < 0.75 ? 0 : 1 }); solid(g.x, g.z, 0, 0.3, 0.3, 'tree'); } }
    }
    if (fwd) { const run = []; for (let t = a + 3; t < b; t += 38) { const q = at(t, 0.7); run.push(q); solid(q.x, q.z, 0, 0.15, 0.15, 'pole'); } L.poles.push(run); }
  }
  if (net.map.rail) for (let x = -640; x <= 640; x += 16) {
    if (net.roadDist(x, net.map.rail.z) < 1.8) continue;
    L.piers = L.piers || []; L.piers.push({ x, z: net.map.rail.z }); solid(x, net.map.rail.z, 0, 2.2, 0.7, 'building');
  }
  { // Distant tree belt so the horizon is never bare.
    const xs = Object.values(net.nodes).map(n => n.x), zs = Object.values(net.nodes).map(n => n.z), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2, rx = (Math.max(...xs) - Math.min(...xs)) / 2, rz = (Math.max(...zs) - Math.min(...zs)) / 2;
    for (let i = 0; i < 330; i++) { const a = R() * 6.283, k = 70 + R() * 110, c = Math.cos(a), s = Math.sin(a), m = 1 / Math.max(Math.abs(c) / (rx + k), Math.abs(s) / (rz + k)), x = cx + c * m, z = cz + s * m; if (net.roadDist(x, z) > 9 && !(net.map.rail && Math.abs(z - net.map.rail.z) < 9)) L.trees.push({ x, z, s: 1 + R() * 0.9, kind: R() < 0.7 ? 0 : 1 }); }
  }
  // Spatial hash for collision queries.
  const cell = 24, grid = new Map();
  for (const c of L.colliders) {
    const r = Math.hypot(c.hl, c.hw);
    for (let i = Math.floor((c.x - r) / cell); i <= Math.floor((c.x + r) / cell); i++) for (let j = Math.floor((c.z - r) / cell); j <= Math.floor((c.z + r) / cell); j++) {
      const k = i * 4096 + j; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(c);
    }
  }
  L.near = (x, z) => {
    const out = new Set();
    for (const dx of [-4, 4]) for (const dz of [-4, 4]) for (const c of grid.get(Math.floor((x + dx) / cell) * 4096 + Math.floor((z + dz) / cell)) || []) out.add(c);
    return out;
  };
  return L;
}
