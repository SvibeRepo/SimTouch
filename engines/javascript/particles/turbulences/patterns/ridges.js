/** Shared warped sine ridges. Not a menu pattern. */

function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / Math.max(edge1 - edge0, 1e-6)));
  return t * t * (3 - 2 * t);
}

/**
 * Fat organic tubes: two warp octaves, then a wide dark ridge.
 * @returns value in about [-1, 1], low on the tube.
 */
export function ridges(x, y, freq, spiralMix = 0) {
  const f = Math.max(freq, 0.25);
  let u = x * f;
  let v = y * f;
  u += 0.55 * Math.sin(v * 1.7);
  v += 0.55 * Math.sin(u * 1.3);
  u += 0.28 * Math.sin(v * 3.1 + 1.2);
  if (spiralMix !== 0) {
    const angle = Math.atan2(y - 0.5, x - 0.5);
    u += spiralMix * angle * 0.15 * f;
  }
  const wave = Math.sin(u * Math.PI);
  // Wide dark band around wave = 0.
  const band = 1 - smoothstep(0.0, 0.45, Math.abs(wave));
  return 1 - 2 * band;
}
