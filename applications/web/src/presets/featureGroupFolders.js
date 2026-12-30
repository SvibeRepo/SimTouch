/** After a master preset apply, open used feature groups and close unused ones. */

const TURBULENCE_FLAGS = [
  "T-AfPosition",
  "T-AfPopulate",
  "T-AfScaleF",
  "T-AfSwurl",
  "T-AfScale",
];

function liveData(ui) {
  if (!ui || typeof ui.getData !== "function") return null;
  try {
    return ui.getData();
  } catch {
    return null;
  }
}

function setGroupOpen(ui, used) {
  const gui = ui?.gui;
  if (!gui || typeof gui.open !== "function" || typeof gui.close !== "function") return;
  if (used) gui.open();
  else gui.close();
}

function turbulenceUsed(ui) {
  const controllers = liveData(ui)?.controllers;
  if (!controllers || typeof controllers !== "object") return false;
  return TURBULENCE_FLAGS.some((key) => controllers[key] === true);
}

function voronoiUsed(ui) {
  const strength = liveData(ui)?.controllers?.["V-Strength"];
  return typeof strength === "number" && strength > 0;
}

function organicUsed(ui) {
  const behavior = liveData(ui)?.controllers?.["O-Behavior"];
  return typeof behavior === "string" && behavior !== "None";
}

function modulatorsUsed(ui) {
  const modulators = liveData(ui)?.modulators;
  return Array.isArray(modulators) && modulators.length > 0;
}

export function syncFeatureGroupFolders(uiComponents) {
  if (!uiComponents || typeof uiComponents !== "object") return;

  setGroupOpen(uiComponents.turbulenceUi, turbulenceUsed(uiComponents.turbulenceUi));
  setGroupOpen(uiComponents.voronoiUi, voronoiUsed(uiComponents.voronoiUi));
  setGroupOpen(uiComponents.organicUi, organicUsed(uiComponents.organicUi));
  setGroupOpen(uiComponents.pulseModUi, modulatorsUsed(uiComponents.pulseModUi));
  setGroupOpen(uiComponents.inputModUi, modulatorsUsed(uiComponents.inputModUi));
}
