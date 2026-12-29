import { ShaderManager } from "./shader/shaderManager.js";
// Simulation
import { ParticleSystem } from "./simulation/particles/core/particle_system.js";
import { RustCore, particleBuffers } from "./simulation/particles/core/rust_core.js";
import { TurbulenceField } from "./simulation/particles/turbulences/turbulence_manager.js";
import { VoronoiField } from "./simulation/particles/forces/voronoi.js";
// CoreGrid   
import { DimensionManager } from "./simulation/grid/lattice/dimension_manager.js";
import { BoundaryManager } from "./simulation/grid/lattice/boundary_manager.js";
// UI
import { UiManager } from "./ui/uiManager.js";
// Input
import { MouseForces } from "./simulation/particles/forces/touch.js";
import { ExternalInputConnector } from "./input/externalInputConnector.js";
import { ImuForces } from "./simulation/particles/forces/imu.js";
import { JoystickRenderer } from "./renderer/joystickRenderer.js";
import { MicInputForces } from "./simulation/particles/forces/mic.js";
import { DataVisualization } from "./renderer/dataVisualization.js";
import { SoundVisualizer } from "./sound/soundVisualizer.js";
// Renderer
import { GridGenRenderer } from "./renderer/gridGenRenderer.js";
import { BoundaryRenderer } from "./renderer/boundaryRenderer.js";
import { ParticleRenderer } from "./renderer/particleRenderer.js";
import { LiquidRenderer } from "./renderer/liquidRenderer.js";
// Udp
import { ModulatorManager } from "./input/modulatorManager.js";
import { comManager } from "./com/comManager.js";
import { eventBus } from "./util/eventManager.js";
import { debugManager } from "./util/debugManager.js";

