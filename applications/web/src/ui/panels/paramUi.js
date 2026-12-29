import { BaseUi } from "../baseUi.js";
import { GridField } from "../../simulation/grid/render_modes/grid_render_manager.js";
import { Behaviors } from "../../simulation/particles/behaviors/organic.js";
import { eventBus } from "../../util/eventManager.js";
import { debugManager } from '../../util/debugManager.js';

function parseLiquidDiv(value) {
  if (value === 16 || value === "16" || value === "1/16") return 16;
  if (value === 8 || value === "8" || value === "1/8") return 8;
  return 4;
}

function liquidDivLabel(value) {
  const div = parseLiquidDiv(value);
  if (div === 16) return "1/16";
  if (div === 8) return "1/8";
  return "1/4";
}

function parseLiquidExpand(value) {
  if (value === 6 || value === "6" || value === "1/16") return 6;
  if (value === 13 || value === "13" || value === "1/8") return 13;
  if (value === 25 || value === "25" || value === "1/4") return 25;
  if (value === 50 || value === "50" || value === "1/2") return 50;
  if (value === 75 || value === "75" || value === "3/4") return 75;
  return 100;
}

function liquidExpandLabel(value) {
  const pct = parseLiquidExpand(value);
  if (pct === 6) return "1/16";
  if (pct === 13) return "1/8";
  if (pct === 25) return "1/4";
  if (pct === 50) return "1/2";
  if (pct === 75) return "3/4";
  return "1";
}

export class ParamUi extends BaseUi {
  constructor(main, container) {
    super(main, container);
    this.presetManager = null;
    this.controls = {};
    this.gui.title("Parameters");
    this.initGlobalControls();
  }

