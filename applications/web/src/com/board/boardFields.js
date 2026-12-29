// js path under the lab params -> kParamRegistry index (fields.json cpp column,
// plus lattice and paint rows the 3.4C session actually reads).
export const cppByPath = {
  "gravity.directionX": 80,
  "gravity.directionY": 81,
  // 0=none 1=buoyancy 2=weights (encodeControl maps stem strings).
  "gravity.mode": 82,
  "gravity.cycleSpeed": 84,
  "gravity.cycleSpread": 85,
  "simulation.velocityDamping": 51,
  "simulation.timeStep": 54,
  "simulation.timeScale": 50,
  "simulation.maxVelocity": 52,
  "simulation.particleCount": 53,
  "simulation.particleRadius": 55,
  "simulation.restDensity": 56,
  "simulation.picFlipRatio": 57,
  "simulation.velocityThreshold": 58,
  "simulation.positionThreshold": 59,
  "smoothing.rateIn": 142,
  "smoothing.rateOut": 143,
  "boundary.damping": 73,
  "collision.gridSizeCollision": 91,
  "collision.repulsion": 92,
  "collision.particleRestitution": 93,
  "collision.damping": 94,
  // Lab settle toggles → suit registry (must stay in sync with sim_config.h).
  "collision.contactDampEnabled": 95,
  "collision.corrCapEnabled": 96,
  "collision.gravitySinkEnabled": 97,
  "boundary.mode": 70,
  "boundary.shape": 71,
  "boundary.restitution": 74,
  "boundary.repulsion": 75,
  "boundary.scale": 72,
  "turbulence.strength": 100,
  "turbulence.scale": 160,
  "turbulence.speed": 161,
  "turbulence.rotation": 101,
  "turbulence.rotationSpeed": 102,
  "turbulence.pullFactor": 103,
  "turbulence.decayRate": 110,
  "turbulence.decaySign": 231,
  "turbulence.patternFrequency": 115,
  "turbulence.patternStyle": 109,
  "turbulence.phase": 157,
  "turbulence.phaseSpeed": 158,
  "turbulence.blurAmount": 159,
  "turbulence.contrast": 113,
  "turbulence.separation": 116,
  "turbulence.domainWarp": 117,
  "turbulence.domainWarpSpeed": 118,
  "turbulence.symmetryAmount": 119,
  "turbulence.minScale": 107,
  "turbulence.biasStrength": 114,
  "turbulence.directionBiasX": 111,
  "turbulence.directionBiasY": 112,
  "turbulence.affectPosition": 104,
  "turbulence.affectPopulate": 229,
  "turbulence.affectScale": 106,
  "turbulence.scaleField": 105,
  "turbulence.affectSwurl": 232,
  "turbulence.swurl": 233,
  "turbulence.swurlSize": 234,
  "turbulence.swurlSign": 235,
  "turbulence.fieldStrength": 168,
  "turbulence.fieldSign": 108,
  "turbulence.maxScale": 169,
  "turbulence.sizeSmooth": 230,
  "rendering.cellMode": 140,
  "rendering.outputClass": 167,
  "rendering.liquid": 242,
  "rendering.melt": 243,
  "rendering.liquidDiv": 244,
  "rendering.liquidExpand": 219,
  "rendering.maxDensity": 141,
  "colors.gradientPreset": 146,
  "colors.gradientInvert": 214,
  "colors.gridBackgroundColor": 209,
  "turbulence.patternOffsetX": 163,
  "turbulence.patternOffsetY": 164,
  "particleRenderer.opacity": 153,
  "gridSpecs.targetCellCount": 144,
  "gridSpecs.gap": 145,
  "gridSpecs.aspectRatio": 147,
  "gridSpecs.scale": 148,
  "gridSpecs.allowCut": 149,
  "gridSpecs.centerOffsetX": 150,
  "gridSpecs.centerOffsetY": 151,
  "shadow.shadowIntensity": 154,
  "shadow.shadowThreshold": 155,
  "shadow.blurAmount": 156,
  // Board-only perf gates (Com → Board perf). Not lab simParams.
  "boardPerf.collPeriod": 220,
  "boardPerf.collParallel": 221,
  "boardPerf.collCheap": 222,
  "boardPerf.paintStride": 223,
  "boardPerf.substepCap": 224,
  "boardPerf.sizeFast": 225,
  "boardPerf.turbParallel": 226,
  "boardPerf.modeOnce": 227,
  "boardPerf.paintStamp": 228,
  // Organic Behavior. 245..255 then 60..65 (registry indices are u8).
  "organic.behavior": 245,
  "organic.globalForce": 246,
  "organic.globalRadius": 247,
  "organic.Fluid.surfaceTension": 248,
  "organic.Fluid.viscosity": 249,
  "organic.Swarm.cohesion": 250,
  "organic.Swarm.alignment": 251,
  "organic.Swarm.separation": 252,
  "organic.Swarm.maxSpeed": 253,
  "organic.Automata.repulsion": 254,
  "organic.Automata.attraction": 255,
  "organic.Automata.threshold": 60,
  "organic.Chain.linkDistance": 61,
  "organic.Chain.linkStrength": 62,
  "organic.Chain.alignment": 63,
  "organic.Chain.branchProb": 64,
  "organic.Chain.maxLinks": 65,
};

