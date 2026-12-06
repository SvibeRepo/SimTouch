# C++ Stem Pass (Folders + Rename Only) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move and rename `engines/cpp` physics files to the lab-aligned stems locked in `doc/migration/engine-alignment-ledger.md` §0 (2026-12-06), with no formula edits and no pattern/mode file extracts.

**Architecture:** Keep bare `#include "stem.h"` by updating PlatformIO `CPPPATH` leaf dirs in `tools/extra_script.py`. Git-move files into `particles/` and `grid/render_modes/`, rename stems and C++ type names to the shared words, then fix host compile lines and docs. Monoliths stay monoliths.

**Tech Stack:** `engines/cpp` (PlatformIO library SimTouchCore), host `g++` tests under `test/host/`, 3.4c Arduino example, ledger §0.

## Global Constraints

- Work in the nested repo `engines/cpp` (and SimTouch docs that name paths). Do not port Phase2.
- **Rename/move only.** No formula, sampler, step-order, or default-value edits.
- **Do not** extract `turbulences/patterns/*`, remaining `pattern_control/{blur,contrast,force,phase}`, or `p_*` / `g_*` mode files.
- **Do not** add `particles/behaviors/` or voronoi/organic force files (stubs stay on `ParticleSystem`).
- Keep bare includes (`#include "particle_system.h"`). Update `CPPPATH` areas; do not switch to path-qualified includes.
- Keep host helpers `simParamMaskParticleModes()` / `simParamMaskGridModes()` names (C++-only mask API; not file stems).
- Host folders stay: `config/`, `session/`, `paint/`, `arduino/`, `link/`.
- Verify with host tests + `compare-slice` fixtures after the move.

### Locked target tree (`engines/cpp/src/`)

```
particles/
  core/             particle_system, collision, collision_scales, velocity_grid, pic_flip
  boundary/         boundary
  forces/           gravity, touch
  turbulences/      turbulence_manager, spline, spline_catalog (+ .gen.h)
    pattern_control/  domain_warp, symmetry
  render_modes/     particle_render_manager
grid/
  render_modes/     grid_render_manager
  grid_geometry
  point_modes
config/ session/ paint/ arduino/ link/
```

### Type / stem renames

| Old file stem | New file stem | Old type | New type |
|---------------|---------------|----------|----------|
| `collision_metric` | `collision_scales` | (header helpers) | same symbols, new include/guard |
| `gravity_forces` | `gravity` | `GravityForces` | `Gravity` |
| `touch_forces` | `touch` | `TouchForces` | `Touch` |
| `turbulence` | `turbulence_manager` | `Turbulence` | `TurbulenceManager` |
| `particle_modes` | `particle_render_manager` | `ParticleModes` | `ParticleRenderManager` |
| `grid_modes` | `grid_render_manager` | `GridModes` | `GridRenderManager` |

Include guards follow the new stem (`SIMTOUCH_GRAVITY_H`, `SIMTOUCH_TURBULENCE_MANAGER_H`, …).

---

### Task 1: Create destination folders and git-move core + boundary

**Files:**
- Move: `src/core/particle_system.{h,cpp}` → `src/particles/core/`
- Move: `src/core/collision.{h,cpp}` → `src/particles/core/`
- Move: `src/core/collision_metric.h` → `src/particles/core/collision_scales.h`
- Move: `src/core/velocity_grid.{h,cpp}` → `src/particles/core/`
- Move: `src/core/pic_flip.{h,cpp}` → `src/particles/core/`
- Move: `src/core/boundary.{h,cpp}` → `src/particles/boundary/`
- Delete: empty `src/core/` after moves
- Modify: every `#include "collision_metric.h"` → `#include "collision_scales.h"`
- Modify: include guard inside `collision_scales.h` (`SIMTOUCH_COLLISION_METRIC_H` → `SIMTOUCH_COLLISION_SCALES_H`)

