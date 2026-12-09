/** Source-key catalogs for the card. Only static UI fragments are translated. */
export const translations = {
  de: {},
  en: {
    "RC30-Werkprogramme": "RC30 factory programs",
    "Kein Heizprogrammsensor ausgewählt.":
      "Select an EMS-ESP program entity to follow it.",
    "Gemeldetes Programm · ": "Reported program · ",
    "Eigenprogramm (own 1) ausgewählt.": "Custom program (own 1) selected.",
    "Neues Eigenprogramm anlegen (new).": "Create a custom program (new).",
    "Kein bekanntes Werkprogramm gemeldet.":
      "No recognized factory program reported.",
    "Anzeige": "View",
    "Gemeldetem Programm folgen": "Follow reported program",
    "Vorschau der Tagbetriebszeiten": "Daytime schedule preview",
    "Tagbetriebszeiten": "Daytime schedule",
    "Wähle ein Werkprogramm für die Vorschau.":
      "Choose a factory program to preview.",
    "Werkseinstellungen laut RC30-Handbuch":
      "Factory settings from the RC30 manual",
    "konnte nicht vollständig gelesen werden. Der bisherige Wochenplan bleibt angezeigt. Details stehen im Home-Assistant-Protokoll.":
      "could not be read completely. The previous schedule remains visible. See the Home Assistant logs for details.",
    "Wochenentwurf speichern?": "Save weekly draft?",
    "Wochenplan wird überprüft …": "Verifying schedule …",
    "Aktueller Wochenplan wird gelesen …": "Reading current schedule …",
    "Speicherstatus wird geprüft …": "Checking save status …",
    "Speicherergebnis": "Save result",
    "Slots übertragen.": "slots transferred.",
    "Schließen": "Close",
    "Das Kopieren würde die Grenze von 42 Schaltpunkten überschreiten. Bitte weniger Zieltage auswählen oder zuerst Zeiträume entfernen.":
      "Copying would exceed 42 switching points. Select fewer target days or remove periods first.",
    "leer": "empty",
    "unbekannt": "unknown",
    "Wochenprogramm": "Weekly schedule",
    "Wochenübersicht": "Week overview",
    "Heizkreis 1": "Heating circuit 1",
    "Heizzeiten bearbeiten": "Edit schedule",
    "Heizzeiten": "Heating periods",
    "Heizzeit entfernen?": "Delete heating period?",
    "Heizzeit ändern": "Edit heating period",
    "Heizzeit": "Heating period",
    "Absenkzeit": "Setback period",
    "Löschen": "Delete",
    "löschen": "delete",
    "Bearbeiten": "Edit",
    "bearbeiten": "edit",
    "anlegen": "add",
    "Tag kopieren …": "Copy day …",
    "Tag bearbeiten": "Edit day",
    "kopieren": "copy",
    "Alle anderen Tage": "All other days",
    "Mo–Fr": "Mon–Fri",
    "Tage": "days",
    "Zeitraum": "period",
    "Neuer Zeitraum": "New period",
    "Art": "Type",
    "Von": "From",
    "Bis": "To",
    "bis": "to",
    "Rückgängig": "Undo",
    "Wochenvorschau": "Week preview",
    "Weiter bearbeiten": "Keep editing",
    "Änderungen verwerfen?": "Discard changes?",
    "Änderungen verwerfen": "Discard changes",
    "Eingabe verwerfen?": "Discard input?",
    "Eingabe verwerfen": "Discard input",
    "Ungespeicherte Änderungen verwerfen? Sie werden nicht gespeichert.":
      "Discard unsaved changes? They will not be saved.",
    "Diese Eingabe wurde noch nicht mit Apply bestätigt. Eingabe verwerfen?":
      "This input has not been applied yet. Discard it?",
    "Ungespeicherte Änderungen": "Unsaved changes",
    "ungespeicherte Änderungen": "unsaved changes",
    "Entwurfsvorschau – Änderungen sind nur in dieser Karte vorgemerkt. Das Heizungsprogramm bleibt unverändert.":
      "Draft preview – changes are held only in this card. The heating schedule is unchanged.",
    "Entwurf": "Draft",
    "Bereit zum Speichern. Apply bleibt lokal; Save überträgt den Wochenentwurf.":
      "Ready to save. Apply stays local; Save transfers the weekly draft.",
    "Bereit zum Speichern.": "Ready to save.",
    "Save gesperrt:": "Save unavailable:",
    "Zuerst die offene Rückfrage beantworten.":
      "Please answer the open confirmation first.",
    "Zuerst eine Heizzeit bearbeiten und mit Apply bestätigen.":
      "Edit a heating period and confirm it with Apply first.",
    "Die offene Eingabe zuerst mit Apply bestätigen oder mit Cancel verwerfen.":
      "Confirm the current input with Apply or discard it with Cancel first.",
    "Alle bestätigten Änderungen an die Heizung übertragen":
      "Send all applied changes to the heating controller",
    "10-Minuten-Schritte · Ende bis 24:00": "10-minute steps · end up to 24:00",
    "Aktuelle Uhrzeit:": "Current time:",
    "Aktualisieren": "Refresh",
    "Wird aktualisiert …": "Refreshing …",
    "Zuletzt geprüft": "Last verified",
    "Zuletzt": "Last reported",
    "aktiv": "active",
    "Angezeigt wird": "Showing",
    "Zuletzt gemeldetes aktives Programm:": "Last reported active program:",
    "gespeichertes Programm": "stored program",
    "Slots belegt": "slots used",
    "frei": "free",
    "Zeitzone": "Time zone",
    "Karte": "Card",
    "Programmsensor": "Schedule sensor",
    "Programmspeicher": "Schedule bank",
    "Programme prüfen": "Check programs",
    "Auswahl für diese Einrichtung; aktiviert kein Heizungsprogramm.":
      "Selection for this integration entry; does not activate a heating program.",
    "Zwei getrennte Programmspeicher mit je 42 Slots verfügbar.":
      "Two separate schedule banks with 42 slots each are available.",
    "Kein zweiter beschreibbarer Programmspeicher verfügbar.":
      "No second writable schedule bank is available.",
    "Programmspeicher konnten nicht geprüft werden. Es wurde kein Programm aktiviert.":
      "Schedule banks could not be checked. No program was activated.",
    "Programmspeicher nicht gewechselt. Bitte laufende Vorgänge oder eine ausstehende Wiederherstellung prüfen.":
      "Schedule bank was not changed. Check for running operations or a pending recovery.",
    "zum Anzeigen und Bearbeiten ausgewählt. Das aktive Heizungsprogramm bleibt unverändert.":
      "selected for viewing and editing. The active heating program is unchanged.",
    "Ersetzt Heiz- und Absenkzeiten der ausgewählten Zieltage. Apply übernimmt die Kopie nur in den Wochenentwurf.":
      "Replaces heating and setback periods on the selected target days. Apply copies only into the weekly draft.",
    "Tagesbalken anklicken, um Heizzeiten im Tagesdialog zu bearbeiten. Apply ändert nur den Entwurf.":
      "Click a day bar to edit its periods. Apply changes only the draft.",
    "Tagesbalken antippen zum Bearbeiten. Angezeigt werden die programmierten Heiz- und Absenkzeiten.":
      "Tap a day bar to edit. Bars show scheduled heating and setback periods.",
    "Änderungen werden noch nicht an die Heizung übertragen.":
      "Changes have not yet been sent to the heating controller.",
    "Keine geänderten Schaltpunkte. Eine Änderung zuerst mit Apply bestätigen.":
      "No changed switching points. Confirm a change with Apply first.",
    "Noch keine Änderungen.": "No changes yet.",
    "Noch keine Schaltpunkte vorhanden. Du kannst eine erste Heizzeit als Entwurf anlegen.":
      "No switching points yet. You can add the first heating period to the draft.",
    "Keine Schaltpunkte vorhanden. Daraus lässt sich keine Heizphase ableiten.":
      "No switching points. A heating phase cannot be inferred.",
    "Keine Heizzeit": "No heating period",
    "Ein vollständig leeres Programm wird nicht übertragen, da dessen Heizverhalten nicht eindeutig ist. Bitte mindestens einen Schaltpunkt beibehalten.":
      "A completely empty program cannot be sent because its heating behavior is ambiguous. Keep at least one switching point.",
    "Ein vollständig leeres Programm wird nicht übertragen.":
      "A completely empty program cannot be sent.",
    "Gespeicherter Wochenplan. Keine automatischen Abfragen. Änderungen direkt am RC30 werden erst beim Aktualisieren erkannt; vor Save wird frisch gelesen.":
      "Stored weekly schedule. No automatic polling. Changes made directly on the RC30 appear after Refresh; Save reads a fresh copy first.",
    "Nach dem Update Home Assistant neu starten. Das Abschalten automatischer Abfragen wurde vom Backend noch nicht bestätigt.":
      "Restart Home Assistant after updating. The backend has not yet confirmed that automatic polling is disabled.",
    "Nach dem Update Home Assistant neu starten, damit der gespeicherte Plan ohne automatische Abfragen verwendet wird.":
      "Restart Home Assistant after updating to use the stored plan without automatic polling.",
    "Der letzte Abruf oder die Abschlussprüfung ist fehlgeschlagen. Angezeigt wird weiterhin der letzte vollständig gelesene Stand.":
      "The last read or final verification failed. The last fully verified schedule is still displayed.",
    "Der Plan konnte nicht dauerhaft gespeichert werden. Nach einem Neustart kann der gespeicherte Stand älter sein.":
      "The plan could not be stored persistently. After restarting, the stored copy may be older.",
    "Der Wochenplan wurde vollständig neu gelesen. Dein Entwurf bleibt erhalten.":
      "The weekly schedule was fully refreshed. Your draft is preserved.",
    "Aktualisierung nicht bestätigt. Der gespeicherte Plan und dein Entwurf bleiben erhalten. Bei einer unterbrochenen Verbindung kann der Abruf in Home Assistant noch laufen.":
      "Refresh was not confirmed. The stored plan and your draft are preserved. If the connection was interrupted, Home Assistant may still be reading.",
    "Speichern erfordert ein Home-Assistant-Administratorkonto.":
      "Saving requires a Home Assistant administrator account.",
    "Die Verbindung zu Home Assistant fehlt. Bitte die Seite neu laden.":
      "The Home Assistant connection is missing. Reload the page.",
    "Der Wochenplan wird gerade neu gelesen.":
      "The weekly schedule is being refreshed.",
    "Der Schreibdienst ist noch nicht geladen. Nach dem Integrationsupdate Home Assistant neu starten.":
      "The save service is not loaded yet. Restart Home Assistant after updating the integration.",
    "Der Speicherstatus wird geladen.": "Loading save status.",
    "Der Speicherstatus ist nicht erreichbar. Verbindung prüfen und Status erneut laden.":
      "Save status is unavailable. Check the connection and reload the status.",
    "Speicherstatus nicht erreichbar. Bitte Verbindung und installierte Integrationsversion prüfen.":
      "Save status is unavailable. Check your connection and installed integration version.",
    "Speicherstatus erneut laden": "Reload save status",
    "Ein Speichervorgang läuft oder sein Ergebnis ist noch unklar.":
      "A save is running or its outcome is still uncertain.",
    "Ein früherer Vorgang benötigt eine Entscheidung zur Wiederherstellung.":
      "A previous operation needs a recovery decision.",
    "Speicherung läuft. Bitte warten.": "Saving. Please wait.",
    "Speicherung läuft oder wird geprüft": "Saving or verifying",
    "Slots übertragen. Bei Verbindungsabbruch läuft der Vorgang in Home Assistant weiter. Nicht anderweitig bearbeiten.":
      "slots transferred. If the connection drops, the operation continues in Home Assistant. Do not edit elsewhere.",
    "Antwort fehlt. Der gespeicherte Vorgangsstatus wird abgefragt; es wird nicht erneut geschrieben.":
      "Response missing. Checking the stored operation status; writes will not be repeated.",
    "Gespeichert und vollständig geprüft.": "Saved and fully verified.",
    "Der vorherige Stand wurde wiederhergestellt und vollständig geprüft. Ein vorhandener Entwurf bleibt lokal erhalten.":
      "The previous schedule was restored and fully verified. Any existing draft remains local.",
    "Vorherigen Stand wiederherstellen …": "Restore previous schedule …",
    "Den gesicherten Stand vor dem Speichern an die Heizung zurückschreiben? Die Sicherung bleibt bei einem Fehler erhalten.":
      "Restore the backup made before saving to the heating controller? The backup is retained if an error occurs.",
    "Ja, wiederherstellen": "Yes, restore",
    "Jetzt nicht": "Not now",
    "Jetzt speichern": "Save now",
    "geänderte Slots aus dem gesamten Wochenentwurf jetzt an die Heizung übertragen?":
      "changed slots from the weekly draft to the heating controller now?",
    "Das Programm wurde inzwischen geändert. Bitte den Entwurf verwerfen und auf der aktuellen Grundlage neu bearbeiten.":
      "The schedule has changed. Discard the draft and edit the latest version.",
    "Das aktive Programm oder der Programmspeicher hat sich geändert. Bitte aktualisieren. Es wird nichts weiter geschrieben.":
      "The active program or schedule bank has changed. Refresh first. No further writes will be sent.",
    "Das Programm wurde seit dem Fehler anderweitig geändert. Die Wiederherstellung ist zum Schutz dieser Änderungen gesperrt.":
      "The schedule was changed elsewhere after the failure. Restore is blocked to protect those changes.",
    "Die Sicherung konnte nicht zuverlässig gespeichert werden.":
      "The backup could not be stored reliably.",
    "Die Übertragung ist fehlgeschlagen. Einzelne Änderungen können bereits übernommen worden sein.":
      "The transfer failed. Some changes may already have been applied.",
    "Das Ergebnis konnte nicht vollständig gelesen und geprüft werden.":
      "The result could not be fully read and verified.",
    "Das gelesene Programm stimmt nicht vollständig mit dem gewünschten Stand überein.":
      "The read-back schedule does not fully match the requested plan.",
    "Der Vorgang wurde unterbrochen. Die Sicherung ist erhalten.":
      "The operation was interrupted. The backup is preserved.",
    "Die Wiederherstellung konnte nicht bestätigt werden. Die Sicherung bleibt erhalten.":
      "Restore could not be confirmed. The backup is preserved.",
    "Die Sicherung ist ungültig. Eine automatische Wiederherstellung ist gesperrt.":
      "The backup is invalid. Automatic restore is blocked.",
    "Der Vorgang konnte nicht abgeschlossen werden. Bitte den aktuellen Stand prüfen.":
      "The operation could not be completed. Check the current schedule.",
    "Home Assistant verweigert den Zugriff auf den Schreibdienst. Bitte mit einem Administratorkonto neu anmelden.":
      "Home Assistant denied access to the save service. Sign in with an administrator account.",
    "Die RC30-Integration ist noch nicht vollständig geladen.":
      "The RC30 integration is not fully loaded yet.",
    "Der ausgewählte Sensor ist kein registrierter RC30-Programmsensor.":
      "The selected sensor is not a registered RC30 schedule sensor.",
    "Der Programmsensor hat gewechselt. Bitte den Entwurf verwerfen.":
      "The schedule sensor changed. Discard the draft.",
    "Der Programmsensor hat gewechselt. Bitte den Entwurf neu beginnen.":
      "The schedule sensor changed. Start a new draft.",
    "Bitte den Entwurf verwerfen, bevor der Sensor gewechselt wird.":
      "Discard the draft before changing the sensor.",
    "Bitte einen RC30-Programmsensor auswählen.":
      "Select an RC30 schedule sensor.",
    "Der Titel muss Text sein.": "The title must be text.",
    "Der ausgewählte Sensor wurde nicht gefunden.":
      "The selected sensor was not found.",
    "Programmdaten sind derzeit nicht verfügbar. Bitte die Integration prüfen.":
      "Schedule data is unavailable. Check the integration.",
    "Der Zeitstempel des Abrufs fehlt.":
      "The verification timestamp is missing.",
    "Live-Daten fehlen. Die Bearbeitung ist pausiert; dein Entwurf bleibt erhalten.":
      "Live data is unavailable. Editing is paused; your draft is preserved.",
    "Live-Daten sind nicht verfügbar. Der Entwurf bleibt erhalten.":
      "Live data is unavailable. Your draft is preserved.",
    "Live-Daten sind ungültig. Der Entwurf bleibt erhalten.":
      "Live data is invalid. Your draft is preserved.",
    "Ein aktueller verifizierter Abruf wird benötigt. Der Entwurf bleibt erhalten.":
      "A current verified snapshot is required. Your draft is preserved.",
    "Das Heizungsprogramm hat sich seit Entwurfsbeginn geändert. Bitte den Entwurf verwerfen und neu beginnen.":
      "The schedule has changed since this draft was started. Discard the draft and start again.",
    "Der Sensor enthält kein vollständiges HC1-Programm mit 42 Slots.":
      "The sensor does not contain a complete HC1 schedule with 42 slots.",
    "Ungültige Slotnummer.": "Invalid slot number.",
    "Doppelte oder ungültige Slotnummer.": "Duplicate or invalid slot number.",
    "Ein leerer Slot enthält widersprüchliche Daten.":
      "An empty slot contains conflicting data.",
    "Nicht unterstützter Schaltpunkt.": "Unsupported switching point.",
    "Ungültige Schaltzeit.": "Invalid switching time.",
    "Slotanzahl und Sensorzustand stimmen nicht überein.":
      "Slot count does not match the sensor state.",
    "Widersprüchliche Schaltpunkte zur selben Zeit.":
      "Conflicting switching points at the same time.",
    "Kein Schaltpunkt ausgewählt.": "No switching point selected.",
    "Ungültiger Schaltpunkt.": "Invalid switching point.",
    "Schaltpunkt nicht gefunden.": "Switching point not found.",
    "Dieser Slot ist bereits leer.": "This slot is already empty.",
    "Ungültiger Tag.": "Invalid day.",
    "Bitte eine Uhrzeit als HH:MM eingeben.": "Enter a time as HH:MM.",
    "Zeitraum nicht gefunden.": "Period not found.",
    "Kein Zeitraum ausgewählt.": "No period selected.",
    "Heizzeiten dürfen sich nicht überschneiden.":
      "Heating periods must not overlap.",
    "Bitte Heizzeit oder Absenkzeit auswählen.":
      "Select a heating or setback period.",
    "Die Änderung würde einen anderen Tag beeinflussen.":
      "The change would affect another day.",
    "Bitte gültige Zieltage auswählen.": "Select valid target days.",
    "Zuerst einen Tagesplan anlegen.": "Create a day schedule first.",
    "Die Tageskopie würde unerwartete Zeiten verändern.":
      "Copying the day would change unexpected periods.",
    "Ungültige Zeitraum-Eingabe.": "Invalid period input.",
    "Automatisch erkennen (genau ein Sensor)":
      "Detect automatically (exactly one sensor)",
    "Titel": "Title",
    "Editor schließen": "Close editor",
    "Sprache": "Language",
    "Automatisch (Home Assistant)": "Automatic (Home Assistant)",
    "Die Karte liest die vorhandenen Sensorattribute. Sie verändert keine Schaltzeiten.":
      "Apply changes only the local draft. Save transfers it to the heating controller.",
    "Montag": "Monday",
    "Dienstag": "Tuesday",
    "Mittwoch": "Wednesday",
    "Donnerstag": "Thursday",
    "Freitag": "Friday",
    "Samstag": "Saturday",
    "Sonntag": "Sunday",
    "Alle 42 Slots sind belegt. Zuerst einen Schaltpunkt löschen.":
      "All 42 slots are occupied. Delete a switching point first.",
    "Bitte 10-Minuten-Schritte zwischen 00:00 und 24:00 verwenden.":
      "Use 10-minute steps between 00:00 and 24:00.",
    "Das Ende muss nach dem Beginn liegen. Über Mitternacht bitte beide Tage bearbeiten.":
      "The end must be after the start. Edit both days for periods crossing midnight.",
    "Für diesen Zeitraum reichen die 42 Slots nicht aus. Bitte zuerst einen Zeitraum entfernen.":
      "This period would exceed 42 slots. Remove another period first.",
    "Die Tagesvorschau konnte nicht eindeutig erstellt werden.":
      "The day preview could not be calculated unambiguously.",
    "Für diese Tageskopie reichen die 42 Slots nicht aus. Bitte weniger Zieltage auswählen oder zuerst Zeiträume entfernen.":
      "This day copy would exceed 42 slots. Select fewer target days or remove periods first.",
    "Mehrere RC30-Sensoren gefunden. Bitte im Karteneditor einen auswählen.":
      "Multiple RC30 sensors found. Select one in the card editor.",
    "Kein RC30-Programmsensor gefunden. Bitte im Karteneditor einen auswählen.":
      "No RC30 schedule sensor found. Select one in the card editor.",
  },
};

