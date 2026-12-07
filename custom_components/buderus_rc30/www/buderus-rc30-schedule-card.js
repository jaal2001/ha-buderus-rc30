import {
  localizedTemplate,
  resolveLanguage,
  translate,
  translations,
} from "./localization.js?v=0.7.0";

/** Bundled RC30 week view, local drafts and explicitly confirmed backend commands. */

const DAYS = ["mo", "tu", "we", "th", "fr", "sa", "su"];
const LABELS = [
  "Montag",
  "Dienstag",
  "Mittwoch",
  "Donnerstag",
  "Freitag",
  "Samstag",
  "Sonntag",
];
const DAY_MINUTES = 1440;
const WEEK_MINUTES = 7 * DAY_MINUTES;
const TAG = "buderus-rc30-schedule-card";

/** Validate all physical slots before deriving any heating intervals. */
export function buildWeek(attributes, state) {
  if (
    attributes.heating_circuit !== 1 ||
    !["own 1", "own 2"].includes(attributes.schedule_program) ||
    attributes.capacity !== 42 || !Array.isArray(attributes.slots) ||
    attributes.slots.length !== 42
  ) {
    throw new Error(
      "Der Sensor enthält kein vollständiges HC1-Programm mit 42 Slots.",
    );
  }
  const seen = new Set();
  const events = [];
  for (const slot of attributes.slots) {
    if (typeof slot.slot !== "string" || !/^[0-9]{2}$/.test(slot.slot)) {
      throw new Error("Ungültige Slotnummer.");
    }
    const index = Number(slot.slot);
    if (index > 41 || seen.has(index)) {
      throw new Error("Doppelte oder ungültige Slotnummer.");
    }
    seen.add(index);
    if (slot.occupied === false) {
      if (slot.day !== null || slot.time !== null || slot.mode !== null) {
        throw new Error("Ein leerer Slot enthält widersprüchliche Daten.");
      }
      continue;
    }
    if (
      slot.occupied !== true || !DAYS.includes(slot.day) ||
      !["on", "off"].includes(slot.mode)
    ) {
      throw new Error("Nicht unterstützter Schaltpunkt.");
    }
    if (
      typeof slot.time !== "string" || !/^[0-9]{2}:[0-9]{2}$/.test(slot.time)
    ) {
      throw new Error("Ungültige Schaltzeit.");
    }
    const [hour, minute] = slot.time.split(":").map(Number);
    if (
      hour > 24 || minute > 59 || minute % 10 || (hour === 24 && minute !== 0)
    ) {
      throw new Error("Ungültige Schaltzeit.");
    }
    events.push({
      minute: (DAYS.indexOf(slot.day) * DAY_MINUTES + hour * 60 + minute) %
        WEEK_MINUTES,
      mode: slot.mode,
    });
  }
  if (
    String(events.length) !== String(state) ||
    attributes.free_slots !== 42 - events.length
  ) {
    throw new Error("Slotanzahl und Sensorzustand stimmen nicht überein.");
  }
  if (!events.length) return { days: [], occupied: 0 };
  events.sort((left, right) => left.minute - right.minute);
  const distinct = [];
  for (const event of events) {
    const previous = distinct.at(-1);
    if (previous?.minute === event.minute) {
      if (previous.mode !== event.mode) {
        throw new Error("Widersprüchliche Schaltpunkte zur selben Zeit.");
      }
    } else distinct.push(event);
  }
  let mode = distinct.at(-1).mode;
  const days = DAYS.map((day, dayIndex) => {
    const start = dayIndex * DAY_MINUTES;
    const intervals = [];
    let cursor = 0;
    for (const event of distinct) {
      if (event.minute < start || event.minute >= start + DAY_MINUTES) continue;
      const end = event.minute - start;
      if (end > cursor) intervals.push({ start: cursor, end, mode });
      cursor = end;
      mode = event.mode;
    }
    if (cursor < DAY_MINUTES) {
      intervals.push({ start: cursor, end: DAY_MINUTES, mode });
    }
    return { day, intervals };
  });
  return { days, occupied: events.length };
}

/** Resolve an explicit entity or exactly one matching schedule sensor. */
export function resolveEntity(states, configured) {
  if (configured) return configured;
  const matches = Object.entries(states).filter(([id, entity]) =>
    id.startsWith("sensor.") &&
    ["own 1", "own 2"].includes(entity.attributes?.schedule_program) &&
    entity.attributes?.heating_circuit === 1 &&
    Array.isArray(entity.attributes?.slots)
  ).map(([id]) => id);
  if (matches.length !== 1) {
    throw new Error(
      matches.length
        ? "Mehrere RC30-Sensoren gefunden. Bitte im Karteneditor einen auswählen."
        : "Kein RC30-Programmsensor gefunden. Bitte im Karteneditor einen auswählen.",
    );
  }
  return matches[0];
}

