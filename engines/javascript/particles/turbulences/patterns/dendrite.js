/** Pattern case "dendrite". Branching radial ridges plus outer stipple. */
import { stippleValue, worley } from "./worley.js";

export function value(x, y, centerX, centerY, freq, field) {
  const time = field?.time ?? 0;
  const speed = field?.speed ?? 0;
  const dx = x - centerX;
  const dy = y - centerY;
  const r = Math.sqrt(dx * dx + dy * dy);
  const angle = Math.atan2(dy, dx);
  const base = Math.max(3, Math.round(freq * 3));
  const branches = base + Math.floor(r * freq * 8);
  const ridge = Math.cos(branches * angle + r * freq * 6);
  const tube = 1 - Math.min(1, Math.abs(ridge) / 0.55);
  const core = (1 - 2 * tube) * Math.min(1, r * 5);
  if (r > 0.22) {
    const { f1, cellSize, hash } = worley(x, y, centerX, centerY, freq * 2, time, speed, false);
    const dots = stippleValue(f1, cellSize, hash);
    const t = Math.min(1, (r - 0.22) / 0.18);
    return core * (1 - t) + dots * t;
  }
  return core;
}
