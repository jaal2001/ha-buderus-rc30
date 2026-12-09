import "./buderus-rc30-preset-card.js?v=0.9.0";
import { BuderusRc30ScheduleEditor } from "./editor.js?v=0.9.0";
import { translations } from "./localization.js?v=0.9.0";
import {
  addDraftPeriod,
  buildWeek,
  changeDraftPeriod,
  copyDraftDay,
  createDraft,
  DAY_MINUTES,
  dayHeatingPeriods,
  DAYS,
  draftAttributes,
  draftBlockReason,
  draftChanges,
  formatMinute,
  LABELS,
  localClock,
  resolveEntity,
} from "./schedule.js?v=0.9.0";
export {
  addDraftPeriod,
  buildWeek,
  changeDraft,
  changeDraftPeriod,
  copyDraftDay,
  createDraft,
  dayHeatingPeriods,
  draftAttributes,
  draftBlockReason,
  draftChanges,
  formatMinute,
  localClock,
  resolveEntity,
  scheduleFingerprint,
} from "./schedule.js?v=0.9.0";
import {
  joinHtml,
  LocalizedElement,
  raw,
  setHtml,
} from "./rendering.js?v=0.9.0";

/** Bundled RC30 week view, local drafts and explicitly confirmed backend commands. */

const CSS = `
  :host { display:block; min-width:0; max-width:600px; margin-inline:auto;
    --rc30-on:#d97629; --rc30-track:var(--secondary-background-color,#edf0f2); }
  * { box-sizing:border-box; }
  ha-card { display:block; overflow:hidden; color:var(--primary-text-color,#20262b);
    background:var(--ha-card-background,var(--card-background-color,#fff));
    border:1px solid var(--ha-card-border-color,var(--divider-color,#e1e5e8));
    border-radius:var(--ha-card-border-radius,18px); }
  .body { padding:24px; }
  .eyebrow { font-size:10px; font-weight:700; letter-spacing:.13em;
    color:var(--secondary-text-color,#64717a); margin:0 0 9px; }
  .heading { display:flex; align-items:center; justify-content:space-between; gap:10px; }
  h2 { margin:0; font-size:23px; font-weight:600; letter-spacing:-.025em; }
  .badge { font-size:11px; padding:6px 9px; border-radius:20px; white-space:nowrap;
    background:var(--rc30-track); color:var(--secondary-text-color,#64717a); }
  .meta { display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap;
    margin:12px 0 24px; font-size:12px; color:var(--secondary-text-color,#64717a); }
  .legend { display:flex; gap:17px; font-size:11px; margin-bottom:18px;
    color:var(--secondary-text-color,#64717a); }
  .legend span { display:flex; align-items:center; gap:6px; }
  .swatch { width:9px; height:9px; border-radius:3px; background:var(--rc30-track);
    border:1px solid var(--divider-color,#dfe5e9); }
  .swatch.on { background:var(--rc30-on); border-color:var(--rc30-on); }
  .scale { margin-left:45px; position:relative; height:21px; font-size:10px;
    color:var(--secondary-text-color,#64717a); }
  .tick { position:absolute; transform:translateX(-50%); }
  .tick:first-child { transform:none; } .tick:last-child { transform:translateX(-100%); }
  .week-days { position:relative; isolation:isolate; }
  .week-clock { position:absolute; inset:9px 0 9px 45px; z-index:1; pointer-events:none; }
  .day { margin:0; }
  .day-button { display:flex; align-items:center; width:100%; gap:12px; padding:9px 0;
    background:none; border:0; color:inherit; font:inherit; text-align:left; cursor:pointer; }
  .day-button:focus-visible { outline:2px solid var(--primary-color,#1673ad); outline-offset:3px;
    border-radius:5px; }
  .label { flex:0 0 33px; font-size:12px; font-weight:500; }
  .today .label { color:var(--primary-color,#1673ad); font-weight:750; }
  .track { position:relative; height:25px; flex:1; min-width:0; border-radius:6px;
    background:var(--rc30-track); overflow:hidden; }
  .segment { position:absolute; top:0; bottom:0; background:var(--rc30-on); }
  .gridline { position:absolute; top:0; bottom:0; width:1px;
    background:var(--ha-card-background,var(--card-background-color,#fff)); opacity:.32; }
  .now { position:absolute; top:0; bottom:0; width:2px; background:var(--primary-color,#1673ad);
    box-shadow:0 0 0 1px var(--ha-card-background,var(--card-background-color,#fff)); }
  .details { margin:0 0 6px 45px; font-size:12px; line-height:1.8;
    color:var(--secondary-text-color,#64717a); }
  .details[hidden] { display:none; }
  .detail-name { display:block; font-weight:600; color:var(--primary-text-color,#20262b); }
  .footer { display:flex; justify-content:space-between; gap:12px; margin-top:19px;
    padding-top:16px; border-top:1px solid var(--divider-color,#e1e5e8);
    font-size:11px; color:var(--secondary-text-color,#64717a); }
  .notice { margin:0 0 16px; border-left:3px solid #cf8d23; padding:9px 12px;
    background:var(--rc30-track); font-size:12px; line-height:1.6; }
  .error { margin-top:18px; font-size:13px; line-height:1.6; }
  .hint { margin:0; color:var(--secondary-text-color,#64717a); font-size:12px; }
  .toolbar { display:flex; gap:8px; flex-wrap:wrap; margin-top:18px; }
  .action { font:inherit; font-size:12px; color:var(--primary-text-color,#20262b);
    background:var(--rc30-track); border:1px solid var(--divider-color,#dfe5e9);
    border-radius:8px; padding:9px 12px; cursor:pointer; }
  .action.primary { background:var(--primary-color,#1673ad); color:var(--text-primary-color,#fff); border-color:transparent; }
  .action:disabled { opacity:.45; cursor:not-allowed; }
  .action:focus-visible { outline:2px solid var(--primary-color,#1673ad); outline-offset:3px; }
  .draft-area { border-top:1px solid var(--divider-color,#dfe5e9); margin-top:20px; padding-top:18px; }
  h3 { font-size:16px; margin:0 0 10px; }
  .point-form { padding:14px; margin:14px 0; background:var(--rc30-track); border-radius:10px; }
  .fields { display:grid; grid-template-columns:1fr 1fr 1fr; gap:8px; }
  .fields label { font-size:11px; }
  .fields input,.fields select { width:100%; min-width:0; margin:6px 0; padding:9px 5px;
    border:1px solid var(--divider-color,#aaa); border-radius:5px; font:inherit;
    background:var(--card-background-color,#fff); color:var(--primary-text-color,#20262b); }
  .changes { margin:14px 0; padding-left:20px; font-size:12px; line-height:1.8; }
  .draft-error { color:var(--error-color,#b33b35); font-size:12px; line-height:1.6; }
  .day-dialog { width:min(740px,calc(100vw - 32px)); max-height:calc(100dvh - 32px);
    padding:0; border:1px solid var(--divider-color,#dfe5e9); border-radius:22px;
    background:var(--ha-card-background,var(--card-background-color,#fff)); color:var(--primary-text-color,#20262b); }
  .confirmation-dialog, .save-dialog { width:min(440px,calc(100vw - 32px)); padding:22px; border:1px solid var(--divider-color,#dfe5e9); border-radius:18px; background:var(--card-background-color,#fff); color:var(--primary-text-color,#20262b); }
  .confirmation-dialog::backdrop, .save-dialog::backdrop { background:rgba(0,0,0,.5); }
  .day-dialog::backdrop { background:rgba(0,0,0,.4); }
  .dialog-shell { display:flex; flex-direction:column; max-height:calc(100dvh - 36px); }
  .dialog-header { padding:20px 24px 12px; display:flex; justify-content:space-between; align-items:center; gap:12px; }
  .dialog-header h2 { font-size:21px; }
  .dialog-body { overflow-y:auto; padding:8px 24px 22px; min-height:0; }
  .day-tabs { display:flex; gap:5px; flex-wrap:wrap; margin:12px 0 22px; }
  .day-tab { flex:1; min-width:42px; padding:10px 5px; }
  .day-tab[aria-pressed="true"] { background:var(--primary-color,#1673ad); color:var(--text-primary-color,#fff); }
  .dialog-track { position:relative; height:32px; border-radius:7px; background:var(--rc30-track); overflow:hidden; margin:10px 0 20px; }
  .dialog-track .segment { border:0; cursor:pointer; padding:0; }
  .now { pointer-events:none; }
  .week-clock .now { width:3px; }
  .period-row { display:flex; align-items:center; justify-content:space-between; gap:12px;
    width:100%; padding:15px 12px; border:0; border-bottom:1px solid var(--divider-color,#dfe5e9);
    background:transparent; color:inherit; font:inherit; font-size:14px; cursor:pointer; text-align:left; }
  .heating-row { display:flex; align-items:center; justify-content:space-between;
    flex-wrap:wrap; gap:8px; padding:7px 4px 7px 12px;
    border-bottom:1px solid var(--divider-color,#dfe5e9); }
  .period-details { display:flex; flex:1; align-items:center; justify-content:space-between;
    flex-wrap:wrap; gap:4px 12px; font-size:14px; padding-right:8px; }
  .period-details .phase { font-size:12px; color:var(--rc30-on); }
  .period-actions { display:flex; gap:8px; margin-inline-start:auto; }
  .period-delete { color:var(--error-color,#b33b35); }
  .period-row:hover { background:var(--rc30-track); }
  .period-row .phase { font-size:12px; color:var(--secondary-text-color,#64717a); }
  .period-form .fields { grid-template-columns:1fr 1fr; }
  .period-type { grid-column:1 / -1; }
  .dialog-footer { padding:14px 24px 18px; border-top:1px solid var(--divider-color,#dfe5e9); background:inherit; }
  .dialog-footer .toolbar { margin-top:0; justify-content:flex-end; }
  .dialog-footer .schedule-tools ~ .toolbar { margin-top:8px; }
  .schedule-tools { align-items:center; }
  .dialog-status { margin:10px 0; font-size:12px; color:var(--secondary-text-color,#64717a); }
  .day-dialog .point-form { margin:0; border-radius:8px; }
  @media (max-width:480px) {
    .weekday-tabs { display:grid; grid-template-columns:repeat(7,minmax(0,1fr)); }
    .day-tab { min-width:0; }
    .dialog-header,.dialog-body,.dialog-footer { padding-inline:16px; }
    .period-form .fields input { font-size:16px; }
  }
  @media (max-width:380px) { .body { padding:18px 14px; } h2 { font-size:21px; }
    .meta { font-size:11px; } .footer { flex-direction:column; gap:5px; } }
`;