export class Main {
  constructor() {
    this.canvas = document.getElementById("glCanvas");
    if (!this.canvas) throw new Error("Canvas not found");

    // Create GL context with stencil buffer and store it locally
    this.gl = this.canvas.getContext("webgl2", { stencil: true });
    if (!this.gl) throw new Error("WebGL2 not supported");

    this.vizuContainer = document.createElement('div');
    this.vizuContainer.className = 'vizu-container';
    document.body.appendChild(this.vizuContainer);

    this.shaderManager = new ShaderManager(this.gl);

    this.simParams = {
      simulation: {
        paused: false,
        timeStep: 1 / 60,
        timeScale: 1.0,
        // Amount: 0 = no damp, 0.2 = max useful. Engine retain = 1 - amount.
        velocityDamping: 0,
        maxVelocity: 1,
        velocityThreshold: 0.0,
        positionThreshold: 0.0,
        picFlipRatio: 0,
        particleCount: 500,
        particleRadius: 0.01,
        restDensity: 2.0,
        engine: "rust",
      },
      boundary: {
        mode: "BOUNCE",
        shape: "CIRCULAR",
        scale: 1,
        // Amount: 0 = no friction, slider max 1. Default 0.2 ≡ old retain 0.8.
        damping: 0.2,
        restitution: 1.0,
        repulsion: 0,
      },
      rendering: {
        // Exclusive class: cell = today's grid levels; particle = visual disks only.
        outputClass: "particle",
        cellMode: "Velocity",
        // Gain 0..1 (0 = dim, 1 = bright). Linear divisor flip of prior engine max 2.10.
        maxDensity: 0.83193,
        // Lab Liquid wax. Off keeps particle disks. Melt fattens coarse-field kernels.
        liquid: false,
        melt: 1.4,
        // Coarse field divisor: 4 = 1/4 glass, 8 = 1/8 glass, 16 = 1/16 glass.
        liquidDiv: 4,
        // Wax raster as glass percent: 100 = 1, 75 = 3/4, 50 = 1/2, 25 = 1/4.
        liquidExpand: 100
      },
      // Duration (0 = instant, 0.5 = longest). Linear-in-time from prior rates 0.1 / 0.05.
      smoothing: {
        rateIn: 0.04545,
        rateOut: 0.09596
      },
      gravity: {
        directionX: 0,
        directionY: 0,
        mode: "none",
        cycleSpeed: 0.35,
        cycleSpread: 1,
      },
      collision: {
        gridSizeCollision: 10,
        repulsion: 0.5,
        particleRestitution: 0.8,
        // Contact closing-velocity damp amount (0=none, 1=full). Not a retain.
        damping: 0.3,
        contactDampEnabled: true,
        corrCapEnabled: true,
        gravitySinkEnabled: false,
      },
      turbulence: {
        strength: 4,
        fieldStrength: 4,
        fieldSign: 1,
        decaySign: 0,
        scale: 3.0,
        speed: 1.0,
        rotationSpeed: 0.0,
        rotation: 0.0,
        pullFactor: 1.0,
        affectPosition: false,
        affectPopulate: false,
        scaleField: false,
        affectSwurl: false,
        swurl: 0,
        swurlSize: 0.2,
        swurlSign: 0,
        affectScale: true,
        minScale: 0.008,
        maxScale: 0.04,
        sizeSmooth: 0,
        patternStyle: "checkerboard",
        splineFile: "",
        splineSvg: "",
        splineMode: "fill",
        decayRate: 0,
        directionBiasX: 0,
        directionBiasY: 0,
        contrast: 0.5,
        biasStrength: 0.3,
        patternFrequency: 2.0,
        noiseSeed: Math.random() * 10000,
        separation: 0,
        domainWarp: 0,
        domainWarpSpeed: 0,
        symmetryAmount: 0.0,
        phase: 0.0,
        phaseSpeed: -1,
        blurAmount: 0,
        _displayBiasAccelX: 0,
        _displayBiasAccelY: 0
      },
      voronoi: {
        strength: 0,
        edgeWidth: 0.3,
        attractionFactor: 1.0,
        cellCount: 10,
        cellMovementSpeed: 0.2,
        decayRate: 0.99,
        velocityBlendFactor: 0.7,
        pullMode: false
      },
      organic: {
        behavior: "None",
        globalForce: 0.1,
        globalRadius: 30,
        Fluid: {
          surfaceTension: 0.5,
          viscosity: 0.2
        },
        Swarm: {
          cohesion: 1.0,
          alignment: 0.7,
          separation: 1.2,
          maxSpeed: 0.5
        },
        Automata: {
          repulsion: 0.8,
          attraction: 0.5,
          threshold: 0.2
        },
        Chain: {
          linkDistance: 0,
          linkStrength: 10,
          alignment: 0.5,
          branchProb: 2,
          maxLinks: 10
        },
      },
      particleRenderer: {
        color: "FFFFFF",
        opacity: 1.0,
        showVelocityField: false,
      },
      udp: {
        enabled: false,
        debugSend: false,
        debugReceive: false
      },
      serial: {
        enabled: false,
        debugSend: false,
        debugReceive: false
      }

    };

    this.gridParams = {
      screen: {
        width: 240,
        height: 240,
        shape: "circular",
      },
      gridSpecs: {
        targetCellCount: 341,
        gap: 1,
        aspectRatio: 1.0,
        scale: 1.0,
        allowCut: 3,
        centerOffsetX: 0,
        centerOffsetY: 0,
      },
      shadow: {
        shadowIntensity: 0.17,
        shadowThreshold: 0,
        blurAmount: 0.23,
      },
      colors: {
        gridBackgroundColor: [0.0, 0.0, 0.0], //rgb(0, 0, 0)
        cellColor: [0.5, 0.5, 0.5], // Default gray 808080
        gradientPreset: 'c0',
        gradientInvert: false,
      },
      flags: {
        showGridCells: true,
        showIndices: false,
        showCellCenters: false,
        showBoundary: false,
      },
      renderSize: {
        maxRenderWidth: 960,
        maxRenderHeight: 960,
      },
      // Add default values for calculated stats (used by lil-gui .listen())
      cellCount: 0,
      cols: 0,
      rows: 0,
      calculatedCellWidth: 0,
      calculatedCellHeight: 0,
    };

    // Pass gridParams reference to ComManager
    comManager.setGridParamsRef(this.gridParams);

    this.dimensionManager = new DimensionManager(
      this.gridParams.screen.width,
      this.gridParams.screen.height,
      this.gridParams.renderSize.maxRenderWidth,
      this.gridParams.renderSize.maxRenderHeight
    );
    this.applyCurrentDimensionsAndBoundary(); // Apply dimensions early

    // Instantiate BoundaryManager
    const initialDimensions = this.dimensionManager.getDimensions();
    this.boundaryManager = new BoundaryManager(
      this.gridParams,
      initialDimensions,
      this.dimensionManager
    );

    // Get the physics boundary instance from the manager
    const physicsBoundary = this.boundaryManager.getPhysicsBoundary();
    if (!physicsBoundary) {
      throw new Error("Failed to get physicsBoundary from BoundaryManager");
    }

    // Pass the physics boundary instance to other components that need it
    this.turbulenceField = new TurbulenceField({ boundary: physicsBoundary });
    this.voronoiField = new VoronoiField({ boundary: physicsBoundary });

    // Instantiate ParticleSystem, passing the boundary manager
    this.ps = new ParticleSystem({
      turbulence: this.turbulenceField,
      voronoi: this.voronoiField,
      boundaryManager: this.boundaryManager,
    });
    this.ps.applyCollisionMetric(
      this.gridParams.screen.shape,
      this.dimensionManager.renderWidth,
      this.dimensionManager.renderHeight
    );

    this.modulatorManager = new ModulatorManager();

    this.particleRenderer = new ParticleRenderer(this.gl, this.shaderManager);
    this.liquidRenderer = new LiquidRenderer(this.gl, this.shaderManager);
    this.gridGenRenderer = new GridGenRenderer(
      this.gl,
      this.shaderManager,
      this.gridParams,
      this.dimensionManager,
      this.boundaryManager,
      this.ps
    );

    this.frame = 0;
    this.mouseForces = new MouseForces();
    this.mouseForces.setMainReference(this);
    this.mouseForces.setupMouseInteraction(this.canvas, this.ps);
    this.micForces = new MicInputForces();

    // Attach mouseForces to particleSystem
    this.ps.mouseForces = this.mouseForces;



    // Instantiate Renderers that depend on Managers
    this.boundaryRenderer = new BoundaryRenderer(
      document.body,
      this.boundaryManager,
      this.canvas
    );

    this.rustCore = new RustCore();
    this.gridGenRenderer.setRustContext(this.rustCore, this.simParams);

    eventBus.on('gridChanged', this.handleGridUIChange.bind(this));
    eventBus.on('uiControlChanged', this.handleSimUIChange.bind(this));
    eventBus.emit('simParamsUpdated', { simParams: this.simParams });
    if (debugManager.get('main')) console.log("Main subscribed to uiControlChanged events for Grid UI.");
  }