**Interfaces:**
- Consumes: existing `ParticleSystem`, `Collision`, `Boundary`, `VelocityGrid`, `PicFlip` APIs unchanged
- Produces: same APIs at new paths; bare include names unchanged except `collision_scales.h`

- [ ] **Step 1: Create folders and move with git**

```powershell
cd d:\_Projects\Svibe\SimTouch\engines\cpp
New-Item -ItemType Directory -Force -Path src/particles/core, src/particles/boundary | Out-Null
git mv src/core/particle_system.h src/particles/core/
git mv src/core/particle_system.cpp src/particles/core/
git mv src/core/collision.h src/particles/core/
git mv src/core/collision.cpp src/particles/core/
git mv src/core/collision_metric.h src/particles/core/collision_scales.h
git mv src/core/velocity_grid.h src/particles/core/
git mv src/core/velocity_grid.cpp src/particles/core/
git mv src/core/pic_flip.h src/particles/core/
git mv src/core/pic_flip.cpp src/particles/core/
git mv src/core/boundary.h src/particles/boundary/
git mv src/core/boundary.cpp src/particles/boundary/
```

- [ ] **Step 2: Fix collision_scales include guard and references**

In `src/particles/core/collision_scales.h`, rename the include guard. Then replace includes:

```powershell
Get-ChildItem -Recurse -Include *.h,*.cpp,*.md src,test,examples,doc,README.md |
  Select-String -Pattern 'collision_metric' -List |
  ForEach-Object { $_.Path }
```

Replace `#include "collision_metric.h"` with `#include "collision_scales.h"` in every hit (at least `collision.cpp`, `boundary.cpp`, `simcore_test.cpp`).

- [ ] **Step 3: Confirm `src/core` is empty and remove it**

```powershell
Get-ChildItem src/core -ErrorAction SilentlyContinue
Remove-Item src/core -Force -ErrorAction SilentlyContinue
```

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "$(cat <<'EOF'
refactor: move core physics under particles/core and particles/boundary

