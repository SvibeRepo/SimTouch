# Theme Invert Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an **inv.** checkbox beside Theme that reverses the shared 256-entry colour LUT and persists in presets.

**Architecture:** `Gradients` keeps a forward LUT and serves a possibly reversed table via `setInverted`. Lab UI binds `colors.gradientInvert`; `gridGenRenderer.setGrid` syncs the flag after theme apply. Particles and cells both read `getValues()`.

**Tech Stack:** Pattern lab JavaScript, lil-gui, existing `gridChanged` / preset paths.

## Global Constraints

- Lab JavaScript only; no Rust/C++/suit bus changes.
- Default and missing `gradientInvert` are `false`.
- Non-`true` stored values load as `false`.

---

### Task 1: Gradients invert API

**Files:**
- Modify: `applications/web/src/shader/gradients.js`

**Interfaces:**
- Produces: `setInverted(inverted: boolean): void`, `isInverted(): boolean`
- Consumes: existing `applyPreset` / `setColorStops` / `getValues`

- [x] **Step 1: Keep a forward LUT; serve inverted copy from `values`**

Add `this.inverted = false` and `this.forwardValues` (256 `{r,g,b}` objects). Fill `forwardValues` in `applyPreset` and `update()`. Add:

```js
setInverted(inverted) {
  this.inverted = inverted === true;
  this.refreshServedValues();
}

isInverted() {
  return this.inverted === true;
}

refreshServedValues() {
  for (let i = 0; i < 256; i++) {
    const src = this.inverted ? this.forwardValues[255 - i] : this.forwardValues[i];
    this.values[i].r = src.r;
    this.values[i].g = src.g;
    this.values[i].b = src.b;
  }
}
```

Call `refreshServedValues()` at the end of `applyPreset` and `update()` so theme changes keep the current invert flag.

- [x] **Step 2: Smoke-check in node or browser console**

After load: `g.applyPreset('c0'); const a = g.getValues()[0]; g.setInverted(true);` then `g.getValues()[0]` equals former `g.getValues()[255]` (pre-invert snapshot of end).

### Task 2: Default param + renderer sync

**Files:**
- Modify: `applications/web/src/main.js` (default `colors`)
- Modify: `applications/web/src/renderer/gridGenRenderer.js` (`setGrid` theme block)
- Modify: `applications/web/src/presets/presetManager.js` (minimal grid default colors)

- [x] **Step 1: Add `gradientInvert: false` next to `gradientPreset` in main defaults**

- [x] **Step 2: After theme apply in `setGrid`, call**

```js
this.gradient.setInverted(colorsConfig?.gradientInvert === true);
```

Always sync invert (not only when the preset string changes), so toggling inv. alone updates the LUT.

- [x] **Step 3: Add `gradientInvert: false` to minimal grid default colors in presetManager**

### Task 3: Theme / inv. UI row + presets

**Files:**
- Modify: `applications/web/src/ui/panels/gridUi.js`
- Modify: `applications/web/src/ui/css/grid.css`

- [x] **Step 1: Build a flex row; Theme left, inv. checkbox right**

Replace the full-width Theme block with a container (class `theme-row-container`), Theme without `full-width`, plus:

```js
this.invertController = this.appearanceGui
  .add(this.uiGridParams.colors, "gradientInvert")
  .name("inv.")
  .onChange((value) => {
    eventBus.emit('gridChanged', { paramPath: 'colors.gradientInvert', value: value === true });
  });
```

Ensure `uiGridParams.colors.gradientInvert` defaults from `main.gridParams.colors` (spread already does if main has the key).

- [x] **Step 2: Wire getData / setData / updateUIState / updateControllerDisplays / getControlTargets**

- `getData.colors.gradientInvert = this.uiGridParams.colors.gradientInvert === true`
- `setData`: `gradientInvert = presetData.colors?.gradientInvert === true`; update display; emit `colors.gradientInvert`
- Refresh invert controller wherever theme is refreshed

- [x] **Step 3: CSS for `theme-row-container`** so Theme select shares the row and **inv.** sits on the right (reuse left/right-input patterns as needed)

### Task 4: Manual verify

- [ ] **Step 1: In the lab, toggle inv. — low cells take the hot end of the theme; particles match**
- [ ] **Step 2: Change Theme with inv. on — new theme stays inverted**
- [ ] **Step 3: Save/load preset with inv. on; load old preset without the field — unchecked**
