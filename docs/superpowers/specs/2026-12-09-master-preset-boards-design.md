# Master preset boards

**Status:** approved design (2026-12-09).  
**Scope:** lab master presets in `applications/web`. Series tags, firmware/STP1, and non-master preset types are out of scope for v1.

## Problem

Master Play walks one flat list. Boards need different performance tweaks of the same looks. There is no way to browse or autoplay only the presets that fit the linked board.

## Decision

Board-scoped folders under master, a board dropdown beside the preset dropdown, and hello auto-select when the mapped folder exists on disk. Series filtering is deferred.

## Store layout

```
applications/web/store/presets/master/
  lab/          # no board / authoring defaults
  3.4c/         # Waveshare 3.4C-tuned copies
  <board>/      # any other subdir discovered on disk
```

- Only **master** nests by board in v1. `pulse`, `input`, `turbulence`, `voronoi`, `organic`, `grid`, and `randomizer` stay flat as in [2026-11-22-preset-store-design.md](../../../doc/migration/2026-11-22-preset-store-design.md).
- Board folder names are slugs: letters (any case), digits, with `.`, `_`, or `-` separators (e.g. `3.4c`, `tRGB`). Paths must stay under `store/presets/master`; reject `..`.
- File body is unchanged: `{ "name", "data" }`. Filename slug rules are unchanged.
- There is no virtual `all` board. The dropdown always selects one discovered board.
- After migration, flat `master/*.json` is not served (files live under a board subdir).

### Store HTTP

Extend the read-only serve on `127.0.0.1:8081` ([storeServer.js](../../../applications/web/src/com/store/storeServer.js)):

| Request | Response |
| --- | --- |
| `GET /presets/master/` | JSON array of **board folder names** (directories only), sorted A–Z |
| `GET /presets/master/<board>/` | JSON array of `*.json` filenames in that board, sorted A–Z |
| `GET /presets/master/<board>/<file>.json` | File body |

Other type folders keep today’s list-and-file routes (`GET /presets/<type>/` → filenames).

## Lab behavior

### Board dropdown

In [presetUi.js](../../../applications/web/src/ui/panels/presetUi.js), place a board `<select>` inline with the master preset `<select>` (same row). Changing the board:

1. Sets the active board on the master handler.
2. Rebuilds the preset dropdown from that board’s file + localStorage merge.
3. Stops Play if it was running.

### Active board defaults

- On load: `lab` if that folder exists among discovered boards, else the first discovered board.
- Manual selection sticks until hello overrides it or the user picks again.
- Disconnect does **not** force `lab`; the last selected board remains.

### Hello map

Fixed table in the lab (new small module, e.g. `boardPresetMap.js`):

| Hello `name` | Board folder |
| --- | --- |
| `3.4C` | `3.4c` |

On `OP_HELLO_REPLY` ([boardLink.js](../../../applications/web/src/com/board/boardLink.js)):

- Mapped folder exists → select it and refresh the preset list.
- Mapped but folder missing → keep current board; log/status only (do not create folders from the lab).
- Unknown hello name → keep current / manual; do not guess.

### localStorage

Master working copies are scoped per board so a `lab` save never shadows a `3.4c` file of the same display name. Shape is an implementation detail of the master handler (nested map or board-qualified storage key). Other preset types keep today’s storage.

Save / delete / export / import / protected names behave as today, but only against the **active board**. Export download filename stays the preset slug; publishing a default still means copy the file into the matching board folder by hand. The lab never writes `store/`.

### Play / Prev / Next

- Walk only presets in the active board (merged file + localStorage view for that board).
- Board change while Play is on: stop Play, then switch the list. No cross-board wrap.
- Empty board: Play, Prev, and Next are no-ops.

## Migration

One-shot with this change:

1. Move every current `store/presets/master/*.json` into `store/presets/master/lab/`.
2. Create empty `store/presets/master/3.4c/` so discovery lists it (tuned copies added later by hand).
3. Update hard-coded flat paths in tests (e.g. `boardSplineSync.test.mjs` → `master/lab/heart-01.json`).
4. Document the master nesting delta next to the existing preset-store design (short note or section update).

## Out of scope (v1)

- Series / show-set tags and nested `board/series/` folders.
- Virtual `all` union view.
- Auto-cloning lab presets into a board folder inside the **repo** `store/` (the lab still never writes `store/` in v1).
- Firmware, NVS, or `STP1` layout changes.
- Board nesting for non-master preset types.
- Online local root (File System Access) — tracked below as a parallel follow-on, not part of the board pass.

## Follow-on: online local root (parallel to dev)

**Not in the board implementation pass.** Same board folder layout; different backend so a hosted lab user can keep a real folder on disk.

### Why

Dev publish today: export JSON → copy into `applications/web/store/…`. Online has no `:8081` and cannot write the deploy tree. `localStorage` is a working copy only; it is not a folder the user can browse or sync.

### Approach

File System Access API (`showDirectoryPicker` with `mode: "readwrite"`). Chromium-first. When the user picks (or creates) a root folder:

1. Lab detects whether the root already looks like a preset store (`presets/master/<board>/…`).
2. If the root is **empty** (or has no `presets/` tree): **seed** — create the full layout and copy every shipped default preset into it (all types, including `master/<board>/`). Seed source is the same tree the store serve / static host already exposes (dev `:8081` or shipped static `store/` on the host). The user does **not** create folders or copy files by hand.
3. If the root **already has** a `presets/` tree: open it as-is; do not overwrite existing JSON. Optionally offer “re-seed missing boards/files only” later; v1 of this follow-on is seed-once-on-empty.
4. After bind, list/load/save for master boards (and flat types) go through the directory handle. Dev with `:8081` up keeps today’s HTTP store unless the user explicitly binds a local root.
5. Persist the directory handle (IndexedDB) so the next visit can request permission again without re-picking, when the browser allows.

### Parallel to board v1

| Concern | Board v1 (now) | Online local root (later) |
| --- | --- | --- |
| Layout | `master/<board>/*.json` | Same paths under the user-picked root |
| Defaults source | Repo `store/` via `:8081` | Seed copy of that tree into the picked folder |
| Save | `localStorage` per board; lab never writes `store/` | Write into the picked folder (true local publish) |
| Play / hello | Active board only; hello map | Unchanged; same active-board rules |

Shipping the `store/` tree as static assets on the host is a useful seed source for step 2 when `:8081` is absent; it can land with or just after board v1 without implementing the picker.

## Check

- Empty browser with store up: board dropdown lists `lab` and `3.4c`; preset list shows only `lab` files by default.
- Selecting `3.4c` shows that board’s files only (empty until copies exist).
- Play cycles only within the active board.
- Hello `"3.4C"` selects `3.4c` when the folder exists; unknown hello leaves the board alone.
- Save under `3.4c` does not appear when the board dropdown is on `lab`.
- Flat `master/*.json` no longer appear after migration.
- Turbulence / other type stores still list flat as before.
