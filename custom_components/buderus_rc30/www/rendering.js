/** Safe HTML is explicit; ordinary interpolations always remain data. */
import {
  localizedTemplate,
  resolveLanguage,
  translate,
} from "./localization.js?v=0.8.4";

class SafeHtml {
  #value;
  constructor(value) {
    this.#value = value;
  }
  toString() {
    return this.#value;
  }
}

export function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ],
  );
}

/** Only use for code-owned static markup/CSS, never gateway, state or form data. */
export function raw(value) {
  return new SafeHtml(String(value));
}

function htmlValue(value) {
  return value instanceof SafeHtml ? String(value) : escapeHtml(value);
}

export function localizedHtml(language, strings, ...values) {
  return raw(localizedTemplate(language, strings, ...values.map(htmlValue)));
}

/** Preserve markup identity across lists; unmarked entries are escaped. */
export function joinHtml(values) {
  return raw(values.map(htmlValue).join(""));
}

/** Centralize the only HTML sink and reject accidentally unmarked strings. */
export function setHtml(root, markup) {
  if (!(markup instanceof SafeHtml)) throw new TypeError("Safe HTML required");
  root.innerHTML = String(markup);
}

const ElementBase = globalThis.HTMLElement ?? class {};
export class LocalizedElement extends ElementBase {
  _language() {
    return resolveLanguage(this._config?.language, this._hass?.language);
  }
  _t(text) {
    return translate(text, this._language());
  }
  _text(strings, ...values) {
    return localizedTemplate(this._language(), strings, ...values);
  }
  _l(strings, ...values) {
    return localizedHtml(this._language(), strings, ...values);
  }
}