  async init() {
    try {
      await this.shaderManager.init();
      try {
        await this.rustCore.init();
        this.gridGenRenderer.setRustContext(this.rustCore, this.simParams);
      } catch (error) {
        console.error("[sim-core] wasm tick failed to load; staying on the JavaScript tick", error);
      }

      this.dataVisualization = new DataVisualization(this.vizuContainer, this);
      await this.dataVisualization.init(); // Initialize DataVisualization asynchronously
      comManager.setDataVisualization(this.dataVisualization);

      // Create ImuForces instance with correct reference to gravity
      this.imuForces = new ImuForces({
        gravity: this.ps.gravity
      });

      this.externalInput = new ExternalInputConnector(
        this.mouseForces,
        this.imuForces,
        this.micForces
      )
        .enable()
        .setSensitivity(0.001);



      this.joystickRenderer = new JoystickRenderer(this.vizuContainer, this.externalInput.imuForces, this);
      this.imuForces.setJoystickRenderer(this.joystickRenderer);


      this.audioAnalyzer = this.micForces.analyzer;

      this.soundVisualizer = new SoundVisualizer({
        container: this.vizuContainer,
        analyzer: this.audioAnalyzer,
        width: 400,
        height: 150,
        visualizations: ['spectrum', 'volume', 'waveform', 'bands'],
        showFps: false,
        theme: 'dark'
      });
      this.soundVisualizer.initialize();

      // Hold the first frame until the selected master preset is applied so the
      // compiled defaults never paint or step before the store load finishes.
      const previousVisibility = document.body.style.visibility;
      document.body.style.visibility = "hidden";
      try {
        this.ui = new UiManager(this);
        try {
          await this.ui.presetReady;
        } catch (error) {
          console.warn("[presets] startup apply failed; continuing with current UI", error);
        }
        this.setGridParams(this.gridParams);
      } finally {
        document.body.style.visibility = previousVisibility || "";
      }
      this.animate();

      return true;
    } catch (error) {
      console.error("Failed to initialize:", error);
      throw error;
    }
  }

  handleSimUIChange({ paramPath, value }) {

    // Original logic for simParams
    const keys = paramPath.split('.');
    let current = this.simParams;
    for (let i = 0; i < keys.length - 1; i++) {
      if (!current[keys[i]]) {
        current[keys[i]] = {};
      }
      current = current[keys[i]];
      if (!current) { console.error(`Invalid paramPath structure: ${paramPath} at segment ${keys[i]}`); return; }
    }
    if (!current) { console.error(`Invalid paramPath structure before final assignment: ${paramPath}`); return; }
    current[keys[keys.length - 1]] = value;
    if (debugManager.get('events')) console.log(`SimParams updated via UI: ${paramPath} = ${value}`);

    eventBus.emit('simParamsUpdated', { simParams: this.simParams });
  }

