/** Pure schedule validation and atomic local edits; no DOM or network access. */
export const DAYS = ["mo", "tu", "we", "th", "fr", "sa", "su"];
export const LABELS = [
  "Montag",
  "Dienstag",
  "Mittwoch",
  "Donnerstag",
  "Freitag",
  "Samstag",
  "Sonntag",
];
export const DAY_MINUTES = 1440;
const WEEK_MINUTES = 7 * DAY_MINUTES;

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
    if (
      typeof slot.slot !== "string" || slot.slot.length !== 2 ||
      !/^[0-9]{2}$/.test(slot.slot)
    ) {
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
      typeof slot.time !== "string" || slot.time.length !== 5 ||
      !/^[0-9]{2}:[0-9]{2}$/.test(slot.time)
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
  if (
    typeof value !== "string" || value.length !== 5 ||
    !/^[0-9]{2}:[0-9]{2}$/.test(value)
  ) {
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