  //#region Control
  initGlobalControls() {
    const particles = this.main.ps;
    if (!particles) return;

    // Pause control
    const pauseControl = {
      togglePause: () => {
        // Remove direct modification
        // this.main.paused = !this.main.paused;
        // Emit event instead
        const intendedState = !this.main.simParams.simulation.paused;
        eventBus.emit('uiControlChanged', { paramPath: 'simulation.paused', value: intendedState });
        // Update button name based on intended state
        this.pauseButtonController.name(intendedState ? "Resume" : "Pause");
        if (this.db) console.log(`Simulation is ${intendedState ? "paused" : "running"}`);
      },
    };

    // Store as class property instead of local variable
    this.pauseButtonController = this.gui.add(pauseControl, "togglePause");

    // Set initial button text based on current simParams state
    this.pauseButtonController.name(this.main.simParams.simulation.paused ? "Resume" : "Pause");

    this.engineController = this.gui.add(this.main.simParams.simulation, "engine", ["js", "rust"]).name("Engine")
      .onChange((value) => { eventBus.emit('uiControlChanged', { paramPath: 'simulation.engine', value }); });

    const pauseEngineRow = document.createElement("div");
    pauseEngineRow.className = "class-mode-row pause-engine-row";
    pauseEngineRow.appendChild(this.pauseButtonController.domElement);
    pauseEngineRow.appendChild(this.engineController.domElement);
    const guiChildren = this.gui.domElement.querySelector(".children");
    if (guiChildren) {
      guiChildren.insertBefore(pauseEngineRow, guiChildren.firstChild);
    }

    this.outputClassController = this.gui
      .add(this.main.simParams.rendering, "outputClass", ["cell", "particle"])
      .name("Class")
      .onChange((value) => {
        eventBus.emit("uiControlChanged", { paramPath: "rendering.outputClass", value });
      });

    // User dropdown only. Preset setValue updates the select without a change event.
    this.outputClassController.domElement.querySelector("select")?.addEventListener("change", () => {
      if (this.outputClassController.getValue() !== "particle") return;
      this.main.ui?.particleUi?.particleOpacityController?.setValue(1);
    });

    this.fieldTypeController = this.gui
      .add(this.main.simParams.rendering, "cellMode", Object.values(GridField))
      .name("Mode")
      .onChange((value) => {
        eventBus.emit("uiControlChanged", { paramPath: "rendering.cellMode", value });
      });

    if (this.main.simParams.rendering.liquid === undefined) {
      this.main.simParams.rendering.liquid = false;
    }
    if (this.main.simParams.rendering.melt === undefined) {
      this.main.simParams.rendering.melt = 1.4;
    }
    this.main.simParams.rendering.liquidDiv = parseLiquidDiv(
      this.main.simParams.rendering.liquidDiv
    );
    this.main.simParams.rendering.liquidExpand = parseLiquidExpand(
      this.main.simParams.rendering.liquidExpand
    );

    this.liquidButton = document.createElement("button");
    this.liquidButton.type = "button";
    this.liquidButton.textContent = "Liquid";
    this.liquidButton.className = "toggle-button liquid-toggle";
    this.liquidButton.classList.toggle("active", !!this.main.simParams.rendering.liquid);
    this.liquidButton.addEventListener("click", () => {
      const next = !this.main.simParams.rendering.liquid;
      this.main.simParams.rendering.liquid = next;
      this.liquidButton.classList.toggle("active", next);
      this.syncLiquidRow();
      eventBus.emit("uiControlChanged", { paramPath: "rendering.liquid", value: next });
    });

    const classModeRow = document.createElement("div");
    classModeRow.className = "class-mode-row class-mode-liquid-row";
    classModeRow.appendChild(this.outputClassController.domElement);
    classModeRow.appendChild(this.fieldTypeController.domElement);
    classModeRow.appendChild(this.liquidButton);
    if (guiChildren && pauseEngineRow.parentNode === guiChildren) {
      guiChildren.insertBefore(classModeRow, pauseEngineRow.nextSibling);
    }
    this.liquidController = {
      getValue: () => !!this.main.simParams.rendering.liquid,
      setValue: (value) => {
        const on = value === true;
        this.main.simParams.rendering.liquid = on;
        this.liquidButton?.classList.toggle("active", on);
        this.syncLiquidRow();
        eventBus.emit("uiControlChanged", { paramPath: "rendering.liquid", value: on });
      },
      updateDisplay: () => {
        this.liquidButton?.classList.toggle("active", !!this.main.simParams.rendering.liquid);
        this.syncLiquidRow();
      },
    };

    this.liquidFieldChoice = {
      value: liquidDivLabel(this.main.simParams.rendering.liquidDiv),
    };
    const fieldGui = this.gui
      .add(this.liquidFieldChoice, "value", ["1/4", "1/8", "1/16"])
      .name("Field")
      .onChange((value) => {
        const div = parseLiquidDiv(value);
        this.main.simParams.rendering.liquidDiv = div;
        eventBus.emit("uiControlChanged", { paramPath: "rendering.liquidDiv", value: div });
      });
    this.liquidDivController = {
      getValue: () => parseLiquidDiv(this.main.simParams.rendering.liquidDiv),
      setValue: (value) => {
        const div = parseLiquidDiv(value);
        this.main.simParams.rendering.liquidDiv = div;
        this.liquidFieldChoice.value = liquidDivLabel(div);
        fieldGui.updateDisplay();
        eventBus.emit("uiControlChanged", { paramPath: "rendering.liquidDiv", value: div });
      },
      updateDisplay: () => {
        this.liquidFieldChoice.value = liquidDivLabel(this.main.simParams.rendering.liquidDiv);
        fieldGui.updateDisplay();
      },
      domElement: fieldGui.domElement,
    };

    this.liquidExpandChoice = {
      value: liquidExpandLabel(this.main.simParams.rendering.liquidExpand),
    };
    const expandGui = this.gui
      .add(this.liquidExpandChoice, "value", ["1", "3/4", "1/2", "1/4", "1/8", "1/16"])
      .name("Expand")
      .onChange((value) => {
        const pct = parseLiquidExpand(value);
        this.main.simParams.rendering.liquidExpand = pct;
        eventBus.emit("uiControlChanged", { paramPath: "rendering.liquidExpand", value: pct });
      });
    this.liquidExpandController = {
      getValue: () => parseLiquidExpand(this.main.simParams.rendering.liquidExpand),
      setValue: (value) => {
        const pct = parseLiquidExpand(value);
        this.main.simParams.rendering.liquidExpand = pct;
        this.liquidExpandChoice.value = liquidExpandLabel(pct);
        expandGui.updateDisplay();
        eventBus.emit("uiControlChanged", { paramPath: "rendering.liquidExpand", value: pct });
      },
      updateDisplay: () => {
        this.liquidExpandChoice.value = liquidExpandLabel(this.main.simParams.rendering.liquidExpand);
        expandGui.updateDisplay();
      },
      domElement: expandGui.domElement,
    };

    this.meltController = this.gui
      .add(this.main.simParams.rendering, "melt", 0.6, 4, 0.01)
      .name("Melt")
      .onChange((value) => {
        eventBus.emit("uiControlChanged", { paramPath: "rendering.melt", value });
      });

    this.liquidRow = document.createElement("div");
    this.liquidRow.className = "class-mode-row liquid-row";
    const meltEl = this.meltController.domElement;
    const fieldEl = this.liquidDivController.domElement;
    const expandEl = this.liquidExpandController.domElement;
    meltEl.classList.add("liquid-melt");
    fieldEl.classList.add("liquid-field");
    expandEl.classList.add("liquid-expand");
    this.liquidRow.appendChild(meltEl);
    const meltWidget = meltEl.querySelector(".widget");
    meltEl.insertBefore(fieldEl, meltWidget);
    meltEl.insertBefore(expandEl, meltWidget);
    if (guiChildren && classModeRow.parentNode === guiChildren) {
      guiChildren.insertBefore(this.liquidRow, classModeRow.nextSibling);
    }
    this.syncLiquidRow();

    // Gain: 0 = dim, 1 = bright. Converted to engine divisor at apply edge.
    this.maxDensityController = this.gui.add(this.main.simParams.rendering, "maxDensity", 0, 1, 0.01)
      .name("Sensitivity").onChange((value) => {
        eventBus.emit('uiControlChanged', { paramPath: 'rendering.maxDensity', value });
      });

    // Duration: 0 = no fade (instant), 0.5 = longest catch-up. Converted to rate at apply edge.
    this.fadeInSpeedController = this.gui.add(this.main.simParams.smoothing, "rateIn", 0, 0.5, 0.01)
      .name("FadInSpd").onChange((value) => {
        eventBus.emit('uiControlChanged', { paramPath: 'smoothing.rateIn', value });
      })
      .onFinishChange(() => { if (this.db) console.log("Fade-in duration:", this.main.simParams.smoothing.rateIn); });

    this.fadeOutSpeedController = this.gui.add(this.main.simParams.smoothing, "rateOut", 0, 0.5, 0.01)
      .name("FadOutSpd").onChange((value) => {
        eventBus.emit('uiControlChanged', { paramPath: 'smoothing.rateOut', value });
      })
      .onFinishChange(() => { if (this.db) console.log("Fade-out duration:", this.main.simParams.smoothing.rateOut); });

    this.timeStepController = this.gui.add(this.main.simParams.simulation, "timeStep", 0.001, 0.05, 0.001)
      .name("Time Step").onChange((value) => {
        eventBus.emit('uiControlChanged', { paramPath: 'simulation.timeStep', value });
      });
    this.timeStepController.domElement.style.marginTop = "12px";

    this.timeScaleController = this.gui.add(this.main.simParams.simulation, "timeScale", 0, 4, 0.1)
      .name("SimSpeed").onChange((value) => {
        eventBus.emit('uiControlChanged', { paramPath: 'simulation.timeScale', value });
      })
      .onFinishChange((value) => {
        if (this.db) console.log(`Animation speed: ${value}x`);
      });

  }
  //#endregion