  handleGridUIChange({ paramPath, value }) {
    const validGridPrefixes = ['screen', 'gridSpecs', 'shadow', 'colors', 'flags', 'renderSize'];
    const pathRoot = paramPath.split('.')[0];
    if (!validGridPrefixes.includes(pathRoot)) {
      if (debugManager.get('events')) console.log(`handleGridUIChange received non-grid path: ${paramPath}. Ignoring.`);
      return;
    }

    if (debugManager.get('main')) console.log(`Grid UI Change Received: ${paramPath} =`, value);
    try {
      const parts = paramPath.split('.');
      let current = this.gridParams;

      for (let i = 0; i < parts.length - 1; i++) {
        if (current[parts[i]] === undefined) {
          console.error(`handleGridUIChange: Invalid path segment ${parts[i]} in ${paramPath}`);
          return;
        }
        current = current[parts[i]];
      }

      const finalKey = parts[parts.length - 1];

      if (paramPath === 'screen') {
        if (!this.gridParams.screen) this.gridParams.screen = {};
        Object.assign(this.gridParams.screen, value);
      } else {
        if (current[finalKey] !== undefined) {
          current[finalKey] = value;
        } else {
          console.error(`handleGridUIChange: Invalid final key ${finalKey} in ${paramPath}`);
          return;
        }
      }
      this.setGridParams(this.gridParams);

    } catch (error) {
      console.error(`Error handling grid UI change (${paramPath}=${value}):`, error);
    }
  }

  drawParticles() {
    const buffers = particleBuffers(
      this.ps,
      this.ps.useVariableRadii?.() ?? this.simParams.turbulence.affectScale
    );
    if (this.simParams.rendering.outputClass === "particle") {
      const levels = this.gridGenRenderer.computeParticleLevels();
      const gradientValues = this.gridGenRenderer.gradient?.getValues?.();
      if (this.simParams.rendering.liquid) {
        this.liquidRenderer.draw(buffers, {
          levels,
          gradientValues,
          melt: this.simParams.rendering.melt,
          liquidDiv: this.simParams.rendering.liquidDiv,
          liquidExpand: this.simParams.rendering.liquidExpand,
          background: this.gridParams?.colors?.gridBackgroundColor,
        });
        return;
      }
      this.particleRenderer.draw(buffers, { levels, gradientValues });
      return;
    }
    this.particleRenderer.draw(buffers);
  }

  animate() {
    if (!this.simParams.simulation.paused) this.render();
    requestAnimationFrame(() => this.animate());
  }

  render() {
    this.frame++;
    this.ui.headroom.beginFrame();
    const sim = this.simParams.simulation;

    if (sim.engine === "js") {
      // Rust attach leaves x/y on the wasm arrays. The JavaScript tick writes
      // the interleaved buffer, and getParticles prefers x/y while they are set,
      // so the picture stays on the last Rust frame until those views are dropped.
      if (this.rustCore?.ready) this.rustCore.detach(this.ps);
      // Noise and voronoi clocks advance once inside ps.step:
      // physics_dt = timeStep * SimSpeed, then noise time += physics_dt * T-Speed.
      // Touch apply also lives inside ps.step (apply_touch).
      const timeStep = sim.timeStep ?? this.ps.timeStep;
      const timeScale = sim.timeScale ?? this.ps.timeScale ?? 1;
      this.ps.timeStep = timeStep;
      this.ps.timeScale = timeScale;
      this.imuForces.apply(timeStep * timeScale);
      this.ps.step();
      this.gridGenRenderer.draw();
      this.drawParticles();
    } else {
      // Raw frame dt; wasm applies time_scale inside step (playback contract).
      const timeStep = sim.timeStep ?? this.ps.timeStep;
      const timeScale = sim.timeScale ?? this.ps.timeScale ?? 1;
      if (this.rustCore?.ready) {
        this.rustCore.prepare(this.ps);
      } else if (!this._warnedMissingWasm) {
        console.error("[sim-core] wasm tick is not loaded. Run npm run build:core.");
        this._warnedMissingWasm = true;
      }

      // Noise mode still drives bias from the lab pointer. Particle modes feed
      // the wasm touch force so the rust tick matches the board / JS override.
      const mouse = this.ps.mouseForces;
      mouse.syncActiveFromState();
      if (mouse.isInNoiseMode?.() && mouse.isActive) {
        mouse.update(this.ps);
      }
      this.imuForces.apply(timeStep * timeScale);

      if (this.rustCore?.ready) {
        const pos = mouse.mouseState?.position ||
          (mouse.externalInputEnabled ? mouse.externalMouseState?.position : null);
        const pressed = !!mouse.isActive && !!pos && !mouse.isInNoiseMode?.();
        const repulse = !!(mouse.mouseState?.buttons?.has?.(2) ||
          (mouse.externalInputEnabled && mouse.externalMouseState?.button === 2));
        this.rustCore.setTouch(pos?.x ?? 0.5, pos?.y ?? 0.5, pressed, repulse);
        if (pressed) mouse.neutralizeOtherForces(this.ps);
        else mouse.restoreOtherForces(this.ps);
        this.rustCore.sync(this);
        this.rustCore.step(timeStep);
        this.rustCore.attach(this.ps);
        this.rustCore.writeBack(this.turbulenceField);
      }

      this.gridGenRenderer.draw();
      this.drawParticles();
    }

    const error = this.gl.getError();
    if (error) {
      console.error("WebGL Error:", error);
    }

    this.ui.update(this.ps.timeStep);
    this.modulatorManager.update(this.ps.timeStep);
    this.ui.headroom.endFrame();
  }

