import { swurl, swurl_applies } from "./swurl.js";

/** Stronger Size smooth than the 0.02 floor. Same as Rust/C++. */
export const SIZE_SMOOTH_MUL = 3.0;

const SIZE_SMOOTH_MIN_RATE = 0.02 / SIZE_SMOOTH_MUL;

/** Half-life in ticks at T-Size Smooth = 1. Same as Rust/C++. */
export const SIZE_SMOOTH_HALF_LIFE_TICKS_MAX =
  Math.log(0.5) / Math.log(1 - SIZE_SMOOTH_MIN_RATE);

/**
 * Temporal Size smooth. `sizeSmooth` 0 snaps.
 * Half-life in ticks is linear in the slider; 1 matches minRate 0.02 / SIZE_SMOOTH_MUL.
 * Same as Rust/C++.
 */
export function smooth_radius(current, target, sizeSmooth) {
  if (!(sizeSmooth > 0)) return target;
  const s = Math.max(0, Math.min(1, sizeSmooth));
  const halfLifeTicks = s * SIZE_SMOOTH_HALF_LIFE_TICKS_MAX;
  const keep = Math.pow(0.5, 1 / halfLifeTicks);
  return current + (target - current) * (1 - keep);
}

/** Min half-life in steps at T-Decay = 1. Same as Rust/C++. */
export const DECAY_HALF_LIFE_TICKS_MIN = 2;

/**
 * T-Decay amount 0..1 → per-step velocity multiply (no dt / TimeStep).
 * amount 0 = none; 1 = half speed in DECAY_HALF_LIFE_TICKS_MIN steps.
 * Formula: mult = 0.5^(amount / N_min). Same as Rust/C++.
 */
export function decay_mult(amount) {
  const a = Math.max(0, Math.min(1, Number(amount) || 0));
  if (!(a > 0)) return 1;
  const halfLifeTicks = DECAY_HALF_LIFE_TICKS_MIN / a;
  return Math.pow(0.5, 1 / halfLifeTicks);
}

