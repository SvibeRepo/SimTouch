import assert from "node:assert/strict";
import test from "node:test";
import { GravityForces, applySizeCycle, hashedSizePhase } from "./gravity.js";

function applyOnce({ mode, radii, particleRadius = 0.01, gx = 0, gy = -1, dt = 0.1 }) {
  const g = new GravityForces();
  g.setRawDirection(gx, gy);
  g.setMode(mode);
  const vx = new Float32Array(radii.length);
  const vy = new Float32Array(radii.length);
  g.apply(vx, vy, radii.length, dt, { mode, radii, particleRadius });
  return { vx, vy };
}

test("none is uniform even when radii differ", () => {
  const { vy } = applyOnce({
    mode: "none",
    radii: [0.01, 0.02],
    gy: -1,
    dt: 0.1,
  });
  assert.ok(Math.abs(vy[0] - -0.1) < 1e-6, `${vy[0]}`);
  assert.ok(Math.abs(vy[1] - -0.1) < 1e-6, `${vy[1]}`);
});

test("buoyancy is zero at the live mean, not P-Size", () => {
  const { vy } = applyOnce({
    mode: "buoyancy",
    radii: [0.02, 0.02],
    particleRadius: 0.01,
    gy: -2,
    dt: 0.1,
  });
  assert.ok(Math.abs(vy[0]) < 1e-6, `neutral at mean, got ${vy[0]}`);
  assert.ok(Math.abs(vy[1]) < 1e-6, `neutral at mean, got ${vy[1]}`);
});

test("buoyancy small vs mean rises against down gravity", () => {
  const radii = [0.005, 0.015];
  const { vy } = applyOnce({
    mode: "buoyancy",
    radii,
    particleRadius: 0.01,
    gy: -2,
    dt: 0.1,
  });
  const s0 = 0.005 / 0.01;
  const s1 = 0.015 / 0.01;
  const q0 = s0 ** 1.5;
  const q1 = s1 ** 1.5;
  const meanQ = (q0 + q1) / 2;
  const expectSmall = -2 * (q0 - meanQ) * 0.1;
  assert.ok(vy[0] > 0, `small should rise, got ${vy[0]}`);
  assert.ok(Math.abs(vy[0] - expectSmall) < 1e-5, `${vy[0]} vs ${expectSmall}`);
  assert.ok(vy[1] < 0, `large should sink, got ${vy[1]}`);
  assert.ok(Math.abs(vy[0] + vy[1]) < 1e-5, `net buoyancy should hover, sum=${vy[0] + vy[1]}`);
});

test("buoyancy net force is zero on an uneven spread", () => {
  const radii = [0.006, 0.011, 0.02];
  const { vy } = applyOnce({
    mode: "buoyancy",
    radii,
    particleRadius: 0.01,
    gy: -1.5,
    dt: 0.1,
  });
  const sum = vy[0] + vy[1] + vy[2];
  assert.ok(Math.abs(sum) < 1e-5, `sum vy ${sum}`);
});

test("weights keeps the sign of g and bigger falls harder", () => {
  const { vy } = applyOnce({
    mode: "weights",
    radii: [0.005, 0.02],
    particleRadius: 0.01,
    gy: -1,
    dt: 0.1,
  });
  assert.ok(vy[0] < 0 && vy[1] < 0);
  assert.ok(Math.abs(vy[1]) > Math.abs(vy[0]), "bigger should fall harder");
  const mean = (0.005 + 0.02) / 2;
  const qSmall = (0.005 / mean) ** 1.5;
  assert.ok(Math.abs(vy[0] - -1 * qSmall * 0.1) < 1e-5, `${vy[0]}`);
});

test("size cycle spread 0 writes P-Size", () => {
  const radii = new Float32Array([0.02, 0.03]);
  const phases = new Float32Array([hashedSizePhase(0), hashedSizePhase(1)]);
  applySizeCycle({
    radii,
    phases,
    n: 2,
    dt: 0.1,
    cycleSpeed: 0.5,
    cycleSpread: 0,
    cycleTime: 0,
    particleRadius: 0.01,
    minScale: 0.007,
    maxScale: 0.03,
    mode: "buoyancy",
    sizeOn: false,
  });
  assert.ok(Math.abs(radii[0] - 0.01) < 1e-6);
  assert.ok(Math.abs(radii[1] - 0.01) < 1e-6);
});

test("size cycle spread 1 stays inside T-Size B/W", () => {
  const radii = new Float32Array(2);
  const phases = new Float32Array([hashedSizePhase(0), hashedSizePhase(1)]);
  applySizeCycle({
    radii,
    phases,
    n: 2,
    dt: 0.2,
    cycleSpeed: 1,
    cycleSpread: 1,
    cycleTime: 0.4,
    particleRadius: 0.017,
    minScale: 0.007,
    maxScale: 0.03,
    mode: "buoyancy",
    sizeOn: false,
  });
  for (const r of radii) {
    assert.ok(r >= 0.007 - 1e-6 && r <= 0.03 + 1e-6, `${r}`);
  }
});

test("size cycle speed 0 leaves radii unchanged", () => {
  const radii = new Float32Array([0.012, 0.018]);
  const phases = new Float32Array([0.1, 1.2]);
  const next = applySizeCycle({
    radii,
    phases,
    n: 2,
    dt: 0.1,
    cycleSpeed: 0,
    cycleSpread: 1,
    cycleTime: 1.5,
    particleRadius: 0.01,
    minScale: 0.007,
    maxScale: 0.03,
    mode: "buoyancy",
    sizeOn: false,
  });
  assert.equal(next, 1.5);
  assert.ok(Math.abs(radii[0] - 0.012) < 1e-6);
  assert.ok(Math.abs(radii[1] - 0.018) < 1e-6);
});

test("size cycle hashes give different phases", () => {
  assert.ok(Math.abs(hashedSizePhase(0) - hashedSizePhase(1)) > 1e-3);
});
