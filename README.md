# Bartosz STW-6 midi ↔ Home Assistant (ESPHome Modbus bridge)

🇭🇺 [Magyar leírás → README.hu.md](README.hu.md)

Local, cloud-free Home Assistant integration for **Bartosz** heat-recovery ventilation units
with the **STW-6 midi** controller (tested on a CNWB 3.0 EC with a PS-D6 touch panel).
An ESP8266 + MAX485 module talks **Modbus RTU** to the controller's BMS port; ESPHome exposes
65 entities to Home Assistant via the native API.

> Not affiliated with Bartosz Sp. j. Use at your own risk – you are wiring into a mains-powered appliance.

## Background

- **Starting point:** the unit is operated from the PS-D6 wall panel and was not connected to Home Assistant.
- **Why:** to monitor and control the ventilation from Home Assistant, locally, without any cloud service.
- **Result:** an ESPHome Modbus bridge with 65 entities and a dashboard that mimics the panel. The panel keeps
  working alongside Home Assistant. Deviations from the official Modbus table are documented below; the heat
  recovery efficiency register is still under investigation.

## What works (verified on real hardware, 2026-11)

| Function | Status |
|---|---|
| Temperatures T1–T4 + panel temperature | ✅ matches the PS-D6 panel |
| Operating state, mode, summer/winter, schedule program | ✅ |
| Start / Stop from HA | ✅ (see `bitmask: 1` below) |
| Manual performance (fan %) write | ✅ fans follow within seconds |
| Bypass Auto / Closed / Open | ✅ panel follows |
| Set-points (manual, comfort 1/2, economy 1/2, schedule) | ✅ |
| Controller clock read + sync from HA | ✅ |
| Alarms / warnings (binary sensors) | ✅ read |
| Heat recovery efficiency (register 242) | ⚠️ reads 100 % even while running – under investigation |

Both the PS-D6 panel and Home Assistant can control the unit at the same time: settings live in
the controller, the last command wins. The bridge never writes on boot (switch `restore_mode`
disabled, numbers/selects are not restored).

## Hardware

- Adafruit Feather HUZZAH ESP8266 (`board: huzzah`) – any ESP8266/ESP32 works with pin changes
- MAX485 RS-485 module (pins DI / DE / RE / RO, VCC / B / A / GND), powered from **3.3 V** (works fine at 19200 baud)
- STW-6 midi controller, terminal **RS2** (`12V  B-  A+  M`)

### Wiring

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

- **Unplug the unit before working on it.** The only real risk is putting A or B onto the 12 V
  screw – that shorts the module and the panel supply. Swapping A/B is harmless (no answer, nothing breaks).
- On our unit the PS-D6 panel uses RS1 for data and RS2 only for its 12 V/M supply, so RS2 B-/A+ were free.
  Check your own wiring diagram (manual p. 23: RS1 = panel, RS2 = internet module/BMS; p. 22 has them swapped).
- GPIO15/13 are the *swapped* UART0 pins, so the USB serial (GPIO1/3) stays free and the logger goes to UART1 (GPIO2).
- Serial: **19200 baud, 8N1**, Modbus address **1** (factory default; service menu → BMS address).

## Install

Requires **ESPHome 2026.9.0 or newer** (OTA encryption).

1. Copy `esphome/bartosz-stw6-bridge.yaml` into your ESPHome folder.
2. Copy `esphome/secrets.yaml.example` to `secrets.yaml` (or merge into yours) and fill it in.
   Generate the API key with `openssl rand -base64 32`.
3. First flash over USB, later updates over Wi-Fi. Add the device in HA (ESPHome integration).
4. Dashboard (optional):
   - Install [multiple-entity-row](https://github.com/benct/lovelace-multiple-entity-row) via HACS
     (required by the settings sub-view).
   - Copy `www/bartosz-panel-card.js` to `/config/www/` and add the resource
     `/local/bartosz-panel-card.js` (type: JavaScript module).
   - Paste `dashboard/szellozo-views.yaml` under `views:` in the raw configuration editor of a dashboard.
     It contains the main *Szellőző* view and the *Szellőző beállítások* sub-view (schedule, settings, diagnostics).
   - Card options: `prefix` (default `bartosz_stw6_bridge`), `settings_path` (default `/lovelace/szellozo-beallitasok`).

Entity names are Hungarian (e.g. `switch.bartosz_stw6_bridge_szellozo`, `select.bartosz_stw6_bridge_bypass`);
rename them in the YAML if you like – the panel card relies on the default IDs plus `prefix`.

## Differences from the official Modbus table (A1-06.21) – firmware 6170, panel v0.17

These cost us the most time, so they may save you some:

| Register(s) | Official table | Reality |
|---|---|---|
| 51, 53, 131, 132, 192, 252–259, schedule set-points | 150–300 (= ×0.1 °C) | **whole °C** (25 = 25 °C). The measured temperatures 0–5 *are* ×0.1. |
| 160 "Stan pracy" | operating state | always **0** – use **148 "Aktualny stan centrali"** (same coding: 0 init, 1 heater pre-heat, 2 dampers opening, 3 running, 4 emergency stop, 5 stop) |
| 101 Start/Stop | ON = 1, OFF = 0 | correct, **but** ESPHome's modbus switch writes `0xFFFF` for ON by default (bitmask `0xFFFFFFFF`). The controller ignores that when stopped and **stops** a running unit. Fix: `bitmask: 1`. |
| 143 / 153 day of week | Monday – Sunday | **Sunday = 1 … Saturday = 7** (same as ESPHome `ESPTime::day_of_week`) |
| 146 / 156 year | 2016 – 2060 | read back as **2 digits** (26) – the sync button writes `year % 100` |
| 242 heat recovery efficiency | % | reads 100 % while running (under investigation; compute it from T1–T3 meanwhile) |

Clock sync writes registers 151–156 (minute, hour, weekday, day, month, year); seconds are not writable.
Schedule minute registers are forced to 0 when an hour is written (keeps the UI simple).

## Files

```
esphome/bartosz-stw6-bridge.yaml   ESPHome firmware (Hungarian comments / entity names)
esphome/secrets.yaml.example       secrets template (empty values)
www/bartosz-panel-card.js          custom Lovelace card that mimics the PS-D6 panel
dashboard/szellozo-views.yaml      dashboard views (main + settings sub-view)
docs/screenshots/                  screenshots
```

Manuals and the Modbus table are not included (copyright) – download them from
[bartoszwentylacja.com.pl](https://www.bartoszwentylacja.com.pl) → "Pobierz" → "Instrukcje i programy".

## Roadmap

- Sensirion SDP31 differential pressure sensor on the supply filter (I²C on the same ESP) → filter clogging
- Demand-controlled ventilation from HA (CO₂ / humidity → manual performance), with a manual-override switch
- Proper efficiency sensor from T1/T2/T3

## License

[MIT](LICENSE)
