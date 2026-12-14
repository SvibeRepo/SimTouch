import { BaseUi } from "../baseUi.js";
import { eventBus } from '../../util/eventManager.js';

export class CollisionUi extends BaseUi {
  constructor(main, container) {
    super(main, container);

    // Initialize controls collection to store references
    this.controls = {};
    // Change the GUI title
    this.gui.title("Collisions");

    // Initialize folders and controllers
    this.initCollisionControls();
  }

  initCollisionControls() {
    const collision = this.main.simParams.collision;
    if (collision.contactDampEnabled === undefined) collision.contactDampEnabled = true;
    if (collision.corrCapEnabled === undefined) collision.corrCapEnabled = true;
    if (collision.gravitySinkEnabled === undefined) collision.gravitySinkEnabled = false;

    this.collisionEnabledController = this.gui.add(collision, "enabled").name("C-Enabled")
      .onChange((value) => { eventBus.emit('uiControlChanged', { paramPath: 'collision.enabled', value }); });

    this.collisionRepulsionController = this.gui.add(collision, "repulsion", 0, 5, 0.01).name("C-Repulse")
      .onChange((value) => { eventBus.emit('uiControlChanged', { paramPath: 'collision.repulsion', value }); });

    this.collisionBounceController = this.gui.add(collision, "particleRestitution", 0.0, 1.0, 0.05).name("C-Bounce")
      .onChange((value) => { eventBus.emit('uiControlChanged', { paramPath: 'collision.particleRestitution', value }); });

    this.collisionBounceController.domElement.style.marginBottom = "12px";

    this.collisionGridSizeController = this.gui.add(collision, "gridSizeCollision", 8, 128, 1).name("C-GridRez")
      .onChange((value) => { eventBus.emit('uiControlChanged', { paramPath: 'collision.gridSizeCollision', value }); });

    // Amount: 0 = no contact damp, 1 = remove all closing normal speed on hit.
    this.collisionDampingController = this.gui.add(collision, "damping", 0.0, 1.0, 0.01).name("C-Damping")
      .onChange((value) => { eventBus.emit('uiControlChanged', { paramPath: 'collision.damping', value }); });

    // Settle mechanic toggles (not slider stages): A/B feel + skip whole code paths for cost.
    const buttonContainer = document.createElement("div");
    buttonContainer.className = "turbulence-toggle-buttons";

    const makeToggle = (label, key, paramPath) => {
      const button = document.createElement("button");
      button.textContent = label;
      button.className = "toggle-button";
      if (collision[key]) button.classList.add("active");
      button.addEventListener("click", () => {
        const newValue = !collision[key];
        button.classList.toggle("active", newValue);
        collision[key] = newValue;
        eventBus.emit('uiControlChanged', { paramPath, value: newValue });
      });
      buttonContainer.appendChild(button);
      return button;
    };

    this.contactDampButton = makeToggle("C-ContactDamp", "contactDampEnabled", "collision.contactDampEnabled");
    this.corrCapButton = makeToggle("C-CorrCap", "corrCapEnabled", "collision.corrCapEnabled");
    this.gravitySinkButton = makeToggle("C-GSink", "gravitySinkEnabled", "collision.gravitySinkEnabled");

    const dampRow = this.collisionDampingController.domElement;
    if (dampRow?.parentElement) {
      dampRow.parentElement.insertBefore(buttonContainer, dampRow.nextSibling);
    } else {
      const guiChildren = this.gui.domElement.querySelector(".children");
      if (guiChildren) guiChildren.appendChild(buttonContainer);
    }
    this.settleToggleContainer = buttonContainer;

    this.restDensityController = this.gui.add(this.main.simParams.simulation, "restDensity", 0, 50, 0.1).name("C-RestDens")
      .onChange((value) => { eventBus.emit('uiControlChanged', { paramPath: 'simulation.restDensity', value }); });
  }

  getControlTargets() {
    const collision = this.main.simParams.collision;
    const targets = {};
    targets["C-Enabled"] = this.collisionEnabledController;
    targets["C-Repulse"] = this.collisionRepulsionController;
    targets["C-GridRez"] = this.collisionGridSizeController;
    targets["C-Bounce"] = this.collisionBounceController;
    targets["C-Damping"] = this.collisionDampingController;
    targets["C-RestDens"] = this.restDensityController;

    targets["C-ContactDamp"] = {
      getValue: () => collision.contactDampEnabled !== false,
      setValue: (value) => {
        const on = !!value;
        collision.contactDampEnabled = on;
        this.contactDampButton?.classList.toggle("active", on);
        eventBus.emit('uiControlChanged', { paramPath: 'collision.contactDampEnabled', value: on });
      },
    };
    targets["C-CorrCap"] = {
      getValue: () => collision.corrCapEnabled !== false,
      setValue: (value) => {
        const on = !!value;
        collision.corrCapEnabled = on;
        this.corrCapButton?.classList.toggle("active", on);
        eventBus.emit('uiControlChanged', { paramPath: 'collision.corrCapEnabled', value: on });
      },
    };
    targets["C-GSink"] = {
      getValue: () => !!collision.gravitySinkEnabled,
      setValue: (value) => {
        const on = !!value;
        collision.gravitySinkEnabled = on;
        this.gravitySinkButton?.classList.toggle("active", on);
        eventBus.emit('uiControlChanged', { paramPath: 'collision.gravitySinkEnabled', value: on });
      },
    };

    return targets;
  }

  // Add to ParamUi class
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
      console.warn("Invalid Collision preset data");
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
      console.error("Error applying Collision preset:", error);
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

    // Update relevant collision controllers
    safeUpdateDisplay(this.collisionGridSizeController);
    safeUpdateDisplay(this.collisionRepulsionController);
    safeUpdateDisplay(this.collisionBounceController);
    safeUpdateDisplay(this.collisionDampingController);
    safeUpdateDisplay(this.restDensityController);

    const collision = this.main.simParams.collision;
    this.contactDampButton?.classList.toggle("active", collision.contactDampEnabled !== false);
    this.corrCapButton?.classList.toggle("active", collision.corrCapEnabled !== false);
    this.gravitySinkButton?.classList.toggle("active", !!collision.gravitySinkEnabled);
  }
}
