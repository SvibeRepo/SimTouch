/** Lab Inputs Accel Sensitivity. Older master presets omit the field. */
export const ACCEL_SENSITIVITY_LABEL = "Accel Sensitivity";
export const ACCEL_SENSITIVITY_DEFAULT = 1.0;

export function readAccelSensitivity(controllers) {
  const value = Number(controllers?.[ACCEL_SENSITIVITY_LABEL]);
  return Number.isFinite(value) ? value : ACCEL_SENSITIVITY_DEFAULT;
}

export function writeAccelSensitivity(controllers, value) {
  if (!controllers || typeof controllers !== "object") return;
  const next = Number(value);
  controllers[ACCEL_SENSITIVITY_LABEL] = Number.isFinite(next) ? next : ACCEL_SENSITIVITY_DEFAULT;
}
