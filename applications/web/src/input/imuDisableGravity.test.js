import assert from "node:assert/strict";
import test from "node:test";
import { ImuForces } from "../simulation/particles/forces/imu.js";

function makeGravity(x, y) {
  return {
    directionX: x,
    directionY: y,
    directionZ: 0,
    setRawDirection(nx, ny, nz = 0) {
      this.directionX = nx;
      this.directionY = ny;
      this.directionZ = nz;
      return this;
    },
  };
}

test("turning IMU off sets gravity back to 0", () => {
  const gravity = makeGravity(0.19, 0.09);
  const imu = new ImuForces({ gravity });
  imu.enable();
  imu.disable();
  assert.equal(imu.enabled, false);
  assert.equal(gravity.directionX, 0);
  assert.equal(gravity.directionY, 0);
});

test("preset IMU off can leave gravity where the preset wrote it", () => {
  const gravity = makeGravity(0, -0.6);
  const imu = new ImuForces({ gravity });
  imu.enable();
  imu.disable({ clearGravity: false });
  assert.equal(imu.enabled, false);
  assert.equal(gravity.directionX, 0);
  assert.equal(gravity.directionY, -0.6);
});
