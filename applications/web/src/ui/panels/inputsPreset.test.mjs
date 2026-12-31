/**
 * Accel Sensitivity is an Inputs slider, not a simParams field. Master presets
 * must record it and restore it, including older files that omit the field.
 *
 * Run: node --test src/ui/panels/inputsPreset.test.mjs
 */
import assert from "node:assert/strict";
import test from "node:test";
import {
  ACCEL_SENSITIVITY_DEFAULT,
  ACCEL_SENSITIVITY_LABEL,
  readAccelSensitivity,
  writeAccelSensitivity,
} from "./inputsPreset.js";

test("preset capture records Accel Sensitivity", () => {
  const controllers = {};
  writeAccelSensitivity(controllers, 2.4);
  assert.equal(controllers[ACCEL_SENSITIVITY_LABEL], 2.4);
});

test("preset apply restores Accel Sensitivity", () => {
  assert.equal(readAccelSensitivity({ [ACCEL_SENSITIVITY_LABEL]: 3.1 }), 3.1);
});

test("older presets without Accel Sensitivity use the lab default", () => {
  assert.equal(readAccelSensitivity({ "Enable IMU": true }), ACCEL_SENSITIVITY_DEFAULT);
  assert.equal(readAccelSensitivity(undefined), ACCEL_SENSITIVITY_DEFAULT);
});
