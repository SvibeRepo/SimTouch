import assert from "node:assert/strict";
import test from "node:test";
import { compute } from "./p_size_a.js";

const LO = 0.008;
const HI = 0.03;

function run(radii, gain) {
  const ctx = {
    simParams: {
      turbulence: { minScale: LO, maxScale: HI },
      rendering: { maxDensity: gain },
    },
    targetValues: new Float32Array(radii.length),
  };
  compute(
    ctx,
    { particleRadii: Float32Array.from(radii), particleRadius: 0.01 },
    radii.length
  );
  return ctx.targetValues;
}

test("size A at sensitivity 0.5 is the straight turb tone", () => {
  const mid = (LO + HI) / 2;
  const got = run([LO, mid, HI], 0.5);
  assert.ok(Math.abs(got[0] - 0) < 1e-5, `${got[0]}`);
  assert.ok(Math.abs(got[1] - 0.5) < 1e-5, `${got[1]}`);
  assert.ok(Math.abs(got[2] - 1) < 1e-5, `${got[2]}`);
});

test("size A at sensitivity 0 is mid gray", () => {
  const got = run([LO, HI], 0);
  assert.ok(Math.abs(got[0] - 0.5) < 1e-5, `${got[0]}`);
  assert.ok(Math.abs(got[1] - 0.5) < 1e-5, `${got[1]}`);
});

test("size A at sensitivity 1 clips the outer quarters", () => {
  const span = HI - LO;
  const got = run([LO + 0.25 * span, (LO + HI) / 2, LO + 0.75 * span], 1);
  assert.ok(Math.abs(got[0] - 0) < 1e-5, `${got[0]}`);
  assert.ok(Math.abs(got[1] - 0.5) < 1e-5, `${got[1]}`);
  assert.ok(Math.abs(got[2] - 1) < 1e-5, `${got[2]}`);
});

test("size A with equal T-Size B and W stays mid", () => {
  const ctx = {
    simParams: {
      turbulence: { minScale: 0.02, maxScale: 0.02 },
      rendering: { maxDensity: 1 },
    },
    targetValues: new Float32Array(1),
  };
  compute(ctx, { particleRadii: new Float32Array([0.01]), particleRadius: 0.01 }, 1);
  assert.ok(Math.abs(ctx.targetValues[0] - 0.5) < 1e-5, `${ctx.targetValues[0]}`);
});
