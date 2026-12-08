/** Shared Worley (cellular) distances. Not a menu pattern. */

/** Integer hash with unsigned >>> mix — same bit pattern on Rust. */
export function hash2(ix, iy) {
  let n = (Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return n >>> 0;
}

function jitter01(h) {
  return (h & 1023) / 1023;
}

function remapJitter(t) {
  return 0.2 + t * 0.6;
}

/**
 * Nearest and second-nearest feature distances in pattern space.
 * @param {boolean} radialMap — quadratic radial stretch (foam / membrane).
 */
export function worley(x, y, cx, cy, freq, time, speed, radialMap = false) {
  const cellSize = 1.6 / Math.max(freq, 0.25);
  let sx = x;
  let sy = y;
  if (radialMap) {
    const dx = x - cx;
    const dy = y - cy;
    const r = Math.sqrt(dx * dx + dy * dy);
    sx = cx + dx * r;
    sy = cy + dy * r;
  }

  const gx = Math.floor(sx / cellSize);
  const gy = Math.floor(sy / cellSize);
  const drift = 0.2 * Math.sin(time * speed);

  let f1Sq = Infinity;
  let f2Sq = Infinity;
  let nearestHash = 0;

  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const ix = gx + ox;
      const iy = gy + oy;
      const h = hash2(ix, iy);
      const jx = remapJitter(jitter01(h));
      const jy = remapJitter(jitter01(h >>> 10));
      const px = (ix + jx + drift) * cellSize;
      const py = (iy + jy + drift) * cellSize;
      const ddx = sx - px;
      const ddy = sy - py;
      const dSq = ddx * ddx + ddy * ddy;
      if (dSq < f1Sq) {
        f2Sq = f1Sq;
        f1Sq = dSq;
        nearestHash = h;
      } else if (dSq < f2Sq) {
        f2Sq = dSq;
      }
    }
  }

  return {
    f1: Math.sqrt(f1Sq),
    f2: Math.sqrt(f2Sq),
    cellSize,
    hash: nearestHash,
  };
}

export function foamValue(f1, f2, cellSize) {
  const t = Math.min(1, Math.max(0, (f2 - f1) / cellSize));
  return t * 2 - 1;
}

export function poresValue(f1, cellSize) {
  const t = Math.min(1, Math.max(0, 1 - f1 / cellSize));
  return t * 2 - 1;
}

/** Sharp dots from a tight F1 peak; radius varies with cell hash. */
export function stippleValue(f1, cellSize, hash) {
  const radius = (0.12 + ((hash >>> 20) & 1023) / 1023 * 0.18) * cellSize;
  const t = Math.min(1, Math.max(0, 1 - f1 / Math.max(radius, 1e-6)));
  const peak = t * t * (3 - 2 * t);
  return peak * 2 - 1;
}
