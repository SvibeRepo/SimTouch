# Collision settle under gravity (lab try)

## Problem

Single-pass soft collision jitters / “frenzies” in gravity piles. Size-scaled gravity (Weights / Buoyancy) makes stacking worse. Multi-iter solvers are too expensive for C++.

## Goal

Cheap per-pair settle: same pair count, no extra passes. Lab JS + Rust first.

## Changes

### 1. Contact damping (live pair path)

`C-Damping` (`collision.damping`) is wired into the **grid resolve** pair path (it only affected a dead `applyImpulse` helper before).

- Meaning: **amount** of closing relative normal velocity removed on contact — `0` = none, `1` = remove all closing `vn`.
- Default **0.3** (was 0.98 retain on the unused path).
- Slider **0–1**.
- Applied after repulsion + bounce impulse, mass-weighted like the impulse when Weights mode is on.

### 2. Position correction clamp

After the soft zone (`overlap - 0.1 * minDist`), clamp the correction magnitude to at most **35% of overlap** before the mass split. Stops one-frame explode-apart when gravity drives deep overlap.

## Out of scope

- Extra collision iterations / PBD
- C++ port until lab pile looks calmer (same O(pairs) math when ported)

## Check

- Gravity pile at bottom: less jitter than before at similar FPS
- `fixtures/gravity-step.json` JS↔Rust still within `1e-5` (mode none; damping default may shift numbers — pin fixture damping if needed)
