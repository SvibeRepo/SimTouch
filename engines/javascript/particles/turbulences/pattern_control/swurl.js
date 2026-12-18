/** Cheap hash-noise curl. Same stem as Rust and C++. */
const EPS = 0.01;
const DEFAULT_SIZE = 0.2;
/** Slider 10 matches the old slider 5. Same as Rust. */
const GAIN_SCALE = 0.5;

function hash2(ix, iy) {
  let n = Math.imul(ix | 0, 374761393);
  n = (n + Math.imul(iy | 0, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function fade(t) {
  return t * t * (3 - 2 * t);
}

function value_noise(x, y) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = fade(x - x0);
  const ty = fade(y - y0);
  const a = hash2(x0, y0);
  const b = hash2(x0 + 1, y0);
  const c = hash2(x0, y0 + 1);
  const d = hash2(x0 + 1, y0 + 1);
  const u = a + (b - a) * tx;
  const v = c + (d - c) * tx;
  return u + (v - u) * ty;
}

function sample(x, y, size, time) {
  const inv = 1 / Math.max(size, 1e-4);
  return value_noise(x * inv, y * inv + time);
}

/** Unit curl of the swurl field. Flat noise returns [0, 0]. */
export function swurl_curl(x, y, time, size) {
  const eddy = size ?? DEFAULT_SIZE;
  const here = sample(x, y, eddy, time);
  const gx = (sample(x + EPS, y, eddy, time) - here) / EPS;
  const gy = (sample(x, y + EPS, eddy, time) - here) / EPS;
  const cx = gy;
  const cy = -gx;
  const mag = Math.hypot(cx, cy);
  if (mag < 1e-6) return [0, 0];
  return [cx / mag, cy / mag];
}

/**
 * T-Swurl B/W. 0 curls everywhere. Positive only on white (sample > 0).
 * Negative only on black. Same as Rust and T-Decay B/W.
 */
export function swurl_applies(onWhite, sign) {
  const s = Number(sign) || 0;
  if (s === 0) return true;
  return s > 0 ? !!onWhite : !onWhite;
}

/** Add curl * amount * dt. amount 0 leaves velocity unchanged. */
export function swurl(vx, vy, x, y, time, dt, amount, size) {
  const gain = Number(amount) || 0;
  if (!(gain > 0)) return [vx, vy];
  const [cx, cy] = swurl_curl(x, y, time, size ?? DEFAULT_SIZE);
  return [vx + cx * gain * GAIN_SCALE * dt, vy + cy * gain * GAIN_SCALE * dt];
}