  getControlTargets() {
    const targets = {};
    targets["Class"] = this.outputClassController;
    targets["Cell Mode"] = this.fieldTypeController;
    // Legacy factory / user presets still key the mode as "Mode".
    targets["Mode"] = this.fieldTypeController;
    targets["Liquid"] = this.liquidController;
    targets["Field"] = this.liquidDivController;
    targets["Expand"] = this.liquidExpandController;
    targets["Melt"] = this.meltController;
    targets["Sensitivity"] = this.maxDensityController;
    targets["FadInSpd"] = this.fadeInSpeedController;
    targets["FadOutSpd"] = this.fadeOutSpeedController;
    targets["Time Step"] = this.timeStepController;
    targets["SimSpeed"] = this.timeScaleController;
    targets["Engine"] = this.engineController;

    return targets;
  }

  getData() {
    const controllers = {};
    const targets = this.getControlTargets();

    // Extract values from controllers to create a serializable object
    for (const [key, controller] of Object.entries(targets)) {
      if (controller && typeof controller.getValue === "function") {
        controllers[key] = controller.getValue();
      }
    }

    return { controllers };
  }

  setData(data) {
    if (!data || !data.controllers) {
      console.warn("Invalid param preset data");
      return false;
    }

    try {
      const targets = this.getControlTargets();
      // Presets written before Class existed are cell themes. A missing
      // value must still switch class, otherwise load leaves the previous one.
      const outputClass = data.controllers.Class === "particle" ? "particle" : "cell";
      if (targets.Class && typeof targets.Class.setValue === "function") {
        targets.Class.setValue(outputClass);
      }

      // Older presets have no Liquid key. Load them as disks.
      if (targets.Liquid && typeof targets.Liquid.setValue === "function") {
        targets.Liquid.setValue(data.controllers.Liquid === true);
      }
      if (targets.Melt && typeof targets.Melt.setValue === "function") {
        const melt = Number(data.controllers.Melt);
        targets.Melt.setValue(Number.isFinite(melt) ? melt : 1.4);
      }
      if (targets.Field && typeof targets.Field.setValue === "function") {
        targets.Field.setValue(parseLiquidDiv(data.controllers.Field));
      }
      if (targets.Expand && typeof targets.Expand.setValue === "function") {
        targets.Expand.setValue(parseLiquidExpand(data.controllers.Expand));
      }

      for (const [key, value] of Object.entries(data.controllers)) {
        if (key === "Class" || key === "Liquid" || key === "Melt" || key === "Field" || key === "Expand") continue;
        if (targets[key] && typeof targets[key].setValue === "function") {
          targets[key].setValue(value);
        }
      }

      // Update UI display
      this.updateControllerDisplays();
      return true;
    } catch (error) {
      console.error("Error applying param preset:", error);
      return false;
    }
  }

  updateControllerDisplays() {
    // Helper function to safely update a controller's display
    const safeUpdateDisplay = (controller) => {
      if (controller && typeof controller.updateDisplay === "function") {
        try {
          controller.updateDisplay();
        } catch (e) {
          console.warn("Error updating controller display:", e);
        }
      }
    };

    // Update render mode controllers
    safeUpdateDisplay(this.outputClassController);
    safeUpdateDisplay(this.fieldTypeController);
    safeUpdateDisplay(this.liquidController);
    safeUpdateDisplay(this.liquidDivController);
    safeUpdateDisplay(this.liquidExpandController);
    safeUpdateDisplay(this.meltController);
    safeUpdateDisplay(this.maxDensityController);
    safeUpdateDisplay(this.fadeInSpeedController);
    safeUpdateDisplay(this.fadeOutSpeedController);
    safeUpdateDisplay(this.timeStepController);
    safeUpdateDisplay(this.timeScaleController);
    safeUpdateDisplay(this.engineController);
  }

  syncLiquidRow() {
    if (!this.liquidRow) return;
    this.liquidRow.style.display = this.main.simParams.rendering.liquid ? "flex" : "none";
  }

  get db() {
    return debugManager.get('param');
  }
}
