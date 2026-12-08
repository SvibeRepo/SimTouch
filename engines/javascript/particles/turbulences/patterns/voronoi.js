/** Pattern case "voronoi". Worley foam walls (F2 − F1), radial cell density. */
import { foamValue, worley } from "./worley.js";

export function value(x, y, centerX, centerY, freq, field) {
  const time = field?.time ?? 0;
  const speed = field?.speed ?? 0;
  const { f1, f2, cellSize } = worley(x, y, centerX, centerY, freq, time, speed, true);
  return foamValue(f1, f2, cellSize);
}
