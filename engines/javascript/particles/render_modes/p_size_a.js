/**
 * Radius on Turb Size B/W axis → theme level, then Sensitivity contrast.
 * Slider 0.5 is the straight map. 0 flattens to mid gray. 1 clips the outer
 * quarters of the B–W span. The midpoint stays 0.5 at every slider position.
 * `rendering.maxDensity` is the 0–1 gain, not the brightness divisor.
 */
function sizeContrast(tone, gain) {
  const g = Number.isFinite(gain) ? Math.min(1, Math.max(0, gain)) : 0.5;
  const amount = g * 2;
  return Math.min(1, Math.max(0, 0.5 + (tone - 0.5) * amount));
}

export function compute(ctx, particleSystem, count) {
  const turb = ctx.simParams?.turbulence;
  const minScale = Number(turb?.minScale);
  const maxScale = Number(turb?.maxScale);
  const lo = Number.isFinite(minScale) ? minScale : 0.008;
  const hi = Number.isFinite(maxScale) ? maxScale : 0.04;
  const span = hi - lo;
  const gain = ctx.simParams?.rendering?.maxDensity;
  const fallback =
    particleSystem.particleRadius ??
    ctx.simParams?.simulation?.particleRadius ??
    0.01;
  const radii = particleSystem.particleRadii;

  if (!(Math.abs(span) > 1e-8)) {
    ctx.targetValues.fill(0.5, 0, count);
    return;
  }

  for (let i = 0; i < count; i++) {
    const r = radii && radii[i] > 0 ? radii[i] : fallback;
    const tone = Math.min(1, Math.max(0, (r - lo) / span));
    ctx.targetValues[i] = sizeContrast(tone, gain);
  }
}
