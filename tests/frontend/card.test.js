/** Test dialog state and captured markup; browser layout remains a live acceptance check. */
globalThis.HTMLElement = class {
  attachShadow() {
    const listeners = new Map();
    this.shadowRoot = {
      innerHTML: "",
      listeners,
      addEventListener(name, listener) {
        listeners.set(name, listener);
      },
      querySelector() {
        return null;
      },
    };
  }
};
const { BuderusRc30ScheduleCard, dayHeatingPeriods } = await import(
  "../../custom_components/buderus_rc30/www/buderus-rc30-schedule-card.js"
);
function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function makeCard(
  { state = "2", active = "own 1", age = 0, title = "Wochenprogramm" } = {},
) {
  const card = new BuderusRc30ScheduleCard();
  card.setConfig({ title });
  card.hass = {
    config: { time_zone: "Europe/Berlin" },
    callService() {
      throw new Error("The editor must never call a service");
    },
    callApi() {
      throw new Error("The editor must never call the API");
    },
    states: {
      "sensor.schedule": {
        state,
        attributes: {
          heating_circuit: 1,
          automatic_polling: false,
          schedule_program: "own 1",
          capacity: 42,
          free_slots: 40,
          active_program: active,
          verified_at: new Date(Date.now() - age).toISOString(),
          slots: Array.from({ length: 42 }, (_, index) => ({
            slot: String(index).padStart(2, "0"),
            occupied: index < 2,
            day: index < 2 ? "mo" : null,
            time: index === 0 ? "06:00" : index === 1 ? "09:00" : null,
            mode: index === 0 ? "on" : index === 1 ? "off" : null,
          })),
        },
      },
    },
  };
  return card;
}
function render(options) {
  return makeCard(options).shadowRoot.innerHTML;
}
function monday() {
  const card = makeCard();
  card._handleAction("day", "0");
  return card;
}
function applyRange(card, action, index, from, to) {
  card._handleAction(action, index);
  card._pointForm.from = from;
  card._pointForm.to = to;
  card._applyPoint();
}

