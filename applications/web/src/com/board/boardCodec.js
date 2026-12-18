// Lab copy of the C++ frame codec in src/link/board_link.cpp.
// Magic A5 5A, version 1, opcode, length u16 LE, payload, CRC-16/CCITT-FALSE.

export const LINK_VERSION = 1;
export const OP_SET = 0x01;
export const OP_SPECTRUM = 0x05;
export const OP_HELLO = 0x10;
export const OP_HELLO_REPLY = 0x11;
export const OP_SPLINE_PUT = 0x20;
export const OP_SPLINE_SELECT = 0x21;
export const OP_SPLINE_CATALOG = 0x22;
export const OP_SPLINE_ACK = 0x23;
export const OP_VALUES = 0x81;
export const OP_LOAD = 0x84;
export const OP_PERF = 0x85;
export const MAX_ENTRIES = 64;
export const PERF_BYTES = 86;
export const FEAT_PULSE = 1;
export const FEAT_MIC = 2;
export const FEAT_ORGANIC = 4;
export const FEAT_VORONOI = 8;
export const FEAT_SPLINE = 16;
export const FEAT_IMU = 32;
export const SHAPE_CIRCULAR = 1;
export const STEM_BYTES = 16;
export const SPLINE_ACK_OK = 0;
export const SPLINE_ACK_MISSING = 1;
export const SPLINE_ACK_BAD = 2;
export const SPLINE_ACK_FULL = 3;
export const SPLINE_PUT_HEADER = STEM_BYTES + 3;

const MAX_PAYLOAD = MAX_ENTRIES * 5;

function crc16(bytes, start, len) {
  let crc = 0xffff;
  for (let i = 0; i < len; i++) {
    crc ^= bytes[start + i] << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
      crc &= 0xffff;
    }
  }
  return crc;
}

function putU16(out, offset, value) {
  out[offset] = value & 0xff;
  out[offset + 1] = (value >> 8) & 0xff;
}

function putU32(out, offset, value) {
  out[offset] = value & 0xff;
  out[offset + 1] = (value >>> 8) & 0xff;
  out[offset + 2] = (value >>> 16) & 0xff;
  out[offset + 3] = (value >>> 24) & 0xff;
}

