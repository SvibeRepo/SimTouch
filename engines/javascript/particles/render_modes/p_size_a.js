/** Radius on Turb Size B/W axis → theme level. Recovers turb size tone. */
export function compute(ctx, particleSystem, count) {
  const turb = ctx.simParams?.turbulence;
  const minScale = Number(turb?.minScale);
  const maxScale = Number(turb?.maxScale);
  const lo = Number.isFinite(minScale) ? minScale : 0.008;
  const hi = Number.isFinite(maxScale) ? maxScale : 0.03;
  const span = hi - lo;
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
    const tone = (r - lo) / span;
    ctx.targetValues[i] = Math.min(1, Math.max(0, tone));
  }
}
