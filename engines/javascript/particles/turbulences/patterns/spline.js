/** Pattern case "spline". Bands, fill, and along a flattened contour. */
const PI = Math.PI;
const STROKE = 0.015;
// Flat interior. Phase turns 0.5 into the opposite of an empty 0.
const SOLID = 0.5;
// Distance samples. Dense enough that a hard edge stays on the curve.
const GRID_MIN = -4;
const GRID_MAX = 5;
const CELLS_PER_UNIT = 64;
const GRID_N = (GRID_MAX - GRID_MIN) * CELLS_PER_UNIT;
const GRID_STEP = (GRID_MAX - GRID_MIN) / GRID_N;

function smooth(t) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function distToSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const ab2 = abx * abx + aby * aby;
  let t = ab2 > 0 ? ((px - ax) * abx + (py - ay) * aby) / ab2 : 0;
  t = Math.max(0, Math.min(1, t));
  const qx = ax + abx * t;
  const qy = ay + aby * t;
  const dx = qx - px;
  const dy = qy - py;
  return { dist: Math.hypot(dx, dy), t, len: Math.sqrt(ab2) };
}

function segments(contour) {
  const pts = contour.points || [];
  const out = [];
  const n = pts.length;
  const limit = contour.closed ? n : n - 1;
  for (let i = 0; i < limit; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    out.push([a.x, a.y, b.x, b.y, i]);
  }
  return out;
}

function nearest(x, y, contours) {
  let best = null;
  for (const contour of contours) {
    let cum = 0;
    for (const [ax, ay, bx, by] of segments(contour)) {
      const hit = distToSegment(x, y, ax, ay, bx, by);
      const arc = cum + hit.t * hit.len;
      if (!best || hit.dist < best.dist) best = { dist: hit.dist, arc };
      cum += hit.len;
    }
  }
  return best;
}

function winding(x, y, contours) {
  let w = 0;
  for (const contour of contours) {
    if (!contour.closed) continue;
    const pts = contour.points || [];
    for (let i = 0, n = pts.length; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) {
        const t = (y - a.y) / (b.y - a.y);
        if (x < a.x + t * (b.x - a.x)) w += a.y <= y ? 1 : -1;
      }
    }
  }
  return w;
}

function filled(x, y, contours) {
  const w = winding(x, y, contours);
  if (contours.some((c) => c.evenodd)) return Math.abs(w) % 2 === 1;
  return w !== 0;
}

/** 0.5 deep inside, 0 far outside, one slope between. Not a bands wave. */
export function fillPullRaw(signed) {
  const reach = 0.75;
  const t = Math.max(0, Math.min(1, 0.5 - signed / reach));
  return 0.5 * smooth(t);
}

/** Negative inside a filled contour. */
export function signedDistance(x, y, field) {
  const contours = (field && field.splineContours) || [];
  if (contours.length === 0) return 0;
  const closed = contours.filter((c) => c.closed);
  const hit = nearest(x, y, closed.length ? closed : contours);
  if (!hit) return 0;
  return filled(x, y, contours) ? -hit.dist : hit.dist;
}

export function exact(x, y, _centerX, _centerY, freq, field) {
  const mode = field && field.splineMode;
  const contours = (field && field.splineContours) || [];
  if (contours.length === 0) return 0;
  if (mode === "fill" || mode === "bands") {
    if (filled(x, y, contours)) return SOLID;
    const hit = nearest(x, y, contours);
    if (!hit || mode === "fill") return 0;
    return Math.sin(hit.dist * freq * PI * 0.3);
  }
  const hit = nearest(x, y, contours);
  if (!hit) return 0;
  if (mode === "along") {
    if (hit.dist > STROKE) return 0;
    return Math.sin(hit.arc * freq * PI * 0.3);
  }
  return 0;
}