function getU16(bytes, offset) {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function putF32(out, offset, value) {
  const buf = new ArrayBuffer(4);
  new DataView(buf).setFloat32(0, value, true);
  const src = new Uint8Array(buf);
  out.set(src, offset);
}

function getF32(bytes, offset) {
  const buf = new ArrayBuffer(4);
  new Uint8Array(buf).set(bytes.subarray(offset, offset + 4));
  return new DataView(buf).getFloat32(0, true);
}

export function encodeFrame(opcode, payload) {
  const len = payload ? payload.length : 0;
  if (len > MAX_PAYLOAD) return null;
  const out = new Uint8Array(len + 8);
  out[0] = 0xa5;
  out[1] = 0x5a;
  out[2] = LINK_VERSION;
  out[3] = opcode;
  putU16(out, 4, len);
  if (len) out.set(payload, 6);
  putU16(out, 6 + len, crc16(out, 2, len + 4));
  return out;
}

export function encodeEntries(opcode, entries) {
  if (entries.length > MAX_ENTRIES) return null;
  const payload = new Uint8Array(entries.length * 5);
  entries.forEach((entry, i) => {
    payload[i * 5] = entry.index & 0xff;
    putF32(payload, i * 5 + 1, entry.value);
  });
  return encodeFrame(opcode, payload);
}

export function encodeHelloRequest() {
  return encodeFrame(OP_HELLO, new Uint8Array(0));
}

export function encodeSpectrum(on, hud = false) {
  return encodeFrame(OP_SPECTRUM, new Uint8Array([on ? 1 : 0, hud ? 1 : 0]));
}

export function readHello(payload) {
  if (!payload || payload.length < 73) return null;
  const nameBytes = payload.subarray(0, 24);
  let end = nameBytes.indexOf(0);
  if (end < 0) end = 24;
  const name = new TextDecoder().decode(nameBytes.subarray(0, end));
  const mask = [];
  for (let i = 0; i < 8; i++) mask.push(getU32(payload, 41 + i * 4));
  return {
    name,
    width: getU16(payload, 24),
    height: getU16(payload, 26),
    screenRatio: getF32(payload, 28),
    shape: payload[32],
    maxParticles: getU16(payload, 33),
    maxPoints: getU16(payload, 35),
    features: getU32(payload, 37),
    mask,
  };
}

function getU32(bytes, offset) {
  return (bytes[offset] |
    (bytes[offset + 1] << 8) |
    (bytes[offset + 2] << 16) |
    (bytes[offset + 3] << 24)) >>> 0;
}

export function readEntries(payload) {
  if (!payload || payload.length % 5 !== 0) return null;
  const count = payload.length / 5;
  if (count > MAX_ENTRIES) return null;
  const entries = [];
  for (let i = 0; i < count; i++) {
    entries.push({ index: payload[i * 5], value: getF32(payload, i * 5 + 1) });
  }
  return entries;
}

export function readLoad(payload) {
  if (!payload || payload.length < 3) return null;
  const fps = getU16(payload, 0);
  if (payload.length >= 5) {
    return { fps, cpu0: payload[2], cpu1: payload[3], total: payload[4] };
  }
  const cpu = payload[2];
  return { fps, cpu0: cpu, cpu1: cpu, total: cpu };
}

const PERF_STAGE_KEYS = [
  "touch", "link", "apply", "pulse", "phys", "turb", "integ", "coll", "bound", "mode", "pub",
  "fill", "draw", "spec", "glyph", "copy", "msync", "wait", "other", "wall",
];

export function readPerf(payload) {
  if (!payload || payload.length < PERF_BYTES) return null;
  let o = 0;
  const sub = getU16(payload, o);
  o += 2;
  const out = { sub };
  for (const key of PERF_STAGE_KEYS) {
    out[key] = getU32(payload, o);
    o += 4;
  }
  out.core = payload[o++];
  out.idle0 = payload[o++];
  out.idle1 = payload[o++];
  out.msyncErr = payload[o++];
  return out;
}

export function createParser() {
  return { buf: new Uint8Array(8 + MAX_PAYLOAD), filled: 0 };
}

function shiftOne(parser) {
  parser.buf.copyWithin(0, 1, parser.filled);
  parser.filled--;
}

// Returns one frame { opcode, payload: Uint8Array } or null. Payload is a copy.
export function take(parser) {
  for (;;) {
    if (parser.filled < 8) return null;
    if (parser.buf[0] !== 0xa5 || parser.buf[1] !== 0x5a || parser.buf[2] !== LINK_VERSION) {
      shiftOne(parser);
      continue;
    }
    const plen = getU16(parser.buf, 4);
    if (plen > MAX_PAYLOAD) {
      shiftOne(parser);
      continue;
    }
    const frame = plen + 8;
    if (parser.filled < frame) return null;
    const expect = crc16(parser.buf, 2, plen + 4);
    const got = getU16(parser.buf, 6 + plen);
    if (expect !== got) {
      shiftOne(parser);
      continue;
    }
    const opcode = parser.buf[3];
    const payload = parser.buf.slice(6, 6 + plen);
    const rest = parser.filled - frame;
    parser.buf.copyWithin(0, frame, frame + rest);
    parser.filled = rest;
    return { opcode, payload };
  }
}

export function feed(parser, byte) {
  if (parser.filled >= parser.buf.length) shiftOne(parser);
  parser.buf[parser.filled++] = byte;
  return take(parser);
}

export function maskHas(mask, index) {
  if (!mask) return false;
  const word = mask[index >> 5] >>> 0;
  return ((word >>> (index & 31)) & 1) === 1;
}

export function stemHash(stem) {
  let h = 0x811c9dc5;
  const text = String(stem || "");
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i) & 0xff;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

function writeStem(out, offset, stem) {
  out.fill(0, offset, offset + STEM_BYTES);
  const text = String(stem || "");
  for (let i = 0; i < STEM_BYTES - 1 && i < text.length; i++) {
    out[offset + i] = text.charCodeAt(i) & 0xff;
  }
}

function readStem(bytes, offset) {
  const slice = bytes.subarray(offset, offset + STEM_BYTES);
  let end = slice.indexOf(0);
  if (end < 0) end = STEM_BYTES - 1;
  return new TextDecoder().decode(slice.subarray(0, end));
}

export function encodeSplineSelect(stem, mode) {
  const payload = new Uint8Array(STEM_BYTES + 1);
  writeStem(payload, 0, stem);
  payload[STEM_BYTES] = mode & 0xff;
  return encodeFrame(OP_SPLINE_SELECT, payload);
}

export function encodeSplinePut(stem, mode, seq, count, floatBytes) {
  const floats = floatBytes || new Uint8Array(0);
  if (floats.length % 4 !== 0) return null;
  if (SPLINE_PUT_HEADER + floats.length > MAX_PAYLOAD) return null;
  const payload = new Uint8Array(SPLINE_PUT_HEADER + floats.length);
  writeStem(payload, 0, stem);
  payload[STEM_BYTES] = mode & 0xff;
  payload[STEM_BYTES + 1] = seq & 0xff;
  payload[STEM_BYTES + 2] = count & 0xff;
  if (floats.length) payload.set(floats, SPLINE_PUT_HEADER);
  return encodeFrame(OP_SPLINE_PUT, payload);
}

export function readSplineCatalog(payload) {
  if (!payload || payload.length < 2) return null;
  const count = getU16(payload, 0);
  if (payload.length !== 2 + count * 4) return null;
  const hashes = [];
  for (let i = 0; i < count; i++) hashes.push(getU32(payload, 2 + i * 4));
  return hashes;
}

export function readSplineAck(payload) {
  if (!payload || payload.length < 5) return null;
  return { status: payload[0], stemHash: getU32(payload, 1) };
}

export function floatsToBytes(floats) {
  const out = new Uint8Array(floats.length * 4);
  for (let i = 0; i < floats.length; i++) putF32(out, i * 4, floats[i]);
  return out;
}

function pointXY(pt) {
  if (Array.isArray(pt) && pt.length >= 2) return [Number(pt[0]), Number(pt[1])];
  if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) return [Number(pt.x), Number(pt.y)];
  return null;
}

