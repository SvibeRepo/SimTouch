/** Pattern case "membrane". Foam walls plus interior stipple. */
import { foamValue, stippleValue, worley } from "./worley.js";

function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function value(x, y, centerX, centerY, freq, field) {
  const time = field?.time ?? 0;
  const speed = field?.speed ?? 0;
  const { f1, f2, cellSize, hash } = worley(x, y, centerX, centerY, freq, time, speed, true);
  const foam = foamValue(f1, f2, cellSize);
  const dots = stippleValue(f1, cellSize, hash);
  // Dots only inside cells; fade out toward the wall (low foam).
  const interior = smoothstep(-0.6, 0.2, foam);
  const dots01 = (dots + 1) * 0.5;
  const foam01 = (foam + 1) * 0.5;
  const mixed = foam01 * (1 - 0.55 * interior) + dots01 * 0.55 * interior;
  return mixed * 2 - 1;
}
