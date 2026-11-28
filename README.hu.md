# Bartosz STW-6 midi ↔ Home Assistant (ESPHome Modbus híd)

🇬🇧 [English → README.md](README.md)

Helyi, felhő nélküli Home Assistant integráció a **Bartosz** hővisszanyerős szellőzőkhöz,
**STW-6 midi** vezérlővel (kipróbálva: CNWB 3.0 EC + PS-D6 érintőpanel).
Egy ESP8266 + MAX485 modul **Modbus RTU**-n beszél a vezérlő BMS portjával, az ESPHome
65 entitást ad át a Home Assistantnak natív API-n.

> Nem hivatalos, a Bartosz Sp. j.-hez nincs köze. Saját felelősségre – hálózati készülékbe kötsz be.

## Háttér

- **Kiinduló állapot:** a gépet a PS-D6 fali panelről lehetett kezelni, a Home Assistanthoz nem kapcsolódott.
- **Ok:** a szellőzés figyelése és vezérlése Home Assistantból, helyben, felhőszolgáltatás nélkül.
- **Eredmény:** ESPHome Modbus híd 65 entitással és a panelt idéző dashboarddal. A panel a Home Assistant
  mellett is használható. A gyári Modbus-táblától való eltérések lent dokumentálva; a hővisszanyerési
  hatásfok regisztere még vizsgálat alatt áll.

## Mi működik (valós gépen ellenőrizve, 2026-11)

| Funkció | Állapot |
|---|---|
| Hőmérsékletek T1–T4 + panel hőmérséklet | ✅ egyezik a PS-D6 panellel |
| Üzemállapot, üzemmód, nyár/tél, ütemezés | ✅ |
| Be- és kikapcsolás HA-ból | ✅ (lásd lent: `bitmask: 1`) |
| Kézi teljesítmény (ventilátor %) írása | ✅ a ventilátorok másodperceken belül követik |
| Bypass Auto / Zárva / Nyitva | ✅ a panel is átvált |
| Célhőmérsékletek (kézi, komfort 1/2, takarékos 1/2, ütemezés) | ✅ |
| Vezérlő órája: olvasás + szinkronizálás HA-ból | ✅ |
| Riasztások / figyelmeztetések | ✅ olvasás |
| Hővisszanyerési hatásfok (242-es regiszter) | ⚠️ üzem közben is 100 % – vizsgálat alatt |

A PS-D6 panel és a Home Assistant egyszerre vezérelhet: a beállítások a vezérlőben vannak,
az utolsó utasítás érvényes. A híd induláskor nem ír semmit (a switch `restore_mode` letiltva,
a number/select nem állítódik vissza).

## Hardver

- Adafruit Feather HUZZAH ESP8266 (`board: huzzah`) – más ESP8266/ESP32 is jó, a lábak átírásával
- MAX485 RS-485 modul (DI / DE / RE / RO, VCC / B / A / GND), **3,3 V**-ról táplálva (19200 baudon gond nélkül megy)
- STW-6 midi vezérlő, **RS2** sorkapocs (`12V  B-  A+  M`)

### Bekötés

```
 HUZZAH            MAX485                 STW-6 midi  RS2
 ──────            ──────                 ───────────────
 GPIO15  ───────►  DI
 GPIO13  ◄───────  RO
 GPIO12  ───────►  DE + RE (összekötve)
 3V      ───────   VCC
 GND     ───────   GND  ──────────────►  M   (GND)
                   A    ──────────────►  A+
                   B    ──────────────►  B-
                                         12V  ← NE KÖSD BE (a panel tápja)
```

- **Munka előtt húzd ki a gép dugóját.** Az egyetlen valódi veszély, ha az A vagy B a 12 V-os csavarra kerül:
  az zárlatot okoz a modulon és a panel tápján. Az A/B csere ártalmatlan (nincs válasz, de semmi nem megy tönkre).
- Nálunk a PS-D6 panel az RS1-en kommunikál, az RS2-ről csak a 12 V/M tápot kapja, így az RS2 B-/A+ szabad volt.
  Nézd meg a saját kapcsolási rajzodat (kézikönyv 23. o.: RS1 = panel, RS2 = internetmodul/BMS; a 22. oldalon fordítva szerepel).
- A GPIO15/13 az UART0 *felcserélt* lábai, így az USB soros port (GPIO1/3) szabad marad, a napló az UART1-re (GPIO2) megy.
- Soros paraméterek: **19200 baud, 8N1**, Modbus cím **1** (gyári alap; szervizmenü → BMS cím).

