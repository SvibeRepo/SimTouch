import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { flattenSvg } from "../../../../../applications/web/src/splines/spline_loader.js";
import { exact, signedDistance, SPLINE_GRID, value as sampled } from "./spline.js";

const value = exact;

const square = [{
  closed: true,
  points: [
    { x: 0.2, y: 0.2 },
    { x: 0.8, y: 0.2 },
    { x: 0.8, y: 0.8 },
    { x: 0.2, y: 0.8 },
  ],
}];

function field(mode) {
  return { splineMode: mode, splineContours: square };
}

test("fill is solid inside and empty just outside the outline", () => {
  assert.equal(value(0.5, 0.5, 0.5, 0.5, 2, field("fill")), 0.5);
  assert.equal(value(0.1, 0.1, 0.5, 0.5, 2, field("fill")), 0);
  const bands = Math.sin(-0.3 * 2 * Math.PI * 0.3);
  assert.ok(Math.abs(0.5 - bands) > 0.05);
});

test("bands are solid inside and ring only outside", () => {
  const freq = 2;
  assert.equal(value(0.5, 0.5, 0.5, 0.5, freq, field("bands")), 0.5);
  const outside = Math.sin(0.15 * freq * Math.PI * 0.3);
  const got = value(0.5, 0.05, 0.5, 0.5, freq, field("bands"));
  assert.ok(Math.abs(got - outside) < 1e-5, `${got} vs ${outside}`);
});

test("along the middle of the bottom edge uses arc length 0.3", () => {
  const freq = 2;
  const expected = Math.sin(0.3 * freq * Math.PI * 0.3);
  const got = value(0.5, 0.2, 0.5, 0.5, freq, field("along"));
  assert.ok(Math.abs(got - expected) < 1e-5, `${got} vs ${expected}`);
  assert.equal(value(0.5, 0.5, 0.5, 0.5, freq, field("along")), 0);
});

test("bands continue outside the unit square the way circles do", () => {
  const f = field("bands");
  const want = exact(1.7, 0.5, 0.5, 0.5, 2, f);
  assert.ok(Math.abs(want) > 0.1, `expected a live ring, got ${want}`);
  const got = sampled(1.7, 0.5, 0.5, 0.5, 2, f);
  assert.ok(Math.abs(got - want) < 0.02, `${got} vs ${want}`);
});

test("sampled square signs match the exact field at every cell center", () => {
  const f = field("bands");
  sampled(0.5, 0.5, 0.5, 0.5, 2, f);
  const { min, n, step } = SPLINE_GRID;
  const dist = f._splineDist;
  assert.ok(dist[Math.floor(n / 2) * n + Math.floor(n / 2)] < 0);
  for (let j = 0; j < n; j++) {
    const y = min + (j + 0.5) * step;
    const row = j * n;
    for (let i = 0; i < n; i++) {
      const x = min + (i + 0.5) * step;
      const want = signedDistance(x, y, f);
      const got = dist[row + i];
      if (want === 0) continue;
      assert.ok((want < 0) === (got < 0), `sign at ${x},${y}: ${got} vs ${want}`);
    }
  }
  assert.ok(signedDistance(0.1, 0.1, f) > 0);
  assert.ok(dist.length === n * n);
});

test("batman distance field builds within 100 ms", () => {
  const svg = readFileSync(new URL("../../../../../applications/web/store/splines/batman.svg", import.meta.url), "utf8");
  const contours = flattenSvg(svg);
  assert.ok(contours.length > 0);
  const f = { splineMode: "bands", splineContours: contours, splineRevision: 1 };
  const start = performance.now();
  sampled(0.5, 0.5, 0.5, 0.5, 2, f);
  const elapsed = performance.now() - start;
  assert.ok(elapsed < 100, `batman rebuild took ${elapsed.toFixed(1)} ms`);
});

test("empty contours and an unknown look return 0", () => {
  assert.equal(value(0.5, 0.5, 0.5, 0.5, 2, { splineMode: "bands", splineContours: [] }), 0);
  assert.equal(value(0.5, 0.5, 0.5, 0.5, 2, { splineMode: "nope", splineContours: square }), 0);
});