// Connect / product defaults — must match C++ SimConfig and Com → Board perf labels.
export const BOARD_PERF_INDEX_BY_KEY = {
  period: 220,
  parallel: 221,
  cheap: 222,
  stride: 223,
  substeps: 224,
  sizeFast: 225,
  turbPar: 226,
  modeOnce: 227,
  stamp: 228,
};

export const BOARD_PERF_KEY_BY_INDEX = Object.fromEntries(
  Object.entries(BOARD_PERF_INDEX_BY_KEY).map(([key, index]) => [index, key])
);

export const BOARD_PERF_DEFAULTS = {
  period: 2,
  parallel: 0,
  cheap: 0,
  stride: 1,
  substeps: 4,
  sizeFast: 0,
  turbPar: 1,
  modeOnce: 0,
  stamp: 0,
};

// Same stems and order as JS/Rust/C++ pattern_value (registry 109).
export const PATTERN_NAMES = [
  "checkerboard",
  "waves",
  "spiral",
  "grid",
  "circles",
  "diamonds",
  "ripples",
  "dots",
  "water",
  "classicdrop",
  "cells",
  "voronoi",
  "fractal",
  "vortex",
  "bubbles",
  "spline",
  "pores",
  "stipple",
  "membrane",
  "maze",
  "fingerprint",
  "urchin",
  "drips",
  "grain",
  "helix",
  "dendrite",
  "nodes",
];

const patternStyle = Object.fromEntries(PATTERN_NAMES.map((name, i) => [name, i]));

const organicBehavior = {
  none: 0,
  fluid: 1,
  swarm: 2,
  automata: 3,
  chain: 4,
};

const ORGANIC_BEHAVIOR_NAMES = ["None", "Fluid", "Swarm", "Automata", "Chain"];

const cellMode = {
  "--- NOISE ---": 0,
  Proximity: 1,
  Velocity: 2,
  Pressure: 3,
  Collision: 4,
  ProximityB: 5,
  Density: 6,
  Vorticity: 7,
  Overlap: 8,
  // Lab-only neighbour-weighted velocity; board registry tops out at Overlap for cells.
  // Map to shared Velocity so hello/encode does not drop the row.
  VelocityC: 2,
  // Same id as lab GridField / Rust MODE_SIZE_A / C++ GRID_MODE_SIZE_A.
  SizeA: 10,
};

function rgb01To565(rgb) {
  if (!Array.isArray(rgb) || rgb.length < 3) return undefined;
  const r = Math.round(Math.max(0, Math.min(1, Number(rgb[0]) || 0)) * 31);
  const g = Math.round(Math.max(0, Math.min(1, Number(rgb[1]) || 0)) * 63);
  const b = Math.round(Math.max(0, Math.min(1, Number(rgb[2]) || 0)) * 31);
  return (r << 11) | (g << 5) | b;
}