const TAG = "buderus-rc30-schedule-card";
const CARD_VERSION = "0.9.0";

export class BuderusRc30ScheduleCard extends LocalizedElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._draft = null;
    this._saveStatus = null;
    this._saving = false;
    this._dialogDay = null;
    this._history = [];
    this._beforeUnload = (event) => {
      if (!this._hasUnsavedChanges() && !this._operationLocked()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    this.shadowRoot.addEventListener("click", (event) => {
      const action = event.target.closest?.("button[data-action]");
      if (action && !action.disabled) {
        this._handleAction(action.dataset.action, action.dataset.index);
        return;
      }
      const button = event.target.closest?.("button[data-day]");
      if (!button) return;
      const day = Number(button.dataset.day);
      this._handleAction("day", String(day));
    });
    this.shadowRoot.addEventListener("input", (event) => {
      if (
        event.target.dataset.copyDay !== undefined && this._copyForm &&
        !this._operationLocked()
      ) {
        const day = Number(event.target.dataset.copyDay);
        this._copyForm.targets = event.target.checked
          ? [...new Set([...this._copyForm.targets, day])]
          : this._copyForm.targets.filter((target) => target !== day);
        this._render();
        return;
      }
      if (event.target.dataset.scheduleProgram !== undefined) {
        this._requestProgram(event.target.value);
        return;
      }
      const field = event.target.dataset.pointField;
      if (field && this._pointForm && !this._operationLocked()) {
        this._pointForm[field] = event.target.value;
        this._confirmSave = false;
        if (["from", "to"].includes(field)) this._pointForm.rangeTouched = true;
        if (field === "mode" && this._pointForm.periodIndex === null) {
          if (!this._pointForm.rangeTouched) {
            const attrs = draftAttributes(this._draft);
            const intervals = buildWeek(attrs, String(42 - attrs.free_slots))
              .days[this._dialogDay]?.intervals ?? [];
            const suggested = intervals.find((interval) =>
              interval.mode !== this._pointForm.mode
            );
            if (suggested) {
              this._pointForm.from = formatMinute(suggested.start);
              this._pointForm.to = formatMinute(suggested.end);
            }
          }
          this._render();
          return;
        }
        const reason = this._saveBlockReason();
        for (
          const button of this.shadowRoot.querySelectorAll?.(
            'button[data-action="save"]',
          ) ?? []
        ) {
          button.disabled = Boolean(reason);
          button.title = reason ??
            this._t("Alle bestätigten Änderungen an die Heizung übertragen");
        }
        for (
          const hint
            of this.shadowRoot.querySelectorAll?.("[data-save-hint]") ?? []
        ) {
          hint.textContent = this._text`${
            reason
              ? this._text`Save gesperrt: ${reason}`
              : this._t("Bereit zum Speichern.")
          } · Karte ${CARD_VERSION}`;
        }
      }
    });
    this.shadowRoot.addEventListener("submit", (event) => {
      event.preventDefault();
      this._applyPoint();
    });
    this.shadowRoot.addEventListener("cancel", (event) => {
      if (event.target.matches?.("dialog.save-dialog")) {
        event.preventDefault();
        if (!this._saveInProgress()) {
          this._handleAction(
            this._showSaveResult ? "close-save-result" : "cancel-save",
          );
        }
        return;
      }
      if (event.target.matches?.("dialog.confirmation-dialog")) {
        event.preventDefault();
        this._handleAction(this._confirmDiscard ? "keep" : "keep-point");
        return;
      }
      if (!event.target.matches?.("dialog.day-dialog")) return;
      event.preventDefault();
      this._handleAction("discard");
    }, true);
    this.shadowRoot.addEventListener("toggle", (event) => {
      if (event.target.matches?.("details[data-changes]")) {
        this._changesOpen = event.target.open;
      }
    }, true);
  }

  setConfig(config) {
    if (
      (this._draft || this._operationLocked()) &&
      config.entity !== this._config?.entity
    ) {
      throw new Error(
        this._t(
          "Bitte den Entwurf verwerfen, bevor der Sensor gewechselt wird.",
        ),
      );
    }
    if (
      config.entity !== undefined &&
      (typeof config.entity !== "string" ||
        !config.entity.startsWith("sensor."))
    ) {
      throw new Error(this._t("Bitte einen RC30-Programmsensor auswählen."));
    }
    if (config.title !== undefined && typeof config.title !== "string") {
      throw new Error(this._t("Der Titel muss Text sein."));
    }
    if (
      config.language !== undefined &&
      config.language !== "auto" &&
      !Object.hasOwn(translations, config.language)
    ) {
      throw new Error("Unsupported card language");
    }
    this._config = { ...config };
    this._render();
    if (this._statusEntity !== this._entity) void this._refreshSaveStatus();
  }

  set hass(hass) {
    const previous = this._hass;
    this._hass = hass;
    // Avoid rebuilding on unrelated entity updates; clock updates have their own timer.
    if (
      this._entity &&
      previous?.states[this._entity] === hass.states[this._entity] &&
      previous?.config?.time_zone === hass.config?.time_zone &&
      previous?.user === hass.user && previous?.language === hass.language
    ) return;
    this._render();
    if (this._statusEntity !== this._entity) void this._refreshSaveStatus();
  }

  connectedCallback() {
    globalThis.addEventListener("beforeunload", this._beforeUnload);
    this._timer = setInterval(() => {
      this._render();
      void this._refreshSaveStatus();
    }, 60_000);
    this._render();
    void this._refreshSaveStatus();
  }

  disconnectedCallback() {
    clearInterval(this._timer);
    clearTimeout(this._saveTimer);
    globalThis.removeEventListener("beforeunload", this._beforeUnload);
  }

  getCardSize() {
    return 12 + (this._draft ? 4 : 0);
  }
  getGridOptions() {
    return { columns: 12, rows: "auto", min_columns: 6 };
  }
  static getConfigElement() {
    return document.createElement(`${TAG}-editor`);
  }
  static getStubConfig(hass) {
    try {
      return { entity: resolveEntity(hass.states) };
    } catch {
      return {};
    }
  }

  _render() {
    if (!this._config || !this._hass) return;
    let content;
    let dialogBlocked = null;
    try {
      const resolved = resolveEntity(this._hass.states, this._config.entity);
      if (this._entity !== resolved) {
        this._saveStatus = null;
        this._statusEntity = null;
        this._confirmRestore = false;
      }
      this._entity = resolved;
      const entity = this._hass.states[this._entity];
      if (!entity) {
        throw new Error(
          this._t("Der ausgewählte Sensor wurde nicht gefunden."),
        );
      }
      if (["unavailable", "unknown"].includes(entity.state)) {
        throw new Error(
          this._t(
            "Programmdaten sind derzeit nicht verfügbar. Bitte die Integration prüfen.",
          ),
        );
      }
      const liveWeek = buildWeek(entity.attributes, entity.state);
      const blocked = this._draft && this._draftEntity !== this._entity
        ? this._t(
          "Der Programmsensor hat gewechselt. Bitte den Entwurf verwerfen.",
        )
        : draftBlockReason(entity, this._draft);
      dialogBlocked = this._operationLocked()
        ? this._t("Speicherung läuft. Bitte warten.")
        : blocked;
      const preview = this._draft ? draftAttributes(this._draft) : null;
      const week = preview
        ? buildWeek(preview, String(42 - preview.free_slots))
        : liveWeek;
      const verified = new Date(entity.attributes.verified_at);
      if (!Number.isFinite(verified.getTime())) {
        throw new Error(this._t("Der Zeitstempel des Abrufs fehlt."));
      }
      const zone = this._hass.config?.time_zone ?? "Europe/Berlin";
      const clock = localClock(new Date(), zone);
      const stamp = new Intl.DateTimeFormat(this._language(), {
        timeZone: zone,
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }).format(verified);
      const active = entity.attributes.active_program;
      const program = entity.attributes.schedule_program;
      const warnings = [];
      if (this._draft && !this._operationLocked()) {
        warnings.push(
          this._t(
            "Entwurfsvorschau – Änderungen sind nur in dieser Karte vorgemerkt. Das Heizungsprogramm bleibt unverändert.",
          ),
        );
        if (blocked) warnings.push(this._t(blocked));
      }
      if (active !== program) {
        warnings.push(
          this
            ._text`Angezeigt wird ${program}. Zuletzt gemeldetes aktives Programm: ${(active ??
              this._t("unbekannt"))}.`,
        );
      }
      warnings.push(
        entity.attributes.automatic_polling === false
          ? this._t(
            "Gespeicherter Wochenplan. Keine automatischen Abfragen. Änderungen direkt am RC30 werden erst beim Aktualisieren erkannt; vor Save wird frisch gelesen.",
          )
          : this._t(
            "Nach dem Update Home Assistant neu starten. Das Abschalten automatischer Abfragen wurde vom Backend noch nicht bestätigt.",
          ),
      );
      if (entity.attributes.refresh_error) {
        warnings.push(
          this._t(
            "Der letzte Abruf oder die Abschlussprüfung ist fehlgeschlagen. Angezeigt wird weiterhin der letzte vollständig gelesene Stand.",
          ),
        );
      }
      if (entity.attributes.cache_error) {
        warnings.push(
          this._t(
            "Der Plan konnte nicht dauerhaft gespeichert werden. Nach einem Neustart kann der gespeicherte Stand älter sein.",
          ),
        );
      }
      content = this._l`
        <div class="meta"><span>${(active === program
        ? this._text`Zuletzt ${program} aktiv`
        : this._text`${program} · gespeichertes Programm`)}</span>
          <span>Zuletzt geprüft ${stamp}</span></div>
        ${
        joinHtml(warnings.map((warning) =>
          this._l`<p class="notice" role="status">${warning}</p>`
        ))
      }
        ${
        week.days.length ? this._weekMarkup(week, clock) : this
          ._l`<p class="notice">Keine Schaltpunkte vorhanden. Daraus lässt sich keine Heizphase ableiten.</p>`
      }
        <div class="footer"><span>${week.occupied} / 42 Slots belegt · ${
        42 - week.occupied
      } frei</span>
          <span>Zeitzone ${zone}</span></div>
          ${
        this._draft ? this._draftPanel(blocked) : this
          ._l`<div class="toolbar"><button class="action" type="button" data-action="start" ${
          blocked ? "disabled" : ""
        }>Heizzeiten bearbeiten</button></div>${
          blocked ? this._l`<p class="hint">${(this._t(blocked))}</p>` : ""
        }`
      }`;
    } catch (error) {
      dialogBlocked = this._t(
        "Live-Daten fehlen. Die Bearbeitung ist pausiert; dein Entwurf bleibt erhalten.",
      );
      content = this
        ._l`<p class="error" role="alert">${(this._t(error.message))}</p>${
        this._draft
          ? this._draftPanel(
            this._t(
              "Live-Daten fehlen. Die Bearbeitung ist pausiert; dein Entwurf bleibt erhalten.",
            ),
          )
          : ""
      }`;
    }
    const focusedCopyDay = this.shadowRoot.activeElement?.dataset.copyDay;
    const focusedDay = this.shadowRoot.activeElement?.dataset.day;
    const focusedField = this.shadowRoot.activeElement?.dataset.pointField;
    const bodyScroll =
      this.shadowRoot.querySelector?.(".dialog-body")?.scrollTop ?? 0;
    const saveDialog = this._saveDialogMarkup();
    const confirmation = Boolean(
      this._confirmDiscard || this._confirmPointCancel,
    );
    const selectionStart = this.shadowRoot.activeElement?.selectionStart;
    const selectionEnd = this.shadowRoot.activeElement?.selectionEnd;
    setHtml(
      this.shadowRoot,
      this
        ._l`<style>${raw(CSS)}</style><ha-card><div class="body">
      <p class="eyebrow">Buderus RC30 · Heizkreis 1</p>
      ${this._scheduleTools()}
      <div class="heading"><h2>${(this._config.title ??
        this._t("Wochenprogramm"))}</h2>
        <span class="badge">${
        this._draft ? this._t("Entwurf") : this._t("Wochenübersicht")
      }</span></div>${content}${
        this._dialogDay === null ? this._saveMessages() : ""
      }</div></ha-card>${
        this._draft && this._dialogDay !== null
          ? this._dayDialogMarkup(dialogBlocked)
          : ""
      }${confirmation ? this._confirmationMarkup() : ""}${saveDialog}`,
    );
    if (this._operationLocked()) {
      for (
        const control of this.shadowRoot.querySelectorAll?.(
          'button:not([data-action="refresh-status"]), input, select',
        ) ?? []
      ) control.disabled = true;
    }
    const dialog = this.shadowRoot.querySelector?.("dialog.day-dialog");
    if (dialog && !dialog.open && this.isConnected) dialog.showModal();
    const dialogBody = this.shadowRoot.querySelector?.(".dialog-body");
    if (dialogBody) {
      dialogBody.scrollTop = this._lastDialogDay !== this._dialogDay
        ? 0
        : bodyScroll;
    }
    this._lastDialogDay = this._dialogDay;
    const confirmDialog = this.shadowRoot.querySelector?.(
      "dialog.confirmation-dialog",
    );
    if (confirmDialog && !confirmDialog.open && this.isConnected) {
      confirmDialog.showModal();
    }
    const operationDialog = this.shadowRoot.querySelector?.(
      "dialog.save-dialog",
    );
    if (operationDialog && !operationDialog.open && this.isConnected) {
      operationDialog.showModal();
    }
    if (!confirmation && !saveDialog && focusedCopyDay !== undefined) {
      this.shadowRoot.querySelector(
        this._text`[data-copy-day="${Number(focusedCopyDay)}"]`,
      )?.focus({ preventScroll: true });
    }
    if (!confirmation && !saveDialog && focusedDay !== undefined) {
      this.shadowRoot.querySelector(
        this._text`button[data-day="${Number(focusedDay)}"]`,
      )
        ?.focus({ preventScroll: true });
    }
    if (
      !confirmation && !saveDialog && focusedField &&
      ["day", "time", "mode", "from", "to"].includes(focusedField)
    ) {
      const input = this.shadowRoot.querySelector(
        this._text`[data-point-field="${focusedField}"]`,
      );
      input?.focus({ preventScroll: true });
      if (input?.tagName === "INPUT" && typeof selectionStart === "number") {
        input.setSelectionRange(selectionStart, selectionEnd);
      }
    }
  }

  _scheduleTools() {
    if (!this._admin()) return "";
    const attrs = this._currentEntity()?.attributes;
    const busy = this._refreshing || attrs?.refreshing;
    const locked = busy || this._operationLocked();
    const control = !attrs
      ? ""
      : attrs.supports_own2 === true
      ? this._l`<label>Programmspeicher <select data-schedule-program ${
        locked ? "disabled" : ""
      }>${
        joinHtml(["own 1", "own 2"].map((program) =>
          this._l`<option value="${program}" ${
            attrs.schedule_program === program ? "selected" : ""
          }>${program}</option>`
        ))
      }</select></label>`
      : attrs.supports_own2 === false
      ? ""
      : this
        ._l`<button class="action" type="button" data-action="detect-programs" ${
        locked ? "disabled" : ""
      }>Programme prüfen</button>`;
    return this
      ._l`<div class="toolbar schedule-tools">${control}<button class="action" type="button" data-action="refresh-schedule" ${
      locked ? "disabled" : ""
    }>${
      busy ? this._t("Wird aktualisiert …") : this._t("Aktualisieren")
    }</button></div>${
      attrs?.supports_own2 === true
        ? this
          ._l`<p class="hint">Auswahl für diese Einrichtung; aktiviert kein Heizungsprogramm.</p>`
        : ""
    }${
      this._refreshNotice
        ? this._l`<p class="notice" role="status">${this._refreshNotice}</p>`
        : ""
    }${
      this._programNotice
        ? this._l`<p class="notice" role="status">${(this._programNotice)}</p>`
        : ""
    }`;
  }

  async _detectPrograms() {
    if (!this._admin() || this._operationLocked()) return;
    this._selecting = true;
    this._render();
    try {
      const result = await this._hass.callWS({
        type: "buderus_rc30/programs",
        entity_id: this._entity,
      });
      this._programNotice = result.supports_own2
        ? this._t("Zwei getrennte Programmspeicher mit je 42 Slots verfügbar.")
        : this._t("Kein zweiter beschreibbarer Programmspeicher verfügbar.");
    } catch {
      this._programNotice = this._t(
        "Programmspeicher konnten nicht geprüft werden. Es wurde kein Programm aktiviert.",
      );
    } finally {
      this._selecting = false;
      this._render();
    }
  }

  _requestProgram(program) {
    if (
      !this._admin() || this._operationLocked() ||
      !["own 1", "own 2"].includes(program) ||
      program === this._currentEntity()?.attributes.schedule_program
    ) return;
    if (this._hasUnsavedChanges()) {
      this._pendingProgram = program;
      this._confirmDiscard = true;
      this._render();
      return;
    }
    this._clearDraft();
    void this._selectProgram(program);
  }

  async _selectProgram(program) {
    this._selecting = true;
    this._programNotice = null;
    this._render();
    try {
      await this._hass.callWS({
        type: "buderus_rc30/select_program",
        entity_id: this._entity,
        schedule_program: program,
      });
      this._saveStatus = null;
      this._statusEntity = null;
      this._programNotice = this
        ._text`${program} zum Anzeigen und Bearbeiten ausgewählt. Das aktive Heizungsprogramm bleibt unverändert.`;
    } catch (error) {
      this._programNotice = error?.code === "bank_read_failed"
        ? this
          ._text`${program} konnte nicht vollständig gelesen werden. Der bisherige Wochenplan bleibt angezeigt. Details stehen im Home-Assistant-Protokoll.`
        : this._t(
          "Programmspeicher nicht gewechselt. Bitte laufende Vorgänge oder eine ausstehende Wiederherstellung prüfen.",
        );
    } finally {
      this._selecting = false;
      this._render();
      void this._refreshSaveStatus();
    }
  }

  _admin() {
    return this._hass?.user?.is_admin === true &&
      typeof this._hass?.callWS === "function";
  }

  _operationLocked() {
    return Boolean(
      this._selecting || this._saving || this._uncertain ||
        this._saveStatus?.busy,
    );
  }

  async _refreshSchedule() {
    if (
      !this._admin() || this._refreshing || this._operationLocked() ||
      this._currentEntity()?.attributes.refreshing
    ) return;
    this._refreshing = true;
    this._refreshNotice = null;
    this._render();
    try {
      await this._hass.callWS({
        type: "buderus_rc30/refresh",
        entity_id: this._entity,
        schedule_program: this._currentEntity().attributes.schedule_program,
      });
      this._refreshNotice = this._t(
        "Der Wochenplan wurde vollständig neu gelesen. Dein Entwurf bleibt erhalten.",
      );
    } catch {
      // Do not retry a full bus scan automatically after a lost response.
      this._refreshNotice = this._t(
        "Aktualisierung nicht bestätigt. Der gespeicherte Plan und dein Entwurf bleiben erhalten. Bei einer unterbrochenen Verbindung kann der Abruf in Home Assistant noch laufen.",
      );
    } finally {
      this._refreshing = false;
      this._render();
    }
  }

  _saveBlockReason() {
    if (this._currentEntity()?.attributes.automatic_polling !== false) {
      return this._t(
        "Nach dem Update Home Assistant neu starten, damit der gespeicherte Plan ohne automatische Abfragen verwendet wird.",
      );
    }
    if (this._refreshing || this._currentEntity()?.attributes.refreshing) {
      return this._t("Der Wochenplan wird gerade neu gelesen.");
    }
    if (!this._hass?.user?.is_admin) {
      return this._t(
        "Speichern erfordert ein Home-Assistant-Administratorkonto.",
      );
    }
    if (typeof this._hass?.callWS !== "function") {
      return this._t(
        "Die Verbindung zu Home Assistant fehlt. Bitte die Seite neu laden.",
      );
    }
    if (this._operationLocked()) {
      return this._t(
        "Ein Speichervorgang läuft oder sein Ergebnis ist noch unklar.",
      );
    }
    if (this._statusError === "unknown_command") {
      return this._t(
        "Der Schreibdienst ist noch nicht geladen. Nach dem Integrationsupdate Home Assistant neu starten.",
      );
    }
    if (this._statusError === "unauthorized") {
      return this._t(
        "Home Assistant verweigert den Zugriff auf den Schreibdienst. Bitte mit einem Administratorkonto neu anmelden.",
      );
    }
    if (this._statusError === "wrong_entity") {
      return this._t(
        "Der ausgewählte Sensor ist kein registrierter RC30-Programmsensor.",
      );
    }
    if (this._statusError === "not_ready") {
      return this._t(
        "Die RC30-Integration ist noch nicht vollständig geladen.",
      );
    }
    if (this._statusError) {
      return this._t(
        "Der Speicherstatus ist nicht erreichbar. Verbindung prüfen und Status erneut laden.",
      );
    }
    if (!this._saveStatus || this._statusEntity !== this._entity) {
      return this._t("Der Speicherstatus wird geladen.");
    }
    if (this._saveStatus.state === "recovery_required") {
      return this._t(
        "Ein früherer Vorgang benötigt eine Entscheidung zur Wiederherstellung.",
      );
    }
    if (!this._draft) {
      return this._t(
        "Zuerst eine Heizzeit bearbeiten und mit Apply bestätigen.",
      );
    }
    if (this._pointFormDirty()) {
      return this._t(
        "Die offene Eingabe zuerst mit Apply bestätigen oder mit Cancel verwerfen.",
      );
    }
    if (this._confirmDiscard || this._confirmPointCancel) {
      return this._t("Zuerst die offene Rückfrage beantworten.");
    }
    if (this._draftEntity !== this._entity) {
      return this._t(
        "Der Programmsensor hat gewechselt. Bitte den Entwurf neu beginnen.",
      );
    }
    const source = draftBlockReason(this._currentEntity(), this._draft);
    if (source) return this._t(source);
    if (!this._draft.slots.some((slot) => slot.occupied)) {
      return this._t("Ein vollständig leeres Programm wird nicht übertragen.");
    }
    if (!draftChanges(this._draft).length) {
      return this._t(
        "Keine geänderten Schaltpunkte. Eine Änderung zuerst mit Apply bestätigen.",
      );
    }
    return null;
  }

  _canSave() {
    return this._saveBlockReason() === null;
  }

  _saveButton() {
    const reason = this._saveBlockReason();
    return this
      ._l`<button class="action primary" type="button" data-action="save" ${
      reason ? "disabled" : ""
    } title="${(reason ??
      this._t(
        "Alle bestätigten Änderungen an die Heizung übertragen",
      ))}">Save</button>`;
  }

  _saveHint() {
    const reason = this._saveBlockReason();
    return this
      ._l`<p class="dialog-status" data-save-hint role="status">${(reason
        ? this._text`Save gesperrt: ${reason}`
        : this._t(
          "Bereit zum Speichern. Apply bleibt lokal; Save überträgt den Wochenentwurf.",
        ))} · Karte ${CARD_VERSION}</p>${
      this._admin() && this._statusError
        ? this
          ._l`<button class="action" type="button" data-action="refresh-status">Speicherstatus erneut laden</button>`
        : ""
    }`;
  }

  _saveMessageText() {
    const status = this._saveStatus;
    const errors = {
      source_changed: this._t(
        "Das Programm wurde inzwischen geändert. Bitte den Entwurf verwerfen und auf der aktuellen Grundlage neu bearbeiten.",
      ),
      program_changed: this._t(
        "Das aktive Programm oder der Programmspeicher hat sich geändert. Bitte aktualisieren. Es wird nichts weiter geschrieben.",
      ),
      backup_failed: this._t(
        "Die Sicherung konnte nicht zuverlässig gespeichert werden.",
      ),
      backup_invalid: this._t(
        "Die Sicherung ist ungültig. Eine automatische Wiederherstellung ist gesperrt.",
      ),
      recovery_conflict: this._t(
        "Das Programm wurde seit dem Fehler anderweitig geändert. Die Wiederherstellung ist zum Schutz dieser Änderungen gesperrt.",
      ),
      interrupted: this._t(
        "Der Vorgang wurde unterbrochen. Die Sicherung ist erhalten.",
      ),
      write_failed: this._t(
        "Die Übertragung ist fehlgeschlagen. Einzelne Änderungen können bereits übernommen worden sein.",
      ),
      verification_failed: this._t(
        "Das gelesene Programm stimmt nicht vollständig mit dem gewünschten Stand überein.",
      ),
      read_failed: this._t(
        "Das Ergebnis konnte nicht vollständig gelesen und geprüft werden.",
      ),
      restore_failed: this._t(
        "Die Wiederherstellung konnte nicht bestätigt werden. Die Sicherung bleibt erhalten.",
      ),
    };
    let text = this._saveNotice ?? "";
    if (this._saveInProgress() && !this._uncertain) {
      text = status?.total
        ? this._text`${status.completed ?? 0}/${status.total} Slots übertragen.`
        : "";
    } else if (this._saveNotice) text = this._saveNotice;
    else if (status?.state === "succeeded") {
      text = this._t("Gespeichert und vollständig geprüft.");
    } else if (status?.state === "rolled_back") {
      text = this._t(
        "Der vorherige Stand wurde wiederhergestellt und vollständig geprüft. Ein vorhandener Entwurf bleibt lokal erhalten.",
      );
    } else if (["recovery_required", "rejected"].includes(status?.state)) {
      text = errors[status.error] ??
        this._t(
          "Der Vorgang konnte nicht abgeschlossen werden. Bitte den aktuellen Stand prüfen.",
        );
    }
    return text;
  }

  _saveInProgress() {
    return Boolean(this._saving || this._uncertain || this._saveStatus?.busy);
  }

  _saveDialogMarkup() {
    const running = this._saveInProgress();
    if (!running && !this._confirmSave && !this._showSaveResult) return "";

    let heading;
    let message;
    let actions = "";
    if (running) {
      const phase = this._saveStatus?.busy ? this._saveStatus.state : null;
      heading = this._uncertain
        ? this._t("Speicherstatus wird geprüft …")
        : phase === "verifying"
        ? this._t("Wochenplan wird überprüft …")
        : phase === "preflight"
        ? this._t("Aktueller Wochenplan wird gelesen …")
        : this._t("Speicherung läuft. Bitte warten.");
      message = this._saveMessageText();
      if (this._uncertain && this._statusError) {
        actions = this
          ._l`<button class="action" type="button" data-action="refresh-status">Speicherstatus erneut laden</button>`;
      }
    } else if (this._showSaveResult) {
      heading = this._t("Speicherergebnis");
      message = this._saveMessageText() ||
        this._t(
          "Der Vorgang konnte nicht abgeschlossen werden. Bitte den aktuellen Stand prüfen.",
        );
      actions = this
        ._l`<button class="action primary" type="button" data-action="close-save-result" autofocus>Schließen</button>`;
    } else {
      heading = this._t("Wochenentwurf speichern?");
      const reason = this._saveBlockReason();
      const count = draftChanges(this._draft).length;
      message = reason ||
        this
          ._text`${count} geänderte Slots aus dem gesamten Wochenentwurf jetzt an die Heizung übertragen?`;
      actions = this
        ._l`<button class="action" type="button" data-action="cancel-save" autofocus>Weiter bearbeiten</button><button class="action primary" type="button" data-action="confirm-save" ${
        reason ? "disabled" : ""
      }>Jetzt speichern</button>`;
    }
    return this
      ._l`<dialog class="save-dialog" aria-labelledby="rc30-save-title"><div role="status" aria-live="polite"><h3 id="rc30-save-title">${heading}</h3>${
      message ? this._l`<p>${message}</p>` : ""
    }</div>${
      actions ? this._l`<div class="toolbar">${actions}</div>` : ""
    }</dialog>`;
  }

  _saveMessages() {
    if (this._saveInProgress() || this._showSaveResult) return "";
    const status = this._saveStatus;
    const text = this._saveMessageText();
    return this._l`${
      text ? this._l`<p class="notice" role="status">${text}</p>` : ""
    }
      ${
      status?.can_restore && this._admin() && !this._operationLocked() &&
        !this._confirmRestore
        ? this
          ._l`<button class="action" type="button" data-action="restore">Vorherigen Stand wiederherstellen …</button>`
        : ""
    }
      ${
      this._confirmRestore
        ? this
          ._l`<p class="notice" role="alert">Den gesicherten Stand vor dem Speichern an die Heizung zurückschreiben? Die Sicherung bleibt bei einem Fehler erhalten.</p><div class="toolbar"><button class="action primary" type="button" data-action="confirm-restore">Ja, wiederherstellen</button><button class="action" type="button" data-action="cancel-restore">Jetzt nicht</button></div>`
        : ""
    }
`;
  }

  _acceptSaveStatus(status) {
    if (
      status.schedule_program &&
      status.schedule_program !==
        this._currentEntity()?.attributes.schedule_program &&
      !status.busy && !status.can_restore
    ) {
      status = { ...status, state: "idle", error: null };
    }
    this._saveStatus = status;
    if (this._uncertain && status.request_id === this._saveRequestId) {
      this._saveNotice = null;
    }
    this._uncertain = false;
    if (!status.busy && status.request_id === this._saveRequestId) {
      this._saving = false;
      if (status.state === "succeeded") this._clearDraft();
    }
    this._render();
  }

  _scheduleStatusCheck() {
    clearTimeout(this._saveTimer);
    if ((this._operationLocked()) && this.isConnected) {
      this._saveTimer = setTimeout(() => void this._refreshSaveStatus(), 2000);
    }
  }

  async _refreshSaveStatus() {
    if (!this._admin() || !this._entity || this._statusLoading) return;
    const entity = this._entity;
    this._statusLoading = true;
    try {
      const status = await this._hass.callWS({
        type: "buderus_rc30/save_status",
        entity_id: entity,
      });
      if (entity !== this._entity) return;
      this._statusEntity = entity;
      this._statusError = null;
      if (!this._uncertain) this._saveNotice = null;
      this._acceptSaveStatus(status);
    } catch (error) {
      this._statusEntity = null;
      this._statusError =
        ["unknown_command", "unauthorized", "wrong_entity", "not_ready"]
            .includes(error?.code)
          ? error.code
          : "unreachable";
      this._saveNotice = this._t(
        "Speicherstatus nicht erreichbar. Bitte Verbindung und installierte Integrationsversion prüfen.",
      );
      this._render();
    } finally {
      this._statusLoading = false;
      this._scheduleStatusCheck();
    }
  }

  async _sendSave() {
    if (!this._canSave() || !this._confirmSave) return;
    const payload = {
      type: "buderus_rc30/save",
      entity_id: this._entity,
      schedule_program: this._draft.base.schedule_program,
      // getRandomValues also works on local HTTP Home Assistant installations.
      request_id: Array.from(
        crypto.getRandomValues(new Uint8Array(16)),
        (byte) => byte.toString(16).padStart(2, "0"),
      ).join(""),
      confirmed: true,
      expected_slots: structuredClone(this._draft.base.slots),
      slots: structuredClone(this._draft.slots),
    };
    this._saveRequestId = payload.request_id;
    this._confirmSave = false;
    await this._sendOperation(payload);
  }

  async _sendRestore() {
    if (
      !this._admin() || !this._confirmRestore ||
      !this._saveStatus?.can_restore || this._operationLocked()
    ) return;
    const payload = {
      type: "buderus_rc30/restore",
      entity_id: this._entity,
      schedule_program: this._currentEntity().attributes.schedule_program,
      request_id: this._saveStatus.request_id,
      confirmed: true,
    };
    this._confirmRestore = false;
    this._saveRequestId = payload.request_id;
    await this._sendOperation(payload);
  }

  async _sendOperation(payload) {
    this._showSaveResult = true;
    this._saving = true;
    this._saveNotice = null;
    this._render();
    this._scheduleStatusCheck();
    try {
      const status = await this._hass.callWS(payload);
      this._saving = false;
      this._acceptSaveStatus(status);
    } catch {
      // A lost response never proves that the gateway remained unchanged.
      this._saving = false;
      this._uncertain = true;
      this._saveNotice = this._t(
        "Antwort fehlt. Der gespeicherte Vorgangsstatus wird abgefragt; es wird nicht erneut geschrieben.",
      );
      await this._refreshSaveStatus();
    } finally {
      this._render();
      this._scheduleStatusCheck();
    }
  }

  _currentEntity() {
    return this._hass?.states[this._entity];
  }

  _handleAction(action, index) {
    if (action === "detect-programs") {
      void this._detectPrograms();
      return;
    }
    if (action === "refresh-schedule") {
      void this._refreshSchedule();
      return;
    }
    if (action === "refresh-status") {
      void this._refreshSaveStatus();
      return;
    }
    if (this._operationLocked()) return;
    if (this._showSaveResult && action !== "close-save-result") return;
    if (action === "apply-copy") {
      try {
        const blocked = draftBlockReason(this._currentEntity(), this._draft);
        if (blocked) throw new Error(blocked);
        if (!this._copyForm) return;
        this._remember(
          copyDraftDay(
            this._draft,
            this._copyForm.source,
            this._copyForm.targets,
          ),
        );
        this._copyForm = null;
        this._draftError = null;
      } catch (error) {
        this._draftError = error.message;
      }
      this._render();
      return;
    }
    if (["copy-workdays", "copy-all"].includes(action) && this._copyForm) {
      this._copyForm.targets = DAYS.map((_, day) => day).filter((day) =>
        day !== this._copyForm.source && (action === "copy-all" || day < 5)
      );
      this._render();
      return;
    }
    if (action === "cancel-copy") {
      if (this._copyForm?.targets.length) this._confirmPointCancel = true;
      else this._copyForm = null;
      this._render();
      return;
    }
    if (action === "close-save-result") {
      this._showSaveResult = false;
      this._render();
      return;
    }
    if (action === "save") {
      if (this._canSave()) this._confirmSave = true;
      this._render();
      return;
    }
    if (action === "confirm-save") {
      if (this._confirmSave && this._canSave()) void this._sendSave();
      return;
    }
    if (action === "cancel-save") {
      this._confirmSave = false;
      this._render();
      return;
    }
    if (action === "restore") {
      if (this._saveStatus?.can_restore && this._admin()) {
        this._confirmRestore = true;
      }
      this._render();
      return;
    }
    if (action === "confirm-restore") {
      if (
        this._confirmRestore && this._saveStatus?.can_restore && this._admin()
      ) void this._sendRestore();
      return;
    }
    if (action === "cancel-restore") {
      this._confirmRestore = false;
      this._render();
      return;
    }
    this._confirmSave = false;
    this._draftError = null;
    if (
      [
        "start",
        "undo",
        "day",
        "period-edit",
        "period-add",
        "period-remove",
        "copy-day",
        "preview",
      ].includes(action) &&
      this._pointFormDirty()
    ) {
      this._pendingAction = { action, index };
      this._confirmPointCancel = true;
      this._render();
      return;
    }
    if (action === "discard") {
      if (this._hasUnsavedChanges()) {
        this._confirmPointCancel = false;
        this._pendingAction = null;
        this._confirmDiscard = true;
      } else this._clearDraft();
    } else if (action === "confirm-discard") {
      const program = this._pendingProgram;
      this._pendingProgram = null;
      this._clearDraft();
      if (program) void this._selectProgram(program);
    } else if (action === "keep") {
      this._confirmDiscard = false;
      this._pendingProgram = null;
    } else if (action === "cancel-point") {
      if (this._pointFormDirty()) this._confirmPointCancel = true;
      else this._pointForm = null;
    } else if (action === "keep-point") {
      this._confirmPointCancel = false;
      this._pendingAction = null;
    } else if (action === "discard-point") {
      this._pointForm = null;
      this._copyForm = null;
      this._confirmPointCancel = false;
      const pending = this._pendingAction;
      this._pendingAction = null;
      if (pending) {
        this._handleAction(pending.action, pending.index);
        return;
      }
    } else if (action === "preview") {
      this._dialogDay = null;
      this._pointForm = null;
    } else {
      try {
        const blocked = draftBlockReason(this._currentEntity(), this._draft);
        if (blocked && !(action === "day" && this._draft)) {
          throw new Error(blocked);
        }
        if ((action === "start" || action === "day") && !this._draft) {
          this._draft = createDraft(
            this._currentEntity().attributes,
            this._currentEntity().state,
          );
          this._draftEntity = this._entity;
          this._history = [];
        }
        if (this._draft && this._draftEntity === this._entity) {
          if (action === "start" || action === "day") {
            const day = action === "day" ? Number(index) : localClock(
              new Date(),
              this._hass.config?.time_zone ?? "Europe/Berlin",
            ).day;
            if (!Number.isInteger(day) || day < 0 || day > 6) {
              throw new Error(this._t("Ungültiger Tag."));
            }
            this._dialogDay = day;
            this._pointForm = null;
            this._copyForm = null;
          } else if (action === "copy-day") {
            this._pointForm = null;
            this._copyForm = { source: this._dialogDay, targets: [] };
          } else if (
            ["period-edit", "period-add", "period-remove"].includes(action)
          ) {
            this._copyForm = null;
            const periods = dayHeatingPeriods(this._draft, this._dialogDay);
            if (action === "period-add") {
              const attrs = draftAttributes(this._draft);
              const intervals = buildWeek(attrs, String(42 - attrs.free_slots))
                .days[this._dialogDay]?.intervals ??
                [{ start: 0, end: 1440, mode: "off" }];
              const gapIndex = index === undefined
                ? Math.max(
                  0,
                  intervals.findIndex((period) => period.mode === "off"),
                )
                : Number(index);
              const gap = intervals[gapIndex];
              if (!gap) throw new Error(this._t("Zeitraum nicht gefunden."));
              this._pointForm = {
                kind: "period",
                periodIndex: null,
                dayIndex: this._dialogDay,
                gapIndex,
                mode: gap.mode === "off" ? "on" : "off",
                from: formatMinute(gap.start),
                to: formatMinute(gap.end),
              };
            } else {
              const period = periods[Number(index)];
              if (!period) throw new Error(this._t("Zeitraum nicht gefunden."));
              this._pointForm = {
                kind: action === "period-remove" ? "delete-period" : "period",
                periodIndex: Number(index),
                dayIndex: this._dialogDay,
                from: formatMinute(period.start),
                to: formatMinute(period.end),
                originalFrom: formatMinute(period.start),
                originalTo: formatMinute(period.end),
              };
            }
          } else if (action === "undo" && this._history.length) {
            this._draft = this._history.pop();
            this._pointForm = null;
          }
        }
      } catch (error) {
        this._draftError = error.message;
      }
    }
    this._render();
  }

  _remember(next) {
    if (next === this._draft) return;
    this._history.push(this._draft);
    if (this._history.length > 42) this._history.shift();
    this._draft = next;
  }

  _clearDraft() {
    this._draft = null;
    this._copyForm = null;
    this._confirmSave = false;
    this._pointForm = null;
    this._history = [];
    this._confirmDiscard = false;
    this._draftError = null;
    this._confirmPointCancel = false;
    this._pendingAction = null;
    this._dialogDay = null;
  }

  _pointFormDirty() {
    if (this._copyForm?.targets.length) return true;
    if (!this._pointForm) return false;
    if (this._pointForm.kind === "delete-period") return true;
    if (this._pointForm.kind === "period") {
      return this._pointForm.periodIndex === null ||
        this._pointForm.from !== this._pointForm.originalFrom ||
        this._pointForm.to !== this._pointForm.originalTo;
    }
    return false;
  }

  _hasUnsavedChanges() {
    return Boolean(
      this._draft &&
        (draftChanges(this._draft).length || this._pointFormDirty()),
    );
  }

  _applyPoint() {
    if (this._operationLocked()) return;
    this._confirmSave = false;
    try {
      if (
        !this._draft || !this._pointForm || this._draftEntity !== this._entity
      ) return;
      const blocked = draftBlockReason(this._currentEntity(), this._draft);
      if (blocked) throw new Error(blocked);
      if (!["period", "delete-period"].includes(this._pointForm.kind)) {
        throw new Error(this._t("Ungültige Zeitraum-Eingabe."));
      }
      const point = this._pointForm;
      this._remember(
        point.kind === "period" && point.periodIndex === null
          ? addDraftPeriod(
            this._draft,
            point.dayIndex,
            point.from,
            point.to,
            point.mode,
          )
          : changeDraftPeriod(
            this._draft,
            point.dayIndex,
            point.periodIndex,
            point.kind === "delete-period" ? null : point.from,
            point.kind === "delete-period" ? null : point.to,
          ),
      );
      this._pointForm = null;
      this._draftError = null;
      this._confirmPointCancel = false;
      this._pendingAction = null;
    } catch (error) {
      this._draftError = error.message;
    }
    this._render();
  }

  _pointLabel(slot) {
    return slot.occupied
      ? this._text`${this._t(LABELS[DAYS.indexOf(slot.day)])} ${slot.time} · ${
        slot.mode === "on" ? this._t("Heizzeit") : this._t("Absenkzeit")
      }`
      : this._t("leer");
  }

  _confirmationMarkup() {
    const discard = this._confirmDiscard;
    return this
      ._l`<dialog class="confirmation-dialog" aria-labelledby="rc30-confirm-title"><h3 id="rc30-confirm-title">${
      discard ? this._t("Änderungen verwerfen?") : this._t("Eingabe verwerfen?")
    }</h3><p>${
      discard
        ? this._t(
          "Ungespeicherte Änderungen verwerfen? Sie werden nicht gespeichert.",
        )
        : this._t(
          "Diese Eingabe wurde noch nicht mit Apply bestätigt. Eingabe verwerfen?",
        )
    }</p><div class="toolbar"><button class="action" type="button" data-action="${
      discard ? "keep" : "keep-point"
    }" autofocus>Weiter bearbeiten</button><button class="action" type="button" data-action="${
      discard ? "confirm-discard" : "discard-point"
    }">${
      discard ? this._t("Änderungen verwerfen") : this._t("Eingabe verwerfen")
    }</button></div></dialog>`;
  }

  _draftMessages() {
    return this._l`${
      this._draft && !this._draft.slots.some((slot) => slot.occupied)
        ? this
          ._l`<p class="notice">Ein vollständig leeres Programm wird nicht übertragen, da dessen Heizverhalten nicht eindeutig ist. Bitte mindestens einen Schaltpunkt beibehalten.</p>`
        : ""
    }${
      this._draftError
        ? this
          ._l`<p class="draft-error" role="alert">${(this._t(
            this._draftError,
          ))}</p>`
        : ""
    }`;
  }

  _draftPanel(blocked) {
    const changes = draftChanges(this._draft);
    return this._l`<section class="draft-area" aria-label="Schaltzeitenentwurf">
      <p class="hint">Tagesbalken anklicken, um Heizzeiten im Tagesdialog zu bearbeiten. Apply ändert nur den Entwurf.</p>
      ${
      blocked
        ? this._l`<p class="notice" role="status">${(this._t(blocked))}</p>`
        : ""
    }
      ${this._dialogDay === null ? this._draftMessages() : ""}
      <details data-changes ${
      this._changesOpen ? "open" : ""
    }><summary>Ungespeicherte Änderungen · ${changes.length}</summary>
        ${
      changes.length
        ? this._l`<ul class="changes">${
          joinHtml(changes.map(({ before, after }) =>
            this
              ._l`<li>${(this._pointLabel(before))} → <strong>${(this
                ._pointLabel(after))}</strong></li>`
          ))
        }</ul>`
        : this._l`<p class="hint">Noch keine Änderungen.</p>`
    }
      </details>
      <div class="toolbar"><button class="action" type="button" data-action="start">Tag bearbeiten</button>
        <button class="action" type="button" data-action="undo" ${
      blocked || !this._history.length ? "disabled" : ""
    }>Rückgängig</button>
        <button class="action" type="button" data-action="discard">Cancel</button>
        ${this._saveButton()}</div>
      ${this._saveHint()}
    </section>`;
  }

  _dayDialogMarkup(blocked) {
    const day = this._dialogDay;
    const attrs = draftAttributes(this._draft);
    const week = buildWeek(attrs, String(42 - attrs.free_slots));
    const intervals = week.days[day]?.intervals ??
      [{ start: 0, end: 1440, mode: "off" }];
    const periods = dayHeatingPeriods(this._draft, day);
    const baseDraft = { ...this._draft, slots: this._draft.base.slots };
    const clock = localClock(
      new Date(),
      this._hass.config?.time_zone ?? "Europe/Berlin",
    );
    const disabled = blocked || this._confirmDiscard || this._confirmPointCancel
      ? "disabled"
      : "";
    const dirtyDays = DAYS.map((_, index) =>
      JSON.stringify(dayHeatingPeriods(baseDraft, index)) !==
        JSON.stringify(dayHeatingPeriods(this._draft, index))
    );
    let heatingIndex = -1;
    const rows = joinHtml(intervals.map((interval, intervalIndex) => {
      if (
        this._pointForm?.dayIndex === day &&
        this._pointForm.periodIndex === null &&
        this._pointForm.gapIndex === intervalIndex
      ) return this._periodFormMarkup(disabled);
      // Merge consecutive on transitions into a single editable heating range.
      if (interval.mode === "on") {
        const periodIndex = periods.findIndex((period) =>
          period.start <= interval.start && period.end >= interval.end
        );
        if (periodIndex === heatingIndex) return "";
        heatingIndex = periodIndex;
        const period = periods[periodIndex];
        if (
          this._pointForm?.dayIndex === day &&
          this._pointForm.periodIndex === periodIndex &&
          ["period", "delete-period"].includes(this._pointForm.kind)
        ) return this._periodFormMarkup(disabled);
        const from = formatMinute(period.start);
        const to = formatMinute(period.end);
        return this
          ._l`<div class="heating-row"><div class="period-details"><span>${from} – ${to}</span><span class="phase">Heizzeit</span></div><div class="period-actions"><button class="action period-edit" type="button" data-action="period-edit" data-index="${periodIndex}" ${disabled} aria-label="Heizzeit ${from} bis ${to} bearbeiten">Bearbeiten</button><button class="action period-delete" type="button" data-action="period-remove" data-index="${periodIndex}" ${disabled} aria-label="Heizzeit ${from} bis ${to} löschen">Löschen</button></div></div>`;
      }
      return this
        ._l`<button class="period-row" type="button" data-action="period-add" data-index="${intervalIndex}" ${disabled} aria-label="Zeitraum im Bereich ${
        formatMinute(interval.start)
      } bis ${formatMinute(interval.end)} anlegen"><span>${
        formatMinute(interval.start)
      } – ${
        formatMinute(interval.end)
      }</span><span class="phase">Absenkzeit · + Zeitraum</span></button>`;
    }));
    return this
      ._l`<dialog class="day-dialog" aria-labelledby="rc30-day-title"><div class="dialog-shell">
      <header class="dialog-header"><h2 id="rc30-day-title">${
      this._t(LABELS[day])
    } · Heizzeiten</h2><button class="action" type="button" data-action="discard" aria-label="Editor schließen">✕</button></header>
      <div class="dialog-body"><div class="day-tabs weekday-tabs" aria-label="Wochentag">${
      joinHtml(DAYS.map((_, index) =>
        this
          ._l`<button class="action day-tab" type="button" data-action="day" data-index="${index}" aria-pressed="${
          day === index
        }" aria-label="${this._t(LABELS[index])}${
          dirtyDays[index] ? this._t(", ungespeicherte Änderungen") : ""
        }">${this._t(LABELS[index]).slice(0, 2)}${
          dirtyDays[index] ? " •" : ""
        }</button>`
      ))
    }</div>
        <p class="hint">Entwurf · ${(this._draft.base.schedule_program)} · ${
      42 - attrs.free_slots
    }/42 Slots belegt. Änderungen werden noch nicht an die Heizung übertragen.</p>
        ${
      blocked
        ? this._l`<p class="notice" role="status">${(this._t(blocked))}</p>`
        : ""
    }
        <div class="dialog-status">Aktuelle Uhrzeit: ${
      formatMinute(clock.minute)
    }</div>
        <div class="scale" style="margin-left:0" aria-hidden="true">${
      joinHtml([0, 6, 12, 18, 24].map((hour) =>
        this._l`<span class="tick" style="left:${hour / 24 * 100}%">${
          String(hour).padStart(2, "0")
        }</span>`
      ))
    }</div>
        <div class="dialog-track" aria-label="Tagesvorschau">${
      joinHtml(periods.map((period, index) =>
        this
          ._l`<button type="button" class="segment" data-action="period-edit" data-index="${index}" ${disabled} style="left:${
          period.start / DAY_MINUTES * 100
        }%;width:${
          (period.end - period.start) / DAY_MINUTES * 100
        }%" aria-label="Heizzeit ${formatMinute(period.start)} bis ${
          formatMinute(period.end)
        } bearbeiten"></button>`
      ))
    }<span class="now" style="left:${
      Math.min(clock.minute / DAY_MINUTES * 100, 99.8)
    }%" aria-hidden="true"></span></div>
        ${this._draftMessages()}
        ${this._saveMessages()}
        ${
      !week.days.length
        ? this
          ._l`<p class="notice">Noch keine Schaltpunkte vorhanden. Du kannst eine erste Heizzeit als Entwurf anlegen.</p>`
        : ""
    }
        ${this._copyForm ? this._copyFormMarkup(disabled) : ""}
        ${rows}
        <div class="toolbar"><button class="action" type="button" data-action="copy-day" ${disabled}>Tag kopieren …</button><button class="action primary" type="button" data-action="period-add" ${
      blocked ? "disabled" : ""
    }>+ Zeitraum</button><button class="action" type="button" data-action="undo" ${
      blocked || !this._history.length ? "disabled" : ""
    }>Rückgängig</button></div>
      </div><footer class="dialog-footer">${this._scheduleTools()}<div class="toolbar"><button class="action" type="button" data-action="preview">Wochenvorschau</button><button class="action" type="button" data-action="discard">Cancel</button>${this._saveButton()}</div>${this._saveHint()}</footer>
    </div></dialog>`;
  }

  _copyFormMarkup(disabled) {
    const { source, targets } = this._copyForm;
    return this._l`<section class="point-form"><h3>${
      this._t(LABELS[source])
    } kopieren</h3><p class="hint">Ersetzt Heiz- und Absenkzeiten der ausgewählten Zieltage. Apply übernimmt die Kopie nur in den Wochenentwurf.</p><div class="day-tabs">${
      joinHtml(DAYS.map((_, day) =>
        this._l`<label><input type="checkbox" data-copy-day="${day}" ${
          day === source || disabled ? "disabled" : ""
        } ${targets.includes(day) ? "checked" : ""}>${
          this._t(LABELS[day]).slice(0, 2)
        }</label>`
      ))
    }</div><div class="toolbar"><button class="action" type="button" data-action="copy-workdays" ${disabled}>Mo–Fr</button><button class="action" type="button" data-action="copy-all" ${disabled}>Alle anderen Tage</button><button class="action primary" type="button" data-action="apply-copy" ${
      disabled || !targets.length ? "disabled" : ""
    }>Apply · ${targets.length} Tage</button><button class="action" type="button" data-action="cancel-copy">Cancel</button></div></section>`;
  }

  _periodFormMarkup(disabled) {
    const point = this._pointForm;
    if (point.kind === "delete-period") {
      return this
        ._l`<form class="point-form period-form"><h3>Heizzeit entfernen?</h3><p>${point.from} – ${point.to}</p><div class="toolbar"><button class="action primary" type="submit" ${disabled}>Apply</button><button class="action" type="button" data-action="cancel-point">Cancel</button></div></form>`;
    }
    return this._l`<form class="point-form period-form"><h3>${
      point.periodIndex === null
        ? this._t("Neuer Zeitraum")
        : this._t("Heizzeit ändern")
    }</h3><div class="fields">${
      point.periodIndex === null
        ? this
          ._l`<label class="period-type">Art<select data-point-field="mode" ${disabled}><option value="on" ${
          point.mode === "on" ? "selected" : ""
        }>Heizzeit</option><option value="off" ${
          point.mode === "off" ? "selected" : ""
        }>Absenkzeit</option></select></label>`
        : ""
    }<label>Von<input type="text" inputmode="text" maxlength="5" spellcheck="false" data-point-field="from" value="${(point
      .from)}" required ${disabled}></label><label>Bis<input type="text" inputmode="text" maxlength="5" spellcheck="false" data-point-field="to" value="${(point
        .to)}" required ${disabled}></label></div><p class="hint">10-Minuten-Schritte · Ende bis 24:00</p><div class="toolbar"><button class="action primary" type="submit" ${disabled}>Apply</button><button class="action" type="button" data-action="cancel-point">Cancel</button>${
      point.periodIndex !== null
        ? this
          ._l`<button class="action" type="button" data-action="period-remove" data-index="${point.periodIndex}" ${disabled}>Löschen</button>`
        : ""
    }</div></form>`;
  }

  _weekMarkup(week, clock) {
    return this
      ._l`<div class="legend"><span><i class="swatch on"></i>Heizzeit</span>
      <span><i class="swatch"></i>Absenkzeit</span></div>
      <div class="scale" aria-hidden="true">${
      joinHtml([0, 6, 12, 18, 24].map((hour) =>
        this._l`<span class="tick" style="left:${hour / 24 * 100}%">${
          String(hour).padStart(2, "0")
        }</span>`
      ))
    }</div>
      <div class="week-days">${
      joinHtml(week.days.map((day, index) => {
        const heating = day.intervals.filter((interval) =>
          interval.mode === "on"
        );
        const ranges = heating.map((interval) =>
          this._text`${formatMinute(interval.start)}–${
            formatMinute(interval.end)
          }`
        );
        const readable = ranges.length
          ? ranges.join(" · ")
          : this._t("Keine Heizzeit");
        return this._l`<div class="day ${clock?.day === index ? "today" : ""}">
          <button class="day-button" data-day="${index}" type="button"
            aria-label="${
          this._t(LABELS[index])
        }: ${readable}. Tag bearbeiten.">
            <span class="label">${this._t(LABELS[index]).slice(0, 2)}</span>
            <span class="track" aria-hidden="true">${
          joinHtml(heating.map((interval) =>
            this._l`<span class="segment" style="left:${
              interval.start / DAY_MINUTES * 100
            }%;width:${
              (interval.end - interval.start) / DAY_MINUTES * 100
            }%"></span>`
          ))
        }${
          joinHtml([6, 12, 18].map((hour) =>
            this._l`<span class="gridline" style="left:${
              hour / 24 * 100
            }%"></span>`
          ))
        }</span>
          </button>
          </div>`;
      }))
    }${
      clock
        ? this
          ._l`<div class="week-clock" aria-hidden="true"><span class="now" style="left:${
          Math.min(clock.minute / DAY_MINUTES * 100, 99.8)
        }%"></span></div>`
        : ""
    }</div>
      <p class="hint">Tagesbalken antippen zum Bearbeiten. Angezeigt werden die programmierten Heiz- und Absenkzeiten.</p>`;
  }
}

if (globalThis.customElements && !customElements.get(TAG)) {
  customElements.define(TAG, BuderusRc30ScheduleCard);
  customElements.define(`${TAG}-editor`, BuderusRc30ScheduleEditor);
  globalThis.customCards = globalThis.customCards ?? [];
  globalThis.customCards.push({
    type: TAG,
    name: "Buderus RC30 Schedule",
    preview: true,
    description: "Weekly schedule with local drafts for HC1 program banks.",
  });
}
