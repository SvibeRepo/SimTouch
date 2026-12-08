/** Pattern case "fingerprint". Spiral ridges with a stipple core. */
import { ridges } from "./ridges.js";
import { stippleValue, worley } from "./worley.js";

export function value(x, y, centerX, centerY, freq, field) {
  const time = field?.time ?? 0;
  const speed = field?.speed ?? 0;
  const dx = x - centerX;
  const dy = y - centerY;
  const r = Math.sqrt(dx * dx + dy * dy);
  const ridge = ridges(x, y, freq, 1);
  if (r < 0.12) {
    const { f1, cellSize, hash } = worley(x, y, centerX, centerY, freq * 2.5, time, speed, false);
    const dots = stippleValue(f1, cellSize, hash);
    const t = r / 0.12;
    return ridge * t + dots * (1 - t);
  }
  return ridge;
}