## Telepítés

**ESPHome 2026.9.0 vagy újabb** kell hozzá (OTA-titkosítás).

1. Másold az `esphome/bartosz-stw6-bridge.yaml`-t az ESPHome mappádba.
2. Az `esphome/secrets.yaml.example`-t másold `secrets.yaml` néven (vagy fűzd a meglévőhöz), és töltsd ki.
   API-kulcs: `openssl rand -base64 32`.
3. Első feltöltés USB-ről, utána WiFi-n. A HA-ban add hozzá az ESPHome integrációhoz.
4. Dashboard (opcionális):
   - Telepítsd HACS-ből a [multiple-entity-row](https://github.com/benct/lovelace-multiple-entity-row) kártyát
     (a beállítások aloldalhoz kell).
   - A `www/bartosz-panel-card.js`-t másold a `/config/www/` mappába, és vedd fel erőforrásként:
     `/local/bartosz-panel-card.js` (típus: JavaScript module).
   - A `dashboard/szellozo-views.yaml` tartalmát illeszd a dashboard nyers konfigurációjában a `views:` alá.
     Benne van a *Szellőző* főnézet és a *Szellőző beállítások* aloldal (ütemezés, beállítások, diagnosztika).
   - Kártya opciók: `prefix` (alap: `bartosz_stw6_bridge`), `settings_path` (alap: `/lovelace/szellozo-beallitasok`).

## Eltérések a gyári Modbus-táblától (A1-06.21) – vezérlő FW 6170, panel v0.17

Ezek vitték el a legtöbb időt:

| Regiszter | Gyári tábla | Valóság |
|---|---|---|
| 51, 53, 131, 132, 192, 252–259, ütemezés célhők | 150–300 (= ×0,1 °C) | **egész °C** (25 = 25 °C). A mért hőmérsékletek (0–5) viszont ×0,1. |
| 160 „Stan pracy” | üzemállapot | mindig **0** – helyette **148 „Aktualny stan centrali”** (azonos kódolás: 0 inicializálás, 1 fűtőpatron előmelegítés, 2 csappantyúk nyitása, 3 üzemel, 4 vészleállás, 5 leállítva) |
| 101 Start/Stop | ON = 1, OFF = 0 | helyes, **de** az ESPHome modbus switch alapból `0xFFFF`-et ír bekapcsoláskor (bitmask `0xFFFFFFFF`). Ezt a vezérlő álló gépnél figyelmen kívül hagyja, járó gépnél **leállítja**. Javítás: `bitmask: 1`. |
| 143 / 153 hét napja | hétfő – vasárnap | **vasárnap = 1 … szombat = 7** (mint az ESPHome `ESPTime::day_of_week`) |
| 146 / 156 év | 2016 – 2060 | **2 jegyű**en jön vissza (26) – a szinkron gomb `év % 100`-at ír |
| 242 hővisszanyerési hatásfok | % | üzem közben is 100 % (vizsgálat alatt; addig T1–T3-ból számolható) |

Az óraszinkron a 151–156 regisztereket írja (perc, óra, hét napja, nap, hónap, év); a másodperc nem írható.
Az ütemezési óra írásakor a hozzá tartozó perc 0-ra áll (egyszerűbb felület).

## Fájlok

```
esphome/bartosz-stw6-bridge.yaml   ESPHome firmware
esphome/secrets.yaml.example       titkok sablonja (üres értékek)
www/bartosz-panel-card.js          saját Lovelace kártya, a PS-D6 panel kinézetével
dashboard/szellozo-views.yaml      dashboard nézetek (fő + beállítások aloldal)
docs/screenshots/                  képernyőképek
```

A kézikönyvek és a Modbus-tábla nincsenek mellékelve (szerzői jog) – letölthetők:
[bartoszwentylacja.com.pl](https://www.bartoszwentylacja.com.pl) → „Pobierz” → „Instrukcje i programy”.

## Tervek

- Sensirion SDP31 nyomáskülönbség-mérő a befújt oldali szűrőn (I²C, ugyanezen az ESP-n) → szűrő eltömődés
- Igény szerinti szellőztetés HA-ból (CO₂ / pára → kézi teljesítmény), kézi felülbírálás kapcsolóval
- Saját hatásfok-szenzor T1/T2/T3-ból

## Licenc

[MIT](LICENSE)
