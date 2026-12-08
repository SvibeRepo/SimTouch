import assert from "node:assert/strict";
import test from "node:test";
import { value } from "./voronoi.js";

const field = { time: 0, speed: 1 };
const cx = 0.5;
const cy = 0.5;
const freq = 2;

const samples = [
  [0.5, 0.5],
  [0.62, 0.5],
  [0.7, 0.7],
  [0.35, 0.65],
];

test("voronoi foam samples stay in about [-1, 1]", () => {
  for (const [x, y] of samples) {
    const v = value(x, y, cx, cy, freq, field);
    assert.ok(v >= -1.05 && v <= 1.05, `out of range at (${x},${y}): ${v}`);
  }
});

test("foam wall sample is lower than an interior sample", () => {
  const wall = value(0.1, 0.87, cx, cy, freq, field);
  const interior = value(0.02, 0.0, cx, cy, freq, field);
  assert.ok(wall < interior - 0.2, `wall ${wall} should be below interior ${interior}`);
});

test("export sample floats for Rust parity", () => {
  const out = samples.map(([x, y]) => value(x, y, cx, cy, freq, field));
  assert.equal(out.length, 4);
  // Fixed expected values for Rust; regenerate if the formula changes.
  const expected = [
    -0.27857347,
    -0.26857698,
    -0.35006728,
    -0.37150576,
  ];
  for (let i = 0; i < 4; i++) {
    assert.ok(
      Math.abs(out[i] - expected[i]) < 1e-5,
      `sample ${i}: ${out[i]} vs ${expected[i]}`
    );
  }
  console.log("voronoi samples:", out.map((v) => v.toFixed(8)).join(", "));
});
