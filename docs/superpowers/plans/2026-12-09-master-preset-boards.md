# Master preset boards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nest master presets under per-board folders, filter Play by active board, and auto-select the board from hello.

**Architecture:** Store HTTP lists board subdirs under `master/`; `MasterPresetHandler` loads one board at a time with per-board localStorage; `PresetUi` adds a board select; `boardLink` maps hello names via `boardPresetMap.js`.

**Tech Stack:** Lab JS modules, Node `storeServer.js`, existing `{ name, data }` JSON presets.

## Global Constraints

- Only master nests by board; other preset types stay flat.
- Lab never writes `store/`.
- Series tags, `all` view, File System Access local root are out of scope.
- Hello map: `"3.4C"` → `3.4c`; unknown/missing folder keeps current board.
- Board folder slug: `^[a-zA-Z0-9][a-zA-Z0-9._-]*$` (allows `3.4c`, `tRGB`); reject `..`.

---

### Task 1: Migrate store files

**Files:**
- Move: `applications/web/store/presets/master/*.json` → `applications/web/store/presets/master/lab/`
- Create: `applications/web/store/presets/master/3.4c/` (empty, with `.gitkeep` if needed)

- [ ] **Step 1:** Create `lab/` and `3.4c/`; move all flat master JSON into `lab/`.
- [ ] **Step 2:** Confirm no `*.json` remain directly under `master/`.

### Task 2: Store server nested master routes

**Files:**
- Modify: `applications/web/src/com/store/storeServer.js`

- [ ] **Step 1:** Allow `GET /presets/master/` → board dir names (A–Z).
- [ ] **Step 2:** Allow `GET /presets/master/<board>/` → JSON filenames; `GET /presets/master/<board>/<file>.json` → body.
- [ ] **Step 3:** Keep flat routes for other types.

### Task 3: Board map + master handler board scope

**Files:**
- Create: `applications/web/src/presets/boardPresetMap.js`
- Modify: `applications/web/src/presets/masterPresetHandler.js` (or override load/save in master)
- Modify: `applications/web/src/presets/presetManager.js` as needed for board API

- [ ] **Step 1:** Export `helloNameToBoard(name)` and `DEFAULT_BOARD = "lab"`.
- [ ] **Step 2:** Master handler: discover boards, `activeBoard`, load files for one board, localStorage nested by board.
- [ ] **Step 3:** Expose `getBoards`, `getActiveBoard`, `setActiveBoard` on manager for master.

### Task 4: UI + hello + Play

**Files:**
- Modify: `applications/web/src/ui/panels/presetUi.js`
- Modify: `applications/web/src/ui/css/presets.css` if needed
- Modify: `applications/web/src/com/board/boardLink.js`

- [ ] **Step 1:** Inline board `<select>` with preset select; change stops Play and refreshes list.
- [ ] **Step 2:** On hello, map name → board if folder exists; emit/refresh UI.
- [ ] **Step 3:** Play/Prev/Next already use options for active board (verify).

### Task 5: Tests + docs

**Files:**
- Modify: `applications/web/src/com/board/boardSplineSync.test.mjs`
- Modify: `doc/migration/2026-11-22-preset-store-design.md` (short nesting note)

- [ ] **Step 1:** Point hard-coded paths at `master/lab/…`.
- [ ] **Step 2:** Document master board nesting delta.