function samplePair(signedGrid, arcGrid, x, y) {
  if (x < GRID_MIN || y < GRID_MIN || x > GRID_MAX || y > GRID_MAX) return null;
  const u = (x - GRID_MIN) / GRID_STEP - 0.5;
  const v = (y - GRID_MIN) / GRID_STEP - 0.5;
  if (u < 0 || v < 0 || u > GRID_N - 1 || v > GRID_N - 1) return null;
  const x0 = Math.floor(u);
  const y0 = Math.floor(v);
  const x1 = Math.min(x0 + 1, GRID_N - 1);
  const y1 = Math.min(y0 + 1, GRID_N - 1);
  const tx = u - x0;
  const ty = v - y0;
  const blend = (grid) => {
    const i00 = grid[y0 * GRID_N + x0];
    const i10 = grid[y0 * GRID_N + x1];
    const i01 = grid[y1 * GRID_N + x0];
    const i11 = grid[y1 * GRID_N + x1];
    return (i00 * (1 - tx) + i10 * tx) * (1 - ty) + (i01 * (1 - tx) + i11 * tx) * ty;
  };
  return { signed: blend(signedGrid), arc: blend(arcGrid) };
}

function fromDistance(signed, arc, mode, freq) {
  if (mode === "fill" || mode === "bands") {
    if (signed < 0) return SOLID;
    if (mode === "fill") return 0;
    return Math.sin(signed * freq * PI * 0.3);
  }
  if (mode === "along") {
    if (Math.abs(signed) > STROKE) return 0;
    return Math.sin(arc * freq * PI * 0.3);
  }
  return 0;
}

function splatSeed(seedX, seedY, seedArc, seedD2, x, y, arc) {
  if (x < GRID_MIN || y < GRID_MIN || x > GRID_MAX || y > GRID_MAX) return;
  const i = Math.floor((x - GRID_MIN) / GRID_STEP);
  const j = Math.floor((y - GRID_MIN) / GRID_STEP);
  if (i < 0 || j < 0 || i >= GRID_N || j >= GRID_N) return;
  const cx = GRID_MIN + (i + 0.5) * GRID_STEP;
  const cy = GRID_MIN + (j + 0.5) * GRID_STEP;
  const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
  const idx = j * GRID_N + i;
  if (d2 < seedD2[idx]) {
    seedD2[idx] = d2;
    seedX[idx] = x;
    seedY[idx] = y;
    seedArc[idx] = arc;
  }
}

function sep(f, q, vk) {
  return ((f[q] + q * q) - (f[vk] + vk * vk)) / (2 * q - 2 * vk);
}

/** 1D squared-distance lower envelope. Writes the nearest source index into origin. */
function dt1d(f, n, v, z, origin) {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = sep(f, q, v[k]);
    while (k >= 0 && s <= z[k]) {
      k -= 1;
      if (k < 0) break;
      s = sep(f, q, v[k]);
    }
    if (k < 0) {
      k = 0;
      v[0] = q;
      z[0] = -Infinity;
      z[1] = Infinity;
      continue;
    }
    k += 1;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k += 1;
    origin[q] = v[k];
  }
}

function applySign(dist, contours) {
  const n = GRID_N;
  const evenodd = contours.some((c) => c.evenodd);
  const edges = [];
  for (const contour of contours) {
    if (!contour.closed) continue;
    const pts = contour.points || [];
    for (let i = 0, count = pts.length; i < count; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % count];
      edges.push(a.x, a.y, b.x, b.y);
    }
  }
  const hits = [];
  for (let j = 0; j < n; j++) {
    const y = GRID_MIN + (j + 0.5) * GRID_STEP;
    hits.length = 0;
    for (let e = 0; e < edges.length; e += 4) {
      const ay = edges[e + 1];
      const by = edges[e + 3];
      if ((ay <= y && by > y) || (by <= y && ay > y)) {
        const t = (y - ay) / (by - ay);
        hits.push(edges[e] + t * (edges[e + 2] - edges[e]), ay <= y ? 1 : -1);
      }
    }
    const row = j * n;
    for (let i = 0; i < n; i++) {
      const px = GRID_MIN + (i + 0.5) * GRID_STEP;
      let w = 0;
      for (let h = 0; h < hits.length; h += 2) {
        if (px < hits[h]) w += hits[h + 1];
      }
      const inside = evenodd ? Math.abs(w) % 2 === 1 : w !== 0;
      const idx = row + i;
      dist[idx] = inside ? -Math.abs(dist[idx]) : Math.abs(dist[idx]);
    }
  }
}

