import { BaseRenderer } from "./baseRenderer.js";

const FIELD_DIV_DEFAULT = 4;
const EXPAND_DEFAULT = 100;
const THRESHOLD = 0.42;
const EDGE = 0.1;

function fieldDiv(value) {
  if (value === 16 || value === "16" || value === "1/16") return 16;
  if (value === 8 || value === "8" || value === "1/8") return 8;
  return FIELD_DIV_DEFAULT;
}

function liquidExpandPct(value) {
  if (value === 6 || value === "6" || value === "1/16") return 6;
  if (value === 13 || value === "13" || value === "1/8") return 13;
  if (value === 25 || value === "25" || value === "1/4") return 25;
  if (value === 50 || value === "50" || value === "1/2") return 50;
  if (value === 75 || value === "75" || value === "3/4") return 75;
  return EXPAND_DEFAULT;
}

function expandSpan(glass, pct) {
  if (pct >= 100) return Math.max(1, glass);
  if (pct === 6) return Math.max(1, Math.round(glass / 16));
  if (pct === 13) return Math.max(1, Math.round(glass / 8));
  return Math.max(1, Math.round((glass * pct) / 100));
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function sampleField(buf, fw, fh, x, y) {
  const x0 = clamp(Math.floor(x), 0, fw - 1);
  const y0 = clamp(Math.floor(y), 0, fh - 1);
  const x1 = Math.min(fw - 1, x0 + 1);
  const y1 = Math.min(fh - 1, y0 + 1);
  const tx = clamp(x - x0, 0, 1);
  const ty = clamp(y - y0, 0, 1);
  const i00 = y0 * fw + x0;
  const i10 = y0 * fw + x1;
  const i01 = y1 * fw + x0;
  const i11 = y1 * fw + x1;
  const a = buf[i00] + (buf[i10] - buf[i00]) * tx;
  const b = buf[i01] + (buf[i11] - buf[i01]) * tx;
  return a + (b - a) * ty;
}

/**
 * Lab Liquid wax. Coarse CPU density field at 1/4, 1/8, or 1/16 glass, then expand
 * onto a wax raster at glass × Expand (1, 3/4, 1/2, 1/4, 1/8, 1/16). LINEAR blit scales to canvas.
 * Kernel radius follows live particle radii × Melt. Theme levels tint the fill.
 */
export class LiquidRenderer extends BaseRenderer {
  constructor(gl, shaderManager) {
    super(gl, shaderManager);
    this.shaderType = "liquidBlit";
    this.fieldW = 0;
    this.fieldH = 0;
    this.glassW = 0;
    this.glassH = 0;
    this.waxW = 0;
    this.waxH = 0;
    this.fieldDiv = FIELD_DIV_DEFAULT;
    this.expandPct = EXPAND_DEFAULT;
    this.density = new Float32Array(0);
    this.weighted = new Float32Array(0);
    this.rgba = new Uint8Array(0);
    this.quadBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );
    this.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  ensureSize(glassW, glassH, div, expand) {
    const useDiv = fieldDiv(div);
    const useExpand = liquidExpandPct(expand);
    const fw = Math.max(1, Math.ceil(glassW / useDiv));
    const fh = Math.max(1, Math.ceil(glassH / useDiv));
    const waxW = expandSpan(glassW, useExpand);
    const waxH = expandSpan(glassH, useExpand);
    if (
      this.glassW === glassW &&
      this.glassH === glassH &&
      this.fieldDiv === useDiv &&
      this.expandPct === useExpand &&
      this.fieldW === fw &&
      this.fieldH === fh &&
      this.waxW === waxW &&
      this.waxH === waxH
    ) {
      return;
    }
    this.glassW = glassW;
    this.glassH = glassH;
    this.fieldDiv = useDiv;
    this.expandPct = useExpand;
    this.fieldW = fw;
    this.fieldH = fh;
    this.waxW = waxW;
    this.waxH = waxH;
    this.density = new Float32Array(fw * fh);
    this.weighted = new Float32Array(fw * fh);
    this.rgba = new Uint8Array(waxW * waxH * 4);
  }

  splat(view, levels, melt) {
    const density = this.density;
    const weighted = this.weighted;
    density.fill(0);
    weighted.fill(0);

    const count = view.count;
    const fw = this.fieldW;
    const fh = this.fieldH;
    const glassW = this.glassW;
    const glassH = this.glassH;
    const renderScale = view.renderScale || 1;
    const meltScale = Number.isFinite(melt) ? melt : 1.4;
    const useLive = !!view.affectScale;

    for (let i = 0; i < count; i++) {
      const x = view.x ? view.x[i] : view.particles[i * 2];
      const y = view.y ? view.y[i] : view.particles[i * 2 + 1];
      const raw = useLive && view.radius ? view.radius[i] : view.baseRadius;
      const diskDiam = Math.max(1, (raw ?? view.baseRadius ?? 0) * renderScale);
      const radiusGlass = 0.5 * diskDiam * meltScale;
      const radiusField = Math.max(0.75, radiusGlass * fw / glassW);
      const cx = x * fw;
      const cy = y * fh;
      const x0 = Math.max(0, Math.floor(cx - radiusField));
      const x1 = Math.min(fw - 1, Math.ceil(cx + radiusField));
      const y0 = Math.max(0, Math.floor(cy - radiusField));
      const y1 = Math.min(fh - 1, Math.ceil(cy + radiusField));
      const r2 = radiusField * radiusField;
      const level = levels && i < levels.length ? levels[i] : 1;

      for (let fy = y0; fy <= y1; fy++) {
        const dy = fy + 0.5 - cy;
        const row = fy * fw;
        for (let fx = x0; fx <= x1; fx++) {
          const dx = fx + 0.5 - cx;
          const q = (dx * dx + dy * dy) / r2;
          if (q >= 1) continue;
          const k = (1 - q) * (1 - q);
          const idx = row + fx;
          density[idx] += k;
          weighted[idx] += k * level;
        }
      }
    }
  }

  expand(gradientValues, background) {
    const waxW = this.waxW;
    const waxH = this.waxH;
    const fw = this.fieldW;
    const fh = this.fieldH;
    const rgba = this.rgba;
    const bgR = Math.round(clamp(background[0] ?? 0, 0, 1) * 255);
    const bgG = Math.round(clamp(background[1] ?? 0, 0, 1) * 255);
    const bgB = Math.round(clamp(background[2] ?? 0, 0, 1) * 255);
    const lo = THRESHOLD - EDGE;
    const hi = THRESHOLD + EDGE;
    const scaleX = fw / waxW;
    const scaleY = fh / waxH;

    for (let gy = 0; gy < waxH; gy++) {
      const fy = (gy + 0.5) * scaleY - 0.5;
      for (let gx = 0; gx < waxW; gx++) {
        const fx = (gx + 0.5) * scaleX - 0.5;
        const dens = sampleField(this.density, fw, fh, fx, fy);
        const o = (gy * waxW + gx) * 4;
        if (dens <= lo) {
          rgba[o] = bgR;
          rgba[o + 1] = bgG;
          rgba[o + 2] = bgB;
          rgba[o + 3] = 255;
          continue;
        }
        const cover = dens >= hi ? 1 : smoothstep(lo, hi, dens);
        const wsum = sampleField(this.weighted, fw, fh, fx, fy);
        const tone = dens > 1e-6 ? clamp(wsum / dens, 0, 1) : 0;
        const gi = Math.min(255, Math.max(0, Math.floor(tone * 255)));
        const c = gradientValues && gradientValues[gi] ? gradientValues[gi] : { r: 1, g: 1, b: 1 };
        rgba[o] = Math.round((bgR + (c.r * 255 - bgR) * cover));
        rgba[o + 1] = Math.round((bgG + (c.g * 255 - bgG) * cover));
        rgba[o + 2] = Math.round((bgB + (c.b * 255 - bgB) * cover));
        rgba[o + 3] = 255;
      }
    }
  }

  blit() {
    const gl = this.gl;
    const program = this.shaderManager.use(this.shaderType);
    if (!program) {
      throw new Error(`Failed to use shader "${this.shaderType}" for liquid rendering`);
    }

    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      this.waxW,
      this.waxH,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      this.rgba
    );

    const posLoc = program.attributes.position;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer);
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(posLoc, 0);

    const texLoc = program.uniforms.uTex;
    if (texLoc) gl.uniform1i(texLoc, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(posLoc);
  }

  /**
   * @param {object} view SoA buffers from particleBuffers
   * @param {{ levels?: Float32Array|null, gradientValues?: Array|null, melt?: number, liquidDiv?: number, liquidExpand?: number, background?: number[] }} [opts]
   */
  draw(view, opts = {}) {
    if (!view || typeof view.count !== "number") {
      throw new Error("LiquidRenderer.draw expects SoA buffers { count, x, y, radius }");
    }
    const canvas = this.gl.canvas;
    const glassW = canvas.width || 1;
    const glassH = canvas.height || 1;
    this.ensureSize(glassW, glassH, opts.liquidDiv, opts.liquidExpand);
    this.splat(view, opts.levels, opts.melt);
    this.expand(opts.gradientValues, opts.background || [0, 0, 0]);
    this.blit();
  }
}
