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

export function value(x, y, centerX, centerY, freq, field) {
  const contours = (field && field.splineContours) || [];
  if (contours.length === 0 || !field || field._splineExact) {
    return exact(x, y, centerX, centerY, freq, field);
  }
  const key = `${field.splineRevision || 0}`;
  if (field._splineKey !== key || !field._splineDist) {
    const dist = new Float32Array(GRID_N * GRID_N);
    const arc = new Float32Array(GRID_N * GRID_N);
    const probe = { splineContours: contours };
    for (let j = 0; j < GRID_N; j++) {
      const py = GRID_MIN + (j + 0.5) * GRID_STEP;
      const row = j * GRID_N;
      for (let i = 0; i < GRID_N; i++) {
        const px = GRID_MIN + (i + 0.5) * GRID_STEP;
        const signed = signedDistance(px, py, probe);
        dist[row + i] = signed;
        const hit = nearest(px, py, contours);
        arc[row + i] = hit ? hit.arc : 0;
      }
    }
    field._splineDist = dist;
    field._splineArc = arc;
    field._splineKey = key;
  }
  const hit = samplePair(field._splineDist, field._splineArc, x, y);
  if (!hit) return exact(x, y, centerX, centerY, freq, field);
  return fromDistance(hit.signed, hit.arc, field.splineMode, freq);
}