/** Signed distance and arc grids. Seeds every half cell, then a linear distance transform. */
function buildDistanceField(contours) {
  const n = GRID_N;
  const dist = new Float32Array(n * n);
  const arc = new Float32Array(n * n);
  const seedX = new Float32Array(n * n);
  const seedY = new Float32Array(n * n);
  const seedArc = new Float32Array(n * n);
  const seedD2 = new Float32Array(n * n);
  seedD2.fill(Infinity);
  const half = GRID_STEP * 0.5;
  for (const contour of contours) {
    const pts = contour.points || [];
    const count = pts.length;
    if (count < 2) continue;
    const limit = contour.closed ? count : count - 1;
    let travelled = 0;
    for (let s = 0; s < limit; s++) {
      const a = pts[s];
      const b = pts[(s + 1) % count];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      const pieces = Math.max(1, Math.ceil(len / half));
      for (let p = 0; p < pieces; p++) {
        const t = p / pieces;
        splatSeed(seedX, seedY, seedArc, seedD2, a.x + dx * t, a.y + dy * t, travelled + t * len);
      }
      travelled += len;
    }
    if (!contour.closed) {
      const last = pts[count - 1];
      splatSeed(seedX, seedY, seedArc, seedD2, last.x, last.y, travelled);
    }
  }

  const src = new Int32Array(n * n);
  src.fill(-1);
  for (let i = 0; i < src.length; i++) {
    if (seedD2[i] < Infinity) src[i] = i;
  }
  const colSrc = new Int32Array(n * n);
  colSrc.fill(-1);
  const f = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  const origin = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) f[j] = src[j * n + i] >= 0 ? 0 : 1e20;
    dt1d(f, n, v, z, origin);
    for (let j = 0; j < n; j++) colSrc[j * n + i] = src[origin[j] * n + i];
  }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const s = colSrc[j * n + i];
      f[i] = s < 0 ? 1e20 : (j - Math.floor(s / n)) ** 2;
    }
    dt1d(f, n, v, z, origin);
    const cy = GRID_MIN + (j + 0.5) * GRID_STEP;
    const row = j * n;
    for (let i = 0; i < n; i++) {
      const s = colSrc[j * n + origin[i]];
      const idx = row + i;
      if (s < 0) {
        dist[idx] = 0;
        arc[idx] = 0;
        continue;
      }
      const cx = GRID_MIN + (i + 0.5) * GRID_STEP;
      dist[idx] = Math.hypot(seedX[s] - cx, seedY[s] - cy);
      arc[idx] = seedArc[s];
    }
  }
  applySign(dist, contours);
  return { dist, arc };
}

export const SPLINE_GRID = { min: GRID_MIN, max: GRID_MAX, n: GRID_N, step: GRID_STEP };

export function value(x, y, centerX, centerY, freq, field) {
  const contours = (field && field.splineContours) || [];
  if (contours.length === 0 || !field || field._splineExact) {
    return exact(x, y, centerX, centerY, freq, field);
  }
  const key = `${field.splineRevision || 0}`;
  if (field._splineKey !== key || !field._splineDist) {
    const built = buildDistanceField(contours);
    field._splineDist = built.dist;
    field._splineArc = built.arc;
    field._splineKey = key;
  }
  const hit = samplePair(field._splineDist, field._splineArc, x, y);
  if (!hit) return exact(x, y, centerX, centerY, freq, field);
  return fromDistance(hit.signed, hit.arc, field.splineMode, freq);
}
