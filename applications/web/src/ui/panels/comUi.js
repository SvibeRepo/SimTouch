import { BaseUi } from "../baseUi.js";
import { UdpConfig } from "../../com/udp/udpConfig.js";
import { socketManager } from "../../com/udp/socketManager.js";
import { serialManager } from "../../com/serial/serialManager.js";
import { eventBus } from '../../util/eventManager.js';
import { comManager } from '../../com/comManager.js';
import { debugManager } from '../../util/debugManager.js';
import { boardLink } from '../../com/board/boardLink.js';
import { BOARD_PERF_DEFAULTS } from '../../com/board/boardFields.js';

const BOARD_PERF_HEAT_STORAGE = "simtouch.boardPerf.heatBudgets";
// warn/hot in ms for the 1s window (idle* = free %). Tuned to high-N bakeoff scale.
const BOARD_PERF_HEAT_DEFAULTS = {
  phys: { warn: 200, hot: 400 },
  turb: { warn: 150, hot: 300 },
  integ: { warn: 80, hot: 160 },
  coll: { warn: 150, hot: 300 },
  bound: { warn: 40, hot: 80 },
  mode: { warn: 100, hot: 250 },
  fill: { warn: 200, hot: 400 },
  draw: { warn: 150, hot: 350 },
  copy: { warn: 200, hot: 400 },
  wait: { warn: 400, hot: 700 },
  wall: { warn: 1100, hot: 1300 },
  touch: { warn: 30, hot: 60 },
  link: { warn: 10, hot: 25 },
  apply: { warn: 10, hot: 25 },
  pulse: { warn: 20, hot: 50 },
  pub: { warn: 10, hot: 25 },
  spec: { warn: 20, hot: 50 },
  glyph: { warn: 20, hot: 50 },
  msync: { warn: 40, hot: 80 },
  other: { warn: 50, hot: 100 },
  idle0: { warn: 40, hot: 15 },
  idle1: { warn: 40, hot: 15 },
};
const BOARD_PERF_HEAT_KEYS = Object.keys(BOARD_PERF_HEAT_DEFAULTS);
const BOARD_PERF_HEAT_WARN_RGB = [230, 184, 77];
const BOARD_PERF_HEAT_HOT_RGB = [255, 85, 51];

function cloneHeatBudgets(src) {
  const out = {};
  for (const key of BOARD_PERF_HEAT_KEYS) {
    const row = src?.[key] || BOARD_PERF_HEAT_DEFAULTS[key];
    out[key] = { warn: Number(row.warn), hot: Number(row.hot) };
  }
  return out;
}

