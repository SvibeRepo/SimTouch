import assert from "node:assert/strict";
import test from "node:test";
import { SIZE_SMOOTH_MUL, smooth_radius } from "./force.js";

function ticksToHalf(sizeSmooth) {
  let radius = 0;
  const target = 1;
  let ticks = 0;
  while (target - radius > 0.5 && ticks < 10000) {
    radius = smooth_radius(radius, target, sizeSmooth);
    ticks += 1;
  }
  return ticks;
}

test("size smooth 0 snaps to the target", () => {
  assert.equal(smooth_radius(0.01, 0.03, 0), 0.03);
  assert.equal(smooth_radius(0.01, 0.03, -1), 0.03);
});

test("size smooth 1 keeps the min-rate endpoint", () => {
  const minRate = 0.02 / SIZE_SMOOTH_MUL;
  assert.ok(Math.abs(smooth_radius(0, 1, 1) - minRate) < 1e-6);
});

test("size smooth half-life is linear in the slider", () => {
  const halfAtOne = ticksToHalf(1);
  const halfAtMid = ticksToHalf(0.5);
  const halfAtQuarter = ticksToHalf(0.25);
  assert.ok(halfAtOne > 80, `full smooth half-life ${halfAtOne}`);
  assert.ok(
    Math.abs(halfAtMid * 2 - halfAtOne) <= 2,
    `mid ${halfAtMid} vs half of ${halfAtOne}`
  );
  assert.ok(
    Math.abs(halfAtQuarter * 4 - halfAtOne) <= 2,
    `quarter ${halfAtQuarter} vs quarter of ${halfAtOne}`
  );
});
