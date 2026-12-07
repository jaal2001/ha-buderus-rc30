/** Verify static translations and interpolation boundaries without a browser. */
import {
  localizedTemplate,
  resolveLanguage,
  translate,
} from "../../custom_components/buderus_rc30/www/localization.js";
function equal(actual, expected) {
  if (actual !== expected) {
    throw new Error(`Expected ${expected}, got ${actual}`);
  }
}
Deno.test("language selection honors explicit choice, HA locale and English fallback", () => {
  equal(resolveLanguage("auto", "de-DE"), "de");
  equal(resolveLanguage(undefined, "en-GB"), "en");
  equal(resolveLanguage("de", "en"), "de");
  equal(resolveLanguage(undefined, "fr-FR"), "en");
  equal(translate("Änderungen verwerfen?", "en"), "Discard changes?");
  equal(translate("Änderungen verwerfen?", "de"), "Änderungen verwerfen?");
});
Deno.test("translation matches static phrases without rewriting interpolated values", () => {
  equal(
    localizedTemplate(
      "en",
      ["<p>Heizzeit ", " bis ", " löschen</p>"],
      "Heizzeit",
      "09:00",
    ),
    "<p>Heating period Heizzeit to 09:00 delete</p>",
  );
  equal(translate("Karteikarte", "en"), "Karteikarte");
  equal(
    translate("<button>Heizzeit entfernen?</button>", "en"),
    "<button>Delete heating period?</button>",
  );
});

Deno.test("capacity rejection is localized without weakening its 42-point limit", () => {
  equal(
    translate(
      "Das Kopieren würde die Grenze von 42 Schaltpunkten überschreiten. Bitte weniger Zieltage auswählen oder zuerst Zeiträume entfernen.",
      "en",
    ),
    "Copying would exceed 42 switching points. Select fewer target days or remove periods first.",
  );
});
