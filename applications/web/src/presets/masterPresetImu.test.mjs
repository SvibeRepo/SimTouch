/**
 * Master presets without Enable IMU must turn IMU off. A leftover ON from the
 * previous look would otherwise stay in the lab and get pushed to the board.
 *
 * Run: node --test src/presets/masterPresetImu.test.mjs
 */
import assert from "node:assert/strict";
import test from "node:test";
import { MasterPresetHandler } from "./masterPresetHandler.js";

function makeInputsUi(startOn, startSens = 1) {
  let imuOn = !!startOn;
  let accelSensitivity = startSens;
  return {
    get enabled() {
      return imuOn;
    },
    get accelSensitivity() {
      return accelSensitivity;
    },
    getData() {
      return { controllers: { "Enable IMU": imuOn, "Accel Sensitivity": accelSensitivity } };
    },
    setData(data) {
      const controllers = data?.controllers || {};
      if (controllers["Enable IMU"] !== undefined) imuOn = !!controllers["Enable IMU"];
      else if (controllers["Enable EMU"] !== undefined) imuOn = !!controllers["Enable EMU"];
      if (controllers["Accel Sensitivity"] !== undefined) {
        accelSensitivity = Number(controllers["Accel Sensitivity"]);
      }
      return true;
    },
  };
}

function handlerWithImu(startOn) {
  const inputsUi = makeInputsUi(startOn);
  const handler = new MasterPresetHandler("savedMasterPresets", {}, []);
  handler.uiComponents = {
    paramUi: { setData: () => true },
    inputsUi,
  };
  return { handler, inputsUi };
}

test("loading a master preset with no IMU field turns IMU off", () => {
  const { handler, inputsUi } = handlerWithImu(true);
  handler.presets = {
    Heart_01: { paramUi: { controllers: { "P-Count": 80 } } },
  };

  assert.equal(handler.applyPreset("Heart_01"), true);
  assert.equal(inputsUi.enabled, false);
});

test("loading a master preset whose Inputs omit Enable IMU turns IMU off", () => {
  const { handler, inputsUi } = handlerWithImu(true);
  handler.presets = {
    Heart_01: {
      inputsUi: { controllers: { "Enable External": true } },
    },
  };

  assert.equal(handler.applyPreset("Heart_01"), true);
  assert.equal(inputsUi.enabled, false);
});

test("loading a master preset with Enable IMU true turns IMU on", () => {
  const { handler, inputsUi } = handlerWithImu(false);
  handler.presets = {
    GravityTest: {
      inputsUi: { controllers: { "Enable IMU": true } },
    },
  };

  assert.equal(handler.applyPreset("GravityTest"), true);
  assert.equal(inputsUi.enabled, true);
});

test("Default without IMU also turns IMU off", () => {
  const { handler, inputsUi } = handlerWithImu(true);
  handler.presets = {
    Default: { paramUi: { controllers: {} } },
  };

  assert.equal(handler.applyPreset("Default"), true);
  assert.equal(inputsUi.enabled, false);
});

test("loading a master preset restores Accel Sensitivity", () => {
  const { handler, inputsUi } = handlerWithImu(false, 1);
  handler.presets = {
    GravityTest: {
      inputsUi: { controllers: { "Enable IMU": true, "Accel Sensitivity": 2.5 } },
    },
  };

  assert.equal(handler.applyPreset("GravityTest"), true);
  assert.equal(inputsUi.accelSensitivity, 2.5);
});

test("older presets without Accel Sensitivity restore the lab default", () => {
  const { handler, inputsUi } = handlerWithImu(true, 3.4);
  handler.presets = {
    Heart_01: {
      inputsUi: { controllers: { "Enable IMU": true } },
    },
  };

  assert.equal(handler.applyPreset("Heart_01"), true);
  assert.equal(inputsUi.accelSensitivity, 1);
});