Deno.test("one weekly time marker overlays all seven day rows", () => {
  const html = render();
  assert(
    (html.match(/class="day-button"/g) ?? []).length === 7,
    "Seven day rows required",
  );
  const week =
    html.split('<div class="week-days">')[1].split('<p class="hint">')[0];
  assert(
    (week.match(/class="now"/g) ?? []).length === 1 &&
      week.indexOf('class="week-clock"') > week.lastIndexOf('data-day="6"') &&
      week.includes(
        '<div class="week-clock" aria-hidden="true"><span class="now"',
      ),
    "The weekly time marker must overlay the full group, outside individual days",
  );
  assert(html.includes("06:00–09:00"), "Accessible exact times missing");
  assert(
    !html.includes('class="point-list"'),
    "Global editing list must be absent",
  );
});
Deno.test("day-row click opens the selected day dialog and creates an isolated draft", () => {
  const card = makeCard();
  card.shadowRoot.listeners.get("click")({
    target: {
      closest(selector) {
        return selector === "button[data-day]"
          ? { dataset: { day: "0" } }
          : null;
      },
    },
  });
  assert(card._dialogDay === 0 && card._draft, "Clicked day did not open");
  const html = card.shadowRoot.innerHTML;
  assert(
    html.includes('<dialog class="day-dialog"'),
    "Native day dialog missing",
  );
  assert(html.includes("Montag · Heizzeiten"), "Selected day title missing");
  assert(html.includes('aria-pressed="true"'), "Active day tab missing");
  assert(html.includes("Aktuelle Uhrzeit:"), "Editing clock missing");
});
Deno.test("range form replaces the clicked row and Apply updates both draft boundaries", () => {
  const card = monday();
  const source = JSON.stringify(card._hass.states);
  card._handleAction("period-edit", "0");
  assert(
    (card.shadowRoot.innerHTML.match(
      /inputmode="text".*?data-point-field="(?:from|to)"/g,
    ) ?? []).length === 2,
    "Both time fields need a keyboard that can enter a colon",
  );
  assert(
    card._pointForm.from === "06:00" && card._pointForm.to === "09:00",
    "Wrong range selected",
  );
  let html = card.shadowRoot.innerHTML;
  assert(
    html.includes('data-point-field="from"') &&
      html.includes('data-point-field="to"'),
    "Inline range fields missing",
  );
  assert(
    !html.includes('class="point-list"'),
    "Global list should not reappear",
  );
  card._pointForm.from = "07:00";
  card._pointForm.to = "10:00";
  card._applyPoint();
  assert(
    JSON.stringify(dayHeatingPeriods(card._draft, 0)) ===
      '[{"start":420,"end":600}]',
    "Range not applied",
  );
  assert(
    card._dialogDay === 0 && !card._pointForm,
    "Apply must keep the day dialog open",
  );
  assert(
    JSON.stringify(card._hass.states) === source,
    "Apply changed live data",
  );
  html = card.shadowRoot.innerHTML;
  assert(
    html.includes("Montag, ungespeicherte Änderungen"),
    "Changed-day indicator missing",
  );
});
Deno.test("adding, deleting and undo remain inside the same day dialog", () => {
  const card = monday();
  applyRange(card, "period-add", undefined, "10:00", "11:00");
  assert(dayHeatingPeriods(card._draft, 0).length === 2, "Range not added");
  card._handleAction("period-remove", "1");
  assert(
    dayHeatingPeriods(card._draft, 0).length === 2,
    "Deletion occurred before Apply",
  );
  card._applyPoint();
  assert(
    dayHeatingPeriods(card._draft, 0).length === 1,
    "Deletion not applied",
  );
  card._handleAction("undo");
  assert(
    dayHeatingPeriods(card._draft, 0).length === 2 && card._dialogDay === 0,
    "Undo lost the day context",
  );
});
Deno.test("day navigation protects pending input and keeps applied edits", () => {
  const card = monday();
  card._handleAction("period-edit", "0");
  card._pointForm.from = "06:10";
  card._handleAction("day", "1");
  assert(
    card._confirmPointCancel && card._dialogDay === 0,
    "Switch silently lost input",
  );
  card._handleAction("keep-point");
  assert(card._pointForm.from === "06:10", "Pending input was lost");
  card._applyPoint();
  card._handleAction("day", "1");
  assert(card._dialogDay === 1, "Day tab did not switch");
  assert(
    dayHeatingPeriods(card._draft, 0)[0].start === 370,
    "Applied Monday change was lost",
  );
});
Deno.test("confirmed pending-input discard resumes the selected day action", () => {
  const card = monday();
  card._handleAction("period-edit", "0");
  card._pointForm.from = "06:10";
  card._handleAction("day", "1");
  card._handleAction("discard-point");
  assert(
    card._dialogDay === 1 && !card._pointForm,
    "Pending day switch not resumed",
  );
  assert(
    dayHeatingPeriods(card._draft, 0)[0].start === 360,
    "Unapplied input was committed",
  );
});
Deno.test("Cancel and Escape warn before dropping unapplied or applied changes", () => {
  const card = monday();
  card._handleAction("period-edit", "0");
  card._pointForm.from = "06:10";
  let prevented = false;
  card.shadowRoot.listeners.get("cancel")({
    target: {
      matches(selector) {
        return selector === "dialog.day-dialog";
      },
    },
    preventDefault() {
      prevented = true;
    },
  });
  assert(
    prevented && card._confirmDiscard && card._draft,
    "Escape did not protect pending input",
  );
  card._handleAction("keep");
  card._applyPoint();
  card._handleAction("discard");
  assert(
    card._confirmDiscard && card._draft,
    "Cancel discarded applied changes silently",
  );
  card._handleAction("confirm-discard");
  assert(
    card._draft === null && card._dialogDay === null,
    "Confirmed Cancel did not close editor",
  );
});
Deno.test("weekly preview closes the dialog without discarding the draft", () => {
  const card = monday();
  applyRange(card, "period-edit", "0", "06:10", "09:10");
  card._handleAction("preview");
  assert(card._dialogDay === null && card._draft, "Preview lost draft");
  assert(
    !card.shadowRoot.innerHTML.includes('<dialog class="day-dialog"'),
    "Preview still covered by modal",
  );
  card._handleAction("day", "0");
  assert(
    card._pointForm === null && card._dialogDay === 0,
    "Day did not reopen cleanly",
  );
});
Deno.test("day-dialog scroll position survives Apply rendering", () => {
  const card = monday();
  card._handleAction("period-edit", "0");
  const oldBody = { scrollTop: 135 };
  const newBody = { scrollTop: 0 };
  let rebuilt = false;
  let html = card.shadowRoot.innerHTML;
  Object.defineProperty(card.shadowRoot, "innerHTML", {
    configurable: true,
    get() {
      return html;
    },
    set(value) {
      html = value;
      rebuilt = true;
    },
  });
  card.shadowRoot.querySelector = (selector) =>
    selector === ".dialog-body" ? (rebuilt ? newBody : oldBody) : null;
  card._pointForm.to = "09:10";
  card._applyPoint();
  assert(newBody.scrollTop === 135, "Apply reset the dialog scroll position");
});
Deno.test("unavailable or changed source data pauses edits without losing the form", () => {
  const card = monday();
  card._handleAction("period-edit", "0");
  card._pointForm.from = "06:10";
  const saved = JSON.stringify(card._draft);
  card._hass.states["sensor.schedule"].state = "unavailable";
  card._applyPoint();
  assert(
    JSON.stringify(card._draft) === saved && card._pointForm.from === "06:10",
    "Offline Apply lost edits",
  );
  assert(
    card.shadowRoot.innerHTML.includes("pausiert"),
    "Paused message missing",
  );
  card._hass.states["sensor.schedule"].state = "2";
  card._hass.states["sensor.schedule"].attributes.slots[0].time = "06:20";
  card._applyPoint();
  assert(
    card._draftError.includes("geändert"),
    "Changed-source conflict missing",
  );
});
Deno.test("invalid range input stays editable and cannot change the draft", () => {
  const card = monday();
  card._handleAction("period-edit", "0");
  card._pointForm.from = "06:35";
  const saved = JSON.stringify(card._draft);
  card._applyPoint();
  assert(
    card._draftError && card._pointForm &&
      JSON.stringify(card._draft) === saved,
    "Invalid range was applied",
  );
});
Deno.test("unavailable sources cannot start editing", () => {
  for (
    const options of [{ state: "unavailable" }]
  ) {
    const card = makeCard(options);
    card._handleAction("day", "0");
    assert(
      card._draft === null && card._dialogDay === null,
      "Unavailable source started editing",
    );
  }
});
Deno.test("stored plans identify their verification time and retain the clock marker", () => {
  const html = render({ age: 60 * 60_000 });
  assert(
    html.includes("Keine automatischen Abfragen") &&
      html.includes("Zuletzt geprüft"),
    "Stale warning missing",
  );
  assert(
    html.includes('class="now"'),
    "Clock marker should remain available for stored plans",
  );
});
Deno.test("an inactive source program is explicitly identified", () => {
  const html = render({ active: "own 2" });
  assert(
    html.includes("Zuletzt gemeldetes aktives Programm: own 2"),
    "Program warning missing",
  );
});
Deno.test("titles, gateway values and invalid form text cannot inject markup", () => {
  const html = render({
    title: '<img src=x onerror="bad()">',
    active: "<svg onload=bad()>",
  });
  assert(
    !html.includes("<img") && !html.includes("<svg"),
    "Unescaped source markup",
  );
  const card = monday();
  card._handleAction("period-edit", "0");
  card._pointForm.from = "<img src=x>";
  card._applyPoint();
  assert(
    !card.shadowRoot.innerHTML.includes("<img"),
    "Form input was not escaped",
  );
});
Deno.test("invalid slot counts replace the overview with an error", () => {
  const html = render({ state: "38" });
  assert(
    html.includes('role="alert"') && !html.includes('class="track"'),
    "Invalid schedule should not render",
  );
});
Deno.test("browser unload warning protects pending inputs", () => {
  const card = monday();
  let warned = false;
  const event = {
    preventDefault() {
      warned = true;
    },
    returnValue: undefined,
  };
  card._beforeUnload(event);
  assert(!warned, "Unchanged draft requested an unload warning");
  card._handleAction("period-edit", "0");
  card._pointForm.from = "06:10";
  card._beforeUnload(event);
  assert(
    warned && event.returnValue === "",
    "Pending input should trigger warning",
  );
});
Deno.test("Save stays disabled without an administrator and confirmed changes", () => {
  const card = monday();
  assert(
    /data-action="save" disabled/.test(card.shadowRoot.innerHTML),
    "Save must remain unavailable",
  );
  assert(
    card.shadowRoot.innerHTML.includes("Administratorkonto"),
    "Save status missing",
  );
});

