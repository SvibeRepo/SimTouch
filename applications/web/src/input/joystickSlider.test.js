import assert from "node:assert/strict";
import test from "node:test";
import { applyJoystickSlider } from "./joystickSlider.js";

function makeRenderer(gravity) {
  return {
    joystickX: 0,
    joystickY: 0,
    joystickActive: false,
    gravityInfluenceMultiplier: 0.1,
    updateGravityUI() {
      if (!this.joystickActive) return;
      gravity.directionX = this.joystickX * this.gravityInfluenceMultiplier;
      gravity.directionY = this.joystickY * this.gravityInfluenceMultiplier;
    },
    updateTurbulenceBiasUI() {},
  };
}

test("preset J-X/J-Y restore leaves gravity where the preset wrote it", () => {
  const gravity = { directionX: 0, directionY: -1 };
  const renderer = makeRenderer(gravity);
  applyJoystickSlider(renderer, "x", 0, { driveGravity: false });
  applyJoystickSlider(renderer, "y", 0, { driveGravity: false });
  assert.equal(renderer.joystickActive, false);
  assert.equal(gravity.directionX, 0);
  assert.equal(gravity.directionY, -1);
});

test("moving J-X still drives gravity from the joystick", () => {
  const gravity = { directionX: 0, directionY: -1 };
  const renderer = makeRenderer(gravity);
  applyJoystickSlider(renderer, "x", 0.5);
  assert.equal(renderer.joystickActive, true);
  assert.equal(renderer.joystickX, 5);
  assert.equal(gravity.directionX, 0.5);
  assert.equal(gravity.directionY, 0);
});