Align C++ folders with the lab stem lock; rename collision_metric to collision_scales.
EOF
)"
```

---

### Task 2: Move and rename forces + turbulences

**Files:**
- Move/rename: `src/forces/gravity_forces.{h,cpp}` → `src/particles/forces/gravity.{h,cpp}`
- Move/rename: `src/forces/touch_forces.{h,cpp}` → `src/particles/forces/touch.{h,cpp}`
- Move/rename: `src/forces/turbulence.{h,cpp}` → `src/particles/turbulences/turbulence_manager.{h,cpp}`
- Move: `src/forces/spline.{h,cpp}`, `spline_catalog.{h,cpp,gen.h}` → `src/particles/turbulences/`
- Move: `src/forces/pattern_control/*` → `src/particles/turbulences/pattern_control/`
- Delete: empty `src/forces/`
- Modify: type names `GravityForces`→`Gravity`, `TouchForces`→`Touch`, `Turbulence`→`TurbulenceManager`
- Modify: `particle_system.h` / `.cpp` includes and member types
- Modify: `tools/gen_spline_catalog.py` output path
- Modify: `tools/extra_script.py` comment path for gen output

**Interfaces:**
- Consumes: `SimConfig *`, particle arrays (unchanged signatures)
- Produces:
  - `namespace Gravity { void apply(float gx, float gy, float dt, float *velX, float *velY, uint16_t count); }`
  - `class Touch` with the former `TouchForces` methods
  - `class TurbulenceManager` with the former `Turbulence` methods
  - `#include "gravity.h"`, `"touch.h"`, `"turbulence_manager.h"`

- [ ] **Step 1: Create folders and git-move/rename files**

```powershell
cd d:\_Projects\Svibe\SimTouch\engines\cpp
New-Item -ItemType Directory -Force -Path src/particles/forces, src/particles/turbulences/pattern_control | Out-Null
git mv src/forces/gravity_forces.h src/particles/forces/gravity.h
git mv src/forces/gravity_forces.cpp src/particles/forces/gravity.cpp
git mv src/forces/touch_forces.h src/particles/forces/touch.h
git mv src/forces/touch_forces.cpp src/particles/forces/touch.cpp
git mv src/forces/turbulence.h src/particles/turbulences/turbulence_manager.h
git mv src/forces/turbulence.cpp src/particles/turbulences/turbulence_manager.cpp
git mv src/forces/spline.h src/particles/turbulences/
git mv src/forces/spline.cpp src/particles/turbulences/
git mv src/forces/spline_catalog.h src/particles/turbulences/
git mv src/forces/spline_catalog.cpp src/particles/turbulences/
if (Test-Path src/forces/spline_catalog.gen.h) {
  git mv src/forces/spline_catalog.gen.h src/particles/turbulences/
}
git mv src/forces/pattern_control/domain_warp.h src/particles/turbulences/pattern_control/
git mv src/forces/pattern_control/domain_warp.cpp src/particles/turbulences/pattern_control/
git mv src/forces/pattern_control/symmetry.h src/particles/turbulences/pattern_control/
git mv src/forces/pattern_control/symmetry.cpp src/particles/turbulences/pattern_control/
```

- [ ] **Step 2: Rename types and include guards inside the moved files**

In `gravity.h` / `gravity.cpp`:

```cpp
#ifndef SIMTOUCH_GRAVITY_H
#define SIMTOUCH_GRAVITY_H
// ...
namespace Gravity
{
void apply(float gx, float gy, float dt, float *velX, float *velY, uint16_t count);
}
```

In `touch.h` / `touch.cpp`: rename class `TouchForces` → `Touch`, guard `SIMTOUCH_TOUCH_H`, include `"touch.h"`.

In `turbulence_manager.h` / `.cpp`: rename class `Turbulence` → `TurbulenceManager` (all method definitions), guard `SIMTOUCH_TURBULENCE_MANAGER_H`, include `"turbulence_manager.h"`. Do not edit `pattern_value` bodies.

- [ ] **Step 3: Update ParticleSystem members and call sites**

`src/particles/core/particle_system.h`:

```cpp
#include "boundary.h"
#include "collision.h"
#include "pic_flip.h"
#include "sim_config.h"
#include "touch.h"
#include "turbulence_manager.h"
// ...
  TurbulenceManager turbulence_;
  Touch touch_;
```

`particle_system.cpp`: `#include "gravity.h"`; replace `GravityForces::apply` with `Gravity::apply`. Any local `Turbulence` / `TouchForces` names must become the new types.

- [ ] **Step 4: Point spline catalog generator at the new path**

In `tools/gen_spline_catalog.py`:

```python
"""Build src/particles/turbulences/spline_catalog.gen.h from data/splines/lowres/*.json."""
# ...
out_path = os.path.join(root, "src", "particles", "turbulences", "spline_catalog.gen.h")
```

Regenerate once:

```powershell
python tools/gen_spline_catalog.py
```

Expected: `wrote .../spline_catalog.gen.h` or `up to date`.

- [ ] **Step 5: Remove empty `src/forces` and commit**

```bash
git add -A
git commit -m "$(cat <<'EOF'
refactor: move forces under particles/ and rename to lab stems

gravity, touch, turbulence_manager, and turbulences/pattern_control match the ledger lock.
EOF
)"
```

---

### Task 3: Move and rename render mode managers

**Files:**
- Move/rename: `src/grid/particle_modes.{h,cpp}` → `src/particles/render_modes/particle_render_manager.{h,cpp}`
- Move/rename: `src/grid/grid_modes.{h,cpp}` → `src/grid/render_modes/grid_render_manager.{h,cpp}`
- Leave: `src/grid/grid_geometry.{h,cpp}`, `src/grid/point_modes.{h,cpp}`
- Modify: `SimSession.h` / `.cpp` type `ParticleModes` → `ParticleRenderManager`
- Modify: tests and example includes
- Modify: comments in `sim_params.h` that name the old types (keep function names)

**Interfaces:**
- Consumes: `ParticleSystem`, `GridGeometry`, `SimConfig` (unchanged method names on the managers)
- Produces: `class ParticleRenderManager`, `class GridRenderManager`; `#include "particle_render_manager.h"`, `"grid_render_manager.h"`
- Keeps: `simParamMaskParticleModes()`, `simParamMaskGridModes()`

- [ ] **Step 1: Create folders and git-move/rename**

```powershell
cd d:\_Projects\Svibe\SimTouch\engines\cpp
New-Item -ItemType Directory -Force -Path src/particles/render_modes, src/grid/render_modes | Out-Null
git mv src/grid/particle_modes.h src/particles/render_modes/particle_render_manager.h
git mv src/grid/particle_modes.cpp src/particles/render_modes/particle_render_manager.cpp
git mv src/grid/grid_modes.h src/grid/render_modes/grid_render_manager.h
git mv src/grid/grid_modes.cpp src/grid/render_modes/grid_render_manager.cpp
```

- [ ] **Step 2: Rename classes and guards; keep method names**

`particle_render_manager.h`:

```cpp
#ifndef SIMTOUCH_PARTICLE_RENDER_MANAGER_H
#define SIMTOUCH_PARTICLE_RENDER_MANAGER_H
#if defined(SIMTOUCH_PARTICLE_MODE)
#include "particle_system.h"
#include "sim_platform.h"
class ParticleRenderManager
{
public:
  explicit ParticleRenderManager(const SimConfig *cfg);
  ~ParticleRenderManager();
  // ... same methods: computeProximity, computeVelocity, computeNoise
};
#endif
#endif
```

`grid_render_manager.h`: rename `GridModes` → `GridRenderManager`, guard `SIMTOUCH_GRID_RENDER_MANAGER_H`. Leave `GridModeId` enum and `compute*` method names.

Update `.cpp` definitions to match.

- [ ] **Step 3: Update SimSession and call sites**

`SimSession.h`:

```cpp
#if defined(SIMTOUCH_PARTICLE_MODE)
#include "particle_render_manager.h"
#endif
// ...
  ParticleRenderManager particles_;
```

Replace `#include "grid_modes.h"` / `GridModes` in `test/host/simcore_test.cpp` and any other hits with `grid_render_manager.h` / `GridRenderManager`.

Replace `#include "particle_modes.h"` / `ParticleModes` everywhere.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "$(cat <<'EOF'
refactor: rename mode managers to particle_render_manager and grid_render_manager

Folders match lab particles/render_modes and grid/render_modes; bodies stay monolithic.
EOF
)"
```

---

### Task 4: Update build CPPPATH and host compile lines

**Files:**
- Modify: `tools/extra_script.py`
- Modify: compile comment headers in `test/host/*.cpp`
- Modify: `README.md` build commands and module table paths/names
- Modify: `doc/NEXT.md`, `doc/perf-3.4c.md` only where they cite old paths/types (no perf number edits)

**Interfaces:**
- Produces: PlatformIO dependents still compile with bare includes after `CPPPATH` lists the new leaf dirs

- [ ] **Step 1: Rewrite extra_script area list**

```python
# Bare includes ("particle_system.h") stay valid for this library and for dependents.
lib_root = pio_lib_builder.path
for area in (
    "config",
    "particles/core",
    "particles/boundary",
    "particles/forces",
    "particles/turbulences",
    "particles/turbulences/pattern_control",
    "particles/render_modes",
    "grid",
    "grid/render_modes",
    "session",
    "paint",
    "arduino",
    "link",
):
    env.Append(CPPPATH=[os.path.join(lib_root, "src", area)])
```

Keep the `gen_spline_catalog.py` call. Update any comment that still says `src/forces/spline_catalog.gen.h`.

- [ ] **Step 2: Fix host `-I` and source globs in test file headers**

Each host test top comment must list the new include roots and source globs. Example for `simcore_test.cpp`:

```text
//   g++ -std=c++17 -O1 ^
//     -I src/config -I src/particles/core -I src/particles/boundary ^
//     -I src/particles/forces -I src/particles/turbulences ^
//     -I src/particles/turbulences/pattern_control ^
//     -I src/particles/render_modes -I src/grid -I src/grid/render_modes ^
//     test/host/simcore_test.cpp ^
//     src/config/*.cpp src/particles/core/*.cpp src/particles/boundary/*.cpp ^
//     src/particles/forces/*.cpp src/particles/turbulences/*.cpp ^
//     src/particles/turbulences/pattern_control/*.cpp ^
//     src/particles/render_modes/*.cpp src/grid/*.cpp src/grid/render_modes/*.cpp ^
//     -o test/simcore_test
```

Apply the same include/source shape to `slice_step.cpp`, `simparams_test.cpp`, `session_test.cpp`, `paint_test.cpp`, and any other host tests that list paths.

- [ ] **Step 3: Update README module table**

Replace rows that name `gravity_forces.h` / `GravityForces`, `touch_forces.h` / `TouchForces`, `grid_modes.h` / `GridModes` with the new stems/types. Update the g++ recipe block to the same `-I` / glob list as Step 2.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "$(cat <<'EOF'
build: point CPPPATH and host recipes at particles/ and grid/render_modes

Bare includes keep working for the library and the 3.4c example.
EOF
)"
```

---

### Task 5: Verify host tests, fixtures, and ledger notes

**Files:**
- Test: `test/host/simcore_test.cpp`, `session_test.cpp`, `slice_step` (via compare-slice)
- Modify (SimTouch repo docs if still stale): `doc/migration/2026-11-22-particle-theme-alignment.md` one-line path note; `doc/SIMTOUCHCORE.md` portable-core path list
- Confirm: ledger §0 already LOCKED; mark “live tree” deferred bullets only if the move is done

**Interfaces:**
- Produces: green host tests and `1e-5` fixture match; no behaviour change

- [ ] **Step 1: Build and run simcore_test on host**

From `engines/cpp`, run the updated g++ line from Task 4, then:

```powershell
.\test\simcore_test.exe
```

Expected: all tests print OK / exit 0 (same suite as before the move).

- [ ] **Step 2: Build and run session_test (and paint_test if previously green)**

Use the updated session/paint recipes. Expected: exit 0.

- [ ] **Step 3: Run compare-slice from SimTouch root**

```powershell
cd d:\_Projects\Svibe\SimTouch
node --import ./tools/lab-register.mjs tools/compare-slice.mjs
```

Expected: gravity, noise, and boundary fixtures still match within `1e-5` (rebuild `slice_step` first if the tool invokes the host binary).

- [ ] **Step 4: Patch stale path docs outside the nested repo**

In SimTouch `doc/SIMTOUCHCORE.md`, change the portable-core sentence to name `src/config`, `src/particles`, `src/grid` (plus host dirs). In `doc/migration/2026-11-22-particle-theme-alignment.md`, note C++ managers are now `particle_render_manager` / `grid_render_manager` under the locked folders.

- [ ] **Step 5: Update ledger “Still deferred” live-tree bullet after execution**

When this plan has landed, replace the “C++ live tree still `core/` …” bullet with “C++ stem pass executed (folders + rename only); pattern/mode file extract still deferred.”

- [ ] **Step 6: Final commit (docs + any leftover include fixes)**

```bash
git add -A
git commit -m "$(cat <<'EOF'
docs: record C++ stem-pass paths after particles/ layout

Ledger and SIMTOUCHCORE paths match the executed rename-only pass.
EOF
)"
```

---

## Self-review

1. **Spec coverage:** Ledger move map, type renames, no formula edits, no pattern/mode extract, host `CPPPATH`, tests, docs — each has a task.
2. **Placeholders:** None; commands and type signatures are concrete.
3. **Consistency:** New stems match ledger §0 lock (`gravity`, `touch`, `turbulence_manager`, `collision_scales`, `particle_render_manager`, `grid_render_manager`).