/** applyTurbulence moved unchanged from TurbulenceField. */
export function force(field, position, velocity, dt, particleIndex, system) {
    const [x, y] = position;
    const [vx, vy] = velocity;

    // T-Decay amount → tick half-life (no dt). T-Decay B/W hard-gates
    // black/white; 0 applies everywhere.
    const amount = Math.max(0, Math.min(1, Number(field.decayRate) || 0));
    const mult = decay_mult(amount);
    const decaySign = field.decaySign !== undefined ? field.decaySign : 0;
    let newVx = vx;
    let newVy = vy;
    if (amount > 0 && mult < 1) {
      let applyDecay = decaySign === 0;
      if (!applyDecay) {
        const nDecay = field.noise2D(x, y, field.time, true);
        const onWhite = nDecay > 0;
        applyDecay = decaySign > 0 ? onWhite : !onWhite;
      }
      if (applyDecay) {
        newVx = vx * mult;
        newVy = vy * mult;
      }
    }

    const fieldStrength =
      field.fieldStrength !== undefined ? field.fieldStrength : field.strength;
    const populateOn = !!field.affectPopulate;
    const positionOn = !!field.affectPosition;
    const swurlOn = !!field.affectSwurl && (Number(field.swurl) || 0) > 0;
    // Even if strength is low, still process scale field, particle size, or swurl
    if (
      Math.abs(field.strength) < 0.001 &&
      Math.abs(fieldStrength) < 0.001 &&
      !field.affectScale &&
      !swurlOn
    ) {
      return [newVx, newVy];
    }

    try {
      // APPLY DIRECTION BIAS FIRST - this should work in either mode
      // Scale direction bias by strength and apply it consistently
      if ((field.directionBias[0] !== 0 || field.directionBias[1] !== 0) && (positionOn || populateOn)) {
        newVx += field.directionBias[0] * field.strength * dt;
        newVy += field.directionBias[1] * field.strength * dt;
      }

      // pullReshape bends the sample inside applyContrast. T-Pos B/W (signed
      // pullFactor) steers along the gradient. Classic Drop
      // normalizes every slope into a full shove, including the faint surface,
      // so the shove runs only where a ripple is present.
      const n1 = field.noise2D(x, y, field.time, true);
      const pullForce = field.pullFactor;
      const style = String(field.patternStyle || "checkerboard").toLowerCase().replace(/\s+/g, "");
      let onRipple = true;
      if (style === "classicdrop") {
        const { nx, ny } = field._getCorrectedNoiseCoordinates(x, y);
        const [px, py, cx, cy] = field.processCoordinates(nx, ny, field.time);
        onRipple = field.pattern_value(style, px, py, cx, cy) > 0.08;
      }

      // Position and Populate are exclusive in the UI. If both leak on, Populate wins.
      const runPopulate = populateOn && pullForce !== 0;
      const runPosition = !populateOn && positionOn && onRipple && pullForce !== 0;
      if (populateOn && system) {
        if (!system._populateOnWhite || system._populateOnWhite.length < system.numParticles) {
          system._populateOnWhite = new Uint8Array(system.numParticles | 0);
        }
        const onWhite = typeof field.populateOnWhite === "function"
          ? field.populateOnWhite(x, y, n1)
          : n1 > 0;
        system._populateOnWhite[particleIndex] = onWhite ? 1 : 0;
      }
      if (runPopulate || runPosition) {
        // Positive T-Pos B/W: toward white. Negative: away from white.
        // Shove is |T-Pos B/W| * T-Pos Sens (strength). Zero applies no shove.
        // Fill is a flat disk, so its picture has no slope except the outline.
        // T-Pos B/W follows the distance to the shape instead, the same reach a
        // noise slope has across the field. The picture stays the crisp fill.
        const useFill = style === "spline" && field.splineMode === "fill"
          && typeof field.fillPullSample === "function";
        const at = (sx, sy) => useFill
          ? field.fillPullSample(sx, sy, field.time)
          : field.noise2D(sx, sy, field.time, true);
        const epsilon = 0.01;
        const here = at(x, y);
        const nx = at(x + epsilon, y);
        const ny = at(x, y + epsilon);
        const gradX = (nx - here) / epsilon;
        const gradY = (ny - here) / epsilon;
        const gradMag = Math.sqrt(gradX * gradX + gradY * gradY);
        if (gradMag > 0.001) {
          let apply = true;
          if (runPopulate) {
            // Patterns: phase sample > 0 is the bright side. Spline fill: inside
            // the shape (signed < 0). Positive pull climbs from outside only;
            // negative push runs only while on white.
            const onWhite = system._populateOnWhite[particleIndex] === 1;
            apply = pullForce > 0 ? !onWhite : onWhite;
          }
          if (apply) {
            const sign = pullForce > 0 ? 1 : -1;
            const pullStrength = Math.abs(pullForce) * field.strength;
            newVx += (sign * gradX / gradMag) * pullStrength * dt;
            newVy += (sign * gradY / gradMag) * pullStrength * dt;
          }
        }
      }

      if (swurlOn && swurl_applies(n1 > 0, field.swurlSign)) {
        [newVx, newVy] = swurl(
          newVx,
          newVy,
          x,
          y,
          field.time,
          dt,
          field.swurl,
          field.swurlSize
        );
      }

      // Apply velocity scaling if enabled - works the same in either mode
      if (field.scaleField) {
        // Phase sample is bipolar; tone is [0,1] (Rust force.rs / C++).
        // Raw (n1 - 0.5) zeros black at high T-Field Sens.
        // T-Field B/W 0 lifts both extremes. Any other value is the signed
        // gain: + white faster / black slower, − the reverse, magnitude kept.
        const n1 = field.noise2D(x, y, field.time, true);
        const t = Math.max(0, Math.min(1, (n1 + 1) * 0.5));
        const fieldSign = field.fieldSign !== undefined ? field.fieldSign : 1;
        const dev = t - 0.5;
        const shaped = fieldSign === 0 ? Math.abs(dev) : dev * fieldSign;
        const scaleFactorField = 1.0 + shaped * fieldStrength * 0.1;
        newVx *= scaleFactorField;
        newVy *= scaleFactorField;
      }

      // Apply particle radius scaling if enabled - works the same in either mode
      if (field.affectScale && system?.particleRadii) {
        // Now uses normalized coordinate processing
        const n1 = field.noise2D(x, y, field.time, true);

        const tone = Math.max(0, Math.min(1, n1));
        const finalSize =
          field.minScale + tone * (field.maxScale - field.minScale);

        // Temporal Size smooth (0 = snap). Same mapping as Rust/C++.
        system.particleRadii[particleIndex] = smooth_radius(
          system.particleRadii[particleIndex],
          finalSize,
          field.sizeSmooth ?? 0
        );
        if (field.tick.GetTick() && field.db) {
          console.log("Particle sizes:", system.particleRadii[0], system.particleRadii[1], system.particleRadii[2], system.particleRadii[3], system.particleRadii[4]);
        }
      }
    } catch (err) {
      console.error("Error in turbulenceField.applyTurbulence:", err);
    }

    return [newVx, newVy];
  }

