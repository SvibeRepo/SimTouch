import assert from "node:assert/strict";
import test from "node:test";
import { TIMING_IDS, sampleTiming, warpOscillatorPhase } from "./timing.js";

test("every known curve starts at 0 and ends at 1", () => {
  for (const id of TIMING_IDS) {
    assert.equal(sampleTiming(id, 0), 0, `${id} at 0`);
    assert.equal(sampleTiming(id, 1), 1, `${id} at 1`);
  }
});

test("linear is the identity", () => {
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    assert.equal(sampleTiming("linear", t), t);
  }
});

test("ease-in at mid-cycle is below linear", () => {
  assert.ok(sampleTiming("ease-in", 0.5) < 0.5);
});

test("ease-out at mid-cycle is above linear", () => {
  assert.ok(sampleTiming("ease-out", 0.5) > 0.5);
});

test("unknown and missing ids match linear", () => {
  assert.equal(sampleTiming("nope", 0.37), sampleTiming("linear", 0.37));
  assert.equal(sampleTiming(undefined, 0.37), 0.37);
  assert.equal(sampleTiming(null, 0.37), 0.37);
});

test("clamps out-of-range inputs", () => {
  assert.equal(sampleTiming("linear", -1), 0);
  assert.equal(sampleTiming("expo", 2), 1);
});

test("expo-out-in is the inverse of expo", () => {
  for (const t of [0.1, 0.25, 0.5, 0.75, 0.9]) {
    const y = sampleTiming("expo", t);
    assert.ok(Math.abs(sampleTiming("expo-out-in", y) - t) < 1e-6);
    assert.ok(Math.abs(sampleTiming("expo", sampleTiming("expo-out-in", t)) - t) < 1e-6);
  }
});

test("expo-out-in leaves the first quarter ahead of linear", () => {
  assert.ok(sampleTiming("expo-out-in", 0.25) > 0.25);
  assert.ok(sampleTiming("expo", 0.25) < 0.25);
});

test("pingPong applies the full curve on each half-cycle", () => {
  const midRise = warpOscillatorPhase("ease-in", 0.25, "pingPong");
  const midFall = warpOscillatorPhase("ease-in", 0.75, "pingPong");
  const easedHalf = sampleTiming("ease-in", 0.5);

  // Both legs sample the same ease progress at mid-leg.
  assert.equal(midRise, easedHalf * 0.5);
  assert.equal(midFall, 0.5 + easedHalf * 0.5);
  assert.equal((midRise) * 2, (midFall - 0.5) * 2);
});

test("cycle mode still warps the whole clock once", () => {
  assert.equal(
    warpOscillatorPhase("ease-in", 0.5, "cycle"),
    sampleTiming("ease-in", 0.5)
  );
});
