# Bartosz STW-6 midi ↔ Home Assistant (ESPHome Modbus bridge)

🇭🇺 [Magyar leírás → README.hu.md](README.hu.md)

Local, cloud-free Home Assistant integration for **Bartosz** heat-recovery ventilation units
with the **STW-6 midi** controller. An ESP8266 + RS-485 module talks **Modbus RTU** to the controller's
BMS port; ESPHome exposes 65 entities to Home Assistant via the native API.

**Tested on:** CNWB 3.0 EC, STW-6 midi firmware 6170, PS-D6 touch panel v0.17.

> Not affiliated with Bartosz Sp. j. Use at your own risk: you are wiring into a mains-powered appliance.

## Background

- **Starting point:** the unit was operated from the PS-D6 wall panel and had no connection to Home Assistant.
- **Goal:** monitor and control the ventilation from Home Assistant over the local network, with no cloud service,
  while keeping the look of the original controller as far as possible.
- **Result:** an ESPHome-based Modbus bridge with 65 entities and a dashboard styled after the original panel.
  The PS-D6 panel keeps working alongside Home Assistant.

## Screenshots

The screenshots were taken while the heat exchanger was still warming up, so the temperature readings
had not yet stabilised.

### Main view

![Main view with the panel card and the temperature graph](docs/screenshots/dashboard.jpg)

### Unit overview

![Unit overview with the four air temperatures, the fans and the bypass state](docs/screenshots/overview.png)

### Settings

![Settings sub-view: schedule, operating modes and diagnostics](docs/screenshots/settings.jpg)

## Features (verified on real hardware, 2026-11)

| Function | Status |
|---|---|
| Temperatures T1–T4 + panel temperature | ✅ matches the PS-D6 panel |
| Operating state, mode, summer/winter, schedule program | ✅ |
| Start / Stop | ✅ |
| Manual performance (fan %) | ✅ fans follow within seconds |
| Bypass Auto / Closed / Open | ✅ panel follows |
| Set-points (manual, comfort 1/2, economy 1/2, schedule) | ✅ |
| Controller clock: read + sync from HA | ✅ |
| Alarms / warnings (binary sensors) | ✅ read only |

The PS-D6 panel and Home Assistant can be used at the same time: settings live in the controller,
the last command wins. The bridge writes nothing on boot.

## Hardware

- Adafruit Feather HUZZAH ESP8266 (`board: huzzah`), powered from its own USB supply.
  Other ESP8266/ESP32 boards need changes to the platform block, logger and pins (not tested).
- RS-485 module (pins DI / DE / RE / RO, VCC / B / A / GND), powered from **3.3 V**.
  A MAX485 works here at 19200 baud, but it is rated for 5 V. For a new build prefer a 3.3 V
  transceiver (MAX3485 / SP3485).
- STW-6 midi controller, terminal **RS2** (`12V  B-  A+  M`)

## Wiring

> **Unplug the unit before working on it.** Never put A or B onto the 12 V screw: that shorts the module
> and the panel supply.

```
 HUZZAH            MAX485                 STW-6 midi  RS2
 ──────            ──────                 ───────────────
 GPIO15  ───────►  DI
 GPIO13  ◄───────  RO
 GPIO12  ───────►  DE + RE (bridged)
 3V      ───────   VCC
 GND     ───────   GND  ──────────────►  M   (GND)
                   A    ──────────────►  A+
                   B    ──────────────►  B-
                                         12V  ← DO NOT CONNECT (panel supply)
```

- Check your own wiring diagram to find the free port. On the tested unit the PS-D6 panel uses RS1 for data
  and RS2 only for its 12 V/M supply, so RS2 B-/A+ were free (manual p. 23: RS1 = panel,
  RS2 = internet module/BMS; p. 22 has them swapped).
- Serial: **19200 baud, 8N1**, Modbus address **1** (factory default; service menu → BMS address).
- GPIO15/13 are the *swapped* UART0 pins, so USB serial (GPIO1/3) stays free; the logger uses UART1 (GPIO2).

## Installation

Requires **ESPHome 2026.9.0 or newer** (OTA encryption).

1. Copy `esphome/bartosz-stw6-bridge.yaml` into your ESPHome folder.
2. Copy `esphome/secrets.yaml.example` to `secrets.yaml` (or merge it into yours) and fill it in.
   Generate the API key with `openssl rand -base64 32`.