/** Pack contours for the board (mode 0/1/2). Same layout as WiFi tune. Max 16 / 256 for lowres. */
export function packSplineContours(contours, mode, maxPoints = 256) {
  if (!Array.isArray(contours) || contours.length > 16) return null;
  let pointTotal = 0;
  for (const c of contours) {
    if (!Array.isArray(c.points) || c.points.length < 2) return null;
    pointTotal += c.points.length;
  }
  if (pointTotal > maxPoints) return null;
  const pack = [mode & 0xff, contours.length];
  for (const c of contours) {
    const pts = c.points;
    let flag = 0;
    if (c.closed) flag = c.evenodd ? 2 : 1;
    pack.push(pts.length, flag);
    for (const pt of pts) {
      const xy = pointXY(pt);
      if (!xy) return null;
      pack.push(xy[0], xy[1]);
    }
  }
  return { pack, pointTotal };
}

export function chunkSplinePut(stem, mode, packFloats) {
  const bytes = floatsToBytes(packFloats);
  const maxChunk = MAX_PAYLOAD - SPLINE_PUT_HEADER;
  const chunkCount = Math.max(1, Math.ceil(bytes.length / maxChunk) || 1);
  if (chunkCount > 255) return null;
  const frames = [];
  for (let seq = 0; seq < chunkCount; seq++) {
    const start = seq * maxChunk;
    const slice = bytes.subarray(start, Math.min(start + maxChunk, bytes.length));
    const frame = encodeSplinePut(stem, mode, seq, chunkCount, slice);
    if (!frame) return null;
    frames.push(frame);
  }
  return frames;
}
