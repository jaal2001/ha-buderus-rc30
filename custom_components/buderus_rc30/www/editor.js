import { joinHtml, LocalizedElement, setHtml } from "./rendering.js?v=0.8.0";
import { translations } from "./localization.js?v=0.8.0";

export class BuderusRc30ScheduleEditor extends LocalizedElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.shadowRoot.addEventListener("change", (event) => {
      const field = event.target.dataset.field;
      if (!field) return;
      const config = { ...this._config, [field]: event.target.value };
      if (!config[field]) delete config[field];
      this._config = config;
      this.dispatchEvent(
        new CustomEvent("config-changed", {
          detail: { config },
          bubbles: true,
          composed: true,
        }),
      );
    });
  }
  setConfig(config) {
    if (
      config.language !== undefined &&
      config.language !== "auto" &&
      !Object.hasOwn(translations, config.language)
    ) {
      throw new Error("Unsupported card language");
    }
    this._config = { ...config };
    this._render();
  }
  set hass(hass) {
    this._hass = hass;
    this._render();
  }
  _render() {
    if (!this._config || !this._hass) return;
    const candidates = Object.entries(this._hass.states).filter(([id, state]) =>
      id.startsWith("sensor.") &&
      ["own 1", "own 2"].includes(state.attributes?.schedule_program)
    );
    const signature = JSON.stringify([
      this._config,
      this._language(),
      candidates.map(([id]) => id),
    ]);
    if (signature === this._signature) return;
    this._signature = signature;
    if (
      this._config.entity &&
      !candidates.some(([id]) => id === this._config.entity)
    ) {
      candidates.push([this._config.entity, { attributes: {} }]);
    }
    setHtml(
      this.shadowRoot,
      this._l`<style>
      label { display:block; margin:16px 0; font-size:14px; }
      input,select { display:block; width:100%; box-sizing:border-box; margin-top:8px;
        padding:12px; border:1px solid var(--divider-color,#aaa); border-radius:6px;
        background:var(--card-background-color,#fff); color:var(--primary-text-color,#222); font:inherit; }
      p { font-size:13px; color:var(--secondary-text-color,#666); line-height:1.6; }
    </style><label>Programmsensor<select data-field="entity">
      <option value="">Automatisch erkennen (genau ein Sensor)</option>
      ${
        joinHtml(candidates.map(([id, state]) =>
          this._l`<option value="${id}" ${
            this._config.entity === id ? "selected" : ""
          }>${(state.attributes.friendly_name ?? id)}</option>`
        ))
      }
      </select></label><label>Titel<input data-field="title" type="text"
        value="${(this._config.title ??
        "")}" placeholder="Wochenprogramm"></label>
      <label>${
        this._t("Sprache")
      }<select data-field="language"><option value="auto" ${
        !this._config.language || this._config.language === "auto"
          ? "selected"
          : ""
      }>${this._t("Automatisch (Home Assistant)")}</option>${
        joinHtml(
          Object.keys(translations).map((language) =>
            this._l`<option value="${language}" ${
              this._config.language === language ? "selected" : ""
            }>${
              new Intl.DisplayNames([language], { type: "language" }).of(
                language,
              )
            }</option>`
          ),
        )
      }</select></label>
      <p>Die Karte liest die vorhandenen Sensorattribute. Sie verändert keine Schaltzeiten.</p>`,
    );
  }
}
