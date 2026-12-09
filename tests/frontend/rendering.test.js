/** Exercise the shared HTML boundary with hostile text and nested markup. */
import {
  joinHtml,
  localizedHtml,
  raw,
  setHtml,
} from "../../custom_components/buderus_rc30/www/rendering.js";
const html = (strings, ...values) => localizedHtml("de", strings, ...values);
function assert(value, message) {
  if (!value) throw new Error(message);
}
Deno.test("ordinary values are escaped in text and quoted attributes by default", () => {
  const attack = '"><img src=x onerror=alert(1)>';
  const result = String(html`<p title="${attack}">${attack}</p>`);
  assert(!result.includes("<img"), "Text became an element");
  assert(!result.includes('title="">'), "Value escaped its quoted attribute");
  assert(
    result.includes("&quot;&gt;&lt;img"),
    "Special characters were not encoded",
  );
});
Deno.test("only explicit markup survives composition and joins escape ordinary entries", () => {
  const result = html`<section>${
    joinHtml([html`<b>${"<x>"}</b>`, "<img src=x>"])
  }${raw("<hr>")}</section>`;
  assert(
    String(result) ===
      "<section><b>&lt;x&gt;</b>&lt;img src=x&gt;<hr></section>",
    "Markup composition bypassed escaping",
  );
  const spoof = {
    toString() {
      return "<script>alert(1)</script>";
    },
  };
  assert(
    !String(html`${spoof}`).includes("<script>"),
    "An unmarked object impersonated safe HTML",
  );
});
Deno.test("the HTML sink refuses raw strings and inserts branded markup as a string", () => {
  const root = {};
  let refused = false;
  try {
    setHtml(root, "<img src=x>");
  } catch {
    refused = true;
  }
  assert(
    refused && root.innerHTML === undefined,
    "Raw string reached the sink",
  );
  setHtml(root, html`<p>${"&<>\"'"}</p>`);
  assert(
    root.innerHTML === "<p>&amp;&lt;&gt;&quot;&#39;</p>",
    "Value was not encoded exactly once",
  );
});
Deno.test("localized HTML encodes interpolations after translating static phrases", () => {
  const result = String(
    localizedHtml("en", ["<p>Heizzeit ", "</p>"], "<img src=x>"),
  );
  assert(
    result === "<p>Heating period &lt;img src=x&gt;</p>",
    "Localization bypassed HTML encoding",
  );
});
