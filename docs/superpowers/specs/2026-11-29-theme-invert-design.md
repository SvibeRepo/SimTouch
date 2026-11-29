# Theme invert checkbox

## Goal

Add an **inv.** checkbox on the same row as the Theme dropdown in the grid appearance panel. When checked, the theme colour gradient is reversed: cell value `v` samples the colour that forward mapping would use at `255 − v`. Cells and particles share that table, so both flip together.

## UI

- One row in the appearance panel, same pattern as the screen width/height row.
- Left: existing Theme dropdown. Label stays **Theme**. It no longer uses the full-width class, so the select shares the row.
- Right: lil-gui checkbox bound to `colors.gradientInvert`, named **inv.**
- Toggling emits `gridChanged` with `paramPath: 'colors.gradientInvert'`.
- Default is unchecked (`false`).

## Colour table

`colors.gradientInvert` is a boolean on the same colours object as `gradientPreset`. It must exist on the default grid params, because `handleGridUIChange` only writes a key that is already present.

`Gradients` keeps a forward 256-entry LUT built from the preset. `setInverted(bool)` rebuilds the LUT that `getValues()` returns:

- inverted off: index `i` is forward `i`
- inverted on: index `i` is forward `255 − i`

`applyPreset` and `setColorStops` rebuild the forward table, then re-apply the current invert flag. Changing the theme does not clear invert.

Cell colouring and particle colouring already read `getValues()`. No extra sample-site flips.

`gridGenRenderer.setGrid` syncs the flag after the preset is applied. A missing flag is `false`. An unknown theme still falls back the way it does today; invert is applied after that fallback.

## Presets

- `getData` stores `gradientInvert` next to `gradientPreset`.
- `setData` treats anything other than `true` as `false`, so old presets stay forward. It updates the checkbox and emits `colors.gradientInvert`.
- `updateUIState` refreshes the checkbox when colours are pushed back into the panel.

## Scope

Lab JavaScript only (`applications/web` and the JavaScript gradient used by the lab). Rust, C++, and the suit palette are unchanged. The flag is not sent on the suit bus.

## Checks

- Unchecked is the forward theme. Checking **inv.** swaps the low and high ends of the same theme on cells and on particles. Unchecking restores the forward LUT.
- Changing Theme while **inv.** is on keeps invert and applies it to the new preset.
- Saving a preset stores `gradientInvert`. Loading it restores the checkbox and the LUT. A preset with no `gradientInvert` stays unchecked.
- A stored value that is not the boolean `true` is treated as `false`.