function adminCard() {
  const card = monday();
  card._hass.user = { is_admin: true };
  const calls = [];
  card._hass.callWS = (payload) => {
    calls.push(structuredClone(payload));
    return Promise.resolve({ state: "idle", busy: false, can_restore: false });
  };
  card._statusEntity = card._entity;
  card._saveStatus = { state: "idle", busy: false, can_restore: false };
  return { card, calls };
}
Deno.test("Apply and editing send no backend commands; Save sends one full final draft", async () => {
  const { card, calls } = adminCard();
  applyRange(card, "period-edit", "0", "06:10", "09:10");
  applyRange(card, "period-edit", "0", "06:20", "09:20");
  assert(calls.length === 0, "Apply must stay local");
  assert(card._canSave(), "Applied draft should be saveable");
  card._handleAction("save");
  assert(
    calls.length === 0 && card._confirmSave,
    "Review must precede writing",
  );
  card._hass.callWS = (payload) => {
    calls.push(payload);
    return Promise.resolve({
      state: "succeeded",
      request_id: payload.request_id,
      busy: false,
    });
  };
  await card._sendSave();
  assert(
    calls.length === 1 && calls[0].type === "buderus_rc30/save",
    "Expected one Save",
  );
  assert(
    /^[0-9a-f]{32}$/.test(calls[0].request_id),
    "Request IDs must work on local HTTP without randomUUID",
  );
  assert(
    calls[0].confirmed && calls[0].slots.length === 42 &&
      calls[0].expected_slots.length === 42,
    "Full slot sets required",
  );
  assert(calls[0].slots[0].time === "06:20", "Only final edit should be sent");
  assert(calls[0].expected_slots[0].time === "06:00", "Original baseline lost");
  assert(
    card._draft === null && !card._operationLocked(),
    "Verified success must clear draft",
  );
});
Deno.test("Save refuses pending input and Cancel in save confirmation keeps draft", () => {
  const { card, calls } = adminCard();
  applyRange(card, "period-edit", "0", "06:10", "09:00");
  card._handleAction("period-edit", "0");
  card._pointForm.from = "06:20";
  card._handleAction("save");
  assert(
    !card._confirmSave && !card._canSave(),
    "Unapplied input cannot be saved",
  );
  card._applyPoint();
  card._handleAction("save");
  card._handleAction("cancel-save");
  assert(
    card._draft && !card._confirmSave && calls.length === 0,
    "Cancel must retain local changes",
  );
});
Deno.test("busy saves lock Apply, discard and duplicate Save", async () => {
  const { card, calls } = adminCard();
  applyRange(card, "period-edit", "0", "06:10", "09:00");
  card._handleAction("save");
  let finish;
  card._hass.callWS = (payload) => {
    calls.push(payload);
    return new Promise((resolve) => finish = resolve);
  };
  const saving = card._sendSave();
  const draft = JSON.stringify(card._draft);
  card._handleAction("confirm-discard");
  card._handleAction("undo");
  card._handleAction("save");
  card._applyPoint();
  await card._sendSave();
  assert(
    JSON.stringify(card._draft) === draft && calls.length === 1,
    "Busy edits or duplicate writes occurred",
  );
  finish({ state: "succeeded", request_id: calls[0].request_id, busy: false });
  await saving;
});
Deno.test("partial save failure offers restore but never sends it automatically", async () => {
  const { card, calls } = adminCard();
  applyRange(card, "period-edit", "0", "06:10", "09:00");
  card._handleAction("save");
  card._hass.callWS = (payload) => {
    calls.push(payload);
    return Promise.resolve({
      state: "recovery_required",
      request_id: payload.request_id,
      error: "write_failed",
      can_restore: true,
      busy: false,
    });
  };
  await card._sendSave();
  assert(
    calls.length === 1 && card._draft && !card._canSave(),
    "Failure must preserve draft and block fresh Save",
  );
  assert(
    card.shadowRoot.innerHTML.includes('class="save-dialog"') &&
      card.shadowRoot.innerHTML.includes("Die Übertragung ist fehlgeschlagen"),
    "Failure must be visible in the save dialog",
  );
  card._handleAction("close-save-result");
  assert(
    card.shadowRoot.innerHTML.includes("Vorherigen Stand wiederherstellen"),
    "Restore offer missing",
  );
  card._handleAction("restore");
  card._handleAction("cancel-restore");
  await card._sendRestore();
  assert(calls.length === 1, "Declining restore must never write");
  card._handleAction("restore");
  card._hass.callWS = (payload) => {
    calls.push(payload);
    return Promise.resolve({
      state: "rolled_back",
      request_id: payload.request_id,
      can_restore: false,
      busy: false,
    });
  };
  await card._sendRestore();
  assert(
    calls.length === 2 && calls[1].type === "buderus_rc30/restore" &&
      calls[1].confirmed,
    "Explicit restore command missing",
  );
  assert(card._draft, "Restoration must not discard draft silently");
});
Deno.test("lost save response queries status instead of repeating writes", async () => {
  const { card, calls } = adminCard();
  applyRange(card, "period-edit", "0", "06:10", "09:00");
  card._handleAction("save");
  let requestId;
  card._hass.callWS = (payload) => {
    calls.push(payload);
    if (payload.type === "buderus_rc30/save") {
      requestId = payload.request_id;
      return Promise.reject(new Error("Connection lost"));
    }
    return Promise.resolve({
      state: "succeeded",
      request_id: requestId,
      busy: false,
    });
  };
  await card._sendSave();
  assert(
    calls.map((call) => call.type).join(",") ===
      "buderus_rc30/save,buderus_rc30/save_status",
    "Uncertain Save must only query status",
  );
  assert(
    card._draft === null && !card._operationLocked(),
    "Confirmed status should resolve uncertainty",
  );
});
Deno.test("unreachable status retains uncertainty and locks editing", async () => {
  const { card } = adminCard();
  applyRange(card, "period-edit", "0", "06:10", "09:00");
  card._handleAction("save");
  card._hass.callWS = () => Promise.reject(new Error("Offline"));
  await card._sendSave();
  assert(
    card._operationLocked() && card._draft && !card._canSave(),
    "Unknown outcome must remain protected",
  );
});
Deno.test("stored recovery can be discovered without an existing browser draft", async () => {
  const { card, calls } = adminCard();
  card._clearDraft();
  card._hass.callWS = (payload) => {
    calls.push(payload);
    return Promise.resolve({
      state: "recovery_required",
      request_id: "older-request",
      error: "interrupted",
      can_restore: true,
      busy: false,
    });
  };
  await card._refreshSaveStatus();
  assert(
    !card._draft &&
      card.shadowRoot.innerHTML.includes("Vorherigen Stand wiederherstellen"),
    "Restart recovery must be visible",
  );
  assert(
    calls.length === 1 && calls[0].type === "buderus_rc30/save_status",
    "Loading recovery must not write",
  );
});
Deno.test("newer source data and non-admin users cannot save", () => {
  const { card } = adminCard();
  applyRange(card, "period-edit", "0", "06:10", "09:00");
  card._hass.user.is_admin = false;
  assert(!card._canSave(), "Non-admin Save must be blocked");
  card._hass.user.is_admin = true;
  card._currentEntity().attributes.slots[0].time = "05:00";
  assert(!card._canSave(), "Changed baseline must be blocked");
});

