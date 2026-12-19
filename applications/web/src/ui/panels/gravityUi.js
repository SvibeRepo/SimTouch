import { BaseUi } from "../baseUi.js";
import { eventBus } from '../../util/eventManager.js';

const G_MODE_OPTIONS = {
  None: "none",
  Buoyancy: "buoyancy",
  Weights: "weights",
};

export class GravityUi extends BaseUi {
  constructor(main, container) {
    super(main, container);
    this.controls = {};
    this.gui.title("Gravity");

    // Add class to identify gravity controllers
    this.gui.domElement.classList.add('gravity-controller');

    // Store reference to this instance on the DOM element
    this.gui.domElement.__controller = this;

    this._rSizeAction = { randomize: () => this.onRandomizeSize() };

    this.initGravityControls();
    this._onParams = ({ simParams }) => this.syncRSizeEnabled(simParams);
    eventBus.on('simParamsUpdated', this._onParams);
    eventBus.on('uiControlChanged', this._onUiChanged = ({ paramPath }) => {
      if (paramPath === 'turbulence.affectScale') this.syncRSizeEnabled();
    });
  }

  //#region Physics
  initGravityControls() {
    this.gravityXController = this.gui
      // Bind to simParams
      .add(this.main.simParams.gravity, "directionX", -2, 2, 0.1)
      .name("G-X")
      .onChange((value) => {
        // Emit event
        eventBus.emit('uiControlChanged', { paramPath: 'gravity.directionX', value });
      });

    this.gravityYController = this.gui
      // Bind to simParams
      .add(this.main.simParams.gravity, "directionY", -2, 2, 0.1)
      .name("G-Y")
      .onChange((value) => {
        // Emit event
        eventBus.emit('uiControlChanged', { paramPath: 'gravity.directionY', value });
      });

    if (this.main.simParams.gravity.mode === undefined) {
      this.main.simParams.gravity.mode = "none";
    }

    this.gravityModeController = this.gui
      .add(this.main.simParams.gravity, "mode", G_MODE_OPTIONS)
      .name("G-Mode")
      .onChange((value) => {
        eventBus.emit('uiControlChanged', { paramPath: 'gravity.mode', value });
        if (this.main.ps?.gravity) this.main.ps.gravity.setMode(value);
      });

    this.rSizeController = this.gui
      .add(this._rSizeAction, "randomize")
      .name("R Size");

    // Same row: G-Mode + R Size (theme + inv. pattern).
    this.gravityModeController.domElement.classList.add("left-input");
    this.rSizeController.domElement.classList.add("right-input");
    const modeRow = document.createElement("div");
    modeRow.className = "theme-row-container";
    const children = this.gui.domElement.querySelector(".children");
    if (children) {
      children.insertBefore(modeRow, this.gravityModeController.domElement);
      modeRow.appendChild(this.gravityModeController.domElement);
      modeRow.appendChild(this.rSizeController.domElement);
    }

    this.syncRSizeEnabled();
  }

  syncRSizeEnabled(simParams = this.main.simParams) {
    const sizeOn = !!simParams?.turbulence?.affectScale;
    if (!this.rSizeController) return;
    if (sizeOn) this.rSizeController.disable();
    else this.rSizeController.enable();
  }

  onRandomizeSize() {
    const turb = this.main.simParams?.turbulence;
    if (turb?.affectScale) return;
    const ps = this.main.ps;
    if (!ps?.randomizeRadii) return;
    const minScale = turb?.minScale ?? 0.008;
    const maxScale = turb?.maxScale ?? 0.03;
    ps.randomizeRadii(minScale, maxScale);
    eventBus.emit("uiControlChanged", { paramPath: "gravity.rSize", value: 1 });
  }

  getControlTargets() {
    const targets = {};

    targets["G-X"] = this.gravityXController;
    targets["G-Y"] = this.gravityYController;
    targets["G-Mode"] = this.gravityModeController;

    return targets;
  }

  // Add to ParamUi class
  getData() {
    const controllers = {};
    const targets = this.getControlTargets();

    for (const [key, controller] of Object.entries(targets)) {
      if (controller && typeof controller.getValue === "function") {
        controllers[key] = controller.getValue();
      }
    }
    return { controllers };
  }

  setData(data) {
    if (!data || !data.controllers) {
      console.warn("Invalid Gravity preset data");
      return false;
    }

    try {
      const targets = this.getControlTargets();

      // Apply values from preset to controllers
      for (const [key, value] of Object.entries(data.controllers)) {
        if (targets[key] && typeof targets[key].setValue === "function") {
          targets[key].setValue(value);
        }
      }

      // Update UI display
      this.updateControllerDisplays();
      return true;
    } catch (error) {
      console.error("Error applying Gravity preset:", error);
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
          console.warn("Error updating GRAVITY display:", e);
        }
      }
    };

    safeUpdateDisplay(this.gravityXController);
    safeUpdateDisplay(this.gravityYController);
    safeUpdateDisplay(this.gravityModeController);
    this.syncRSizeEnabled();
  }

  // Clean up when UI is destroyed
  destroy() {
    if (this._onParams) eventBus.off?.('simParamsUpdated', this._onParams);
    if (this._onUiChanged) eventBus.off?.('uiControlChanged', this._onUiChanged);
    super.destroy && super.destroy();
  }
}
