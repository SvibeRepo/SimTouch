/**
 * Mic and Pulse Target are moved into .target-sel-row next to Select.
 * lil-gui destroy() requires each controller.domElement to still be a child of
 * the folder .children node, so the row has to be undone before destroy.
 */
export function restoreTargetSelRow(folder) {
  const root = folder && folder.domElement;
  if (!root || typeof root.querySelector !== "function") return;

  const children = root.querySelector(".children");
  const row = root.querySelector(".target-sel-row");
  if (!children || !row) return;

  const controller =
    typeof row.querySelector === "function" ? row.querySelector(".controller") : null;
  if (controller && typeof children.insertBefore === "function") {
    children.insertBefore(controller, row);
  }

  if (typeof row.remove === "function") row.remove();
  else if (row.parentElement && typeof row.parentElement.removeChild === "function") {
    row.parentElement.removeChild(row);
  }
}

export function restoreEnvelopeHitRow(folder) {
  const root = folder && folder.domElement;
  if (!root || typeof root.querySelector !== "function") return;

  const children = root.querySelector(".children");
  const row = root.querySelector(".envelope-hit-row");
  if (!children || !row) return;

  const controllers = typeof row.querySelectorAll === "function"
    ? Array.from(row.querySelectorAll(".controller"))
    : [];
  for (const controller of controllers) {
    if (typeof children.insertBefore === "function") {
      children.insertBefore(controller, row);
    }
  }

  if (typeof row.remove === "function") row.remove();
  else if (row.parentElement && typeof row.parentElement.removeChild === "function") {
    row.parentElement.removeChild(row);
  }
}

export function destroyInputModulatorFolder(folder) {
  if (!folder) return;
  restoreTargetSelRow(folder);
  restoreEnvelopeHitRow(folder);
  if (typeof folder.destroy === "function") folder.destroy();
}
