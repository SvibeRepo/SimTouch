/** Pattern case "drips". Angular gates stretched outward along radius. */
export function value(x, y, centerX, centerY, freq, field) {
  const dx = x - centerX;
  const dy = y - centerY;
  const r = Math.sqrt(dx * dx + dy * dy);
  const angle = Math.atan2(dy, dx);
  const n = Math.max(3, Math.round(freq * 4));
  const gate = Math.max(0, Math.cos(n * angle));
  const hang = Math.sin(r * freq * Math.PI * 2.2);
  return (gate * 2 - 1) * (0.35 + 0.65 * Math.abs(hang));
}
