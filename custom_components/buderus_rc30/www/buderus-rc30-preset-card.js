import { joinHtml, LocalizedElement, setHtml } from "./rendering.js?v=0.9.0";

const TAG = "buderus-rc30-preset-card";

// Buderus RC30 operating instructions, 10/2004, section 8.10, table 3.
const PRESETS = {
  family: [
    [0, 3, "05:30–22:00"],
    [4, 4, "05:30–23:00"],
    [5, 5, "06:30–23:30"],
    [6, 6, "07:00–22:00"],
  ],
  morning: [
    [0, 3, "04:30–22:00"],
    [4, 4, "04:30–23:00"],
    [5, 5, "06:30–23:30"],
    [6, 6, "07:00–22:00"],
  ],
  evening: [
    [0, 4, "06:30–23:00"],
    [5, 5, "06:30–23:30"],
    [6, 6, "07:00–23:00"],
  ],
  am: [
    [0, 3, "05:30–08:30", "12:00–22:00"],
    [4, 4, "05:30–08:30", "12:00–23:00"],
    [5, 5, "06:30–23:30"],
    [6, 6, "07:00–22:00"],
  ],
  pm: [
    [0, 3, "06:00–11:30", "16:00–22:00"],
    [4, 4, "06:00–11:30", "15:00–23:00"],
    [5, 5, "06:30–23:30"],
    [6, 6, "07:00–22:00"],
  ],
  midday: [
    [0, 3, "06:00–08:00", "11:30–13:00", "17:00–22:00"],
    [4, 4, "06:00–08:00", "11:30–23:00"],
    [5, 5, "06:00–23:00"],
    [6, 6, "07:00–22:00"],
  ],
  singles: [
    [0, 3, "06:00–08:00", "16:00–22:00"],
    [4, 4, "06:00–08:00", "15:00–23:00"],
    [5, 5, "07:00–23:30"],
    [6, 6, "08:00–22:00"],
  ],
  seniors: [[0, 6, "05:30–22:00"]],
};

const NAMES = {
  de: {
    family: "Familie",
    morning: "Frühschicht",
    evening: "Spätschicht",
    am: "Vormittag",
    pm: "Nachmittag",
    midday: "Mittag",
    singles: "Single",
    seniors: "Senioren",
  },
  en: {
    family: "Family",
    morning: "Early shift",
    evening: "Late shift",
    am: "Morning",
    pm: "Afternoon",
    midday: "Midday",
    singles: "Singles",
    seniors: "Seniors",
  },
};

const DAYS = {
  de: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"],
  en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
};
const MANUAL =
  "https://buderus-de-de.boschtt-documents.com/download/file/file/63032940.pdf#page=43";

function presetKey(value) {
  return typeof value === "string" && Object.hasOwn(PRESETS, value)
    ? value
    : null;
}

export class BuderusRc30PresetCard extends LocalizedElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.shadowRoot.addEventListener("change", (event) => {
      if (event.target.id !== "preset") return;
      this._preview = presetKey(event.target.value);
      this._render();
      this.shadowRoot.getElementById("preset")?.focus();
    });
  }

  static getStubConfig() {
    return {};
  }

  static getConfigForm() {
    return {
      schema: [
        {
          name: "program_entity",
          selector: { entity: { filter: [{ domain: ["select", "sensor"] }] } },
        },
        {
          name: "language",
          selector: { select: { options: ["auto", "de", "en"] } },
        },
      ],
      computeLabel: (field) =>
        ({ program_entity: "EMS-ESP program entity", language: "Language" })[
          field.name
        ],
    };
  }

  setConfig(config) {
    this._config = config;
    this._preview = config.program_entity ? null : "family";
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._render();
  }

  _render() {
    if (!this._config) return;
    const language = this._language();
    const names = NAMES[language] ?? NAMES.en;
    const days = DAYS[language] ?? DAYS.en;
    const entityId = this._config.program_entity;
    const state = this._hass?.states?.[entityId]?.state;
    const active = presetKey(state);
    const displayed = this._preview ?? active;
    const signature = JSON.stringify([
      language,
      entityId,
      active,
      state,
      this._preview,
    ]);
    if (signature === this._signature) return;
    this._signature = signature;

    let status = "Kein Heizprogrammsensor ausgewählt.";
    if (active) status = this._text`Gemeldetes Programm · ${names[active]}`;
    else if (state === "own 1") {
      status = this._t("Eigenprogramm (own 1) ausgewählt.");
    } else if (state === "new") {
      status = this._t("Neues Eigenprogramm anlegen (new).");
    } else if (entityId) {
      status = this._t("Kein bekanntes Werkprogramm gemeldet.");
    } else status = this._t(status);

    setHtml(
      this.shadowRoot,
      this._l`<style>
      ha-card { padding: clamp(16px, 5%, 28px); }
      h2 { margin: 0 0 8px; font-size: 1.35rem; line-height: 1.2; }
      p { margin: 0 0 14px; color: var(--secondary-text-color); }
      label { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 16px 0; }
      select { font: inherit; color: var(--primary-text-color); background: var(--card-background-color);
        border: 1px solid var(--divider-color); border-radius: 6px; padding: 8px; }
      dl { margin: 0 0 16px; }
      .day { display: grid; grid-template-columns: minmax(4.5rem, 1fr) 4fr; gap: 8px;
        align-items: baseline; padding: 9px 0; border-top: 1px solid var(--divider-color); }
      dt { font-weight: 600; }
      dd { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 8px; }
      .period { padding: 2px 6px; background: var(--secondary-background-color);
        border-radius: 4px; font-variant-numeric: tabular-nums; white-space: nowrap; }
      a { color: var(--link-text-color, var(--primary-color)); }
    </style>
    <ha-card>
      <h2>RC30-Werkprogramme</h2>
      <p>${status}</p>
      <label>Anzeige <select id="preset">
        ${
        entityId
          ? this._l`<option value="">Gemeldetem Programm folgen</option>`
          : ""
      }
        ${
        joinHtml(
          Object.entries(names).map(([key, name]) =>
            this._l`<option value="${key}">${name}</option>`
          ),
        )
      }
      </select></label>
      ${
        displayed
          ? this._l`<p>${
            this._preview
              ? this._t("Vorschau der Tagbetriebszeiten")
              : this._t("Tagbetriebszeiten")
          }</p>
          <dl>${
            joinHtml(PRESETS[displayed].map(([first, last, ...periods]) =>
              this._l`<div class="day">
              <dt>${
                first === last ? days[first] : `${days[first]}–${days[last]}`
              }</dt>
              <dd>${
                joinHtml(
                  periods.map((period) =>
                    this._l`<span class="period">${period}</span>`
                  ),
                )
              }</dd>
            </div>`
            ))
          }</dl>`
          : this._l`<p>Wähle ein Werkprogramm für die Vorschau.</p>`
      }
      <a href="${MANUAL}" target="_blank" rel="noopener noreferrer">Werkseinstellungen laut RC30-Handbuch</a>
    </ha-card>`,
    );
    this.shadowRoot.getElementById("preset").value = this._preview ?? "";
  }
}

if (globalThis.customElements && !customElements.get(TAG)) {
  customElements.define(TAG, BuderusRc30PresetCard);
  globalThis.customCards ??= [];
  globalThis.customCards.push({
    type: TAG,
    name: "Buderus RC30 Factory Programs",
    preview: true,
    description: "Read-only factory schedules from the RC30 manual.",
  });
}
