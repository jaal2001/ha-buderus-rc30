# Security and code-quality review — 0.8.0

Date: 2026-12-07. Baseline: `f75c9b4` (merged release 0.7.0).
Scope: all integration Python modules, bundled JavaScript, tests, packaging and CI.
The external consultant's review was checked against that exact baseline.

This review did **not establish an unauthenticated write bypass or a currently
exploitable remote XSS path** in 0.7.0. It found lifecycle races and several
validation/maintenance weaknesses. The fixes below reduce those risks; they do
not constitute a guarantee that every vulnerability has been found.
No live heater, gateway credentials or private schedules were used.

## Findings and changes

| Finding | Assessment | Resolution in 0.8.0 |
| --- | --- | --- |
| Manual HTML encoding depended on every caller remembering it | Preventive security hardening. The reported `program` values were already allowlisted by `buildWeek`; a remote exploit through those values was not demonstrated. Raw form/notice interpolation remained a fragile pattern. | `rendering.js` encodes ordinary template values by default, including quoted attribute values. Nested markup has a private runtime brand. `joinHtml` preserves that brand while encoding unmarked entries; `raw()` is reserved for code-owned static CSS. `setHtml` is the sole `innerHTML` sink and rejects ordinary strings. Text/selector templates use `_text` separately. |
| Reload waited for writes but not an active manual read | Confirmed lifecycle/race defect, with moderate reliability impact. A replacement client could run while an old client still selected slots. Existing verification reduced the risk of accepting wrong slot data; this was not an authorization bypass. | Closing blocks new operations, then drains writes and all tracked reads, including metadata probes. Read accounting covers nested/manual and coordinator-triggered refreshes. The writer also checks closing/refreshing internally. |
| Concurrent metadata checks could outlive their entry or overlap context changes | Confirmed low-severity lifecycle weakness. Metadata itself does not mutate the heater. | Capability checks are single-flight and participate in the same read-drain accounting. |
| Automatic response decompression ran before the application body limit | Resource hardening against a hostile/misconfigured gateway; no observed attack. | Request identity encoding, disable automatic decompression and reject compressed responses before consuming their body. The 16 KiB bound no longer depends on pre-limit expansion. |
| Complete gateway reads did not reject mutually contradictory transitions before publication | Confirmed validation gap. Frontend and save-side decoding already rejected such plans, so this did not permit a conflicting target to be written. | A complete gateway pass now uses the same canonical slot decoder before it can become a verified snapshot. |
| Slot field serialization accepted arbitrary JSON types before rejecting the formatted result | Hardening; no successful command injection was demonstrated. Existing full-match serialization already restricted the command. | Reject incorrect types, day/mode values and time lengths before interpolation. Keep exact 42-slot, unique-index, occupancy, time-step, conflict and non-empty-target validation. |
| JavaScript end anchors accepted a final line terminator | Confirmed frontend/backend validation inconsistency, not a server-side write bypass. | Require canonical field lengths as well as the existing numeric patterns. |
| Registry ownership used a `_schedule` suffix test | Hardening. The registry was already trusted server-side, and ordinary entity-state forgery could not redirect writes. | Require the exact schedule unique ID belonging to the selected config entry. |
| The second reload during program-switch recovery could raise an unsanitized exception | Confirmed error-handling defect. | Handle both failed/false reload results, retain the previous options and return a stable `read_failed` error. Log only a fixed diagnostic message. |
| Key replacement always validated own 1, even when own 2 was selected | Confirmed correctness/traffic defect. | Validate the selected bank so setup can consume that verified snapshot instead of discarding it. |
| Broad writer exception handling hid unexpected programming failures | Confirmed observability weakness. Broad handling is still necessary to preserve uncertain recovery state after partial writes. | Log the unexpected exception **class**, without its message, credentials or response body; continue to expose only stable error codes and never retry writes automatically. |

## Write boundary: what remains enforced on the server

All six WebSocket commands require an authenticated Home Assistant administrator.
The registry owner and exact schedule ID select the real integration entry;
client-supplied hostnames, command paths and sensor attributes cannot redirect it.
Save/restore additionally require literal `confirmed: true` and the selected
program-bank context. The writer independently checks operation/lifecycle state,
recovery status, request identity, complete source and target plans, fresh
preflight identity/content and durable backup completion before the first write.
It writes only validated differences to a fixed switchtime endpoint, never to
`program`, and requires a complete post-write comparison for success.
Restore retains its separate consent, recorded-bank and external-change checks.

**A confirmation flag is not proof of a physical button click.** An authorized
administrator can construct a valid WebSocket command directly. This is the
intended API authority, not a way to bypass authentication, slot validation,
backup, preflight or recovery checks. Browser disabled states and Apply/Save
prompts protect interaction flow; they are not the security boundary. Protect
administrator sessions/tokens accordingly.

