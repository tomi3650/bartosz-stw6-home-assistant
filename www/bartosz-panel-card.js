// bartosz-panel-card: a Bartosz PS-D6 érintőpanel kinézete (főképernyő + gépáttekintés).
// Config: prefix (alapértelmezés: bartosz_stw6_bridge), settings_path (Beállítások aloldal)
class BartoszPanelCard extends HTMLElement {
  setConfig(config) {
    this._config = { prefix: "bartosz_stw6_bridge", settings_path: "/lovelace/szellozo-beallitasok", ...config };
    this._view = "main";
    this._pending = {};
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
  }

  set hass(hass) {
    this._hass = hass;
    this._render();
  }

  getCardSize() {
    return 5;
  }

  getGridOptions() {
    return { columns: "full", rows: "auto", min_columns: 6 };
  }

  _id(domain, key) {
    return `${domain}.${this._config.prefix}_${key}`;
  }

  _st(domain, key) {
    return this._hass?.states[this._id(domain, key)];
  }

  _num(domain, key) {
    const v = parseFloat(this._st(domain, key)?.state);
    return isNaN(v) ? null : v;
  }

  // Az aktuális üzemmódhoz tartozó célhő / teljesítmény entitás (null = nem állítható)
  _modeKeys() {
    const m = this._st("select", "uzemmod")?.state;
    const map = {
      "Kézi (állandó)": ["kezi_celhomerseklet", "kezi_teljesitmeny"],
      "Kézi (ideiglenes)": ["kezi_celhomerseklet", "kezi_teljesitmeny"],
      "Komfort 1": ["komfort_1_celhomerseklet", "komfort_1_teljesitmeny"],
      "Komfort 2": ["komfort_2_celhomerseklet", "komfort_2_teljesitmeny"],
      "Takarékos 1": ["takarekos_1_celhomerseklet", "takarekos_1_teljesitmeny"],
      "Takarékos 2": ["takarekos_2_celhomerseklet", "takarekos_2_teljesitmeny"],
      "Szellőztetés": [null, "szelloztetes_mod_teljesitmeny"],
    };
    return map[m] || [null, null];
  }

  _alarms() {
    const keys = [
      ["riasztas_fagyveszely", "Fagyveszély"], ["riasztas_tuz", "Tűz"],
      ["riasztas_befuvo_ventilator", "Befúvó ventilátor"], ["riasztas_elszivo_ventilator", "Elszívó ventilátor"],
      ["riasztas_nincs_befujt_homerseklet", "Befújt érzékelő"], ["riasztas_tul_meleg_befujt_levego", "Túl meleg befújt"],
      ["riasztas_tul_meleg_elszivott_levego", "Túl meleg elszívott"], ["riasztas_csappantyu_visszajelzes", "Csappantyú"],
      ["figyelmeztetes_nincs_kulso_homerseklet", "Külső érzékelő"], ["figyelmeztetes_teli_mod", "Téli mód"],
      ["figyelmeztetes_gep_blokkolva", "Gép blokkolva"],
    ];
    return keys.filter(([k]) => this._st("binary_sensor", k)?.state === "on").map(([, n]) => n);
  }