export function resolveLanguage(configured, homeAssistantLanguage) {
  const requested = configured && configured !== "auto"
    ? configured
    : homeAssistantLanguage ?? "de";
  const base = String(requested).toLowerCase().split(/[-_]/)[0];
  return Object.hasOwn(translations, base) ? base : "en";
}

const matchers = new Map();
export function translate(text, language) {
  if (typeof text !== "string") return text;
  const catalog = translations[language] ?? translations.en;
  if (!Object.keys(catalog).length) return text;
  if (Object.hasOwn(catalog, text)) return catalog[text];
  let matcher = matchers.get(language);
  if (!matcher) {
    const escaped = Object.keys(catalog).sort((a, b) => b.length - a.length)
      .map((key) => key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    matcher = new RegExp(
      `(?<![\\p{L}\\p{N}_])(?:${escaped.join("|")})(?![\\p{L}\\p{N}_])`,
      "gu",
    );
    matchers.set(language, matcher);
  }
  return text.replace(matcher, (key) => catalog[key]);
}

/** Never translate interpolated values such as user titles or gateway data. */
export function localizedTemplate(language, strings, ...values) {
  return strings.reduce(
    (result, part, index) =>
      result + translate(part, language) +
      (index < values.length ? values[index] : ""),
    "",
  );
}