function lerpHeatRgb(t) {
  const u = Math.max(0, Math.min(1, t));
  const rgb = BOARD_PERF_HEAT_WARN_RGB.map((a, i) =>
    Math.round(a + (BOARD_PERF_HEAT_HOT_RGB[i] - a) * u)
  );
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

export class ComUi extends BaseUi {
  // Define constant for the request option ID
  REQUEST_PORT_OPTION_ID = '--request--';

  constructor(main, container) {
    super(main, container);
    this.gui.title("Com");

    this.uiState = {
      dataVizVisible: true
    };
    this.dataVisualization = this.main.dataVisualization;

    // --- Top-Level Controls ---
    this.selectedChannel = 'udp'; // Default channel
    this.generalStatusText = 'Initializing...'; // New state for general status

    this.sendData = false;
    this.sendDataButton = document.createElement("button");
    const sendDataButton = this.sendDataButton;
    sendDataButton.textContent = "SendData";
    sendDataButton.className = "toggle-button-big"; // Apply any necessary styling
    // Event listener setup remains the same
    sendDataButton.addEventListener("click", () => {
      this.sendData = !this.sendData;
      sendDataButton.classList.toggle("active", this.sendData);
      this.dataVisualization.showDataViz(this.sendData);
      if (!this.sendData && this.dataVisualization) {
        this.dataVisualization.updateData(null);
      }
      eventBus.emit('comChannelChanged', this.sendData ? 'sendData' : 'stopData');
    });

    boardLink.install(this.gui);
    this.initBoardPerfControls();

    // Phase 1 suit / display bus controls.
    this.phase1Folder = this.gui.addFolder("Phase 1");
    this.selectorController = this.phase1Folder.add(this, 'selectedChannel', { 'UDP': 'udp', 'Serial': 'serial' })
      .name('Channel')
      .onChange(value => {
        eventBus.emit('comChannelChanged', value);
        if (value === 'udp') {
          this.udpFolder.open();
          this.serialFolder.close();
        } else {
          this.serialFolder.open();
          this.udpFolder.close();
        }
        this.updateGeneralStatus();
      });
    this.selectorController.domElement.classList.add("full-width");

    this.generalStatusController = this.phase1Folder.add(this, 'generalStatusText').name('Status');
    this.generalStatusController.domElement.classList.add("noClick");
    this.generalStatusController.domElement.style.marginTop = "0px";
    this.phase1Folder.$children.appendChild(sendDataButton);

    this.phase1Folder.add({ brightness: 100 }, "brightness", 0, 100, 1).name("Brightness").onChange((value) => { comManager.sendBrightness(value); });
    this.phase1Folder.add({ power: 50 }, "power", 0, 100, 1).name("PowerMx").onChange((value) => { comManager.sendPower(value); });
    this.udpFolder = this.phase1Folder.addFolder("UDP");
    this.serialFolder = this.phase1Folder.addFolder("Serial");
    this.rxDataVizFolder = this.phase1Folder.addFolder("Data Visualization");
    this.phase1Folder.close();
    eventBus.on("boardLinkChanged", ({ linked }) => this.setBoardLinkVisibility(linked));

    // Serial UI State
    this.serialPortList = [];
    this.selectedSerialPortId = null; // Use null for "Select Port..."
    this.serialPortDropdownController = null;
    this.serialStatusText = 'Disconnected';
    this.isSerialSupported = serialManager.isApiSupported; // Check support

    // Track folder states
    this.isUdpFolderOpen = true;
    this.isSerialFolderOpen = false;

    // Mutual Exclusion for Udp and Serial Folders (UI only now)
    this.udpFolder.onOpenClose(() => {
      if (!this.udpFolder._closed) {
        // eventBus.emit('comChannelChanged', 'udp'); // REMOVED
        this.serialFolder.close();
      }
    });

    this.serialFolder.onOpenClose(() => {
      if (!this.serialFolder._closed) {
        // eventBus.emit('comChannelChanged', 'serial'); // REMOVED
        this.udpFolder.close();
      }
    });

    // Ensure a defined initial state (e.g., udp open, serial closed)
    this.udpFolder.open();
    this.serialFolder.close();

    // Initialize folder contents
    this.initUdpControls();
    this.initSerialControls();
    this.initRxDataVizControls(); // New init method

    // Ensure correct initial folder visibility
    if (this.selectedChannel === 'udp') {
      this.udpFolder.open();
      this.serialFolder.close();
    } else {
      this.serialFolder.open();
      this.udpFolder.close();
    }
    this.updateGeneralStatus(); // Set initial general status

    eventBus.on('serialPortsUpdated', this.handleSerialPortsUpdate.bind(this));
    eventBus.on('serialConnectionStatusChanged', this.handleSerialConnectionStatus.bind(this));

    this.gui.open();
  }

  get db() {
    return debugManager.get('com');
  }

  updateGeneralStatus() {
    if (this.selectedChannel === 'udp') {
      // Use socketManager state directly
      this.generalStatusText = socketManager.isConnected ? "Connected" : "Disconnected";
    } else if (this.selectedChannel === 'serial') {
      // Use the specific serial status text
      this.generalStatusText = this.serialStatusText;
    } else {
      this.generalStatusText = 'Unknown'; // Fallback
    }

    this.generalStatusController.updateDisplay();
  }

  initUdpControls() {
    const socket = socketManager;
    if (!socket) return;

    // UDP Specific Status display
    const udpStatus = { connection: "Disconnected" };
    const udpStatusController = this.udpFolder.add(udpStatus, "connection").name("Status").disable();
    udpStatusController.domElement.classList.add("noClick");

    // Flattened Config Items
    this.udpFolder.add({ host: UdpConfig.UDP_HOST }, "host").name("UDP Host")
      .onChange((value) => { if (this.db) console.log(`UDP HOST changes ${value}`); });

    this.udpFolder.add({ port: UdpConfig.UDP_PORT }, "port", 1024, 65535, 1).name("UDP Output Port")
      .onChange((value) => { if (this.db) console.log(`UDP PORT changes ${value}`); });

    this.udpFolder.add({ port: UdpConfig.UDP_INPUT_PORT }, "port", 1024, 65535, 1).name("UDP Input Port")
      .onChange((value) => { if (this.db) console.log(`UDP input port changes ${value}`); });

    // UDP Input Tracking
    const inputStatus = { lastMessage: "None", messageCount: 0 };
    const lastMessageController = this.udpFolder.add(inputStatus, "lastMessage").name("Last Input").disable();
    const msgCountController = this.udpFolder.add(inputStatus, "messageCount").name("Message Count").disable();

    // Track message count
    socket.addMouseHandler((x, y) => {
      inputStatus.messageCount++;
      inputStatus.lastMessage = `X: ${x}, Y: ${y}`;
      lastMessageController.updateDisplay();
      msgCountController.updateDisplay();
    });

    setInterval(() => {
      udpStatus.connection = socket.isConnected ? "Connected" : "Disconnected";
      udpStatusController.updateDisplay();
      // Also update general status if UDP is the selected channel
      if (this.selectedChannel === 'udp') {
        this.updateGeneralStatus();
      }
    }, 1000);
  }

  initSerialControls() {
    // Serial Specific Status Display (bound to reactive property)
    this.serialStatusController = this.serialFolder.add(this, 'serialStatusText').name("Status").disable();
    // this.serialStatusController.domElement.classList.add("noClick");
    // this.serialStatusController.domElement.style.marginBottom = "10px";

    // Add API support dependent controls
    if (this.isSerialSupported) {
      this.populateSerialPorts(); // Build dropdown initially
    } else {
      this.serialFolder.add({ text: 'Web Serial not supported' }, 'text').name('Info').disable();
    }
  }

  // New method to initialize controls in the RxDataViz folder
  initRxDataVizControls() {
    this.rxDataVizFolder.add(this.uiState, 'dataVizVisible')
      .name('Show RX Data Viz')
      .onChange(visible => {
        this.dataVisualization.showDataViz(visible);
        // Optional: Handle data clearing if needed when hiding
        if (!visible && this.dataVisualization) {
          // this.dataVisualization.updateData(null); // Decide if clearing is desired here
        }
      });
    this.rxDataVizFolder.open(false); // Keep it closed by default? Or open? User preference. Let's start closed.
  }

  // --- Serial Helper Methods ---

  async populateSerialPorts() {
    if (!this.isSerialSupported) return;
    try {
      this.serialPortList = await serialManager.getAvailablePortsInfo();
      this.buildSerialDropdown();
    } catch (error) {
      console.error("UI Error populating serial ports:", error);
    }
  }

  buildSerialDropdown() {
    if (this.serialPortDropdownController) {
      try {
        this.serialPortDropdownController.destroy();
      } catch (e) { /* Ignore */ }
      this.serialPortDropdownController = null;
    }

    const options = { 'Select Port...': null };
    this.serialPortList.forEach(port => {
      options[port.name] = port.id;
    });
    // Add the request option
    options['[Request New Port...]'] = this.REQUEST_PORT_OPTION_ID;

    this.serialPortDropdownController = this.serialFolder.add(this, 'selectedSerialPortId', options).name('Port').onChange(this.handleSerialPortChange.bind(this));
    this.serialPortDropdownController.domElement.classList.add("full-width");
    this.serialPortDropdownController.domElement.style.marginTop = "0px";
    // Set initial value correctly
    this.serialPortDropdownController.setValue(this.selectedSerialPortId); // Set to current state value
    this.serialPortDropdownController.updateDisplay();
  }

  async handleSerialPortChange(selectedId) {
    const previousSelection = this.selectedSerialPortId;
    this.selectedSerialPortId = selectedId; // Update state immediately for UI responsiveness

    // Handle request option
    if (selectedId === this.REQUEST_PORT_OPTION_ID) {
      if (this.db?.serial) console.log("UI: Requesting new port via dropdown...");
      await serialManager.requestPort();
      // Reset selection back to previous state after request attempt
      this.selectedSerialPortId = previousSelection;
      // Use setTimeout to ensure the dropdown updates visually after the request prompt potentially blocks
      setTimeout(() => {
        this.serialPortDropdownController.setValue(this.selectedSerialPortId);
        this.serialPortDropdownController.updateDisplay();
      }, 0);
      return; // Don't proceed with connect/disconnect logic
    }

    // Handle actual port selection or "Select Port..."
    if (selectedId !== null) {
      // Connect to the selected port ID (which is a number)
      if (this.db?.serial) console.log(`UI: Port selected, ID: ${selectedId}. Attempting connect...`);
      await serialManager.connect(selectedId);
    } else {
      // User selected "Select Port..." (selectedId is null)
      if (serialManager.isConnected) {
        if (this.db?.serial) console.log("UI: 'Select Port...' chosen, disconnecting.");
        await serialManager.disconnect();
      } else {
        // If already disconnected and "Select Port..." is chosen, still update status
        this.handleSerialConnectionStatus({ connected: false, portId: null });
      }
    }
  }

  // --- Event Handlers ---

  handleSerialPortsUpdate(portInfoArray) {
    if (this.db?.serial) console.log("UI: Received serialPortsUpdated event", portInfoArray);
    this.serialPortList = portInfoArray;
    // Preserve current selection if possible
    const currentPortStillAvailable = this.serialPortList.some(p => p.id === this.selectedSerialPortId);
    if (!currentPortStillAvailable) {
      // If the previously selected port is gone (or was null), reset selection
      // But only reset if *not* connected to avoid visual glitch during refresh
      if (!serialManager.isConnected) {
        this.selectedSerialPortId = null;
      }
      // If connected port disappears, update status text? serialManager might handle this.
    }
    this.buildSerialDropdown(); // Rebuild with updated list and selection
  }

  handleSerialConnectionStatus({ connected, portId }) {
    if (this.db?.serial) console.log(`UI: Received serialConnectionStatusChanged: connected=${connected}, portId=${portId}`);
    let portName = 'N/A';
    if (connected) {
      // Find the name corresponding to the portId
      const connectedPort = this.serialPortList.find(p => p.id === portId);
      portName = connectedPort ? connectedPort.name : `Port ${portId}`;
      this.serialStatusText = `Connected (${portName})`;
      this.selectedSerialPortId = portId; // Ensure state matches
    } else {
      this.serialStatusText = 'Disconnected';
      // Only reset selection if the disconnected port matches the current selection,
      // or if portId is null (explicit disconnect). Avoid resetting if a different port disconnects.
      if (portId === this.selectedSerialPortId || portId === null) {
        this.selectedSerialPortId = null;
      }
    }

    // Update UI elements
    this.serialStatusController.updateDisplay();
    // Important: Update the controller's internal value AND the display
    // Only update if the status change pertains to the selected port or is a general disconnect
    if (portId === this.selectedSerialPortId || !connected) {
      // Replace setValue with updateDisplay to prevent recursive onChange trigger
      // this.serialPortDropdownController.setValue(this.selectedSerialPortId);
      this.serialPortDropdownController.updateDisplay();
    }

    // Update the general status display
    this.updateGeneralStatus();
  }

  initBoardPerfControls() {
    this.boardPerfFolder = this.gui.addFolder("Board perf");
    this.boardPerfFolder.close();
    this.boardPerfFolder.hide();

    // Registry 220–228. Cycle lists match the board bakeoff knobs.
    this.boardPerfGates = [
      {
        key: "period",
        index: 220,
        values: [2, 3, 1],
        label: (v) => `Period ${v}`,
        title: "Collide every Nth physics step. 2 is the high-N default.",
      },
      {
        key: "parallel",
        index: 221,
        values: [0, 1],
        label: (v) => `Parallel ${v ? "on" : "off"}`,
        title: "Split collision across both cores.",
      },
      {
        key: "cheap",
        index: 222,
        values: [0, 1],
        label: (v) => `Cheap ${v ? "on" : "off"}`,
        title: "Skip the diagonal collision stamp.",
      },
      {
        key: "stride",
        index: 223,
        values: [1, 2],
        label: (v) => `Stride ${v}`,
        title: "Size-on: paint every Nth disk. Physics radii stay.",
      },
      {
        key: "substeps",
        index: 224,
        values: [4, 2],
        label: (v) => `Substeps ${v}`,
        title: "Max physics steps per frame. 2 raises fps and runs the sim at half rate.",
      },
      {
        key: "sizeFast",
        index: 225,
        values: [0, 1],
        label: (v) => `Size fast ${v ? "on" : "off"}`,
        title: "Size uses the high-N sample. The look leaves the lab.",
      },
      {
        key: "turbPar",
        index: 226,
        values: [0, 1],
        label: (v) => `Turb par ${v ? "on" : "off"}`,
        title: "Split turbulence apply across both cores.",
      },
      {
        key: "modeOnce",
        index: 227,
        values: [0, 1],
        label: (v) => (v ? "Mode once on" : "Mode once"),
        title: "Color levels once per frame. The proximity kernel stays.",
      },
      {
        key: "stamp",
        index: 228,
        values: [0, 1],
        label: (v) => `Stamp ${v ? "on" : "off"}`,
        title: "Size-off: cap painted disks at 4 px. Off paints full P-Size. Size-on ignores this.",
      },
    ];

    this.boardPerfState = { ...BOARD_PERF_DEFAULTS };

    const container = document.createElement("div");
    container.className = "boolean-button-container";
    this.boardPerfButtons = {};

    for (const gate of this.boardPerfGates) {
      const button = document.createElement("button");
      button.className = "toggle-button";
      button.title = gate.title;
      button.textContent = gate.label(this.boardPerfState[gate.key]);
      const isBool = gate.values.length === 2 && gate.values.includes(0) && gate.values.includes(1);
      if (isBool) button.classList.toggle("active", this.boardPerfState[gate.key] === 1);
      button.addEventListener("click", () => {
        const list = gate.values;
        const cur = this.boardPerfState[gate.key];
        const next = list[(list.indexOf(cur) + 1) % list.length];
        this.boardPerfState[gate.key] = next;
        button.textContent = gate.label(next);
        if (isBool) button.classList.toggle("active", next === 1);
        boardLink.sendIndex(gate.index, next);
      });
      this.boardPerfButtons[gate.key] = button;
      container.appendChild(button);
    }

    const spacer = document.createElement("div");
    spacer.style.cssText = "height:8px;flex-basis:100%;width:100%";

    this.boardPerfStatsRow = document.createElement("div");
    this.boardPerfStatsRow.className = "board-perf-stats";
    this.boardPerfStatsRow.style.cssText =
      "display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:2px 6px;width:100%;flex-basis:100%;box-sizing:border-box;font:10px/1.3 ui-monospace,Consolas,monospace;opacity:0.9;margin:0;padding:0 2px 4px";

    // Stage times are µs in the 1s window; shown as ms. Load keeps fps/cpu.
    this.boardPerfStatDefs = [
      { key: "sub", title: "Physics substeps in the last ~1s window" },
      { key: "touch", title: "ms reading touch (1s window)", ms: true },
      { key: "link", title: "ms in the serial/board link", ms: true },
      { key: "apply", title: "ms applying pending param sets", ms: true },
      { key: "pulse", title: "ms pulse + mic modulators", ms: true },
      { key: "phys", title: "ms in ParticleSystem::step", ms: true },
      { key: "turb", title: "ms turbulence apply (inside phys)", ms: true },
      { key: "integ", title: "ms integrate / damping / gravity / touch forces", ms: true },
      { key: "coll", title: "ms collision resolve", ms: true },
      { key: "bound", title: "ms boundary enforce", ms: true },
      { key: "mode", title: "ms particle/cell color mode", ms: true },
      { key: "pub", title: "ms publish / snapshot for paint", ms: true },
      { key: "fill", title: "ms clearing the RGB565 buffer", ms: true },
      { key: "draw", title: "ms painting particles/cells", ms: true },
      { key: "spec", title: "ms spectrum bars", ms: true },
      { key: "glyph", title: "ms FPS/CPU text on glass", ms: true },
      { key: "copy", title: "ms framebuffer copy / snap", ms: true },
      { key: "msync", title: "ms DPI / present sync", ms: true },
      { key: "wait", title: "ms waiting on vsync / present", ms: true },
      { key: "other", title: "ms wall time not in the named stages", ms: true },
      { key: "wall", title: "Total ms in the window (~1s)", ms: true },
      { key: "core", title: "Which core printed the line" },
      { key: "idle0", title: "Idle-task free % on core 0", suffix: "%" },
      { key: "idle1", title: "Idle-task free % on core 1", suffix: "%" },
      { key: "msyncErr", title: "Present / msync error code (0 = ok)" },
    ];
    this.boardPerfStatEls = {};
    for (const def of this.boardPerfStatDefs) {
      const span = document.createElement("span");
      span.title = def.title;
      span.style.cssText = "white-space:nowrap;overflow:hidden;text-overflow:ellipsis";
      span.textContent = `${def.key}:—`;
      this.boardPerfStatEls[def.key] = span;
      this.boardPerfStatsRow.appendChild(span);
    }

    this.boardPerfHeatBudgets = this.loadHeatBudgets();
    this.boardPerfLastPerf = null;

    const children = this.boardPerfFolder.domElement.querySelector(".children");
    if (children) {
      children.appendChild(container);
      children.appendChild(spacer);
      children.appendChild(this.boardPerfStatsRow);
    }

    this.initHeatBudgetsUi();
    eventBus.on("boardPerfStats", (perf) => this.updateBoardPerfStats(perf));
    eventBus.on("boardPerfGates", (patch) => this.applyBoardPerfGates(patch));
  }

  loadHeatBudgets() {
    try {
      const raw = localStorage.getItem(BOARD_PERF_HEAT_STORAGE);
      if (!raw) return cloneHeatBudgets(BOARD_PERF_HEAT_DEFAULTS);
      return cloneHeatBudgets({ ...BOARD_PERF_HEAT_DEFAULTS, ...JSON.parse(raw) });
    } catch {
      return cloneHeatBudgets(BOARD_PERF_HEAT_DEFAULTS);
    }
  }

  saveHeatBudgets() {
    try {
      localStorage.setItem(BOARD_PERF_HEAT_STORAGE, JSON.stringify(this.boardPerfHeatBudgets));
    } catch {
      /* ignore quota / private mode */
    }
  }

  resetHeatBudgets() {
    this.boardPerfHeatBudgets = cloneHeatBudgets(BOARD_PERF_HEAT_DEFAULTS);
    this.saveHeatBudgets();
    this.syncHeatBudgetInputs();
    if (this.boardPerfLastPerf) this.updateBoardPerfStats(this.boardPerfLastPerf);
  }

  syncHeatBudgetInputs() {
    if (!this.boardPerfHeatInputs) return;
    for (const key of BOARD_PERF_HEAT_KEYS) {
      const row = this.boardPerfHeatInputs[key];
      const budget = this.boardPerfHeatBudgets[key];
      if (!row || !budget) continue;
      row.warn.value = String(budget.warn);
      row.hot.value = String(budget.hot);
    }
  }

  initHeatBudgetsUi() {
    this.boardPerfHeatFolder = this.boardPerfFolder.addFolder("Heat budgets");
    this.boardPerfHeatFolder.close();

    const wrap = document.createElement("div");
    wrap.className = "board-perf-heat";

    const head = document.createElement("div");
    head.className = "board-perf-heat-head";
    head.innerHTML = "<span>stage</span><span>warn</span><span>hot</span>";
    wrap.appendChild(head);

    this.boardPerfHeatInputs = {};
    for (const key of BOARD_PERF_HEAT_KEYS) {
      const budget = this.boardPerfHeatBudgets[key];
      const row = document.createElement("div");
      row.className = "board-perf-heat-row";

      const label = document.createElement("span");
      label.textContent = key;
      label.title =
        key.startsWith("idle")
          ? "Free % — warn/hot are floors (low idle heats up)"
          : "ms in the ~1s window";

      const warnInput = document.createElement("input");
      warnInput.type = "number";
      warnInput.min = "0";
      warnInput.step = "1";
      warnInput.value = String(budget.warn);

      const hotInput = document.createElement("input");
      hotInput.type = "number";
      hotInput.min = "0";
      hotInput.step = "1";
      hotInput.value = String(budget.hot);

      const apply = () => {
        const warn = Number(warnInput.value);
        const hot = Number(hotInput.value);
        if (!Number.isFinite(warn) || !Number.isFinite(hot)) return;
        this.boardPerfHeatBudgets[key] = { warn, hot };
        this.saveHeatBudgets();
        if (this.boardPerfLastPerf) this.updateBoardPerfStats(this.boardPerfLastPerf);
      };
      warnInput.addEventListener("change", apply);
      hotInput.addEventListener("change", apply);

      row.appendChild(label);
      row.appendChild(warnInput);
      row.appendChild(hotInput);
      wrap.appendChild(row);
      this.boardPerfHeatInputs[key] = { warn: warnInput, hot: hotInput };
    }

    const actions = document.createElement("div");
    actions.className = "board-perf-heat-actions";
    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.textContent = "Reset";
    resetBtn.title = "Restore default warn/hot budgets";
    resetBtn.addEventListener("click", () => this.resetHeatBudgets());
    actions.appendChild(resetBtn);
    wrap.appendChild(actions);

    const children = this.boardPerfHeatFolder.domElement.querySelector(".children");
    if (children) children.appendChild(wrap);
  }

  boardPerfHeatColor(key, value) {
    if (key === "msyncErr") {
      return Number(value) !== 0 ? lerpHeatRgb(1) : "";
    }
    const budget = this.boardPerfHeatBudgets?.[key];
    if (!budget || !Number.isFinite(Number(value))) return "";
    const v = Number(value);
    const warn = Number(budget.warn);
    const hot = Number(budget.hot);
    if (!Number.isFinite(warn) || !Number.isFinite(hot)) return "";

    // Idle free %: low is bad (inverted).
    if (key === "idle0" || key === "idle1") {
      if (v >= warn) return "";
      if (v <= hot) return lerpHeatRgb(1);
      const span = warn - hot;
      if (span <= 0) return lerpHeatRgb(1);
      return lerpHeatRgb((warn - v) / span);
    }

    if (v < warn) return "";
    if (v >= hot) return lerpHeatRgb(1);
    const span = hot - warn;
    if (span <= 0) return lerpHeatRgb(1);
    return lerpHeatRgb((v - warn) / span);
  }

  updateBoardPerfStats(perf) {
    if (!perf || !this.boardPerfStatEls) return;
    this.boardPerfLastPerf = perf;
    for (const def of this.boardPerfStatDefs) {
      const el = this.boardPerfStatEls[def.key];
      if (!el) continue;
      let raw = perf[def.key];
      if (raw === undefined || raw === null) {
        el.textContent = `${def.key}:—`;
        el.style.color = "";
        continue;
      }
      let heatValue = Number(raw);
      let display = raw;
      // Board sends µs; one decimal keeps link/apply/pub from collapsing to 0.
      if (def.ms) {
        const ms = Number(raw) / 1000;
        heatValue = ms;
        display = ms >= 100 ? Math.round(ms) : ms.toFixed(1);
      }
      el.textContent = `${def.key}:${display}${def.suffix || ""}`;
      el.style.color = this.boardPerfHeatColor(def.key, heatValue);
    }
  }

  paintBoardPerfButtons() {
    if (!this.boardPerfGates || !this.boardPerfButtons) return;
    for (const gate of this.boardPerfGates) {
      const button = this.boardPerfButtons[gate.key];
      if (!button) continue;
      const v = this.boardPerfState[gate.key];
      button.textContent = gate.label(v);
      const isBool = gate.values.length === 2 && gate.values.includes(0) && gate.values.includes(1);
      if (isBool) button.classList.toggle("active", v === 1);
    }
  }

  resetBoardPerfLabels() {
    if (!this.boardPerfGates || !this.boardPerfButtons) return;
    this.boardPerfState = { ...BOARD_PERF_DEFAULTS };
    this.paintBoardPerfButtons();
  }

  // Handshake SET echo / connect push — keep labels on the live board gates.
  applyBoardPerfGates(patch) {
    if (!patch || !this.boardPerfState) return;
    let changed = false;
    for (const [key, value] of Object.entries(patch)) {
      if (!(key in this.boardPerfState)) continue;
      const n = Number(value);
      if (!Number.isFinite(n) || this.boardPerfState[key] === n) continue;
      this.boardPerfState[key] = n;
      changed = true;
    }
    if (changed) this.paintBoardPerfButtons();
  }

  setBoardLinkVisibility(linked) {
    for (const folder of [this.udpFolder, this.serialFolder, this.rxDataVizFolder]) {
      if (linked) folder.hide();
      else folder.show();
    }
    for (const controller of [this.selectorController, this.generalStatusController]) {
      if (linked) controller.hide();
      else controller.show();
    }
    this.sendDataButton.style.display = linked ? "none" : "";
    if (this.boardPerfFolder) {
      if (linked) {
        this.resetBoardPerfLabels();
        this.boardPerfFolder.show();
        boardLink.pushBoardPerfDefaults();
      } else {
        this.boardPerfFolder.hide();
      }
    }
    if (!this.dataVisualization) return;
    if (linked) {
      this.dataVizWasVisible = this.dataVisualization.isVisible;
      if (this.dataVizWasVisible) this.dataVisualization.showDataViz(false);
      return;
    }
    if (this.dataVizWasVisible) {
      this.dataVisualization.showDataViz(true);
      this.dataVizWasVisible = false;
    }
  }
}
