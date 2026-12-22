// Builds road geometry, lanes, junction paths and priority rules from a map definition.
import { Path, joinCurve, inPoly, clamp, smooth, wrap } from './util.js';

const cw = u => ({ x: -u.z, z: u.x }), ccw = u => ({ x: u.z, z: -u.x });
export const VERGE = 5;

function centreline(def, A, B) {
  const src = [{ x: A.x, z: A.z }, ...(def.via || []).map(v => ({ x: v[0], z: v[1] })), { x: B.x, z: B.z }];
  let pts = [];
  if (def.bow) {
    const l = Math.hypot(B.x - A.x, B.z - A.z), nx = (B.z - A.z) / l, nz = -(B.x - A.x) / l;
    for (let i = 0; i <= 60; i++) {
      const t = i / 60, b = def.bow * (1 - Math.cos(2 * Math.PI * t)) / 2; // straight at both ends
      pts.push({ x: A.x + (B.x - A.x) * t + nx * b, z: A.z + (B.z - A.z) * t + nz * b });
    }
  } else {
    pts.push(src[0]);
    for (let i = 1; i < src.length - 1; i++) {
      const p = src[i], a = src[i - 1], b = src[i + 1], la = Math.hypot(p.x - a.x, p.z - a.z), lb = Math.hypot(p.x - b.x, p.z - b.z);
      const c = Math.min(75, la * 0.45, lb * 0.45);
      const p0 = { x: p.x + (a.x - p.x) / la * c, z: p.z + (a.z - p.z) / la * c }, p1 = { x: p.x + (b.x - p.x) / lb * c, z: p.z + (b.z - p.z) / lb * c };
      pts.push(...joinCurve(p0, { x: (p.x - a.x) / la, z: (p.z - a.z) / la }, p1, { x: (b.x - p.x) / lb, z: (b.z - p.z) / lb }, 3));
    }
    pts.push(src[src.length - 1]);
  }
  const raw = new Path(pts);
  return raw.slice(0, raw.len, 3);
}