/** Use Home Assistant's timezone, including DST, rather than the browser's zone. */
export function localClock(now, timeZone) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return {
    day: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(
      get("weekday"),
    ),
    minute: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

export function formatMinute(value) {
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${
    String(value % 60).padStart(2, "0")
  }`;
}

/** Ignore poll timestamps when detecting changes to the actual source schedule. */
export function scheduleFingerprint(attributes) {
  return JSON.stringify([
    attributes.schedule_program,
    [...attributes.slots].sort((a, b) => Number(a.slot) - Number(b.slot)).map((
      { slot, occupied, day, time, mode },
    ) => [slot, occupied, day, time, mode]),
  ]);
}

export function createDraft(attributes, state) {
  buildWeek(attributes, state);
  return {
    base: structuredClone(attributes),
    slots: attributes.slots.map((slot) => ({ ...slot })),
    fingerprint: scheduleFingerprint(attributes),
  };
}

export function draftAttributes(draft) {
  const occupied = draft.slots.filter((slot) => slot.occupied).length;
  return { ...draft.base, slots: draft.slots, free_slots: 42 - occupied };
}

/** Return a new draft only after validating the complete resulting week. */
export function changeDraft(draft, index, point) {
  const slots = draft.slots.map((slot) => ({ ...slot }));
  if (index === null) {
    if (point === null) throw new Error("Kein Schaltpunkt ausgewählt.");
    index = slots.filter((slot) =>
      !slot.occupied
    ).map((slot) => Number(slot.slot))
      .sort((a, b) => a - b)[0];
    if (index === undefined) {
      throw new Error(
        "Alle 42 Slots sind belegt. Zuerst einen Schaltpunkt löschen.",
      );
    }
  }
  if (!Number.isInteger(index) || index < 0 || index > 41) {
    throw new Error("Ungültiger Schaltpunkt.");
  }
  const position = slots.findIndex((slot) => Number(slot.slot) === index);
  if (position < 0) throw new Error("Schaltpunkt nicht gefunden.");
  if (point === null && !slots[position].occupied) {
    throw new Error("Dieser Slot ist bereits leer.");
  }
  slots[position] = {
    slot: String(index).padStart(2, "0"),
    occupied: point !== null,
    day: point?.day ?? null,
    time: point?.time ?? null,
    mode: point?.mode ?? null,
  };
  const result = { ...draft, slots };
  const attrs = draftAttributes(result);
  buildWeek(attrs, String(42 - attrs.free_slots));
  return result;
}

/** Return continuous heating ranges for a day, including inherited overnight mode. */
export function dayHeatingPeriods(draft, dayIndex) {
  if (!Number.isInteger(dayIndex) || dayIndex < 0 || dayIndex > 6) {
    throw new Error("Ungültiger Tag.");
  }
  const attrs = draftAttributes(draft);
  const day = buildWeek(attrs, String(42 - attrs.free_slots)).days[dayIndex];
  const periods = [];
  for (const interval of day?.intervals ?? []) {
    if (interval.mode !== "on") continue;
    const previous = periods.at(-1);
    if (previous?.end === interval.start) previous.end = interval.end;
    else periods.push({ start: interval.start, end: interval.end });
  }
  return periods;
}

function parseMinute(value) {
  if (typeof value !== "string" || !/^[0-9]{2}:[0-9]{2}$/.test(value)) {
    throw new Error("Bitte eine Uhrzeit als HH:MM eingeben.");
  }
  const [hour, minute] = value.split(":").map(Number);
  if (hour > 24 || minute > 59 || minute % 10 || (hour === 24 && minute)) {
    throw new Error(
      "Bitte 10-Minuten-Schritte zwischen 00:00 und 24:00 verwenden.",
    );
  }
  return hour * 60 + minute;
}

/** Rebuild only the selected day's transitions and its midnight boundary. */
export function changeDraftPeriod(draft, dayIndex, periodIndex, from, to) {
  const original = dayHeatingPeriods(draft, dayIndex);
  const periods = original.map((period) => ({ ...period }));
  if (
    periodIndex !== null &&
    (!Number.isInteger(periodIndex) || !periods[periodIndex])
  ) throw new Error("Zeitraum nicht gefunden.");
  if (from === null && to === null) {
    if (periodIndex === null) throw new Error("Kein Zeitraum ausgewählt.");
    periods.splice(periodIndex, 1);
  } else {
    const period = { start: parseMinute(from), end: parseMinute(to) };
    if (period.start >= period.end) {
      throw new Error(
        "Das Ende muss nach dem Beginn liegen. Über Mitternacht bitte beide Tage bearbeiten.",
      );
    }
    if (periodIndex === null) periods.push(period);
    else periods[periodIndex] = period;
  }
  periods.sort((a, b) => a.start - b.start);
  const merged = [];
  for (const period of periods) {
    const previous = merged.at(-1);
    if (previous && previous.end > period.start) {
      throw new Error("Heizzeiten dürfen sich nicht überschneiden.");
    }
    if (previous?.end === period.start) previous.end = period.end;
    else merged.push({ ...period });
  }
  return rebuildDayPeriods(draft, dayIndex, merged);
}

/** Add a typed interval; setback subtracts from heating without changing other days. */
export function addDraftPeriod(draft, dayIndex, from, to, mode) {
  if (mode === "on") return changeDraftPeriod(draft, dayIndex, null, from, to);
  if (mode !== "off") {
    throw new Error("Bitte Heizzeit oder Absenkzeit auswählen.");
  }
  const start = parseMinute(from);
  const end = parseMinute(to);
  if (start >= end) {
    throw new Error(
      "Das Ende muss nach dem Beginn liegen. Über Mitternacht bitte beide Tage bearbeiten.",
    );
  }
  const periods = dayHeatingPeriods(draft, dayIndex).flatMap((period) => {
    if (period.end <= start || period.start >= end) return [{ ...period }];
    const parts = [];
    if (period.start < start) parts.push({ start: period.start, end: start });
    if (period.end > end) parts.push({ start: end, end: period.end });
    return parts;
  });
  return rebuildDayPeriods(draft, dayIndex, periods);
}

function rebuildDayPeriods(draft, dayIndex, merged) {
  const original = dayHeatingPeriods(draft, dayIndex);
  if (JSON.stringify(original) === JSON.stringify(merged)) return draft;
  const attrs = draftAttributes(draft);
  const before = buildWeek(attrs, String(42 - attrs.free_slots));
  const previousMode =
    before.days[(dayIndex + 6) % 7]?.intervals.at(-1)?.mode ?? "off";
  const followingMode = before.days[(dayIndex + 1) % 7]?.intervals[0]?.mode ??
    "off";
  const start = dayIndex * DAY_MINUTES;
  const nextStart = (start + DAY_MINUTES) % WEEK_MINUTES;
  const effectiveMinute = (slot) => {
    const [hour, minute] = slot.time.split(":").map(Number);
    return (DAYS.indexOf(slot.day) * DAY_MINUTES + hour * 60 + minute) %
      WEEK_MINUTES;
  };
  const existingBoundary = (minute, mode) =>
    draft.slots.some((slot) =>
      slot.occupied && effectiveMinute(slot) === minute && slot.mode === mode
    );
  const desired = new Map();
  const firstMode = merged[0]?.start === 0 ? "on" : "off";
  const lastMode = merged.at(-1)?.end === DAY_MINUTES ? "on" : "off";
  if (previousMode !== firstMode || existingBoundary(start, firstMode)) {
    desired.set(start, firstMode);
  }
  for (const period of merged) {
    if (period.start > 0) desired.set(start + period.start, "on");
    if (period.end < DAY_MINUTES) desired.set(start + period.end, "off");
  }
  if (
    lastMode !== followingMode || existingBoundary(nextStart, followingMode)
  ) {
    desired.set(nextStart, followingMode);
  }
  const slots = draft.slots.map((slot) => {
    if (!slot.occupied) return { ...slot };
    const minute = effectiveMinute(slot);
    if (
      (minute >= start && minute < start + DAY_MINUTES) || minute === nextStart
    ) {
      if (desired.get(minute) !== slot.mode) {
        return {
          slot: slot.slot,
          occupied: false,
          day: null,
          time: null,
          mode: null,
        };
      }
    }
    return { ...slot };
  });
  for (const [minute, mode] of desired) {
    if (
      slots.some((slot) =>
        slot.occupied && effectiveMinute(slot) === minute && slot.mode === mode
      )
    ) continue;
    const empty = slots.filter((slot) =>
      !slot.occupied
    ).sort((a, b) => Number(a.slot) - Number(b.slot))[0];
    if (!empty) {
      throw new Error(
        "Für diesen Zeitraum reichen die 42 Slots nicht aus. Bitte zuerst einen Zeitraum entfernen.",
      );
    }
    Object.assign(empty, {
      occupied: true,
      day: DAYS[Math.floor(minute / DAY_MINUTES)],
      time: formatMinute(minute % DAY_MINUTES),
      mode,
    });
  }
  const result = { ...draft, slots };
  const afterAttrs = draftAttributes(result);
  buildWeek(afterAttrs, String(42 - afterAttrs.free_slots));
  if (
    JSON.stringify(dayHeatingPeriods(result, dayIndex)) !==
      JSON.stringify(merged)
  ) {
    throw new Error(
      "Die Tagesvorschau konnte nicht eindeutig erstellt werden.",
    );
  }
  if (before.days.length) {
    for (let day = 0; day < 7; day++) {
      if (
        day !== dayIndex &&
        JSON.stringify(dayHeatingPeriods(draft, day)) !==
          JSON.stringify(dayHeatingPeriods(result, day))
      ) throw new Error("Die Änderung würde einen anderen Tag beeinflussen.");
    }
  }
  return result;
}

/** Copy a complete day to several targets atomically within the shared 42 slots. */
export function copyDraftDay(draft, source, targets) {
  const validDay = (day) => Number.isInteger(day) && day >= 0 && day < 7;
  if (
    !validDay(source) || !Array.isArray(targets) || !targets.length ||
    targets.some((day) => !validDay(day) || day === source) ||
    new Set(targets).size !== targets.length
  ) throw new Error("Bitte gültige Zieltage auswählen.");
  const attrs = draftAttributes(draft);
  if (!buildWeek(attrs, String(42 - attrs.free_slots)).days.length) {
    throw new Error("Zuerst einen Tagesplan anlegen.");
  }
  const days = DAYS.map((_, day) => dayHeatingPeriods(draft, day));
  if (
    targets.every((day) =>
      JSON.stringify(days[day]) === JSON.stringify(days[source])
    )
  ) return draft;
  const wanted = days.map((periods, day) =>
    structuredClone(targets.includes(day) ? days[source] : periods)
  );
  const desired = new Map();
  for (let day = 0; day < 7; day++) {
    const periods = wanted[day];
    const first = periods[0]?.start === 0 ? "on" : "off";
    const previous = wanted[(day + 6) % 7].at(-1)?.end === DAY_MINUTES
      ? "on"
      : "off";
    if (first !== previous) desired.set(day * DAY_MINUTES, first);
    for (const period of periods) {
      if (period.start > 0) desired.set(day * DAY_MINUTES + period.start, "on");
      if (period.end < DAY_MINUTES) {
        desired.set(day * DAY_MINUTES + period.end, "off");
      }
    }
  }
  if (!desired.size) desired.set(0, wanted[0][0]?.start === 0 ? "on" : "off");
  const minuteOf = (slot) => {
    const [hour, minute] = slot.time.split(":").map(Number);
    return (DAYS.indexOf(slot.day) * DAY_MINUTES + hour * 60 + minute) %
      WEEK_MINUTES;
  };
  const boundaries = new Set(
    targets.map((day) => ((day + 1) % 7) * DAY_MINUTES),
  );
  const slots = draft.slots.map((slot) => {
    if (!slot.occupied) return { ...slot };
    const minute = minuteOf(slot);
    if (
      (targets.includes(Math.floor(minute / DAY_MINUTES)) ||
        boundaries.has(minute)) && desired.get(minute) !== slot.mode
    ) {
      return {
        slot: slot.slot,
        occupied: false,
        day: null,
        time: null,
        mode: null,
      };
    }
    return { ...slot };
  });
  const missing = [...desired].filter(([minute, mode]) =>
    !slots.some((slot) =>
      slot.occupied && minuteOf(slot) === minute && slot.mode === mode
    )
  );
  const empty = slots.filter((slot) => !slot.occupied).sort((a, b) =>
    Number(a.slot) - Number(b.slot)
  );
  if (missing.length > empty.length) {
    throw new Error(
      "Das Kopieren würde die Grenze von 42 Schaltpunkten überschreiten. Bitte weniger Zieltage auswählen oder zuerst Zeiträume entfernen.",
    );
  }
  missing.forEach(([minute, mode], index) =>
    Object.assign(empty[index], {
      occupied: true,
      day: DAYS[Math.floor(minute / DAY_MINUTES)],
      time: formatMinute(minute % DAY_MINUTES),
      mode,
    })
  );
  const result = { ...draft, slots };
  const after = draftAttributes(result);
  buildWeek(after, String(42 - after.free_slots));
  if (
    DAYS.some((_, day) =>
      JSON.stringify(dayHeatingPeriods(result, day)) !==
        JSON.stringify(wanted[day])
    )
  ) throw new Error("Die Tageskopie würde unerwartete Zeiten verändern.");
  return result;
}

export function draftChanges(draft) {
  return draft.slots.flatMap((slot) => {
    const before = draft.base.slots.find((original) =>
      original.slot === slot.slot
    );
    return JSON.stringify([
        before.occupied,
        before.day,
        before.time,
        before.mode,
      ]) ===
        JSON.stringify([slot.occupied, slot.day, slot.time, slot.mode])
      ? []
      : [{ before, after: slot }];
  });
}

export function draftBlockReason(entity, draft, now = Date.now()) {
  if (!entity || ["unavailable", "unknown"].includes(entity.state)) {
    return "Live-Daten sind nicht verfügbar. Der Entwurf bleibt erhalten.";
  }
  try {
    buildWeek(entity.attributes, entity.state);
  } catch {
    return "Live-Daten sind ungültig. Der Entwurf bleibt erhalten.";
  }
  const verified = Date.parse(entity.attributes.verified_at);
  if (
    !Number.isFinite(verified) || verified > now + 300_000
  ) {
    return "Ein aktueller verifizierter Abruf wird benötigt. Der Entwurf bleibt erhalten.";
  }
  if (draft && scheduleFingerprint(entity.attributes) !== draft.fingerprint) {
    return "Das Heizungsprogramm hat sich seit Entwurfsbeginn geändert. Bitte den Entwurf verwerfen und neu beginnen.";
  }
  return null;
}

function escapeHtml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ],
  );
}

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
  .confirmation-dialog { width:min(440px,calc(100vw - 32px)); padding:22px; border:1px solid var(--divider-color,#dfe5e9); border-radius:18px; background:var(--card-background-color,#fff); color:var(--primary-text-color,#20262b); }
  .confirmation-dialog::backdrop { background:rgba(0,0,0,.5); }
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
  .dialog-track .now { pointer-events:none; }
  .period-row { display:flex; align-items:center; justify-content:space-between; gap:12px;
    width:100%; padding:15px 12px; border:0; border-bottom:1px solid var(--divider-color,#dfe5e9);
    background:transparent; color:inherit; font:inherit; font-size:14px; cursor:pointer; text-align:left; }
  .heating-row { display:flex; align-items:stretch; gap:8px;
    border-bottom:1px solid var(--divider-color,#dfe5e9); }
  .heating-row .period-row { flex:1; min-width:0; border-bottom:0; flex-wrap:wrap; row-gap:4px; }
  .period-delete { align-self:center; flex-shrink:0; margin-right:4px;
    color:var(--error-color,#b33b35); }
  .period-row:hover { background:var(--rc30-track); }
  .period-row .phase { font-size:12px; color:var(--secondary-text-color,#64717a); }
  .period-row .phase.on { color:var(--rc30-on); }
  .period-form .fields { grid-template-columns:1fr 1fr; }
  .period-type { grid-column:1 / -1; }
  .dialog-footer { padding:14px 24px 18px; border-top:1px solid var(--divider-color,#dfe5e9); background:inherit; }
  .dialog-footer .toolbar { margin-top:0; justify-content:flex-end; }
  .dialog-status { margin:10px 0; font-size:12px; color:var(--secondary-text-color,#64717a); }
  .day-dialog .point-form { margin:0; border-radius:8px; }
  @media (max-width:380px) { .body { padding:18px 14px; } h2 { font-size:21px; }
    .meta { font-size:11px; } .footer { flex-direction:column; gap:5px; } }
`;

// The fallback base lets the data functions run in a DOM-free test environment.
const ElementBase = globalThis.HTMLElement ?? class {};
const CARD_VERSION = "0.7.0";

export class BuderusRc30ScheduleCard extends ElementBase {
  _language() {
    return resolveLanguage(this._config?.language, this._hass?.language);
  }
  _t(text) {
    return translate(text, this._language());
  }
  _l(strings, ...values) {
    return localizedTemplate(this._language(), strings, ...values);
  }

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
          hint.textContent = this._l`${
            reason
              ? this._l`Save gesperrt: ${reason}`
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
        if (blocked) warnings.push(escapeHtml(this._t(blocked)));
      }
      if (active !== program) {
        warnings.push(
          this
            ._l`Angezeigt wird ${program}. Zuletzt gemeldetes aktives Programm: ${
            escapeHtml(active ?? this._t("unbekannt"))
          }.`,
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
        <div class="meta"><span>${
        escapeHtml(
          active === program
            ? this._l`Zuletzt ${program} aktiv`
            : this._l`${program} · gespeichertes Programm`,
        )
      }</span>
          <span>Zuletzt geprüft ${escapeHtml(stamp)}</span></div>
        ${
        warnings.map((warning) =>
          this._l`<p class="notice" role="status">${warning}</p>`
        ).join("")
      }
        ${
        week.days.length ? this._weekMarkup(week, clock) : this._t(
          '<p class="notice">Keine Schaltpunkte vorhanden. Daraus lässt sich keine Heizphase ableiten.</p>',
        )
      }
        <div class="footer"><span>${week.occupied} / 42 Slots belegt · ${
        42 - week.occupied
      } frei</span>
          <span>Zeitzone ${escapeHtml(zone)}</span></div>
          ${
        this._draft ? this._draftPanel(blocked) : this
          ._l`<div class="toolbar"><button class="action" type="button" data-action="start" ${
          blocked ? "disabled" : ""
        }>Heizzeiten bearbeiten</button></div>${
          blocked
            ? this._l`<p class="hint">${escapeHtml(this._t(blocked))}</p>`
            : ""
        }`
      }`;
    } catch (error) {
      dialogBlocked = this._t(
        "Live-Daten fehlen. Die Bearbeitung ist pausiert; dein Entwurf bleibt erhalten.",
      );
      content = this._l`<p class="error" role="alert">${
        escapeHtml(this._t(error.message))
      }</p>${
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
    const confirmation = Boolean(
      this._confirmDiscard || this._confirmPointCancel,
    );
    const selectionStart = this.shadowRoot.activeElement?.selectionStart;
    const selectionEnd = this.shadowRoot.activeElement?.selectionEnd;
    this.shadowRoot.innerHTML = this
      ._l`<style>${CSS}</style><ha-card><div class="body">
      <p class="eyebrow">Buderus RC30 · Heizkreis 1</p>
      ${this._programControls()}${this._refreshButton()}
      <div class="heading"><h2>${
      escapeHtml(this._config.title ?? this._t("Wochenprogramm"))
    }</h2>
        <span class="badge">${
      this._draft ? this._t("Entwurf") : this._t("Wochenübersicht")
    }</span></div>${content}${
      this._dialogDay === null ? this._saveMessages() : ""
    }</div></ha-card>${
      this._draft && this._dialogDay !== null
        ? this._dayDialogMarkup(dialogBlocked)
        : ""
    }${confirmation ? this._confirmationMarkup() : ""}`;
    if (this._operationLocked()) {
      for (
        const control
          of this.shadowRoot.querySelectorAll?.("button, input, select") ?? []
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
    if (!confirmation && focusedCopyDay !== undefined) {
      this.shadowRoot.querySelector(
        this._l`[data-copy-day="${Number(focusedCopyDay)}"]`,
      )?.focus({ preventScroll: true });
    }
    if (!confirmation && focusedDay !== undefined) {
      this.shadowRoot.querySelector(
        this._l`button[data-day="${Number(focusedDay)}"]`,
      )
        ?.focus({ preventScroll: true });
    }
    if (
      !confirmation && focusedField &&
      ["day", "time", "mode", "from", "to"].includes(focusedField)
    ) {
      const input = this.shadowRoot.querySelector(
        this._l`[data-point-field="${focusedField}"]`,
      );
      input?.focus({ preventScroll: true });
      if (input?.tagName === "INPUT" && typeof selectionStart === "number") {
        input.setSelectionRange(selectionStart, selectionEnd);
      }
    }
  }

  _programControls() {
    if (!this._admin()) return "";
    const attrs = this._currentEntity()?.attributes;
    if (!attrs) return "";
    const control = attrs.supports_own2 === true
      ? this._l`<label>Programmspeicher <select data-schedule-program ${
        this._operationLocked() ? "disabled" : ""
      }>${
        ["own 1", "own 2"].map((program) =>
          this._l`<option value="${program}" ${
            attrs.schedule_program === program ? "selected" : ""
          }>${program}</option>`
        ).join("")
      }</select></label><p class="hint">Auswahl für diese Einrichtung; aktiviert kein Heizungsprogramm.</p>`
      : attrs.supports_own2 === false
      ? ""
      : this
        ._l`<button class="action" type="button" data-action="detect-programs" ${
        this._operationLocked() ? "disabled" : ""
      }>Programme prüfen</button>`;
    return this._l`<div class="toolbar">${control}</div>${
      this._programNotice
        ? this._l`<p class="notice" role="status">${
          escapeHtml(this._programNotice)
        }</p>`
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
        ._l`${program} zum Anzeigen und Bearbeiten ausgewählt. Das aktive Heizungsprogramm bleibt unverändert.`;
    } catch {
      this._programNotice = this._t(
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

  _refreshButton() {
    if (!this._admin()) return "";
    const busy = this._refreshing ||
      this._currentEntity()?.attributes.refreshing;
    return this
      ._l`<div class="toolbar"><button class="action" type="button" data-action="refresh-schedule" ${
      busy || this._operationLocked() ? "disabled" : ""
    }>${
      busy ? this._t("Wird aktualisiert …") : this._t("Aktualisieren")
    }</button></div>${
      this._refreshNotice
        ? this._l`<p class="notice" role="status">${
          escapeHtml(this._refreshNotice)
        }</p>`
        : ""
    }`;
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
    } title="${
      escapeHtml(
        reason ??
          this._t("Alle bestätigten Änderungen an die Heizung übertragen"),
      )
    }">Save</button>`;
  }

  _saveHint() {
    const reason = this._saveBlockReason();
    return this._l`<p class="dialog-status" data-save-hint role="status">${
      escapeHtml(
        reason ? this._l`Save gesperrt: ${reason}` : this._t(
          "Bereit zum Speichern. Apply bleibt lokal; Save überträgt den Wochenentwurf.",
        ),
      )
    } · Karte ${CARD_VERSION}</p>${
      this._admin() && this._statusError
        ? this._t(
          '<button class="action" type="button" data-action="refresh-status">Speicherstatus erneut laden</button>',
        )
        : ""
    }`;
  }

  _saveMessages() {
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
    if (this._operationLocked()) {
      text = this._l`Speicherung läuft oder wird geprüft · ${
        status?.completed ?? 0
      }/${
        status?.total ?? 0
      } Slots übertragen. Bei Verbindungsabbruch läuft der Vorgang in Home Assistant weiter. Nicht anderweitig bearbeiten.`;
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
    return this._l`${
      text
        ? this._l`<p class="notice" role="status">${escapeHtml(text)}</p>`
        : ""
    }
      ${
      status?.can_restore && this._admin() && !this._operationLocked() &&
        !this._confirmRestore
        ? this._t(
          '<button class="action" type="button" data-action="restore">Vorherigen Stand wiederherstellen …</button>',
        )
        : ""
    }
      ${
      this._confirmRestore
        ? this._t(
          '<p class="notice" role="alert">Den gesicherten Stand vor dem Speichern an die Heizung zurückschreiben? Die Sicherung bleibt bei einem Fehler erhalten.</p><div class="toolbar"><button class="action primary" type="button" data-action="confirm-restore">Ja, wiederherstellen</button><button class="action" type="button" data-action="cancel-restore">Jetzt nicht</button></div>',
        )
        : ""
    }
      ${
      this._confirmSave
        ? this._l`<p class="notice" role="alert">${
          draftChanges(this._draft).length
        } geänderte Slots aus dem gesamten Wochenentwurf jetzt an die Heizung übertragen?</p><div class="toolbar"><button class="action primary" type="button" data-action="confirm-save">Jetzt speichern</button><button class="action" type="button" data-action="cancel-save">Weiter bearbeiten</button></div>`
        : ""
    }`;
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
      ? this._l`${this._t(LABELS[DAYS.indexOf(slot.day)])} ${slot.time} · ${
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
        ? this._t(
          '<p class="notice">Ein vollständig leeres Programm wird nicht übertragen, da dessen Heizverhalten nicht eindeutig ist. Bitte mindestens einen Schaltpunkt beibehalten.</p>',
        )
        : ""
    }${
      this._draftError
        ? this._l`<p class="draft-error" role="alert">${
          escapeHtml(this._t(this._draftError))
        }</p>`
        : ""
    }`;
  }

  _draftPanel(blocked) {
    const changes = draftChanges(this._draft);
    return this._l`<section class="draft-area" aria-label="Schaltzeitenentwurf">
      <p class="hint">Tagesbalken anklicken, um Heizzeiten im Tagesdialog zu bearbeiten. Apply ändert nur den Entwurf.</p>
      ${
      blocked
        ? this._l`<p class="notice" role="status">${
          escapeHtml(this._t(blocked))
        }</p>`
        : ""
    }
      ${this._dialogDay === null ? this._draftMessages() : ""}
      <details data-changes ${
      this._changesOpen ? "open" : ""
    }><summary>Ungespeicherte Änderungen · ${changes.length}</summary>
        ${
      changes.length
        ? this._l`<ul class="changes">${
          changes.map(({ before, after }) =>
            this._l`<li>${escapeHtml(this._pointLabel(before))} → <strong>${
              escapeHtml(this._pointLabel(after))
            }</strong></li>`
          ).join("")
        }</ul>`
        : this._t('<p class="hint">Noch keine Änderungen.</p>')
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
    const rows = intervals.map((interval, intervalIndex) => {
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
        return this
          ._l`<div class="heating-row"><button class="period-row" type="button" data-action="period-edit" data-index="${periodIndex}" ${disabled} aria-label="Heizzeit ${
          formatMinute(period.start)
        } bis ${formatMinute(period.end)} bearbeiten"><span>${
          formatMinute(period.start)
        } – ${
          formatMinute(period.end)
        }</span><span class="phase on">Heizzeit · Bearbeiten</span></button><button class="action period-delete" type="button" data-action="period-remove" data-index="${periodIndex}" ${disabled} aria-label="Heizzeit ${
          formatMinute(period.start)
        } bis ${formatMinute(period.end)} löschen">Löschen</button></div>`;
      }
      return this
        ._l`<button class="period-row" type="button" data-action="period-add" data-index="${intervalIndex}" ${disabled} aria-label="Zeitraum im Bereich ${
        formatMinute(interval.start)
      } bis ${formatMinute(interval.end)} anlegen"><span>${
        formatMinute(interval.start)
      } – ${
        formatMinute(interval.end)
      }</span><span class="phase">Absenkzeit · + Zeitraum</span></button>`;
    }).join("");
    return this
      ._l`<dialog class="day-dialog" aria-labelledby="rc30-day-title"><div class="dialog-shell">
      <header class="dialog-header"><h2 id="rc30-day-title">${
      this._t(LABELS[day])
    } · Heizzeiten</h2><button class="action" type="button" data-action="discard" aria-label="Editor schließen">✕</button></header>
      <div class="dialog-body"><div class="day-tabs" aria-label="Wochentag">${
      DAYS.map((_, index) =>
        this
          ._l`<button class="action day-tab" type="button" data-action="day" data-index="${index}" aria-pressed="${
          day === index
        }" aria-label="${this._t(LABELS[index])}${
          dirtyDays[index] ? this._t(", ungespeicherte Änderungen") : ""
        }">${this._t(LABELS[index]).slice(0, 2)}${
          dirtyDays[index] ? " •" : ""
        }</button>`
      ).join("")
    }</div>
        <p class="hint">Entwurf · ${
      escapeHtml(this._draft.base.schedule_program)
    } · ${
      42 - attrs.free_slots
    }/42 Slots belegt. Änderungen werden noch nicht an die Heizung übertragen.</p>
        ${
      blocked
        ? this._l`<p class="notice" role="status">${
          escapeHtml(this._t(blocked))
        }</p>`
        : ""
    }
        <div class="dialog-status">Aktuelle Uhrzeit: ${
      formatMinute(clock.minute)
    }</div>
        <div class="scale" style="margin-left:0" aria-hidden="true">${
      [0, 6, 12, 18, 24].map((hour) =>
        this._l`<span class="tick" style="left:${hour / 24 * 100}%">${
          String(hour).padStart(2, "0")
        }</span>`
      ).join("")
    }</div>
        <div class="dialog-track" aria-label="Tagesvorschau">${
      periods.map((period, index) =>
        this
          ._l`<button type="button" class="segment" data-action="period-edit" data-index="${index}" ${disabled} style="left:${
          period.start / DAY_MINUTES * 100
        }%;width:${
          (period.end - period.start) / DAY_MINUTES * 100
        }%" aria-label="Heizzeit ${formatMinute(period.start)} bis ${
          formatMinute(period.end)
        } bearbeiten"></button>`
      ).join("")
    }<span class="now" style="left:${
      Math.min(clock.minute / DAY_MINUTES * 100, 99.8)
    }%" aria-hidden="true"></span></div>
        ${this._draftMessages()}
        ${this._saveMessages()}
        ${
      !week.days.length
        ? this._t(
          '<p class="notice">Noch keine Schaltpunkte vorhanden. Du kannst eine erste Heizzeit als Entwurf anlegen.</p>',
        )
        : ""
    }
        ${this._copyForm ? this._copyFormMarkup(disabled) : ""}
        ${rows}
        <div class="toolbar"><button class="action" type="button" data-action="copy-day" ${disabled}>Tag kopieren …</button><button class="action primary" type="button" data-action="period-add" ${
      blocked ? "disabled" : ""
    }>+ Zeitraum</button><button class="action" type="button" data-action="undo" ${
      blocked || !this._history.length ? "disabled" : ""
    }>Rückgängig</button></div>
      </div><footer class="dialog-footer">${this._programControls()}${this._refreshButton()}<div class="toolbar"><button class="action" type="button" data-action="preview">Wochenvorschau</button><button class="action" type="button" data-action="discard">Cancel</button>${this._saveButton()}</div>${this._saveHint()}</footer>
    </div></dialog>`;
  }

  _copyFormMarkup(disabled) {
    const { source, targets } = this._copyForm;
    return this._l`<section class="point-form"><h3>${
      this._t(LABELS[source])
    } kopieren</h3><p class="hint">Ersetzt Heiz- und Absenkzeiten der ausgewählten Zieltage. Apply übernimmt die Kopie nur in den Wochenentwurf.</p><div class="day-tabs">${
      DAYS.map((_, day) =>
        this._l`<label><input type="checkbox" data-copy-day="${day}" ${
          day === source || disabled ? "disabled" : ""
        } ${targets.includes(day) ? "checked" : ""}>${
          this._t(LABELS[day]).slice(0, 2)
        }</label>`
      ).join("")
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
    }<label>Von<input type="text" inputmode="numeric" maxlength="5" data-point-field="from" value="${
      escapeHtml(point.from)
    }" required ${disabled}></label><label>Bis<input type="text" inputmode="numeric" maxlength="5" data-point-field="to" value="${
      escapeHtml(point.to)
    }" required ${disabled}></label></div><p class="hint">10-Minuten-Schritte · Ende bis 24:00</p><div class="toolbar"><button class="action primary" type="submit" ${disabled}>Apply</button><button class="action" type="button" data-action="cancel-point">Cancel</button>${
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
      [0, 6, 12, 18, 24].map((hour) =>
        this._l`<span class="tick" style="left:${hour / 24 * 100}%">${
          String(hour).padStart(2, "0")
        }</span>`
      ).join("")
    }</div>
      ${
      week.days.map((day, index) => {
        const heating = day.intervals.filter((interval) =>
          interval.mode === "on"
        );
        const ranges = heating.map((interval) =>
          this._l`${formatMinute(interval.start)}–${formatMinute(interval.end)}`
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
          heating.map((interval) =>
            this._l`<span class="segment" style="left:${
              interval.start / DAY_MINUTES * 100
            }%;width:${
              (interval.end - interval.start) / DAY_MINUTES * 100
            }%"></span>`
          ).join("")
        }${
          [6, 12, 18].map((hour) =>
            this._l`<span class="gridline" style="left:${
              hour / 24 * 100
            }%"></span>`
          ).join("")
        }${
          clock?.day === index
            ? this._l`<span class="now" style="left:${
              Math.min(clock.minute / DAY_MINUTES * 100, 99.8)
            }%"></span>`
            : ""
        }</span>
          </button>
          </div>`;
      }).join("")
    }
      <p class="hint">Tagesbalken antippen zum Bearbeiten. Angezeigt werden die programmierten Heiz- und Absenkzeiten.</p>`;
  }
}

class BuderusRc30ScheduleEditor extends ElementBase {
  _language() {
    return resolveLanguage(this._config?.language, this._hass?.language);
  }
  _t(text) {
    return translate(text, this._language());
  }
  _l(strings, ...values) {
    return localizedTemplate(this._language(), strings, ...values);
  }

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
    this.shadowRoot.innerHTML = this._l`<style>
      label { display:block; margin:16px 0; font-size:14px; }
      input,select { display:block; width:100%; box-sizing:border-box; margin-top:8px;
        padding:12px; border:1px solid var(--divider-color,#aaa); border-radius:6px;
        background:var(--card-background-color,#fff); color:var(--primary-text-color,#222); font:inherit; }
      p { font-size:13px; color:var(--secondary-text-color,#666); line-height:1.6; }
    </style><label>Programmsensor<select data-field="entity">
      <option value="">Automatisch erkennen (genau ein Sensor)</option>
      ${
      candidates.map(([id, state]) =>
        this._l`<option value="${escapeHtml(id)}" ${
          this._config.entity === id ? "selected" : ""
        }>${escapeHtml(state.attributes.friendly_name ?? id)}</option>`
      ).join("")
    }
      </select></label><label>Titel<input data-field="title" type="text"
        value="${
      escapeHtml(this._config.title ?? "")
    }" placeholder="Wochenprogramm"></label>
      <label>${
      this._t("Sprache")
    }<select data-field="language"><option value="auto" ${
      !this._config.language || this._config.language === "auto"
        ? "selected"
        : ""
    }>${this._t("Automatisch (Home Assistant)")}</option>${
      Object.keys(translations).map((language) =>
        this._l`<option value="${language}" ${
          this._config.language === language ? "selected" : ""
        }>${
          new Intl.DisplayNames([language], { type: "language" }).of(language)
        }</option>`
      ).join("")
    }</select></label>
      <p>Die Karte liest die vorhandenen Sensorattribute. Sie verändert keine Schaltzeiten.</p>`;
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
