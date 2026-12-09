# Multi-board SimTouch Arduino

## Goal

Turn the Waveshare-only `engines/cpp` panel example into one PlatformIO project that hosts multiple boards. Each board gets Wi‑Fi (`SimTouchWifi_*`) and USB serial (`SimTouchSerial_*`) envs. Shared app, sim, and net code; per-board display/touch/mic HAL.

## Locked decisions

- Folder: `engines/cpp/examples/simtouch_arduino` (moved from `waveshare_esp32p4_3.4c/arduino`)
- Env names: `SimTouchWifi_3_4c`, `SimTouchSerial_3_4c`, `SimTouchWifi_tRGB`, `SimTouchSerial_tRGB`
- Default env: `SimTouchSerial_3_4c`
- Per-board HAL folders + PlatformIO `build_src_filter` / `-I`
- LilyGo present path: PSRAM RGB565 software framebuffer + full-frame `pushColors` (no LVGL, no dirty-rect)
- tRGB mic: stub absent
- Phase2 firmware under `applications/embedded/phase2` is untouched

## Layout

```
engines/cpp/examples/simtouch_arduino/
  platformio.ini
  boards/
    waveshare_esp32_p4_3.4c.json
    LilyGo-T-RGB.json
  src/
    app/                 # shared main, board_perf
    sim/                 # shared session glue
    net/                 # wifi/serial/tune; Serial envs filter wifi+tune
    display/             # panel.h, touch.h (API only)
    audio/               # board_mic.h (API only)
    boards/
      waveshare_3_4c/    # panel, touch, mic, config, esp_panel conf
      lilygo_t_rgb/      # panel, touch, mic stub, config
```

## Shared contracts

- `panel.h`: `PanelBegin`, size accessors, `PanelDrawBuffer`, `PanelFill565`, `PanelPresent`, backlight/center helpers used by main/perf
- `touch.h`: `TouchRead(int *x, int *y)` only (board-private probe/bind stay in the board folder)
- `board_mic.h`: `MicBegin`, `MicObject`, `MicSpectrum`

Main, sim, and net stay free of board-specific includes beyond those headers and `config.h` (provided via `-I src/boards/<name>`).

## Envs

| Env | Board | Link |
|---|---|---|
| `SimTouchWifi_3_4c` | Waveshare P4 3.4C | Wi‑Fi + `/sim` |
| `SimTouchSerial_3_4c` | Waveshare P4 3.4C | USB lab serial |
| `SimTouchWifi_tRGB` | LilyGo T-RGB 2.1 half-circle | Wi‑Fi + `/sim` |
| `SimTouchSerial_tRGB` | LilyGo T-RGB 2.1 half-circle | USB lab serial |

Wifi envs keep AsyncTCP + ESPAsyncWebServer. Serial envs set `SIMTOUCH_LINK_SERIAL=1`, filter out `net/wifi_link.cpp` and `net/tune.cpp`, and ignore those libs.

## LilyGo HAL

- `LilyGo_RGBPanel::begin(LILYGO_T_RGB_2_1_INCHES_HALF_CIRCLE)`
- Logical canvas 480×480; allocate draw buffer in PSRAM
- `PanelFill565`: CPU fill; `PanelPresent`: full-frame `pushColors`
- Touch via `getPoint`
- Mic stub reports absent

## 3.4C migration

Move existing panel/touch/mic/config/esp_panel conf under `boards/waveshare_3_4c/`. Rename Library → Wifi. Keep FB path / PPA / DPI behavior.

## Out of scope

Phase2/LVGL changes, soft half-circle mask, dirty-rect paint, tRGB mic hardware, P4 perf bakeoffs on LilyGo, suit / touch-round-p4 adoption.

## Verification

1. Build all four envs
2. 3.4C still links against the moved HAL
3. On tRGB hardware when available: boot, paint, touch; Serial lab + Wifi `/sim`