export function encodeControl(path, value) {
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (path === "colors.gridBackgroundColor") return rgb01To565(value);
  if (typeof value !== "string") return undefined;
  if (path === "colors.gradientPreset") {
    const m = /^c(\d+)$/i.exec(value.trim());
    if (!m) return 0;
    return Math.max(0, Math.min(10, Number(m[1])));
  }
  if (path === "turbulence.patternStyle") {
    return patternStyle[value.toLowerCase().replace(/\s+/g, "")];
  }
  if (path === "rendering.cellMode") {
    const key = Object.keys(cellMode).find((name) => name.toLowerCase() === value.toLowerCase());
    return key === undefined ? undefined : cellMode[key];
  }
  if (path === "rendering.outputClass") return value === "particle" ? 1 : 0;
  if (path === "rendering.liquid") return value === true || value === 1 || value === "1" ? 1 : 0;
  if (path === "rendering.liquidDiv") {
    if (value === 16 || value === "16" || value === "1/16") return 16;
    if (value === 8 || value === "8" || value === "1/8") return 8;
    if (value === 4 || value === "4" || value === "1/4") return 4;
    const n = Number(value);
    if (n === 16) return 16;
    if (n === 8) return 8;
    return 4;
  }
  if (path === "rendering.liquidExpand") {
    if (value === 6 || value === "6" || value === "1/16") return 6;
    if (value === 13 || value === "13" || value === "1/8") return 13;
    if (value === 25 || value === "25" || value === "1/4") return 25;
    if (value === 50 || value === "50" || value === "1/2") return 50;
    if (value === 75 || value === "75" || value === "3/4") return 75;
    if (value === 100 || value === "100" || value === "1") return 100;
    const n = Number(value);
    if (n === 6 || n === 13 || n === 25 || n === 50 || n === 75) return n;
    return 100;
  }
  if (path === "boundary.mode") {
    if (value === "BOUNCE") return 0;
    if (value === "WARP") return 1;
  }
  if (path === "boundary.shape") {
    if (value === "CIRCULAR" || value === "Circular") return 0;
    if (value === "RECTANGULAR" || value === "Rectangular") return 1;
  }
  if (path === "gravity.mode") {
    const key = String(value).toLowerCase();
    if (key === "none" || key === "0") return 0;
    if (key === "buoyancy" || key === "1") return 1;
    if (key === "weights" || key === "2") return 2;
    return 0;
  }
  if (path === "organic.behavior") {
    const key = String(value).toLowerCase();
    if (Object.prototype.hasOwnProperty.call(organicBehavior, key)) return organicBehavior[key];
    const n = Number(value);
    if (Number.isFinite(n)) return Math.max(0, Math.min(4, Math.round(n)));
    return 0;
  }
  return undefined;
}

export function decodeControl(path, value) {
  if (path === "colors.gradientPreset") {
    const i = Math.max(0, Math.min(10, Math.round(Number(value))));
    return `c${i}`;
  }
  if (path === "colors.gridBackgroundColor") {
    const v = Math.round(Number(value)) & 0xffff;
    const r = ((v >> 11) & 31) / 31;
    const g = ((v >> 5) & 63) / 63;
    const b = (v & 31) / 31;
    return [r, g, b];
  }
  if (path === "turbulence.patternStyle") {
    const i = Math.round(Number(value));
    return PATTERN_NAMES[i];
  }
  if (path === "rendering.cellMode") {
    const i = Math.round(Number(value));
    return Object.keys(cellMode).find((name) => cellMode[name] === i);
  }
  if (path === "rendering.outputClass") return value !== 0 ? "particle" : "cell";
  if (path === "boundary.mode") return value === 1 ? "WARP" : "BOUNCE";
  if (path === "boundary.shape") return value === 1 ? "RECTANGULAR" : "CIRCULAR";
  if (path === "gravity.mode") {
    const i = Math.round(Number(value));
    if (i === 1) return "buoyancy";
    if (i === 2) return "weights";
    return "none";
  }
  if (path === "organic.behavior") {
    const i = Math.max(0, Math.min(4, Math.round(Number(value))));
    return ORGANIC_BEHAVIOR_NAMES[i];
  }
  return value;
}