/** Short-range separate for on-white particles. Uses the mask from force(). */
export function populate_spread(field, system, dt) {
  if (!field?.affectPopulate || !system?.particles) return;
  const gain = Math.abs(field.strength) * 0.25 * dt;
  if (gain < 1e-8) return;
  const n = system.numParticles | 0;
  if (n < 2) return;
  const onWhite = system._populateOnWhite;
  if (!onWhite || onWhite.length < n) return;
  const range = Math.max((system.particleRadius ?? 0.01) * 2.5, 1e-4);
  const range2 = range * range;
  const gridN = Math.max(8, Math.min(48, Math.ceil(1 / range)));
  const bins = new Array(gridN * gridN);
  for (let b = 0; b < bins.length; b++) bins[b] = [];
  const px = system.particles;
  for (let i = 0; i < n; i++) {
    if (!onWhite[i]) continue;
    const x = px[i * 2];
    const y = px[i * 2 + 1];
    const cx = Math.min(gridN - 1, Math.max(0, Math.floor(x * gridN)));
    const cy = Math.min(gridN - 1, Math.max(0, Math.floor(y * gridN)));
    bins[cy * gridN + cx].push(i);
  }
  const vx = system.velocitiesX;
  const vy = system.velocitiesY;
  const neighborStartX = (cx, sameRow) => (sameRow ? cx : Math.max(0, cx - 1));
  for (let cy = 0; cy < gridN; cy++) {
    for (let cx = 0; cx < gridN; cx++) {
      const cellA = bins[cy * gridN + cx];
      if (!cellA.length) continue;
      for (let ny = cy; ny <= cy + 1 && ny < gridN; ny++) {
        for (let nx = neighborStartX(cx, ny === cy); nx <= cx + 1 && nx < gridN; nx++) {
          const cellB = bins[ny * gridN + nx];
          if (!cellB.length) continue;
          const same = cellA === cellB;
          for (let ai = 0; ai < cellA.length; ai++) {
            const i = cellA[ai];
            const bj0 = same ? ai + 1 : 0;
            for (let bj = bj0; bj < cellB.length; bj++) {
              const j = cellB[bj];
              const dx = px[j * 2] - px[i * 2];
              const dy = px[j * 2 + 1] - px[i * 2 + 1];
              const d2 = dx * dx + dy * dy;
              if (d2 < 1e-12 || d2 > range2) continue;
              const d = Math.sqrt(d2);
              const push = (1 - d / range) * gain;
              const nxv = dx / d;
              const nyv = dy / d;
              vx[i] -= nxv * push;
              vy[i] -= nyv * push;
              vx[j] += nxv * push;
              vy[j] += nyv * push;
            }
          }
        }
      }
    }
  }
}