  static async create() {
    const main = new Main();
    await main.init();
    return main;
  }

  setupMouseDebug() {
    this.canvas.addEventListener("mousedown", (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const mouseX = (e.clientX - rect.left) / rect.width;
      const mouseY = (e.clientY - rect.top) / rect.height;

      console.table({
        "Mouse Click": {
          x: mouseX.toFixed(3),
          y: mouseY.toFixed(3),
        },
        "Relative to Center": {
          x: (mouseX - 0.5).toFixed(3),
          y: (mouseY - 0.5).toFixed(3),
        },
        "Canvas Pixels": {
          x: Math.round(e.clientX - rect.left),
          y: Math.round(e.clientY - rect.top),
        },
      });
    });
  }

  applyCurrentDimensionsAndBoundary() {
    if (!this.canvas || !this.gl || !this.dimensionManager) {
      console.warn("_applyCurrentDimensionsAndBoundary called before canvas, GL context, or DimensionManager was ready.");
      return;
    }
    this.dimensionManager.applyToCanvas(this.canvas);
    if (this.gridParams?.screen?.shape) {
      this.dimensionManager.applyCanvasStyle(this.canvas, this.gridParams.screen.shape);
    } else {
      console.warn("applyCurrentDimensionsAndBoundary: gridParams.screen.shape not available for styling.");
      this.dimensionManager.applyCanvasStyle(this.canvas, 'rectangular');
    }
    this.dimensionManager.applyViewport(this.gl);
    if (debugManager.get('dimensions')) console.info(`Applied canvas dimensions/settings via DimensionManager: ${this.dimensionManager.renderWidth}x${this.dimensionManager.renderHeight}`);
  }

  checkAndApplyDimensionChanges() {
    if (!this.dimensionManager || !this.gridParams?.screen || !this.gridParams?.renderSize) {
      console.warn("checkAndApplyDimensionChanges called before dependencies were ready.");
      return false;
    }
    const dimensionsChanged = this.dimensionManager.updateDimensions(
      this.gridParams.screen.width,
      this.gridParams.screen.height,
      this.gridParams.renderSize.maxRenderWidth,
      this.gridParams.renderSize.maxRenderHeight
    );
    // Always apply boundary/style settings if dimensionManager is checked,
    // regardless of whether numeric dimensions changed, to catch shape changes.
    this.applyCurrentDimensionsAndBoundary();

    // Still return whether the numeric dimensions changed for potential callers.
    return dimensionsChanged;
  }

  setGridParams(newGridParams) {
    this.checkAndApplyDimensionChanges();

    if (this.dimensionManager) {
      eventBus.emit('gridParamsUpdated', { gridParams: this.gridParams, dimensions: this.dimensionManager.getDimensions() });
    } else {
      console.warn("setGridParams: DimensionManager not ready, cannot emit gridParamsUpdated event.");
    }
  }
}

function rgbArrayToHex(rgb = [1, 1, 1]) {
  const r = Math.max(0, Math.min(255, Math.round(rgb[0] * 255)));
  const g = Math.max(0, Math.min(255, Math.round(rgb[1] * 255)));
  const b = Math.max(0, Math.min(255, Math.round(rgb[2] * 255)));
  return `${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1).toUpperCase()}`;
}

window.onload = () => Main.create().catch(console.error);