Deno.test("overview badge describes the view without claiming write protection", () => {
  const card = makeCard();
  assert(
    card.shadowRoot.innerHTML.includes("Wochenübersicht"),
    "Overview badge missing",
  );
  assert(
    !card.shadowRoot.innerHTML.includes("Nur Lesen"),
    "Misleading read-only badge remains",
  );
  card._handleAction("day", "0");
  assert(
    card.shadowRoot.innerHTML.includes('class="badge">Entwurf'),
    "Draft badge missing",
  );
});

Deno.test("configuration arriving after hass still loads save readiness immediately", async () => {
  const source = makeCard();
  const calls = [];
  const card = new BuderusRc30ScheduleCard();
  card.hass = {
    ...source._hass,
    user: { is_admin: true },
    callWS(payload) {
      calls.push(payload);
      return Promise.resolve({
        state: "idle",
        busy: false,
        can_restore: false,
      });
    },
  };
  assert(calls.length === 0, "No sensor selected yet");
  card.setConfig({ entity: "sensor.schedule" });
  await Promise.resolve();
  assert(
    calls.length === 1 && calls[0].type === "buderus_rc30/save_status",
    "Readiness must load without waiting for timer or browser reload",
  );
  card._handleAction("day", "0");
  applyRange(card, "period-edit", "0", "06:10", "09:00");
  assert(
    card._canSave(),
    "Confirmed draft should enable Save after initial readiness",
  );
});

