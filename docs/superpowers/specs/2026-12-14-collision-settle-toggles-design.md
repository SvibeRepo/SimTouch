# Collision settle feature toggles (lab)

## Problem

Settle helpers (contact damp, correction clamp) and a new gravity sink need **ON/OFF** gates so we can A/B feel and measure code-path cost. Sliders already zero out amounts (`C-Damping` = 0 skips damp math via `> 1e-6`). That is not enough: toggles must skip the whole block for fair cost comparison, and must gate mechanics that have no “off” amount (corr cap, sink).

## Goal

Three Turbulence-style toggle buttons on the Collision panel. Lab JS + Rust. Same pair count; no extra passes. C++ still out of scope.

## Not in scope

- Toggles for Repulse / Bounce / soft correction *stages* — already driven by `C-Repulse`, `C-Bounce`, and the soft-zone math; amount 0 passes through.
- Extra sliders for sink strength or clamp fraction.
- C++ / board registry until lab settles.

## Flags (chart + simParams)

| UI | Field | Default | When OFF |
|----|--------|---------|----------|
| **C-ContactDamp** | `collision.contactDampEnabled` | **ON** | Skip entire contact-damp block (even if `C-Damping` > 0) |
| **C-CorrCap** | `collision.corrCapEnabled` | **ON** | Soft correction uncapped (`total = max(0, overlap − 0.1·minDist)` only) |
| **C-GSink** | `collision.gravitySinkEnabled` | **OFF** | Bounce uses `C-Bounce` as today |

Pack as three float bools (0/1) next to `collisionDamping` in the Rust param bag / `fields.json` / `rust_core.js`. Preset `getControlTargets` / wrappers like turbulence toggles.

## Behavior

### C-ContactDamp

Existing contact-damp math (amount = `collision.damping`). Gate:

```
if (contactDampEnabled && contactDamp > 1e-6) { … }
```

### C-CorrCap

Existing clamp `total = min(total, overlap * 0.35)`. Gate: apply clamp only when `corrCapEnabled`.

### C-GSink (option C)

On the **bounce** impulse only. Do **not** change contact damp or corr cap.

When `gravitySinkEnabled` and `|g| > 1e-8` (`g` = gravity acceleration vector already used by the force apply):

```
gNorm = min(1, hypot(gx, gy) / G_SINK_REF)   // G_SINK_REF = 0.5 (lab const)
restitution *= (1 - gNorm)
```

Then the usual `(1 + restitution) * vn` impulse. At `|g| ≥ 0.5`, restitution is fully killed for that contact; at `|g| = 0`, unchanged. No effect when gravity vector is zero.

## UI

Collision panel: one toggle row (same CSS pattern as turbulence Pos / Field / Size buttons), placed near **C-Damping**. Labels: `C-ContactDamp`, `C-CorrCap`, `C-GSink`. Active class when ON. Persist via controller wrappers in presets.

## Checks

- Defaults ON/ON/OFF → pile behavior matches current settle try (damp + clamp, no sink).
- Toggle OFF ContactDamp with damp=0.3 → same as pre-settle damp path (no contact-damp impulses).
- Toggle OFF CorrCap → can reintroduce one-frame explode in deep gravity piles.
- Toggle ON GSink with strong G-Y → visibly softer bounce in pile; damp/cap still independent.
- `fixtures/gravity-step.json` JS↔Rust within `1e-5` (mode none, GSink off).
