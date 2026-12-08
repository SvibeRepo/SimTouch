/** Pattern case "pores". Soft blobs from inverted Worley F1. */
import { poresValue, worley } from "./worley.js";

export function value(x, y, centerX, centerY, freq, field) {
  const time = field?.time ?? 0;
  const speed = field?.speed ?? 0;
  const { f1, cellSize } = worley(x, y, centerX, centerY, freq, time, speed, false);
  return poresValue(f1, cellSize);
}