Deno.test("blocked Save explains pending Apply and readiness without losing the draft", async () => {
  const { card, calls } = adminCard();
  applyRange(card, "period-edit", "0", "06:10", "09:00");
  assert(card._canSave(), "Expected ready draft");
  card._handleAction("period-edit", "0");
  card._pointForm.from = "06:20";
  card._render();
  assert(
    card._saveBlockReason().includes("Apply"),
    "Unapplied input must explain the lock",
  );
  card._applyPoint();
  const draft = JSON.stringify(card._draft);
  card._hass.callWS = () => Promise.reject({ code: "unknown_command" });
  await card._refreshSaveStatus();
  assert(
    !card._canSave() && card._saveBlockReason().includes("neu starten"),
    "Missing backend should explain restart requirement",
  );
  assert(
    card.shadowRoot.innerHTML.includes("Speicherstatus erneut laden"),
    "Retry action missing",
  );
  card._hass.callWS = (payload) => {
    calls.push(payload);
    return Promise.resolve({ state: "idle", busy: false, can_restore: false });
  };
  await card._refreshSaveStatus();
  assert(
    card._canSave() && JSON.stringify(card._draft) === draft,
    "Readiness retry should enable Save without losing changes",
  );
  assert(
    calls.length === 1 && calls[0].type === "buderus_rc30/save_status",
    "Retry must not write or poll the gateway",
  );
});

Deno.test("old stored plans remain editable and saveable without automatic refresh", () => {
  const { card, calls } = adminCard();
  card._currentEntity().attributes.verified_at = new Date(
    Date.now() - 7 * 24 * 60 * 60_000,
  ).toISOString();
  applyRange(card, "period-edit", "0", "06:10", "09:00");
  assert(card._canSave(), "Age alone must not force another background scan");
  assert(calls.length === 0, "Opening and editing an old plan must not poll");
  assert(
    card.shadowRoot.innerHTML.includes("Keine automatischen Abfragen"),
    "Stored-plan explanation missing",
  );
});

Deno.test("explicit refresh sends one read command and preserves applied and pending edits", async () => {
  const { card, calls } = adminCard();
  applyRange(card, "period-edit", "0", "06:10", "09:00");
  card._handleAction("period-edit", "0");
  card._pointForm.to = "09:10";
  const draft = JSON.stringify(card._draft);
  const form = JSON.stringify(card._pointForm);
  card._hass.callWS = (payload) => {
    calls.push(payload);
    return Promise.resolve({ refreshed: true });
  };
  await card._refreshSchedule();
  assert(
    calls.length === 1 && calls[0].type === "buderus_rc30/refresh",
    "Refresh must issue exactly one read command",
  );
  assert(
    JSON.stringify(card._draft) === draft &&
      JSON.stringify(card._pointForm) === form,
    "Refresh lost local edits",
  );
  assert(!card._refreshing, "Refresh lock remained active");
});

Deno.test("refresh failures retain the plan and never retry automatically", async () => {
  const { card, calls } = adminCard();
  const draft = JSON.stringify(card._draft);
  card._hass.callWS = (payload) => {
    calls.push(payload);
    return Promise.reject(new Error("Offline"));
  };
  await card._refreshSchedule();
  assert(
    calls.length === 1 && calls[0].type === "buderus_rc30/refresh",
    "Failure must not repeat full scans",
  );
  assert(
    JSON.stringify(card._draft) === draft && !card._refreshing,
    "Failure must retain local plan",
  );
  assert(
    card._refreshNotice.includes("gespeicherte Plan"),
    "Failure explanation missing",
  );
});