  _moreInfo(entityId) {
    this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId }, bubbles: true, composed: true }));
  }

  _navigate(path) {
    history.pushState(null, "", path);
    window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
  }

  // Nyíl: helyben lépteti az értéket, és csak 1 mp tétlenség után írja ki (kevesebb Modbus-írás)
  _step(key, dir) {
    if (!key) return;
    const ent = this._id("number", key);
    const s = this._hass.states[ent];
    if (!s) return;
    const a = s.attributes;
    const cur = this._pending[key]?.value ?? parseFloat(s.state);
    if (isNaN(cur)) return;
    const val = Math.min(a.max, Math.max(a.min, Math.round((cur + dir * a.step) / a.step) * a.step));
    clearTimeout(this._pending[key]?.timer);
    const timer = setTimeout(() => {
      this._hass.callService("number", "set_value", { entity_id: ent, value: val });
      setTimeout(() => { delete this._pending[key]; this._render(); }, 3000);
    }, 1000);
    this._pending[key] = { value: val, timer };
    this._render();
  }

  _power() {
    const sw = this._st("switch", "szellozo");
    if (!sw || sw.state === "unavailable") return;
    const on = sw.state === "on";
    if (!confirm(on ? "Kikapcsolod a szellőzőt?" : "Bekapcsolod a szellőzőt?")) return;
    this._hass.callService("switch", on ? "turn_off" : "turn_on", { entity_id: sw.entity_id });
  }

  _fmt(v, d = 0) {
    return v === null || v === undefined || isNaN(v) ? "--" : Number(v).toFixed(d).replace(".", ",");
  }

  _render() {
    if (!this._hass || !this._config) return;
    const online = this._st("binary_sensor", "hid_online")?.state === "on";
    const allapot = this._st("sensor", "allapot")?.state;
    const kapcsolat = online && allapot && !["unknown", "unavailable"].includes(allapot);
    const html = this._view === "overview" ? this._overview() : this._main(kapcsolat);
    this.shadowRoot.innerHTML = `<style>${BartoszPanelCard.css}</style><ha-card><div class="panel">${html}</div></ha-card>`;
    this.shadowRoot.querySelectorAll("[data-act]").forEach((el) => el.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const [act, arg, dir] = el.dataset.act.split("|");
      if (act === "step") this._step(arg, parseInt(dir));
      else if (act === "view") { this._view = arg; this._render(); }
      else if (act === "nav") this._navigate(arg);
      else if (act === "power") this._power();
      else if (act === "more") this._moreInfo(arg);
    }));
  }

  _main(kapcsolat) {
    // Vezérlő órája: "2026.11.25. 17:35 (nap: 2)"
    const ora = this._st("sensor", "vezerlo_oraja")?.state || "";
    const m = ora.match(/^(\d{4})\.(\d{2})\.(\d{2})\. (\d{2}:\d{2})/);
    const ido = m ? m[4] : "--:--";
    const datum = m ? `${m[3]}/${m[2]}/${m[1]}` : "--/--/----";
    const riasztas = this._alarms();
    const bent = this._num("sensor", "panel_homerseklet") ?? this._num("sensor", "elszivott_levego");
    const kint = this._num("sensor", "kulso_levego");
    const mod = this._st("select", "uzemmod")?.state;
    const [tKey, pKey] = this._modeKeys();
    const tVal = tKey ? (this._pending[tKey]?.value ?? this._num("number", tKey)) : this._num("sensor", "aktualis_celhomerseklet");
    const pVal = pKey ? (this._pending[pKey]?.value ?? this._num("number", pKey)) : this._num("sensor", "ventilator_vezerles");
    const on = this._st("switch", "szellozo")?.state === "on";
    const nyil = (key, dir) => `<button class="arrow" ${key ? `data-act="step|${key}|${dir}"` : "disabled"}>
        <svg viewBox="0 0 60 20"><polyline points="${dir > 0 ? "4,17 30,4 56,17" : "4,3 30,16 56,3"}"/></svg></button>`;
    const ut = (v) => (v && !["unknown", "unavailable"].includes(v) ? v : "--");
    return `
      <div class="left">
        <div class="row">
          <div class="box clock" data-act="more|${this._id("sensor", "vezerlo_oraja")}">
            <span class="dot ${kapcsolat ? "ok" : "bad"}"></span>
            <div class="big">${ido}</div><div class="small">${datum}</div>
          </div>
          <div class="box alarm ${riasztas.length ? "on" : ""}" title="${riasztas.join(", ")}" data-act="nav|${this._config.settings_path}">
            <ha-icon icon="${riasztas.length ? "mdi:alert" : "mdi:alert-outline"}"></ha-icon>
            ${riasztas.length ? `<div class="cnt">${riasztas.length}</div>` : ""}
          </div>
        </div>
        <div class="row">
          <div class="box temp" data-act="more|${this._id("sensor", "panel_homerseklet")}">
            <ha-icon icon="mdi:home-outline"></ha-icon><div class="big">${this._fmt(bent, 1)}<sup>°C</sup></div>
          </div>
          <div class="box temp" data-act="more|${this._id("sensor", "kulso_levego")}">
            <ha-icon icon="mdi:weather-cloudy"></ha-icon><div class="big">${this._fmt(kint, 1)}<sup>°C</sup></div>
          </div>
        </div>
        <div class="box label" data-act="more|${this._id("sensor", "allapot")}">
          <div class="lab">ÁLLAPOT:</div><div class="val">${ut(this._st("sensor", "allapot")?.state).toUpperCase()}</div>
        </div>
        <div class="box label" data-act="more|${this._id("select", "uzemmod")}">
          <div class="lab">ÜZEMMÓD:</div><div class="val">${ut(mod).toUpperCase()}</div>
        </div>
        ${riasztas.length ? `<div class="alarmtext">⚠ ${riasztas.join(", ")}</div>` : ""}
      </div>
      <div class="mid">
        <div class="picker">
          ${nyil(tKey, 1)}
          <div class="pv"><div class="pbig">${this._fmt(tVal, tVal % 1 ? 1 : 0)}<span>°C</span></div><div class="plab">CÉLHŐ</div></div>
          ${nyil(tKey, -1)}
        </div>
        <div class="sep"></div>
        <div class="picker">
          ${nyil(pKey, 1)}
          <div class="pv"><div class="pbig">${this._fmt(pVal)}<span>%</span></div><div class="plab">TELJESÍTMÉNY</div></div>
          ${nyil(pKey, -1)}
        </div>
        ${!tKey && !pKey ? `<div class="hint">${mod === "Ütemezett" ? "Ütemezett mód – az ütemezés szerint" : ""}</div>` : ""}
      </div>
      <div class="right">
        <button class="side" data-act="view|overview" title="Gép áttekintés"><ha-icon icon="mdi:fan"></ha-icon></button>
        <button class="side" data-act="nav|${this._config.settings_path}" title="Ütemezés"><ha-icon icon="mdi:calendar-text-outline"></ha-icon></button>
        <button class="side" data-act="nav|${this._config.settings_path}" title="Beállítások"><ha-icon icon="mdi:cog-outline"></ha-icon></button>
        <button class="side power ${on ? "" : "off"}" data-act="power" title="Be / ki"><ha-icon icon="mdi:power"></ha-icon></button>
      </div>`;
  }

  _overview() {
    const t = (k) => this._fmt(this._num("sensor", k), 1);
    const fan = this._fmt(this._num("sensor", "ventilator_vezerles"));
    const hat = this._fmt(this._num("sensor", "hovisszanyeres_hatasfok"));
    const bypass = this._st("select", "bypass")?.state;
    const fanIcon = (x, y) => `<g transform="translate(${x},${y})"><rect x="-17" y="-17" width="34" height="34" rx="6" class="fanbox"/>
      <path class="fanpath" d="M0,-2 C-4,-14 8,-16 6,-4 C16,-6 16,8 4,4 C6,16 -8,16 -4,4 C-16,6 -16,-8 -2,-2 Z"/></g>`;
    const ent = (k) => this._id("sensor", k);
    return `
      <div class="ov">
        <div class="ovhead"><ha-icon icon="mdi:fan"></ha-icon><span>GÉP ÁTTEKINTÉS</span>
          <button class="back" data-act="view|main"><ha-icon icon="mdi:exit-to-app"></ha-icon></button></div>
        <svg viewBox="0 0 400 190" class="diag">
          <g class="pipe">
            <polyline points="10,62 150,62 175,85 225,130 250,152 390,152"/>
            <polyline points="10,152 150,152 175,130 225,85 250,62 390,62"/>
          </g>
          <circle cx="200" cy="107" r="28" class="hx"/>
          <text x="200" y="104" class="hxt">${hat}%</text><text x="200" y="117" class="hxl">hővissz.</text>
          <text x="14" y="22" class="lab" data-act="more|${ent("kulso_levego")}">KÜLSŐ</text>
          <text x="14" y="50" class="tv" data-act="more|${ent("kulso_levego")}">${t("kulso_levego")} °C</text>
          <text x="14" y="112" class="lab">ELSZÍVOTT</text>
          <text x="14" y="140" class="tv" data-act="more|${ent("elszivott_levego")}">${t("elszivott_levego")} °C</text>
          <text x="386" y="22" class="lab end">KIDOBOTT</text>
          <text x="386" y="50" class="tv end" data-act="more|${ent("kidobott_levego")}">${t("kidobott_levego")} °C</text>
          <text x="386" y="112" class="lab end">BEFÚJT</text>
          <text x="386" y="140" class="tv end" data-act="more|${ent("befujt_levego")}">${t("befujt_levego")} °C</text>
          ${fanIcon(290, 62)}<text x="290" y="36" class="pct">${fan}%</text>
          ${fanIcon(290, 152)}<text x="290" y="184" class="pct">${fan}%</text>
          <text x="200" y="182" class="pct">bypass: ${bypass && !["unknown", "unavailable"].includes(bypass) ? bypass.toLowerCase() : "--"}</text>
        </svg>
      </div>`;
  }
}

