globalThis.HTMLElement = class {
  attachShadow() {
    const select = { value: "", focus() {} };
    this.shadowRoot = {
      innerHTML: "",
      listeners: new Map(),
      addEventListener(name, listener) {
        this.listeners.set(name, listener);
      },
      getElementById() {
        return select;
      },
    };
  }
};
const { BuderusRc30PresetCard } = await import(
  "../../custom_components/buderus_rc30/www/buderus-rc30-preset-card.js"
);

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function program(state, language = "de") {
  return {
    language,
    states: { "select.hc1_program": { state } },
    callService() {
      throw new Error("Preset card must not write");
    },
    callApi() {
      throw new Error("Preset card must not make API requests");
    },
  };
}

Deno.test("preset card follows the reported program using documented times", () => {
  const card = new BuderusRc30PresetCard();
  card.setConfig({ program_entity: "select.hc1_program" });
  card.hass = program("family");
  assert(card.shadowRoot.innerHTML.includes("Gemeldetes Programm · Familie"));
  assert(card.shadowRoot.innerHTML.includes("<dt>Mo–Do</dt>"));
  assert(card.shadowRoot.innerHTML.includes("05:30–22:00"));
  assert(card.shadowRoot.innerHTML.includes("06:30–23:30"));

  card.hass = program("midday", "en");
  assert(card.shadowRoot.innerHTML.includes("Reported program · Midday"));
  assert(card.shadowRoot.innerHTML.includes("<dt>Mon–Thu</dt>"));
  assert(card.shadowRoot.innerHTML.includes("11:30–13:00"));
  assert(card.shadowRoot.innerHTML.includes("11:30–23:00"));
});

Deno.test("new and own 1 show status without displaying factory intervals", () => {
  const card = new BuderusRc30PresetCard();
  card.setConfig({ program_entity: "select.hc1_program" });
  for (
    const [state, label] of [
      ["new", "Neues Eigenprogramm anlegen (new)."],
      ["own 1", "Eigenprogramm (own 1) ausgewählt."],
      ["unavailable", "Kein bekanntes Werkprogramm gemeldet."],
      ["constructor", "Kein bekanntes Werkprogramm gemeldet."],
    ]
  ) {
    card.hass = program(state);
    assert(card.shadowRoot.innerHTML.includes(label), state);
    assert(!card.shadowRoot.innerHTML.includes("<dl>"), state);
    assert(!card.shadowRoot.innerHTML.includes('value="new"'), state);
  }
});

Deno.test("local preview stays separate from the reported program", () => {
  const card = new BuderusRc30PresetCard();
  card.setConfig({ program_entity: "select.hc1_program" });
  card.hass = program("own 1");
  const change = card.shadowRoot.listeners.get("change");
  change({ target: { id: "preset", value: "seniors" } });
  assert(card.shadowRoot.innerHTML.includes("Eigenprogramm (own 1)"));
  assert(card.shadowRoot.innerHTML.includes("Vorschau der Tagbetriebszeiten"));
  assert(card.shadowRoot.innerHTML.includes("<dt>Mo–So</dt>"));
  card.hass = program("morning");
  assert(
    card.shadowRoot.innerHTML.includes("Gemeldetes Programm · Frühschicht"),
  );
  assert(card.shadowRoot.innerHTML.includes("<dt>Mo–So</dt>"));
  change({ target: { id: "preset", value: "" } });
  assert(card.shadowRoot.innerHTML.includes("04:30–22:00"));
});
