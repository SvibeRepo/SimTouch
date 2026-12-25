/** Phase-warp timing curves for the pulse modulator. */

export const TIMING_IDS = Object.freeze([
  "linear",
  "ease",
  "ease-in",
  "ease-out",
  "ease-in-out",
  "expo",
  "expo-out-in",
  "expo-in",
  "expo-out",
]);

export const TIMING_LABELS = Object.freeze({
  linear: { title: "Linear" },
  ease: { title: "Ease" },
  "ease-in": { title: "Ease in" },
  "ease-out": { title: "Ease out" },
  "ease-in-out": { title: "Ease in-out" },
  expo: { title: "Expo" },
  "expo-out-in": { title: "Expo out-in" },
  "expo-in": { title: "Expo in" },
  "expo-out": { title: "Expo out" },
});

const LUT_SIZE = 256;

/** CSS cubic-bezier control points (x1, y1, x2, y2). Endpoints are (0,0) and (1,1). */
const CSS_BEZIERS = Object.freeze({
  ease: [0.25, 0.1, 0.25, 1],
  "ease-in": [0.42, 0, 1, 1],
  "ease-out": [0, 0, 0.58, 1],
  "ease-in-out": [0.42, 0, 0.58, 1],
});

function clamp01(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t;
}

function bezierCoord(t, c1, c2) {
  const u = 1 - t;
  return 3 * u * u * t * c1 + 3 * u * t * t * c2 + t * t * t;
}

function bezierDerivative(t, c1, c2) {
  const u = 1 - t;
  return 3 * u * u * c1 + 6 * u * t * (c2 - c1) + 3 * t * t * (1 - c2);
}

/** Solve cubic-bezier x(t) = x for t in [0,1], then return y(t). */
function sampleCssBezier(x, x1, y1, x2, y2) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;

  let t = x;
  for (let i = 0; i < 8; i++) {
    const currentX = bezierCoord(t, x1, x2);
    const dx = currentX - x;
    if (Math.abs(dx) < 1e-6) break;
    const d = bezierDerivative(t, x1, x2);
    if (Math.abs(d) < 1e-6) break;
    t = clamp01(t - dx / d);
  }

  // Fallback binary search if Newton stalled.
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) * 0.5;
    if (bezierCoord(mid, x1, x2) < x) lo = mid;
    else hi = mid;
  }
  t = (lo + hi) * 0.5;
  return bezierCoord(t, y1, y2);
}

function buildBezierLut([x1, y1, x2, y2]) {
  const lut = new Float32Array(LUT_SIZE + 1);
  for (let i = 0; i <= LUT_SIZE; i++) {
    lut[i] = sampleCssBezier(i / LUT_SIZE, x1, y1, x2, y2);
  }
  lut[0] = 0;
  lut[LUT_SIZE] = 1;
  return lut;
}

function sampleLut(lut, t) {
  const x = clamp01(t) * LUT_SIZE;
  const i = Math.floor(x);
  if (i >= LUT_SIZE) return 1;
  const f = x - i;
  return lut[i] * (1 - f) + lut[i + 1] * f;
}

const BEZIER_LUTS = Object.fromEntries(
  Object.entries(CSS_BEZIERS).map(([id, pts]) => [id, buildBezierLut(pts)])
);

function expoIn(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return Math.pow(2, 10 * (t - 1));
}

function expoOut(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return 1 - Math.pow(2, -10 * t);
}

function expoInOut(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  if (t < 0.5) return 0.5 * Math.pow(2, 20 * t - 10);
  return 1 - 0.5 * Math.pow(2, -20 * t + 10);
}

/** Inverse of expo in-out: leaves start and end quickly, lingers through the middle. */
function expoOutIn(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  if (t < 0.5) return (Math.log2(2 * t) + 10) / 20;
  return (10 - Math.log2(2 * (1 - t))) / 20;
}

/**
 * Warp a linear 0–1 cycle position through a named timing curve.
 * Unknown or missing ids are linear. Endpoints are always 0 and 1.
 */
export function sampleTiming(id, t) {
  const x = clamp01(t);
  switch (id) {
    case "linear":
    case undefined:
    case null:
    case "":
      return x;
    case "ease":
    case "ease-in":
    case "ease-out":
    case "ease-in-out":
      return sampleLut(BEZIER_LUTS[id], x);
    case "expo":
      return expoInOut(x);
    case "expo-out-in":
      return expoOutIn(x);
    case "expo-in":
      return expoIn(x);
    case "expo-out":
      return expoOut(x);
    default:
      return x;
  }
}

/**
 * Warp oscillator phase before sampling a wave.
 *
 * - "pingPong" (sine / triangle / square): run the full curve on each half-cycle
 *   so min→max and max→min both get the same shape.
 * - "cycle" (sawtooth / pulse): warp the whole 0–1 cycle once.
 */
export function warpOscillatorPhase(id, linearPhase, mode = "cycle") {
  const t = clamp01(linearPhase);
  if (mode === "pingPong") {
    const firstHalf = t < 0.5;
    const u = firstHalf ? t * 2 : (t - 0.5) * 2;
    const eased = sampleTiming(id, u);
    return firstHalf ? eased * 0.5 : 0.5 + eased * 0.5;
  }
  return sampleTiming(id, t);
}

export function isKnownTiming(id) {
  return TIMING_IDS.includes(id);
}