BartoszPanelCard.css = `
  :host { --bg: #1c3a55; --teal: #22aec6; --lab: #46c3dc; --fg: #fff; }
  :host { display: block; height: auto !important; }
  ha-card { background: none; border: none; box-shadow: none; height: auto !important; max-width: min(100%, 620px, 95vh); margin: 0 auto; container-type: inline-size; }
  .panel { background: var(--bg); border-radius: var(--ha-card-border-radius, 12px); overflow: hidden; height: auto !important; align-self: start; }
  .panel { display: grid; grid-template-columns: 42% 1fr 15%; gap: 2cqw;
    padding: 2cqw 0 2cqw 2cqw; color: var(--fg); font-family: "Segoe UI", Roboto, Arial, sans-serif; min-height: 52cqw; box-sizing: border-box; }
  .left { display: flex; flex-direction: column; gap: 1.6cqw; }
  .row { display: grid; grid-template-columns: 1fr 1fr; gap: 1.6cqw; }
  .box { border: 1px solid rgba(255,255,255,.08); background: rgba(255,255,255,.03); border-radius: 4px;
    padding: 1.2cqw 1.8cqw; cursor: pointer; position: relative; }
  .big { font-size: 6.4cqw; font-weight: 700; color: var(--lab); line-height: 1; }
  .big sup { font-size: .45em; vertical-align: super; }
  .small { font-size: 2.8cqw; color: var(--lab); margin-top: .4cqw; }
  .clock .dot { position: absolute; top: .8cqw; right: .8cqw; width: 1.6cqw; height: 1.6cqw; border-radius: 50%; }
  .dot.ok { background: #36d17a; } .dot.bad { background: #e5484d; }
  .alarm { display: flex; align-items: center; justify-content: center; color: rgba(255,255,255,.35); }
  .alarm ha-icon { --mdc-icon-size: 7cqw; }
  .alarm.on { color: #ffb02e; background: rgba(229,72,77,.18); }
  .alarm .cnt { font-size: 3.4cqw; font-weight: 700; margin-left: 1cqw; }
  .temp { display: flex; flex-direction: column; align-items: center; color: var(--lab); }
  .temp ha-icon { --mdc-icon-size: 6.5cqw; }
  .label .lab { font-size: 2.6cqw; font-weight: 700; color: var(--lab); }
  .label .val { font-size: 4.2cqw; font-weight: 800; color: var(--lab); text-align: right; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .alarmtext { font-size: 2.6cqw; color: #ffb02e; }
  .mid { display: grid; grid-template-columns: 1fr 1px 1fr; align-items: center; position: relative; }
  .sep { background: rgba(255,255,255,.25); height: 90%; }
  .picker { display: flex; flex-direction: column; align-items: center; justify-content: space-between; height: 100%; }
  .arrow { background: none; border: none; width: 100%; padding: 2cqw 0; cursor: pointer; }
  .arrow svg { width: 70%; fill: none; stroke: #cfe9f1; stroke-width: 2.5; }
  .arrow:disabled svg { stroke: rgba(255,255,255,.15); }
  .arrow:active svg { stroke: var(--teal); }
  .pv { text-align: center; }
  .pbig { font-size: 7cqw; font-weight: 800; color: #fff; line-height: 1; white-space: nowrap; }
  .pbig span { font-size: .55em; vertical-align: super; }
  .plab { font-size: 2.2cqw; font-weight: 700; color: #cfe9f1; margin-top: .8cqw; }
  .hint { position: absolute; bottom: 0; left: 0; right: 0; text-align: center; font-size: 2.2cqw; color: var(--lab); }
  .right { background: var(--teal); display: flex; flex-direction: column; justify-content: space-around; align-items: center; padding: 1cqw 0; margin: -2cqw 0; }
  .side { background: var(--teal); border: 2px solid #fff; border-radius: 4px; width: 75%; aspect-ratio: 1; color: #fff;
    display: flex; align-items: center; justify-content: center; cursor: pointer; padding: 0; }
  .side ha-icon { --mdc-icon-size: 6.5cqw; }
  .side:active { background: #1b8ea2; }
  .side.power.off { color: #ffd2d2; border-color: #ffd2d2; }
  .ov { grid-column: 1 / -1; margin-right: 2cqw; }
  .ovhead { background: var(--teal); display: flex; align-items: center; gap: 2cqw; padding: 1.2cqw 2cqw; font-size: 4.4cqw; margin: -2cqw -2cqw 0 -2cqw; }
  .ovhead ha-icon { --mdc-icon-size: 6cqw; }
  .ovhead .back { margin-left: auto; background: #fff; color: var(--teal); border: none; border-radius: 3px; padding: .6cqw 1.2cqw; cursor: pointer; }
  .diag { width: 100%; display: block; }
  .pipe polyline { fill: none; stroke: #fff; stroke-width: 2.5; }
  .hx { fill: var(--bg); stroke: #fff; stroke-width: 2; }
  .hxt { fill: #fff; font-size: 13px; font-weight: 700; text-anchor: middle; }
  .hxl { fill: var(--lab); font-size: 8px; text-anchor: middle; }
  .lab { fill: var(--lab); font-size: 10px; font-weight: 700; }
  .tv { fill: #fff; font-size: 22px; font-weight: 700; cursor: pointer; }
  .end { text-anchor: end; }
  .pct { fill: #fff; font-size: 11px; font-weight: 700; text-anchor: middle; }
  .fanbox { fill: var(--bg); stroke: #fff; stroke-width: 1.5; }
  .fanpath { fill: none; stroke: #fff; stroke-width: 1.4; }
`;

customElements.define("bartosz-panel-card", BartoszPanelCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: "bartosz-panel-card", name: "Bartosz panel", description: "PS-D6 érintőpanel kinézet" });
