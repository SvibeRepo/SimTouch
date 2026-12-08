import assert from "node:assert/strict";
import test from "node:test";
import { value as pores } from "./pores.js";
import { value as stipple } from "./stipple.js";
import { value as membrane } from "./membrane.js";
import { value as maze } from "./maze.js";
import { value as fingerprint } from "./fingerprint.js";
import { value as urchin } from "./urchin.js";
import { value as drips } from "./drips.js";
import { value as grain } from "./grain.js";
import { value as helix } from "./helix.js";
import { value as dendrite } from "./dendrite.js";
import { value as nodes } from "./nodes.js";

const field = { time: 0, speed: 1 };
const pts = [
  [0.5, 0.5],
  [0.62, 0.5],
  [0.7, 0.7],
  [0.35, 0.65],
];

/** Expected floats for Rust parity (freq noted per pattern). */
const EXPECTED = {
  pores: {
    freq: 2,
    values: [-0.20208153, -0.43003496, -0.89135339, -0.31386833],
    fn: pores,
  },
  stipple: {
    freq: 4,
    // Include a near-seed peak so the table is not all walls.
    pts: [
      [0.95, 0.6875],
      [1.0, 0.6875],
      [0.5, 0.5],
      [0.2, 0.2],
    ],
    values: [0.98360381, 0.08759639, -1, -1],
    fn: stipple,
  },
  membrane: {
    freq: 2,
    values: [-0.41926124, -0.41849885, -0.43293621, -0.43999462],
    fn: membrane,
  },
  maze: {
    freq: 2,
    values: [1, 1, 0.21836584, 1],
    fn: maze,
  },
  fingerprint: {
    freq: 2,
    values: [-1, 1, 1, -0.92492336],
    fn: fingerprint,
  },
  urchin: {
    freq: 2,
    values: [0, 0.48, 1, 0.84852814],
    fn: urchin,
  },
  drips: {
    freq: 2,
    values: [0.35, 0.99748685, 0.80162119, 0.48504749],
    fn: drips,
  },
  grain: {
    freq: 2,
    values: [1, -0.97624378, 0.32444046, -0.41062997],
    fn: grain,
  },
  helix: {
    freq: 2,
    values: [-1, -1, -0.5856241, -0.06709428],
    fn: helix,
  },
  dendrite: {
    freq: 2,
    values: [0, -0.31543918, -0.40866402, -0.31541905],
    fn: dendrite,
  },
  nodes: {
    freq: 2,
    values: [0, 0.12409958, -1, -0.69098301],
    fn: nodes,
  },
};

for (const [name, spec] of Object.entries(EXPECTED)) {
  test(`${name} samples match locked floats and stay in range`, () => {
    const samplePts = spec.pts || pts;
    for (let i = 0; i < 4; i++) {
      const [x, y] = samplePts[i];
      const v = spec.fn(x, y, 0.5, 0.5, spec.freq, field);
      assert.ok(v >= -1.05 && v <= 1.05, `${name}[${i}] out of range: ${v}`);
      assert.ok(
        Math.abs(v - spec.values[i]) < 1e-5,
        `${name}[${i}]: ${v} vs ${spec.values[i]}`
      );
    }
  });
}
