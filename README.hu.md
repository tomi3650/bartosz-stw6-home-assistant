# Bartosz STW-6 midi ↔ Home Assistant (ESPHome Modbus híd)

🇬🇧 [English → README.md](README.md)

Helyi, felhő nélküli Home Assistant integráció a **Bartosz** hővisszanyerős szellőzőkhöz,
**STW-6 midi** vezérlővel. Egy ESP8266 + RS-485 modul **Modbus RTU**-n beszél a vezérlő BMS portjával,
az ESPHome 65 entitást ad át a Home Assistantnak natív API-n.

**Kipróbálva:** CNWB 3.0 EC, STW-6 midi FW 6170, PS-D6 érintőpanel v0.17.

> Nem hivatalos, a Bartosz Sp. j.-hez nincs köze. Saját felelősségre: hálózati készülékbe kötsz be.

## Háttér

- **Kiinduló helyzet:** a szellőzőt a PS-D6 fali panelről lehetett kezelni, a Home Assistanttal nem volt kapcsolatban.
- **Cél:** a szellőzés felügyelete és vezérlése Home Assistantból, helyi hálózaton, felhőszolgáltatás nélkül,
  az eredeti vezérlő megjelenését lehetőleg megőrizve.
- **Eredmény:** ESPHome alapú Modbus híd 65 entitással és a gyári panel stílusát követő dashboarddal.
  A PS-D6 panel a Home Assistanttal párhuzamosan továbbra is használható.

## Képernyőképek

A képek a hőcserélő bemelegedési fázisában készültek, ezért a hőmérsékleti értékek még nem álltak be.

### Főnézet

![Szellőző főnézet a panelkártyával és a hőmérséklet-grafikonnal](docs/screenshots/dashboard.jpg)

### Gépáttekintés

![Gépáttekintés a négy levegőhőmérséklettel, a ventilátorokkal és a bypass állapotával](docs/screenshots/overview.png)

### Beállítások

![Beállítások aloldal: ütemezés, üzemmódok és diagnosztika](docs/screenshots/settings.jpg)

## Funkciók (valós gépen ellenőrizve, 2026-11)

| Funkció | Állapot |
|---|---|
| Hőmérsékletek T1–T4 + panel hőmérséklet | ✅ egyezik a PS-D6 panellel |
| Üzemállapot, üzemmód, nyár/tél, ütemezés program | ✅ |
| Be- és kikapcsolás | ✅ |
| Kézi teljesítmény (ventilátor %) | ✅ a ventilátorok másodperceken belül követik |
| Bypass Auto / Zárva / Nyitva | ✅ a panel is átvált |
| Célhőmérsékletek (kézi, komfort 1/2, takarékos 1/2, ütemezés) | ✅ |
| Vezérlő órája: olvasás + szinkronizálás HA-ból | ✅ |
| Riasztások / figyelmeztetések | ✅ csak olvasás |

A PS-D6 panel és a Home Assistant egyszerre használható: a beállítások a vezérlőben vannak,
az utolsó utasítás érvényes. A híd induláskor nem ír semmit.

## Hardver

- Adafruit Feather HUZZAH ESP8266 (`board: huzzah`), saját USB-tápról.
  Más ESP8266/ESP32 lapnál a platform blokkot, a loggert és a lábakat át kell írni (nincs kipróbálva).
- RS-485 modul (DI / DE / RE / RO, VCC / B / A / GND), **3,3 V**-ról táplálva.
  A MAX485 itt 19200 baudon működik, de gyárilag 5 V-os. Új építéshez inkább 3,3 V-os
  illesztőt válassz (MAX3485 / SP3485).
- STW-6 midi vezérlő, **RS2** sorkapocs (`12V  B-  A+  M`)

## Bekötés

> **Munka előtt húzd ki a gép dugóját.** Az A vagy B soha ne kerüljön a 12 V-os csavarra:
> az zárlatot okoz a modulon és a panel tápján.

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

- A szabad portot a saját kapcsolási rajzodon ellenőrizd. A kipróbált gépen a PS-D6 panel az RS1-en
  kommunikál, az RS2-ről csak a 12 V/M tápot kapja, így az RS2 B-/A+ szabad volt (kézikönyv 23. o.:
  RS1 = panel, RS2 = internetmodul/BMS; a 22. oldalon fordítva szerepel).
- Soros paraméterek: **19200 baud, 8N1**, Modbus cím **1** (gyári alap; szervizmenü → BMS cím).
- A GPIO15/13 az UART0 *felcserélt* lábai, így az USB soros port (GPIO1/3) szabad marad; a napló az UART1-re (GPIO2) megy.

## Telepítés

**ESPHome 2026.9.0 vagy újabb** kell hozzá (OTA-titkosítás).

1. Másold az `esphome/bartosz-stw6-bridge.yaml`-t az ESPHome mappádba.
2. Az `esphome/secrets.yaml.example`-t másold `secrets.yaml` néven (vagy fűzd a meglévőhöz), és töltsd ki.
   API-kulcs: `openssl rand -base64 32`.
3. Első feltöltés USB-ről, utána WiFi-n.
4. A Home Assistantban add hozzá az eszközt (ESPHome integráció).
5. Ellenőrzés: a **Híd online** bekapcsolt állapotú, és az **Állapot** mutat értéket.

### Nem jön adat a gépből?

Ha a híd online, de hiányoznak az értékek:

