/** Pattern case "grain". Short strokes stretched on one axis. */
export function value(x, y, centerX, centerY, freq, field) {
  const f = Math.max(freq, 0.25);
  const u = (x - centerX) * f * 14;
  const v = (y - centerY) * f * 3.5;
  const stroke = Math.cos(u + 0.35 * Math.sin(v * 2.1));
  const cross = Math.cos(v * 1.7);
  return stroke * (0.65 + 0.35 * cross);
}
