/** J-X / J-Y are -1..1. The renderer stores that pose as -10..10. */
export function applyJoystickSlider(renderer, axis, value, { driveGravity = true } = {}) {
  if (!renderer) return;
  const scaled = Number(value) * 10;
  if (axis === "x") renderer.joystickX = scaled;
  else renderer.joystickY = scaled;
  if (!driveGravity) return;
  renderer.joystickActive = true;
  renderer.updateGravityUI?.();
  renderer.updateTurbulenceBiasUI?.();
}
