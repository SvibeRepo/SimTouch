/** Pattern case "maze". Fat organic tubes from warped sine ridges. */
import { ridges } from "./ridges.js";

export function value(x, y, centerX, centerY, freq, field) {
  return ridges(x, y, freq, 0);
}
