/** Pattern case "nodes". Product of sines — Chladni-like nodal lines. */
export function value(x, y, centerX, centerY, freq, field) {
  const f = Math.max(freq, 0.25);
  const u = (x - centerX) * f * Math.PI * 2;
  const v = (y - centerY) * f * Math.PI * 2;
  const a = Math.sin(u * 2) * Math.sin(v * 3);
  const b = Math.sin(u * 3) * Math.sin(v * 2);
  const c = Math.sin(u * 4 + v) * Math.sin(v * 4 - u) * 0.5;
  const sum = a + b + c;
  return Math.max(-1, Math.min(1, sum));
}