3. Flash over USB the first time, later over Wi-Fi.
4. Add the device in Home Assistant (ESPHome integration).
5. Check: **Híd online** (bridge online) is on and **Állapot** (state) shows a value.

### No data from the unit?

If the bridge is online but the values are missing:

- Swap A and B (a swap does no damage, there is just no answer).
- Check that GND is connected to M, and that DE + RE are bridged and wired to GPIO12.
- Check the BMS address (1) in the service menu and that you use the right RS port.

## Dashboard (optional)

1. Install [multiple-entity-row](https://github.com/benct/lovelace-multiple-entity-row) via HACS.
2. Copy `www/bartosz-panel-card.js` to `/config/www/` and add the resource
   `/local/bartosz-panel-card.js` (type: JavaScript module).
3. Paste `dashboard/szellozo-views.yaml` under `views:` in the raw configuration editor of a dashboard.
   It adds the main *Szellőző* view and the *Szellőző beállítások* sub-view (schedule, settings, diagnostics).
   If you only want the main view, paste `dashboard/szellozo-main-view.yaml` into the YAML editor of a view.
4. Both views use the theme `bartosz-ps-d6` (PS-D6 navy/teal colours): copy `themes/bartosz-ps-d6.yaml`
   into your themes folder (`frontend: themes: !include_dir_merge_named themes`) and run *Reload themes*.
   Without it the views fall back to your default theme.
5. The paths assume the default dashboard (`/lovelace/...`). On another dashboard, change `back_path`
   in the YAML, and set `settings_path` on the panel card.

Card options: `prefix` (default `bartosz_stw6_bridge`), `settings_path`
(default `/lovelace/szellozo-beallitasok`).

## Modbus notes (only if you modify the firmware)

Observed differences from the official Modbus table (A1-06.21). The YAML already handles them, except register 242.

| Register(s) | Official table | Observed |
|---|---|---|
| 51, 53, 131, 132, 192, 252–259, schedule set-points | 150–300 (= ×0.1 °C) | **whole °C** (25 = 25 °C). The measured temperatures 0–5 *are* ×0.1. |
| 160 "Stan pracy" | operating state | always **0**: use **148 "Aktualny stan centrali"** (same coding: 0 init, 1 heater pre-heat, 2 dampers opening, 3 running, 4 emergency stop, 5 stop) |
| 101 Start/Stop | ON = 1, OFF = 0 | correct, **but** ESPHome's modbus switch writes `0xFFFF` for ON by default. The controller ignores that when stopped and **stops** a running unit. Keep `bitmask: 1`. |
| 143 / 153 day of week | Monday – Sunday | **Sunday = 1 … Saturday = 7** (same as ESPHome `ESPTime::day_of_week`) |
| 146 / 156 year | 2016 – 2060 | read back as **2 digits** (26) |
| 242 heat recovery efficiency | % | reads 100 % while running |

Clock sync writes registers 151–156 (minute, hour, weekday, day, month, year); seconds are not writable.

## Files

```
esphome/bartosz-stw6-bridge.yaml   ESPHome firmware (Hungarian comments / entity names)
esphome/secrets.yaml.example       secrets template (empty values)
www/bartosz-panel-card.js          custom Lovelace card in the style of the PS-D6 panel
docs/screenshots/                  screenshots
dashboard/szellozo-views.yaml      dashboard views (main + settings sub-view)
dashboard/szellozo-main-view.yaml  main view only
themes/bartosz-ps-d6.yaml          view theme in the PS-D6 panel colours
```

Manuals and the Modbus table are not included. Get them from the manufacturer's
[download page](https://bartoszwentylacja.com.pl/pobierz/instrukcje-i-programy-automatyka/):

- [STW-6 MIDI controller manual (A1-07.25)](https://bartoszwentylacja.com.pl/download/17362)
- [PS-D6 touch panel manual (A1-05.20)](https://bartoszwentylacja.com.pl/download/1167)
- [STW-6 Modbus register table (A1-06.21)](https://bartoszwentylacja.com.pl/download/1593)

## Roadmap

- Sensirion SDP31 differential pressure sensor on the supply filter (I²C on the same ESP) → filter clogging
- Demand-controlled ventilation from HA (CO₂ / humidity → manual performance), with a manual-override switch
- Efficiency sensor calculated from T1/T2/T3

## License

[MIT](LICENSE)

The theme is based on [lovelace-ios-themes](https://github.com/basnijholt/lovelace-ios-themes)
(MIT, © 2019 Bas Nijholt; the license text is in the theme file).