export function buildNetwork(map) {
  const nodes = {}, edges = [], dirs = {}, H = map.height;
  for (const [id, n] of Object.entries(map.nodes)) nodes[id] = { id, ...n, legs: [], conns: [] };

  for (const d of map.edges) {
    const e = { ...d, id: `${d.a}-${d.b}`, lw: d.lw || 3.3, median: d.median || 0, zebra: d.zebra || [] };
    e.centre = centreline(d, nodes[d.a], nodes[d.b]);
    e.len = e.centre.len;
    e.hw = e.median / 2 + e.lanes * e.lw + (e.park ? 2.4 : 0) + 0.35;
    edges.push(e);
    for (const end of ['a', 'b']) {
      const n = nodes[d[end]], p = e.centre.at(end === 'a' ? 14 : e.len - 14), l = Math.hypot(p.x - n.x, p.z - n.z);
      n.legs.push({ edge: e, end, u: { x: (p.x - n.x) / l, z: (p.z - n.z) / l }, to: d[end === 'a' ? 'b' : 'a'] });
    }
  }

  // Junction setbacks.
  for (const n of Object.values(nodes)) {
    n.legs.forEach(g => { g.phi = Math.atan2(g.u.z, g.u.x); });
    n.legs.sort((p, q) => p.phi - q.phi);
    const k = n.legs.length;
    n.rOut = n.ctl === 'roundabout' ? n.island + 6.4 : 0;
    n.legs.forEach((g, i) => {
      if (n.ctl === 'merge') g.trim = 30;
      else if (n.ctl === 'roundabout') g.trim = n.rOut + 6;
      else {
        g.trim = 8;
        for (const o of [n.legs[(i + 1) % k], n.legs[(i + k - 1) % k]]) {
          const th = Math.abs(wrap(o.phi - g.phi));
          if (o === g || th > 2.6) continue;
          g.trim = Math.max(g.trim, (o.edge.hw + g.edge.hw * Math.cos(th)) / Math.sin(th) + 7.5 / Math.tan(th / 2));
        }
      }
      g.stop = g.trim + (n.ctl === 'lights' ? 5 : n.ctl === 'merge' ? 0 : 0.6);
      g.edge['trim' + g.end] = g.trim; g.edge['stop' + g.end] = g.stop;
    });
    // Signal groups: roughly opposite legs share a phase.
    n.legs.forEach(g => { g.group = 1; });
    let best = null;
    for (const p of n.legs) for (const q of n.legs) if (p !== q) { const a = Math.abs(wrap(p.phi - q.phi)); if (!best || a > best.a) best = { a, p, q }; }
    if (best) best.p.group = best.q.group = 0;
    // Legs that must give way at a sign.
    n.legs.forEach(g => {
      g.minor = n.ctl === 'roundabout' || (n.minor ? n.minor.includes(g.to) : (n.ctl === 'giveway' && g.group === 1));
      g.sign = n.ctl === 'roundabout' ? 'roundabout' : g.minor ? n.ctl : null;
    });
    n.legs.forEach((g, i) => {
      const p = g.edge.centre.at(g.end === 'a' ? g.trim : g.edge.len - g.trim);
      const d = g.end === 'a' ? { x: p.dx, z: p.dz } : { x: -p.dx, z: -p.dz };
      g.p = { x: p.x, z: p.z }; g.d = d;
      const c = cw(d), l = ccw(d), hw = g.edge.hw;
      g.pcw = { x: p.x + c.x * hw, z: p.z + c.z * hw }; g.pccw = { x: p.x + l.x * hw, z: p.z + l.z * hw };
    });
    // Junction outline: block land is always on the left of each corner curve.
    n.poly = []; n.corners = [];
    n.legs.forEach((g, i) => {
      const o = n.legs[(i + 1) % k];
      let c;
      if (n.ctl === 'roundabout') {
        const a0 = Math.atan2(g.pcw.z - n.z, g.pcw.x - n.x), r0 = Math.hypot(g.pcw.x - n.x, g.pcw.z - n.z);
        let a1 = Math.atan2(o.pccw.z - n.z, o.pccw.x - n.x); const r1 = Math.hypot(o.pccw.x - n.x, o.pccw.z - n.z);
        while (a1 < a0) a1 += 2 * Math.PI;
        c = [];
        const m = Math.max(10, Math.ceil((a1 - a0) * 14));
        for (let j = 0; j <= m; j++) {
          const a = a0 + (a1 - a0) * j / m, w = Math.min(0.42, (a1 - a0) / 2);
          const r = n.rOut + (r0 - n.rOut) * (1 - smooth((a - a0) / w)) + (r1 - n.rOut) * (1 - smooth((a1 - a) / w));
          c.push({ x: n.x + Math.cos(a) * r, z: n.z + Math.sin(a) * r });
        }
      } else c = joinCurve(g.pcw, { x: -g.d.x, z: -g.d.z }, o.pccw, o.d, 1.5);
      n.corners.push({ pts: c, legs: [g, o] });
      n.poly.push(g.pccw, ...c.slice(0, -1));
    });
    n.r = Math.max(...n.poly.map(p => Math.hypot(p.x - n.x, p.z - n.z)));
  }

  // Lanes (index 0 is nearest the kerb).
  for (const e of edges) for (const fwd of [true, false]) {
    const from = fwd ? e.a : e.b, to = fwd ? e.b : e.a, t0 = fwd ? e.trima : e.trimb, st = fwd ? e.stopb : e.stopa;
    const line = fwd ? e.centre : e.centre.reversed();
    const D = { id: `${from}>${to}`, edge: e, from, to, fwd, line, start: t0, stop: e.len - st, limit: e.limit, lanes: [], outs: [], leg: nodes[to].legs.find(g => g.edge === e), outLeg: nodes[from].legs.find(g => g.edge === e) };
    for (let i = 0; i < e.lanes; i++) {
      const off = e.median / 2 + (e.lanes - 1 - i + 0.5) * e.lw;
      const p = line.slice(t0, e.len - st, 3).offset(off);
      Object.assign(p, { kind: 'lane', D, i, off, outs: [], vmax: e.limit / 3.6 });
      p.zebras = e.zebra.map(z => ({ s: (fwd ? z : 1 - z) * e.len - t0, id: `${e.id}:${z}` }));
      D.lanes.push(p);
    }
    dirs[D.id] = D;
  }

  // Junction connectors.
  for (const D of Object.values(dirs)) {
    const n = nodes[D.to];
    for (const g of n.legs) {
      if (g.edge === D.edge) continue;
      const O = dirs[`${n.id}>${g.to}`], inD = D.leg.d;
      const ang = wrap(Math.atan2(-g.d.x, -g.d.z) - Math.atan2(inD.x, inD.z)); // + = left
      D.outs.push({ dir: O, turn: ang > 0.7 ? 'left' : ang < -0.7 ? 'right' : 'straight', ang });
    }
    const has = t => D.outs.some(o => o.turn === t), L = D.lanes.length;
    for (const o of D.outs) for (let i = 0; i < L; i++) {
      const M = o.dir.lanes.length; let j;
      if (o.turn === 'left') { if (i) continue; j = 0; }
      else if (o.turn === 'right') { if (i !== L - 1) continue; j = M - 1; }
      else {
        if (n.ctl !== 'merge' && M < L) { if (has('right') ? i >= M : has('left') ? i < L - M : false) continue; } j = Math.min(i, M - 1); }
      for (const jj of n.ctl === 'merge' && M > L ? o.dir.lanes.map((_, q) => q) : [j]) {
      const from = D.lanes[i], to = o.dir.lanes[jj], p0 = from.at(from.len), p1 = to.at(0);
      const d0 = { x: p0.dx, z: p0.dz }, d1 = { x: p1.dx, z: p1.dz };
      let pts;
      if (n.ctl === 'roundabout') {
        const rr = n.island + 3, a0 = D.leg.phi; let da = o.dir.outLeg.phi - a0; while (da <= 0.05) da += 2 * Math.PI;
        const k = Math.min(0.72, da * 0.42); pts = [p0, { x: p0.x + d0.x * 2, z: p0.z + d0.z * 2 }];
        const m = Math.max(2, Math.ceil((da - 2 * k) / 0.14));
        for (let q = 0; q <= m; q++) { const a = a0 + k + (da - 2 * k) * q / m; pts.push({ x: n.x + Math.cos(a) * rr, z: n.z + Math.sin(a) * rr }); }
        pts.push({ x: p1.x - d1.x * 2, z: p1.z - d1.z * 2 }, p1);
        pts = new Path(pts.map(p => ({ x: p.x, z: p.z }))); pts = pts.slice(0, pts.len, 1).pts;
        for (let it = 0; it < 10; it++) pts = pts.map((p, q) => q < 2 || q > pts.length - 3 ? p : { x: (pts[q - 1].x + p.x * 2 + pts[q + 1].x) / 4, z: (pts[q - 1].z + p.z * 2 + pts[q + 1].z) / 4 });
      } else pts = joinCurve({ x: p0.x, z: p0.z }, d0, { x: p1.x, z: p1.z }, d1, 1);
      const c = Object.assign(new Path(pts), { kind: 'conn', node: n, from, to, D, O: o.dir, turn: o.turn, conf: [] });
      c.vmax = n.ctl === 'merge' ? D.limit / 3.6 : o.turn === 'straight' && n.ctl !== 'roundabout' ? D.limit / 3.6 : o.turn === 'left' ? 5.2 : 6.4;
      const minor = D.leg.minor && n.ctl !== 'roundabout';
      c.rank = (minor ? 0 : 2) + (o.turn === 'right' ? 0 : 1);
      from.outs.push(c); n.conns.push(c);
      }
    }
  }
  // Conflicting junction paths.
  for (const n of Object.values(nodes)) for (const p of n.conns) for (const q of n.conns) {
    if (p === q || p.from === q.from || (p.D === q.D && p.to !== q.to)) continue;
    let a0 = 1e9, a1 = -1, b0 = 1e9, b1 = -1;
    p.pts.forEach((u, i) => q.pts.forEach((v, j) => {
      if (Math.hypot(u.x - v.x, u.z - v.z) < 2.3) { a0 = Math.min(a0, p.cum[i]); a1 = Math.max(a1, p.cum[i]); b0 = Math.min(b0, q.cum[j]); b1 = Math.max(b1, q.cum[j]); }
    }));
    if (a1 >= 0) p.conf.push({ o: q, a0, a1, b0, b1 });
  }

  const net = { map, H, nodes, edges, dirs };
  // Which bit of road is a point on? Returns {edge,s,lat} | {node} | null.
  net.locate = (x, z) => {
    for (const e of edges) {
      const b = e.centre.box;
      if (x < b.x0 - e.hw || x > b.x1 + e.hw || z < b.z0 - e.hw || z > b.z1 + e.hw) continue;
      const q = e.centre.nearest(x, z);
      if (q.dist <= e.hw && q.s >= e.trima - 0.4 && q.s <= e.len - e.trimb + 0.4) return { edge: e, s: q.s, lat: q.lat };
    }
    for (const n of Object.values(nodes)) if (Math.hypot(x - n.x, z - n.z) <= n.r + 1 && inPoly(n.poly, x, z)) return { node: n };
    return null;
  };
  // Directed position for a vehicle: travel direction, distance along it, lane, kerb distance.
  net.track = (x, z, yaw) => {
    const L = net.locate(x, z);
    if (!L || L.node) return L;
    const e = L.edge, p = e.centre.at(L.s), fwd = -Math.sin(yaw) * p.dx - Math.cos(yaw) * p.dz >= 0;
    const D = dirs[fwd ? `${e.a}>${e.b}` : `${e.b}>${e.a}`], s = fwd ? L.s : e.len - L.s, lat = fwd ? L.lat : -L.lat;
    const q = (lat - e.median / 2) / e.lw, side = q < 0 ? 'wrong' : q > e.lanes ? 'parking' : 'lane';
    return { D, edge: e, s, lat, side, lane: clamp(e.lanes - 1 - Math.floor(q), 0, e.lanes - 1), toStop: D.stop - s, heading: Math.atan2(-(fwd ? p.dx : -p.dx), -(fwd ? p.dz : -p.dz)), kerb: e.hw - lat };
  };
  net.roadDist = (x, z) => {
    let d = 1e9;
    for (const e of edges) {
      const b = e.centre.box;
      if (x < b.x0 - 60 || x > b.x1 + 60 || z < b.z0 - 60 || z > b.z1 + 60) continue;
      d = Math.min(d, e.centre.nearest(x, z).dist - e.hw);
    }
    for (const n of Object.values(nodes)) d = Math.min(d, Math.hypot(x - n.x, z - n.z) - (n.rOut || n.r * 0.72));
    return d;
  };
  // Fewest-metres path between directed edges, without U-turns.
  net.plan = (from, to) => {
    const dist = { [from]: 0 }, prev = {}, open = new Set([from]);
    while (open.size) {
      let u = null; for (const k of open) if (u === null || dist[k] < dist[u]) u = k;
      open.delete(u); if (u === to && u !== from) break;
      for (const o of dirs[u].outs) { const v = o.dir.id, d = dist[u] + o.dir.edge.len; if (d < (dist[v] ?? 1e9)) { dist[v] = d; prev[v] = u; open.add(v); } }
    }
    if (from === to) return [from];
    if (!(to in prev)) return null;
    const out = [to]; while (out[0] !== from) out.unshift(prev[out[0]]);
    return out;
  };
  return net;
}