Deno.test("duplicate refresh clicks and refresh during Save do not send extra scans", async () => {
  const { card, calls } = adminCard();
  let finish;
  card._hass.callWS = (payload) => {
    calls.push(payload);
    return new Promise((resolve) => finish = resolve);
  };
  const refresh = card._refreshSchedule();
  await card._refreshSchedule();
  assert(
    calls.length === 1 && !card._canSave(),
    "Duplicate refresh must be blocked",
  );
  finish({ refreshed: true });
  await refresh;
  card._saving = true;
  await card._refreshSchedule();
  assert(
    calls.length === 1,
    "Active Save must prevent manual scan interleaving",
  );
});

Deno.test("a new card cannot claim polling is off while the old backend is still running", () => {
  const { card } = adminCard();
  delete card._currentEntity().attributes.automatic_polling;
  card._render();
  assert(
    card.shadowRoot.innerHTML.includes("noch nicht bestätigt"),
    "Restart requirement must be explicit",
  );
  assert(
    !card.shadowRoot.innerHTML.includes("Keine automatischen Abfragen"),
    "Old backend must not be presented as manual-only",
  );
  assert(
    !card._canSave() && card._saveBlockReason().includes("neu starten"),
    "Mixed versions need an explicit restart explanation",
  );
});

Deno.test("each heating period has visible sibling Edit and Delete buttons", () => {
  const card = monday();
  let html = card.shadowRoot.innerHTML;
  assert(
    (html.match(/class="action period-delete"/g) ?? []).length === 1,
    "Expected one delete button beside the initial heating period",
  );
  assert(
    html.includes(
      'aria-label="Heizzeit 06:00 bis 09:00 löschen">Löschen</button>',
    ),
    "Delete needs visible text and an accessible period label",
  );
  assert(
    html.includes(
      'aria-label="Heizzeit 06:00 bis 09:00 bearbeiten">Bearbeiten</button>',
    ),
    "Edit needs visible text and an accessible period label",
  );
  assert(
    html.includes('</button><button class="action period-delete"'),
    "Delete must be a sibling of the edit button, never nested inside it",
  );
  applyRange(card, "period-add", undefined, "10:00", "11:00");
  html = card.shadowRoot.innerHTML;
  assert(
    (html.match(/class="action period-delete"/g) ?? []).length === 2,
    "Every heating period needs its own delete button",
  );
  assert(
    html.includes(
      'class="action period-edit" type="button" data-action="period-edit" data-index="1"',
    ),
    "New period edit button must target its own index",
  );
  assert(
    html.includes('data-action="period-remove" data-index="1"'),
    "New period delete must target its own index",
  );
});

Deno.test("row delete click waits for Apply, allows Cancel and stays local with Undo", () => {
  const card = monday();
  const live = JSON.stringify(card._hass.states);
  const clickDelete = () =>
    card.shadowRoot.listeners.get("click")({
      target: {
        closest: (selector) =>
          selector === "button[data-action]"
            ? {
              dataset: { action: "period-remove", index: "0" },
              disabled: false,
            }
            : null,
      },
    });
  clickDelete();
  assert(
    card._pointForm?.kind === "delete-period",
    "Row delete must open the removal confirmation",
  );
  assert(
    dayHeatingPeriods(card._draft, 0).length === 1,
    "Click must not delete before Apply",
  );
  card._handleAction("cancel-point");
  assert(
    card._confirmPointCancel && dayHeatingPeriods(card._draft, 0).length === 1,
    "Cancel must preserve the heating period",
  );
  card._handleAction("discard-point");
  clickDelete();
  card._applyPoint();
  assert(
    dayHeatingPeriods(card._draft, 0).length === 0 && card._dialogDay === 0,
    "Apply must remove only the local period and retain day context",
  );
  assert(
    JSON.stringify(card._hass.states) === live,
    "Deletion must not mutate live data or write before Save",
  );
  card._handleAction("undo");
  assert(
    dayHeatingPeriods(card._draft, 0).length === 1,
    "Undo must restore the deleted period",
  );
});

