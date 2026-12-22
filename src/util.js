// Coordinates: x = east, z = south, y = up, metres.
// Heading psi: forward = (-sin psi, -cos psi); psi grows when turning left.
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const KMH = 3.6;
export const headingOf = (dx, dz) => Math.atan2(-dx, -dz);
export const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Polyline with arc-length parameterisation.
export class Path {
  constructor(pts) {
    this.pts = pts;
    this.cum = [0];
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    pts.forEach((p, i) => {
      if (i) this.cum.push(this.cum[i - 1] + Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z));
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z);
    });
    this.len = this.cum[this.cum.length - 1];
    this.box = { x0, x1, z0, z1 };
  }
  _seg(s) {
    let lo = 0, hi = this.pts.length - 2;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.cum[m] <= s) lo = m; else hi = m - 1; }
    return lo;
  }
  // Position + unit direction at distance s (extrapolates past both ends).
  at(s) {
    const i = this._seg(s), a = this.pts[i], b = this.pts[i + 1], l = this.cum[i + 1] - this.cum[i] || 1e-6;
    const dx = (b.x - a.x) / l, dz = (b.z - a.z) / l, t = s - this.cum[i];
    return { x: a.x + dx * t, z: a.z + dz * t, dx, dz };
  }
  // Nearest point; lat is positive to the left of travel.
  nearest(x, z) {
    let best = 1e18, s = 0, lat = 0;
    for (let i = 0; i < this.pts.length - 1; i++) {
      const a = this.pts[i], b = this.pts[i + 1], l = this.cum[i + 1] - this.cum[i] || 1e-6;
      const dx = (b.x - a.x) / l, dz = (b.z - a.z) / l;
      const t = clamp((x - a.x) * dx + (z - a.z) * dz, 0, l);
      const ex = x - a.x - dx * t, ez = z - a.z - dz * t, d = ex * ex + ez * ez;
      if (d < best) { best = d; s = this.cum[i] + t; lat = Math.sign(ex * dz - ez * dx) * Math.sqrt(d); }
    }
    return { s, lat, dist: Math.sqrt(best) };
  }
  slice(s0, s1, step = 4) {
    const n = Math.max(1, Math.ceil((s1 - s0) / step)), out = [];
    for (let i = 0; i <= n; i++) { const p = this.at(lerp(s0, s1, i / n)); out.push({ x: p.x, z: p.z }); }
    return new Path(out);
  }
  offset(o) {
    const n = this.pts.length;
    return new Path(this.pts.map((p, i) => {
      const a = this.pts[Math.max(0, i - 1)], b = this.pts[Math.min(n - 1, i + 1)];
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1, dx = (b.x - a.x) / l, dz = (b.z - a.z) / l;
      return { x: p.x + dz * o, z: p.z - dx * o };
    }));
  }
  reversed() { return new Path([...this.pts].reverse()); }
}

export function cubic(p0, c0, c1, p1, n) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    out.push({ x: a * p0.x + b * c0.x + c * c1.x + d * p1.x, z: a * p0.z + b * c0.z + c * c1.z + d * p1.z });
  }
  return out;
}
// Smooth join from p0 (heading d0) to p1 (heading d1), circular for corners.
export function joinCurve(p0, d0, p1, d1, step = 1) {
  const det = d0.x * d1.z - d0.z * d1.x, chord = Math.hypot(p1.x - p0.x, p1.z - p0.z);
  let h0 = chord / 3, h1 = chord / 3;
  if (Math.abs(det) > 0.42) {
    const ex = p1.x - p0.x, ez = p1.z - p0.z;
    const t = (ex * d1.z - ez * d1.x) / det, u = (d0.x * ez - d0.z * ex) / det; // tangent intersection
    if (t > 0 && u > 0) { h0 = clamp(t * 0.56, 0.5, chord); h1 = clamp(u * 0.56, 0.5, chord); }
  }
  return cubic(p0, { x: p0.x + d0.x * h0, z: p0.z + d0.z * h0 }, { x: p1.x - d1.x * h1, z: p1.z - d1.z * h1 }, p1, Math.max(4, Math.ceil(chord / step)));
}

export function inPoly(poly, x, z) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.z > z) !== (b.z > z) && x < (b.x - a.x) * (z - a.z) / (b.z - a.z) + a.x) c = !c;
  }
  return c;
}

// Distance from a point to an oriented box {x,z,yaw,hl,hw}; 0 inside.
export function distBox(o, x, z) {
  const fx = -Math.sin(o.yaw), fz = -Math.cos(o.yaw), ex = x - o.x, ez = z - o.z;
  const f = Math.abs(ex * fx + ez * fz) - o.hl, l = Math.abs(ex * fz - ez * fx) - o.hw;
  return Math.hypot(Math.max(f, 0), Math.max(l, 0));
}
// Separating-axis test. Returns null or {nx,nz,depth} pushing a away from b.
export function boxHit(a, b) {
  const ex = a.x - b.x, ez = a.z - b.z, r = Math.hypot(a.hl, a.hw) + Math.hypot(b.hl, b.hw);
  if (ex * ex + ez * ez > r * r) return null;
  const ax = [[-Math.sin(a.yaw), -Math.cos(a.yaw)], [-Math.sin(b.yaw), -Math.cos(b.yaw)]];
  ax.push([ax[0][1], -ax[0][0]], [ax[1][1], -ax[1][0]]);
  const ext = (o, f, nx, nz) => o.hl * Math.abs(f[0] * nx + f[1] * nz) + o.hw * Math.abs(f[1] * nx - f[0] * nz);
  let best = null;
  for (const [nx, nz] of ax) {
    const d = ex * nx + ez * nz, depth = ext(a, ax[0], nx, nz) + ext(b, ax[1], nx, nz) - Math.abs(d);
    if (depth <= 0) return null;
    if (!best || depth < best.depth) best = { nx: d < 0 ? -nx : nx, nz: d < 0 ? -nz : nz, depth };
  }
  return best;
}
