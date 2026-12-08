/** Pattern case "urchin". Radial angular spikes. */
export function value(x, y, centerX, centerY, freq, field) {
  const dx = x - centerX;
  const dy = y - centerY;
  const r = Math.sqrt(dx * dx + dy * dy);
  const angle = Math.atan2(dy, dx);
  const n = Math.max(3, Math.round(freq * 4));
  const spokes = Math.cos(n * angle);
  const envelope = Math.min(1, r * 4);
  return spokes * envelope;
}