Deno.test("new interval type can select setback and only Apply changes the local schedule", () => {
  const { card, calls } = adminCard();
  const original = JSON.stringify(card._draft);
  card._handleAction("period-add");
  assert(
    card.shadowRoot.innerHTML.includes('data-point-field="mode"') &&
      card.shadowRoot.innerHTML.includes('value="off"'),
    "New interval must offer both types",
  );
  card.shadowRoot.listeners.get("input")({
    target: { dataset: { pointField: "mode" }, value: "off" },
  });
  assert(
    card._pointForm.from === "06:00" && card._pointForm.to === "09:00",
    "Untouched setback suggestions should use heating times",
  );
  card._pointForm.from = "07:00";
  card._pointForm.to = "08:00";
  assert(
    JSON.stringify(card._draft) === original,
    "Changing type/input must not apply prematurely",
  );
  card._applyPoint();
  assert(
    JSON.stringify(dayHeatingPeriods(card._draft, 0)) ===
      '[{"start":360,"end":420},{"start":480,"end":540}]',
    "Setback must split the heating range",
  );
  assert(
    calls.length === 0 && card._dialogDay === 0,
    "Apply must stay local in the selected day",
  );
});
Deno.test("switching interval type preserves manually entered times", () => {
  const card = monday();
  card._handleAction("period-add");
  const input = (field, value) =>
    card.shadowRoot.listeners.get("input")({
      target: { dataset: { pointField: field }, value },
    });
  input("from", "07:00");
  input("to", "08:00");
  input("mode", "off");
  assert(
    card._pointForm.from === "07:00" && card._pointForm.to === "08:00",
    "Type selection lost entered times",
  );
  card._handleAction("cancel-point");
  assert(
    card._confirmPointCancel && dayHeatingPeriods(card._draft, 0).length === 1,
    "Cancel must protect the pending typed interval",
  );
});
Deno.test("a fully heated day can still add a setback interval", () => {
  const card = monday();
  applyRange(card, "period-edit", "0", "00:00", "24:00");
  card._handleAction("period-add");
  assert(
    card._pointForm?.mode === "off" &&
      card.shadowRoot.innerHTML.includes('data-point-field="mode"'),
    "A full heating day must offer setback creation",
  );
  card._pointForm.from = "12:00";
  card._pointForm.to = "13:00";
  card._applyPoint();
  assert(
    JSON.stringify(dayHeatingPeriods(card._draft, 0)) ===
      '[{"start":0,"end":720},{"start":780,"end":1440}]',
    "Full-day heating was not split correctly",
  );
});

Deno.test("discard confirmation opens a separate modal above the editor and preserves scroll", () => {
  const card = monday();
  const body = { scrollTop: 780 };
  const shown = [];
  card.isConnected = true;
  card.shadowRoot.querySelector = (selector) => {
    if (selector === ".dialog-body") return body;
    if (
      ["dialog.day-dialog", "dialog.confirmation-dialog"].includes(selector)
    ) {
      if (
        selector.includes("confirmation") && !card._confirmDiscard &&
        !card._confirmPointCancel
      ) return null;
      return {
        open: false,
        showModal() {
          shown.push(selector);
        },
      };
    }
    return null;
  };
  card._handleAction("period-edit", "0");
  card._pointForm.from = "06:10";
  card._handleAction("period-add", "0");
  assert(
    card._confirmPointCancel,
    "Pending input did not trigger a confirmation",
  );
  assert(
    shown.at(-1) === "dialog.confirmation-dialog",
    "Confirmation is not on top",
  );
  assert(
    body.scrollTop === 780,
    "Confirmation moved the editor scroll position",
  );
  let html = card.shadowRoot.innerHTML;
  assert(
    html.indexOf('class="confirmation-dialog"') > html.indexOf("</dialog>"),
    "Confirmation must be outside the day dialog",
  );
  card._handleAction("discard");
  assert(card._confirmDiscard, "Footer Cancel did not request discard");
  card.shadowRoot.listeners.get("cancel")({
    target: {
      matches(selector) {
        return selector === "dialog.confirmation-dialog";
      },
    },
    preventDefault() {},
  });
  assert(
    !card._confirmDiscard && card._draft && card._pointForm.from === "06:10",
    "Escape discarded input instead of dismissing the confirmation",
  );
  html = card.shadowRoot.innerHTML;
  assert(
    body.scrollTop === 780 && !html.includes('class="confirmation-dialog"'),
    "Confirmation did not close cleanly",
  );
});

Deno.test("copying several days uses one local Apply and one Undo", () => {
  const card = monday();
  const original = JSON.stringify(card._draft.slots);
  card._handleAction("copy-day");
  card._copyForm.targets = [1, 2, 3, 4];
  card._handleAction("apply-copy");
  for (const day of [1, 2, 3, 4]) {
    assert(
      JSON.stringify(dayHeatingPeriods(card._draft, day)) ===
        JSON.stringify(dayHeatingPeriods(card._draft, 0)),
      "Target does not match source",
    );
  }
  assert(
    card._history.length === 1 && card._copyForm === null,
    "Copy was not one atomic edit",
  );
  card._handleAction("undo");
  assert(
    JSON.stringify(card._draft.slots) === original,
    "Undo did not restore all target days",
  );
});

Deno.test("own2 remains editable while own1 is active and bank changes protect drafts", () => {
  const card = makeCard();
  card._hass.states["sensor.schedule"].attributes.schedule_program = "own 2";
  card._hass.states["sensor.schedule"].attributes.supports_own2 = true;
  card._hass.user = { is_admin: true };
  const calls = [];
  card._hass.callWS = (payload) => {
    calls.push(payload);
    return Promise.resolve({});
  };
  card._render();
  card._handleAction("day", "0");
  assert(
    card._draft?.base.schedule_program === "own 2",
    "Inactive own2 cannot be edited",
  );
  applyRange(card, "period-edit", "0", "07:00", "10:00");
  card._requestProgram("own 1");
  assert(
    card._confirmDiscard && calls.length === 0,
    "Bank changed before discarding the draft",
  );
  card._handleAction("keep");
  assert(
    card._draft && !card._pendingProgram && calls.length === 0,
    "Keep changed the program",
  );
});