- Cseréld fel az A és B vezetéket (a csere nem okoz kárt, csak nincs válasz).
- Ellenőrizd, hogy a GND az M-re van kötve, a DE + RE össze van kötve és a GPIO12-re megy.
- Ellenőrizd a BMS címet (1) a szervizmenüben, és hogy jó RS portot használsz-e.

## Dashboard (opcionális)

1. Telepítsd HACS-ből a [multiple-entity-row](https://github.com/benct/lovelace-multiple-entity-row) kártyát.
2. A `www/bartosz-panel-card.js`-t másold a `/config/www/` mappába, és vedd fel erőforrásként:
   `/local/bartosz-panel-card.js` (típus: JavaScript module).
3. A `dashboard/szellozo-views.yaml` tartalmát illeszd egy dashboard nyers konfigurációjában a `views:` alá.
   Ez adja a *Szellőző* főnézetet és a *Szellőző beállítások* aloldalt (ütemezés, beállítások, diagnosztika).
   Ha csak a főnézet kell, a `dashboard/szellozo-main-view.yaml` tartalmát illeszd egy nézet YAML-szerkesztőjébe.
4. Mindkét nézet a `bartosz-ps-d6` témát használja (a PS-D6 sötétkék/türkiz színei): másold a
   `themes/bartosz-ps-d6.yaml`-t a témák mappádba (`frontend: themes: !include_dir_merge_named themes`),
   majd futtasd a *Témák újratöltése* műveletet. Nélküle a nézetek az alapértelmezett témádat kapják.
5. Az útvonalak az alapértelmezett dashboardra (`/lovelace/...`) vonatkoznak. Másik dashboardon írd át
   a `back_path` értékét a YAML-ban, a panelkártyán pedig add meg a `settings_path`-t.

Kártyaopciók: `prefix` (alap: `bartosz_stw6_bridge`), `settings_path`
(alap: `/lovelace/szellozo-beallitasok`).

## Modbus megjegyzések (csak ha módosítod a firmware-t)

Tapasztalt eltérések a gyári Modbus-táblától (A1-06.21). A YAML ezeket már kezeli, a 242-es regiszter kivételével.

| Regiszter | Gyári tábla | Tapasztalat |
|---|---|---|
| 51, 53, 131, 132, 192, 252–259, ütemezés célhők | 150–300 (= ×0,1 °C) | **egész °C** (25 = 25 °C). A mért hőmérsékletek (0–5) viszont ×0,1. |
| 160 „Stan pracy” | üzemállapot | mindig **0**: helyette **148 „Aktualny stan centrali”** (azonos kódolás: 0 inicializálás, 1 fűtőpatron előmelegítés, 2 csappantyúk nyitása, 3 üzemel, 4 vészleállás, 5 leállítva) |
| 101 Start/Stop | ON = 1, OFF = 0 | helyes, **de** az ESPHome modbus switch alapból `0xFFFF`-et ír bekapcsoláskor. Ezt a vezérlő álló gépnél figyelmen kívül hagyja, járó gépnél **leállítja**. A `bitmask: 1` maradjon. |
| 143 / 153 hét napja | hétfő – vasárnap | **vasárnap = 1 … szombat = 7** (mint az ESPHome `ESPTime::day_of_week`) |
| 146 / 156 év | 2016 – 2060 | **2 jegyű**en jön vissza (26) |
| 242 hővisszanyerési hatásfok | % | üzem közben is 100 % |

Az óraszinkron a 151–156 regisztereket írja (perc, óra, hét napja, nap, hónap, év); a másodperc nem írható.

## Fájlok

```
esphome/bartosz-stw6-bridge.yaml   ESPHome firmware
esphome/secrets.yaml.example       titkok sablonja (üres értékek)
www/bartosz-panel-card.js          saját Lovelace kártya, a PS-D6 panel stílusában
docs/screenshots/                  képernyőképek
dashboard/szellozo-views.yaml      dashboard nézetek (fő + beállítások aloldal)
dashboard/szellozo-main-view.yaml  csak a főnézet
themes/bartosz-ps-d6.yaml          nézet-téma a PS-D6 panel színeivel
```

A kézikönyvek és a Modbus-tábla nincsenek mellékelve. A gyártó
[letöltési oldaláról](https://bartoszwentylacja.com.pl/pobierz/instrukcje-i-programy-automatyka/) érhetők el:

- [STW-6 MIDI kezelési útmutató (A1-07.25)](https://bartoszwentylacja.com.pl/download/17362)
- [PS-D6 érintőpanel kezelési útmutató (A1-05.20)](https://bartoszwentylacja.com.pl/download/1167)
- [STW-6 Modbus regisztertábla (A1-06.21)](https://bartoszwentylacja.com.pl/download/1593)

## Tervek

- Sensirion SDP31 nyomáskülönbség-mérő a befújt oldali szűrőn (I²C, ugyanezen az ESP-n) → szűrő eltömődés
- Igény szerinti szellőztetés HA-ból (CO₂ / pára → kézi teljesítmény), kézi felülbírálás kapcsolóval
- T1/T2/T3-ból számolt hatásfok-szenzor

## Licenc

[MIT](LICENSE)

A téma a [lovelace-ios-themes](https://github.com/basnijholt/lovelace-ios-themes) alapján készült
(MIT, © 2019 Bas Nijholt; a licencszöveg a téma fájljában).
