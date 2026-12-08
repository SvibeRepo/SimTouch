/** Pattern case "stipple". Sharp Worley F1 peaks with hash-varied radius. */
import { stippleValue, worley } from "./worley.js";

export function value(x, y, centerX, centerY, freq, field) {
  const time = field?.time ?? 0;
  const speed = field?.speed ?? 0;
  const { f1, cellSize, hash } = worley(x, y, centerX, centerY, freq, time, speed, false);
  return stippleValue(f1, cellSize, hash);
}