No SQL engine, shell command execution, `eval`, dynamic JavaScript compilation,
remote script loading, pickle or unsafe YAML deserialization exists in the
integration. XSS protections here cover HTML text and quoted attributes; they
must not be treated as URL/JavaScript/CSS sanitization. Dynamic URLs and event
handler source are not rendered. Selectors remain constrained to numbers or
fixed field names. Catalogs and `raw()` call sites are trusted repository code,
not user-editable network data.

## Transport and dependency limits

HTTPS with normal certificate verification was **already supported**. Redirects
remain disabled, gateway paths are fixed and response bodies are bounded to
16 KiB. No option disables TLS verification.

HTTP remains available because local gateways may require it. It exposes the
Bearer API key to anyone able to observe/intercept that traffic; possession of
the key grants its gateway permissions, potentially beyond this integration's
schedule operations. Network segmentation reduces exposure but does not encrypt
the link. A trusted HTTPS origin/reverse proxy can protect the HA-to-proxy leg;
the proxy-to-gateway leg also needs appropriate protection. Do not expose the
gateway or reverse proxy publicly. Arbitrary origins are an administrator-only
setup capability needed for private LAN gateways, not an untrusted public URL
fetch service.

The manifest installs **no separate runtime packages** and the frontend downloads
no external libraries. HTTP/validation packages belong to Home Assistant's
managed environment. The local review environment has aiohttp 3.14.5. Upstream
cookie advisories [GHSA-5pv8-vvhc-h7jv](https://github.com/aio-libs/aiohttp/security/advisories/GHSA-5pv8-vvhc-h7jv)
and [GHSA-6cjc-53gc-5rqm](https://github.com/aio-libs/aiohttp/security/advisories/GHSA-6cjc-53gc-5rqm)
list affected versions through 3.14.3 and fixes in 3.14.4. An installed user's
Home Assistant environment must be kept patched; this integration does not
replace or audit the entire core dependency tree. Those upstream reports are
not newly discovered vulnerabilities in this repository. API keys remain in HA
config-entry storage, and fallback schedules remain private HA storage files;
HA backups and the host filesystem still need protection.

## Quality assessment and external-review corrections

- The original 2,263-line card mixed model calculations, rendering, editor
  configuration and localized element helpers. Pure validation/atomic schedule
  edits now live in `schedule.js`; the visual editor is in `editor.js`; safe
  rendering and common localization methods live in `rendering.js`. The main
  card is 1,627 lines. Existing public helper exports remain compatible.
- Both frontend and backend retain one full preflight and one full verification
  per save, with no periodic schedule polling or extra per-slot readbacks.
- HTML is still rebuilt on a card render. Focus and scroll restoration remain
  necessary and regression-tested. An incremental DOM/state-machine rewrite
  remains a possible later optimization; no measured performance gain is claimed
  by the module split. Keeping that larger redesign outside a security release
  limits behavior changes.
- Home Assistant 2026.10 uses `probatio` in its WebSocket decorators and native
  config flows (including Hue/ESPHome). The integration's config flow now uses
  `probatio` too. This is verified against the installed framework, not inferred
  from package naming.
- Reconfigure-to-another-host remains unimplemented. Because the origin is the
  entry identity and backups are tied to that entry, adding it needs an explicit
  identity/backup migration design; it is not a security fix for this release.
- Home Assistant 2026.10 remains the declared minimum. Supporting older versions
  would require a separately tested compatibility design.
- The baseline history has **29 commits**, including feature commits retained
  by merge commits. The assertion that only one merge commit exists is incorrect
  for the full repository history; a shallow/single-commit view can hide it.

CI action implementations are pinned to verified full commit SHAs, including the
previously moving `v2`/`master` refs. Checkout does not persist Git credentials,
and workflow permissions remain `contents: read`. Tool downloads and Python test
dependencies are still maintained upstream; action pinning is not a claim of a
fully hermetic supply chain. Pins need deliberate updates.

## Verification

Regression coverage exercises automatic encoding, nested markup, hostile form
and notice values, schema/type/command injection attempts, exact entity ownership,
non-admin commands, stale bank requests, full-plan validation, backup-before-write,
restore conflicts, concurrent operations, unload/read draining and selected-bank
reauthentication. Existing frontend tests retain Apply/Save, modal, scrolling,
copy-day and 42-slot behavior. A release-cache test checks that every imported
frontend module is served and shares the manifest version.

CI runs Python tests with sockets disabled, Ruff formatting/lint, Ruff's `S`
security rules on production Python, Deno lint/format and frontend tests, package
construction and hassfest. Passing checks establish the tested behavior, not
exhaustive penetration-test coverage. A live dashboard/hardware acceptance check
is still needed after the frontend refactor.

Review references: [OWASP authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html),
[OWASP XSS prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html).