Deno.test("English and explicit German localization leave user titles untouched", () => {
  const card = makeCard({ title: "Heizzeit" });
  card.hass = { ...card._hass, language: "en-GB" };
  let html = card.shadowRoot.innerHTML;
  assert(
    html.includes("Heating period") && html.includes("Edit schedule"),
    "English UI was not selected",
  );
  assert(html.includes("<h2>Heizzeit</h2>"), "User title was translated");
  card._handleAction("day", "0");
  html = card.shadowRoot.innerHTML;
  assert(
    html.includes("Monday") && html.includes("Delete") &&
      html.includes("Copy day"),
    "Editor is not localized",
  );
  card.setConfig({ ...card._config, language: "de" });
  assert(
    card.shadowRoot.innerHTML.includes("Montag"),
    "Explicit language did not override Home Assistant",
  );
});

Deno.test("notices and removal confirmation automatically encode untrusted values", () => {
  const card = monday();
  card._programNotice = "<img src=x onerror=alert(1)>";
  card._pointForm = {
    kind: "delete-period",
    periodIndex: 0,
    dayIndex: 0,
    from: "<svg onload=alert(1)>",
    to: '"><img src=x>',
  };
  card._render();
  const html = card.shadowRoot.innerHTML;
  assert(
    !html.includes("<svg") && !html.includes("<img"),
    "Markup was injected through a notice or confirmation",
  );
  assert(
    html.includes("&lt;svg") && html.includes("&lt;img"),
    "Hostile values were not preserved as text",
  );
});

Deno.test("program check and refresh share one toolbar in the day footer", () => {
  const { card } = adminCard();
  card._render();
  const footer =
    card.shadowRoot.innerHTML.split('<footer class="dialog-footer">')[1];
  const toolbar =
    footer.split('<div class="toolbar schedule-tools">')[1].split("</div>")[0];
  assert(
    toolbar.includes('data-action="detect-programs"') &&
      toolbar.includes('data-action="refresh-schedule"'),
    "Program check and refresh must be siblings in the same toolbar",
  );
});

Deno.test("footer Save opens confirmation over the editor and shows verification in the same modal", async () => {
  const { card, calls } = adminCard();
  applyRange(card, "period-edit", "0", "06:10", "09:00");
  const shown = [];
  card.isConnected = true;
  card._scheduleStatusCheck = () => {};
  card.shadowRoot.querySelector = (selector) => {
    if (!["dialog.day-dialog", "dialog.save-dialog"].includes(selector)) {
      return null;
    }
    return {
      open: false,
      showModal() {
        shown.push(selector);
      },
    };
  };
  card._handleAction("save");
  assert(
    shown.at(-1) === "dialog.save-dialog",
    "Confirmation must open above the editor",
  );
  let markup = card.shadowRoot.innerHTML;
  assert(
    markup.indexOf('class="save-dialog"') > markup.indexOf("</dialog>"),
    "Save confirmation must be outside the day editor",
  );
  assert(
    markup.includes('data-action="confirm-save"') && calls.length === 0,
    "Footer Save must request confirmation first",
  );

  let finish;
  card._hass.callWS = (payload) => {
    calls.push(payload);
    return new Promise((resolve) => finish = resolve);
  };
  const saving = card._sendSave();
  assert(
    card.shadowRoot.innerHTML.includes("Speicherung läuft. Bitte warten."),
    "Initial progress is missing",
  );
  card._acceptSaveStatus({
    state: "verifying",
    busy: true,
    request_id: calls[0].request_id,
    completed: 1,
    total: 1,
  });
  markup = card.shadowRoot.innerHTML.split('<dialog class="save-dialog"')[1];
  assert(
    markup.includes("Wochenplan wird überprüft") &&
      markup.includes("1/1 Slots übertragen"),
    "Verification must be visible in the modal",
  );
  let prevented = false;
  card.shadowRoot.listeners.get("cancel")({
    target: { matches: (selector) => selector === "dialog.save-dialog" },
    preventDefault() {
      prevented = true;
    },
  });
  assert(
    prevented && card._saveInProgress(),
    "Escape must not dismiss active progress",
  );
  finish({ state: "succeeded", busy: false, request_id: calls[0].request_id });
  await saving;
  assert(
    card.shadowRoot.innerHTML.includes("Gespeichert und vollständig geprüft."),
    "Success must remain visible for acknowledgement",
  );
  card._handleAction("close-save-result");
  assert(
    !card.shadowRoot.innerHTML.includes('<dialog class="save-dialog"'),
    "Close must dismiss the result",
  );
  assert(calls.length === 1, "The modal must never repeat the write");
});
