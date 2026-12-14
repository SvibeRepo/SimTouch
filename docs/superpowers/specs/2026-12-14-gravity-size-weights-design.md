# Gravity size weights

## Goal

When particles have different sizes, gravity and (optionally) collision respond to size. Bigger is heavier. Light particles can float against gravity in buoyancy mode. Size spread can come from turbulence Size or from a one-shot **R Size** randomize.

## G-Mode

`gravity.mode`: `none` | `buoyancy` | `weights`. Chart name `gravityMode` (pack float 0 / 1 / 2).

Per particle: `s = radius_i / P-Size` (clamp radius away from zero). Factor uses `s²`.

| Mode | Gravity | Collision |
|------|---------|-----------|
| `none` | `v += g * dt` (unchanged) | Equal mass (unchanged) |
| `buoyancy` | `v += g * (s² − 1) * dt` — zero at P-Size; smaller rises; larger sinks | Equal mass |
| `weights` | `v += g * s² * dt` — always same direction as g | Impulse + position correction split by `m ∝ s²` |

Default is `none` so existing slice fixtures stay green.

## R Size

- One-shot button on the Gravity panel, inline with **G-Mode**.
- Sets each `particleRadii[i]` to a uniform random value in `[T-Size B, T-Size W]` (`turbulence.minScale` / `maxScale`).
- Disabled (greyed out) while turbulence Size (`affectScale`) is ON.
- Not stored in presets (action only). G-Mode is persisted with Gravity controllers.

## Radii gate

Physics, boundary, and render paths that today key only on `affectScale` use per-particle radii when:

`useVariableRadii = affectScale || mode !== none`

So R Size works with G-Mode without Size turb.

## Lab wiring

| Piece | Path |
|-------|------|
| Gravity apply | `particles/forces/gravity` (JS + Rust) |
| Collision mass | `particles/core/collision` (JS + Rust) |
| Radii / R Size | `particles/core/particle_system` |
| Pack | `GRAVITY_MODE` in Rust params + `rust_core.js` PARAM |
| Chart | `spec/fields.json` → `gravityMode` |
| UI | `applications/web/src/ui/panels/gravityUi.js` |

## Scope

- **v1:** JavaScript reference + Rust match in the pattern lab.
- **Out of scope v1:** C++ / board registry, color-by-weight, sticky R Size, mass buffer.

## Checks

- `fixtures/gravity-step.json` compare-slice still matches within `1e-5` (mode none).
- Rust lib tests for buoyancy zero at P-Size, float when small, weights same sign as g, mass-weighted collision.
- Manual: Size off → R Size → Buoyancy (small rise / big sink); Weights (heavy shoves light).
