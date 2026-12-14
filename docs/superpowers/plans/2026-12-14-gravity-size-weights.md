# Gravity size weights Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lab G-Mode (none / buoyancy / weights) from particle size vs P-Size, plus R Size one-shot randomize.

**Architecture:** Derive `s²` from `radius / P-Size` in gravity apply; mass-weight collision only in weights mode; use variable radii when Size turb or G-Mode ≠ none.

**Tech Stack:** JS particle tick, Rust tick, lil-gui, `spec/fields.json`.

**Spec:** `docs/superpowers/specs/2026-12-14-gravity-size-weights-design.md`

## Global Constraints

- Lab first; JS reference, Rust match.
- Shared names: `gravityMode` / `GRAVITY_MODE`.
- Default mode none keeps gravity-step green.
- C++ physics deferred (registry slot only).

---

See Cursor plan `gravity_size_weights` for the approved design table and path list. Implementation lands in the same change set as this file.
