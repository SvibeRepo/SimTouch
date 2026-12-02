// Owns USB-JTAG for the 3.4C serial build. The lab page talks WebSocket only.
// DTR and RTS stay deasserted so opening the port does not reset the P4.
// VID 303A / PID 1001 is a label hint. The suit panel uses the same identity.

import { SerialPort } from "serialport";
import { WebSocketServer } from "ws";

const PORT = 8091;
let serial = null;
let client = null;

function labelFor(port) {
  const vid = (port.vendorId || "").toUpperCase();
  const pid = (port.productId || "").toUpperCase();
  const hint = vid === "303A" && pid === "1001" ? " USB-JTAG" : "";
  return `${port.path}${hint}`;
}

async function listPorts() {
  const ports = await SerialPort.list();
  return ports.map((port) => ({ path: port.path, label: labelFor(port) }));
}

function sendJson(ws, body) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(body));
}

function closeSerial() {
  const current = serial;
  serial = null;
  if (!current) return;
  current.removeAllListeners();
  if (current.isOpen) current.close();
}

function noteText(chunk) {
  const bytes = Buffer.from(chunk);
  let start = 0;
  for (let i = 0; i + 1 < bytes.length; i++) {
    if (bytes[i] === 0xa5 && bytes[i + 1] === 0x5a) {
      if (i > start) process.stdout.write(bytes.subarray(start, i).toString("utf8"));
      start = bytes.length;
      break;
    }
  }
  if (start < bytes.length) process.stdout.write(bytes.subarray(start).toString("utf8"));
}

async function openPort(path) {
  closeSerial();
  const port = new SerialPort({
    path,
    baudRate: 115200,
    autoOpen: false,
    hupcl: false,
    dtr: false,
    rts: false,
  });
  await new Promise((resolve, reject) => {
    port.open((err) => (err ? reject(err) : resolve()));
  });
  await new Promise((resolve, reject) => {
    port.set({ dtr: false, rts: false }, (err) => (err ? reject(err) : resolve()));
  });
  port.on("data", (chunk) => {
    noteText(chunk);
    if (client && client.readyState === 1) client.send(chunk);
  });
  port.on("close", () => {
    if (serial === port) serial = null;
    sendJson(client, { type: "closed" });
  });
  serial = port;
}

const wss = new WebSocketServer({ port: PORT });
console.log(`[board] ws://127.0.0.1:${PORT}`);

wss.on("connection", (ws) => {
  if (client) {
    sendJson(ws, { type: "error", message: "bridge busy" });
    ws.close();
    return;
  }
  client = ws;
  listPorts()
    .then((ports) => sendJson(ws, { type: "ports", ports }))
    .catch((err) => sendJson(ws, { type: "error", message: String(err.message || err) }));

  ws.on("message", async (data, isBinary) => {
    try {
      if (isBinary) {
        if (serial && serial.isOpen) serial.write(Buffer.from(data));
        return;
      }
      const text = Buffer.isBuffer(data) ? data.toString("utf8") : String(data);
      const msg = JSON.parse(text);
      if (msg.type === "list") {
        sendJson(ws, { type: "ports", ports: await listPorts() });
      } else if (msg.type === "open" && msg.path) {
        await openPort(msg.path);
        console.log(`[board] open ${msg.path} dtr=0 rts=0`);
        sendJson(ws, { type: "opened", path: msg.path });
      } else if (msg.type === "close") {
        closeSerial();
        sendJson(ws, { type: "closed" });
      }
    } catch (err) {
      sendJson(ws, { type: "error", message: String(err.message || err) });
    }
  });

  ws.on("close", () => {
    if (client === ws) {
      client = null;
      closeSerial();
    }
  });
});
