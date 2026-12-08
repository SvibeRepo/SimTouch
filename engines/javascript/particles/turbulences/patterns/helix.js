/** Pattern case "helix". Dots along an Archimedean spiral. */
export function value(x, y, centerX, centerY, freq, field) {
  const dx = x - centerX;
  const dy = y - centerY;
  const r = Math.sqrt(dx * dx + dy * dy);
  const angle = Math.atan2(dy, dx);
  const turns = Math.max(2, freq * 2);
  const a = 0.45 / (turns * Math.PI * 2);
  const theta = angle + Math.PI;
  const k = Math.round(Math.max(0, r / (a * Math.PI * 2) - theta / (Math.PI * 2)));
  const targetR = a * (theta + Math.PI * 2 * k);
  const armDist = Math.abs(r - targetR);
  const along = Math.sin(angle * turns * 6);
  const peak = Math.max(0, 1 - armDist / 0.035);
  const beads = peak * peak * (0.5 + 0.5 * along);
  return beads * 2 - 1;
}
