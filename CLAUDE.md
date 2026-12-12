# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**Rivers Dental Clinic Staff Dashboard** — a full-stack appointment, patient, and invoice management system for a dental clinic in Accra, Ghana. Hosted on Vercel at `https://rivershub.vercel.app`.

- **Frontend**: Vanilla HTML/CSS/JS (single-page app, no build step, no framework)
- **Backend**: Vercel serverless functions (`/api/*.js`, CommonJS)
- **Database**: Supabase (PostgreSQL), service-role key
- **Integrations**: Google Calendar (appointments), Google Sheets (patient sync mirror), Gmail API (invoice email), mNotify (SMS)
- **Deployment**: Vercel (`vercel.json`); GitHub Actions for nightly reconcile + SMS crons

## Phases completed

- **0 + 1**: Backend/DB hardening, reference counter, Sheets mirroring via `waitUntil`, trimmed deps, shared CORS, atomic counter
- **2**: Frontend split into script files + `main.js` auto-login
- **3**: UI redesign via `css/theme.css` override (sidebar/top-bar, KPI cards, appointment cards, patient detail pane), split-pane fix F15
- **4**: Reports page + `/api/reports` (invoice activity log: one row per `invoice_history` entry), checkmark icons, print & email amount-paid fix, rep-procedures text wrap on mobile
- **5**: SMS expansion (`api/sms.js`, manual SMS + cron triggers, birthday/holiday/review/followup workflows, opt-out columns, Reminders page, Acts page, per-act recall months stored as `medical_acts.review_months`)
- **6 (December 2026)**: UI & workflow polish. See below.
- **7 (December 2026)**: Cleanup pass (dead code, logo 404, load-crash fix). See "Cleanup log".

## Cleanup log (December 2026)

Done or confirmed in this pass:

- **Logo 404 fixed.** `index.html` referenced `/imgs/logo-96.webp` in the `nav-brand` button and the `drawer-head`. That file does not exist. The real file is `/imgs/rivers_dental_logo_96.webp` (also used by the login card and the `<link rel="preload">`). Both `<img>` tags now point to it.
- **`api/_validate.js` export crash.** `permit()` was removed but `module.exports` still listed it, which throws `ReferenceError` when the file loads. Because `api/patients.js` requires `_validate.js`, every `/api/patients` request returned a 500 with a plain-text Vercel error page (the browser then failed with `Unexpected token 'A'... is not valid JSON`). The export is now `module.exports = { sanitiseStr, validatePatient };`.
- **Already absent from the files reviewed** (do not go looking for them): `authQuery()` in `config.js`, `toggleActsManager()` and the first `renderActsList()` in `acts.js`, `PT_BACK_BTN` and the duplicate search listener in `patients.js`, the `PUT` branch in `invoices.js`. Earlier notes in this file that described them were stale.

### Rules for any future cleanup (read before deleting anything)

1. **Search first** (`Ctrl+Shift+F`) for the name. If nothing defines it, there is nothing to delete.
2. **Remove every reference**, including `module.exports`, comments that document it, and callers in other files.
3. **`node --check` is not enough.** It only checks syntax, so it will not catch `ReferenceError` at load time. After touching any file in `api/`, run:
   ```bash
   for f in api/*.js; do node -e "require('./$f')" >/dev/null 2>&1 || echo "LOAD FAIL: $f"; done
   ```
4. **Check the Vercel logs** (`/api/<name>`) after deploying. A plain-text "A server error has occurred" page means the function crashed at load.
5. **Do not delete code described only in this file.** Confirm it exists in the source first. This file has drifted from the code before.

## Known drift: CLAUDE.md vs. the files last reviewed

The Phase 6 notes below describe a mobile redesign (bottom tab bar, no drawer, no drag handle, two-screen patients view). The `index.html`, `nav.js` and `theme.css` that were reviewed on 12 Dec 2026 still contain the **older** mobile pattern:

- `index.html` has `#hamburger`, `#drawerOverlay`, `.drawer-head`, and `#splitDragHandle`, and has **no** `<nav class="tabbar">`.
- `nav.js` still has `setDrawer()`, the drag-handle code, and `snapPatientsSplit`.
- `theme.css` still has the drawer, hamburger and `.split-drag-handle` rules at its end.

Before deleting any drawer/split code, check which version is deployed. If the deployed app has the tab bar, the drawer, hamburger and split-handle markup, CSS and JS are all dead and can go together. If it does not, they are live.

## Phase 6 details (December 2026)

### Sidebar
- **Collapsible, desktop (≥861px) only.** The **logo/brand button (`#navBrandToggle`) is the toggle**. State persists in `localStorage["rdSidebarCollapsed"]`. On phones the logo is inert (`pointer-events:none`).
- Collapsed = **icons only**. Nav labels must be wrapped in `<span>` (CSS visually hides spans with a clip technique, not `display:none`, so screen readers keep the label). Each nav button also has a `title` for hover tooltips.
- **Sign Out** is an icon + label button (`.logout-btn`) pinned to the bottom of `.nav-links` via `margin-top:auto`; collapsed it becomes a 48px icon square.
- `body.sidebar-collapsed` only sets `--side:76px`; `.nav` width and `.app` padding-left both read `var(--side)`. All collapsed rules live inside `@media(min-width:861px)` so a saved collapsed state can never break the mobile top bar.
- Patient list drawer collapse (`#patientsToggleBtn`, `.patients-left.collapsed`) is desktop only.

### Mobile layout (≤860px) — target design (see "Known drift")
- **Intended**: no hamburger/drawer/drag handle. Top bar = logo · page title (`#navPageTitle`) · sign-out icon. Bottom tab bar (`<nav class="tabbar">`, `.tabbar-link[data-page]`): Appts · Patients · Acts · Reminders · Reports. `.app` gets `padding-bottom: var(--tabbar-h)`; floating items (`#newApptBtn`, `.toast`) are offset above the bar.
- **Patients = two screens**: `.patients-split` toggles `.show-detail`. `setPatientsMobileView("list"|"detail")` (in `patients.js`) is called by `viewPatient`, `openEditPatientPane`, `deletePatient`, and the Patients tab.
- **Currently in the reviewed files**: hamburger + slide-in drawer, and a draggable split between list and detail (`#splitDragHandle`, `--split`), driven by `nav.js`.

### Patient detail pane (`#patientsRight`)
- Tabs: **Details · Appointment History · Invoices**. Underline tab bar (`.patient-tabs-nav`, `.patient-tab-btn`) with ARIA (`role=tablist/tab/tabpanel`, `aria-selected`, roving `tabindex`), arrow-key navigation, inactive panels use the `hidden` attribute. Switch with `switchPatientTab(name)` (buttons carry `data-tab`).
- **Wider pane**: `.detail-pane` padding is `1.5rem 2rem 2.5rem`, `max-width:1040px`, centered, on desktop (`style.css` had 8rem side padding; overridden in `theme.css` inside `@media(min-width:861px)`).
- **Manage Medical Acts card removed** from the patient page. Acts are managed only on the dedicated Acts page.
- `viewingPatientMeta = {name, ref, phone, email}` (global in `patients.js`) is set in `viewPatient()` and used by handlers instead of inline-escaped strings.
- `viewPatient()` renders all three tab panels itself (Details has Basic Information, Emergency Contact, Medical Notes cards). `.patient-tab-content[hidden]{display:none}` is enforced in `theme.css`.

### Appointment History (real history: past + upcoming)
- `GET /api/appointments?patient=<name>` searches the **whole calendar** (Google `q` filter, paginated, then every name part must appear in title/description). It returns a **slim payload** via `mapHistoryEvent`: `id, title, patient, service (procedure), phone, time, dateRaw`, and uses a Google `fields` filter. No server cache.
- The tab loads **lazily** via `refreshPatientApptHistory(force)`. Results are cached client-side in `apptHistoryCache` (key = lowercase patient name, 5 min TTL). An in-flight guard (`data-loading`) prevents duplicate requests. `refreshPatientApptHistory(true)` clears the cache and reloads.
- Rendered by `renderPatientAppointmentHistory(list, patientName)`: grouped **Upcoming** (soonest first) and **Past** (newest first). Uses its own `.ph-*` row layout, **not** `.appt-card` (which has `white-space:nowrap` time pills that collapse in narrow containers).
- Limits: matching is by name. Events typed straight into Google Calendar may lack `Service:`/`Phone:` lines.
- **"+ Create Appt"** in the tab header calls `openNewApptModal(viewingPatientMeta)`: prefills name/phone/email and focuses the date field.

### Appointments
- `openNewApptModal(prefill)` in `appointments.js` (used by `#newApptBtn` with no args and by the patient History tab).
- Patient autocomplete in the New Appointment modal: live search on `/api/patients` (250ms debounce), autofills phone + email.
- `mapEvent()` in `api/appointments.js` is the shared full-event mapper; history uses `mapHistoryEvent`.

### Other
- Active page persistence: `localStorage["rdActivePage"]`.
- **Performance & accessibility audit (Nov 2026)**: valid `robots.txt`, meta description, `<main>` landmark, WCAG AA contrast fixes for `.day-count`, bulk SMS batching (`/api/patients` bulk PUT with single `.in()` update), batched reminders loading (`limit=1000`), thin progress bar for bulk ops, fix for patient details erasure on partial PUT.

## Development Commands

There is **no build system, bundler, or dev server**. The app runs as static files + serverless functions. Dependencies live in the **root** `package.json`.

| Task | Command |
|------|---------|
| Serve locally (static) | `npx serve .` or `python3 -m http.server 8000` |
| Run Vercel locally | `npx vercel dev` (requires Vercel CLI + linked project) |
| Install deps | `npm install` (root) |
| Check syntax | `node --check api/*.js` |
| Check every API file loads | `for f in api/*.js; do node -e "require('./$f')" >/dev/null 2>&1 \|\| echo "LOAD FAIL: $f"; done` |

### Testing

**No test framework is configured.** No linting/formatting either. Code is plain ES6 with shared global scope across `js/*.js` files. Run the load check above after editing anything in `api/`.

## Environment Variables

| Variable | Purpose |
|----------|---------|
| `DASHBOARD_TOKEN` | Shared secret for dashboard API auth (also the Bearer token for SMS cron triggers) |
| `DASHBOARD_PASSWORD` | Staff password (kept in `currentPassword` + `localStorage["rdDashPassword"]`) |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Service account key (JSON string) for Calendar/Sheets |
| `GOOGLE_CALENDAR_ID` | Calendar ID for appointments |
| `GOOGLE_SHEET_ID` | Spreadsheet ID for patient sync |
| `GMAIL_CLIENT_ID` / `GMAIL_CLIENT_SECRET` / `GMAIL_REFRESH_TOKEN` / `GMAIL_USER` | Gmail OAuth2 for invoice email |
| `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | Supabase connection |
| `SYNC_TOKEN` | Separate token for Apps Script → API webhooks (`/api/sync-patient`, `/api/sync-reconcile`, `patients?action=next-ref-public`) |
| `MNOTIFY_API_KEY` / `MNOTIFY_SENDER_ID` | SMS provider (mNotify) |
| `VERCEL_URL` | Auto-set by Vercel; used by GitHub Actions |

## High-Level Architecture

### Frontend Structure (`index.html` + `/js` + `/css`)

**Script load order** in `index.html` (all classic `<script src>`, shared global scope, **no ES modules**, 15 scripts):

1. `config.js` — `API_TOKEN`, `API_BASE=""`, `authHeader()`, `PAGE_SIZE=10`, `PATIENT_LIMIT=20`, shared state (`allAppointments`, `allPatients`, `viewingPatient`, `editingPatient`, `currentPassword`, `currentPage`)
2. `utils.js` — `escHtml`, `escAttr`, `genderLabel`, `ageCatLabel`, `dateLabel`, `debounce`, `showToast`, `getAccraToday`
3. `acts.js` — `ACT_PRICES`, `ACTS`, `loadMedicalActs()` (on login), `saveNewAct`, `updateAct`, `deleteAct`
4. `auth.js` — `attemptLogin`, `doLogout`
5. `nav.js` — `showPage`, page nav click wiring, Escape closes modals, desktop sidebar toggle (logo), patient list collapse (desktop), active page persistence, mobile drawer + patients split (see "Known drift")
6. `appointments.js` — `renderAll()`, `filterByDate()`, `changePage()`, notes edit (event-delegated), `sendManualReminder`, `openNewApptModal(prefill)`, appointment autocomplete
7. `patients.js` — `loadPatients()`, `renderPatientList`, `viewPatient(ref)`, tabs, appointment history, `openEditPatientPane`, `submitPatientForm`, `deletePatient`, patient search listener (single, 400ms)
8. `invoice-list.js` — `renderInvoiceList`, `viewInvoiceHistory`, `markInvoiceFullyPaid`, `deleteInvoice`, `editInvoice`, `refreshInvoiceList`
9. `invoice-form.js` — `invAddActRow`, `invRecalcRow/Totals`, `openInvoiceModal`, submit
10. `invoice-print.js` — `invPrint` (A4 layout, watermark, PAID stamp)
11. `invoice-email.js` — `invEmail` (inline-styled HTML, posts to `/api/invoices` `action:"email"`)
12. `reports.js` — Reports page
13. `acts-page.js` — Acts page (search, pagination, inline edit). Defines `renderActsList()` and wraps `showPage`
14. `reminders-page.js` — Reminders page: test SMS, manual SMS, per-patient SMS preferences table (search, filters, pagination, bulk opt in/out). Wraps `showPage`
15. `main.js` — **must be last**: saved-password auto-login

**Pages** (markup in `index.html`):
- `#loginScreen` — password gate
- `<nav class="nav">` — desktop sidebar / phone top bar
- `#page-appointments` — stats bar (Upcoming / Today / This Week), search, date filter, refresh, "Create Appt", `#apptContent`
- `#page-patients` — `.patients-split`: left list (`#patientListScroll`), right pane `#patientsRight`
- `#page-acts` — Medical Acts & Recall Intervals (owns IDs `newActName`, `newActPrice`, `newActRecall`, `actsList`, `actsSearchInput`)
- `#page-reminders` — SMS tools and preferences
- `#page-reports` — invoice activity log
- `#printInvoiceArea` — hidden, filled before `window.print()`
- Modals: `#newApptModal`, `#invoiceModal` (`im-*` classes), invoice-history modal created dynamically

**Images** (all in `/imgs`, referenced with absolute paths): `rivers_dental_logo.png` (favicon, manifest, apple-touch-icon), `rivers_dental_logo_96.webp` (login card, nav, drawer), `rivers_dental_logo_512.webp` (print watermark). **There is no `logo-96.webp`.** Any 404 on `/imgs/*` means a wrong file name; compare against these three.

**CSS** (load order in `index.html`: `style.css` → `theme.css` → `invoice-modal.css`):
- `css/style.css` — base design system (tokens, base, login, shell, appointments, patients, forms, modals, print, toast, responsive)
- `css/theme.css` — Phase 3 theme + Phase 4 Reports + Phase 6 additions. Loaded after `style.css`, overrides via class/ID selectors. A lot of `style.css` is overridden here (nav, stats bar, controls, appointment grid, detail pane); merging the two and dropping overridden rules is the main CSS size win.
- `css/invoice-modal.css` — invoice modal (`im-*` classes)

### Backend API (`/api`)

Shared helpers: `applyCors()` (`_cors.js`, origins `rivershub.vercel.app`, `localhost:3000`), `authRequest()` (`_auth.js`: Bearer header → body → query), `validatePatient()` / `sanitiseStr()` (`_validate.js`).

| Endpoint | Methods | Purpose |
|----------|---------|---------|
| `/api/appointments` | GET | Upcoming Google Calendar events from start of today (5s cache; max 150). With `?patient=<name>`: all past + upcoming events for that patient (paginated, slim payload, no cache; 500 responses include `detail`) |
| `/api/manage` | POST/PUT/DELETE | Create/update/delete Calendar events |
| `/api/patients` | GET/POST/PUT/DELETE | Patient CRUD + Sheets mirroring + reference generation; bulk PUT (`bulk:true, references:[...]`) for SMS opt-outs |
| `/api/invoices` | GET/POST/PATCH/DELETE | Invoice CRUD + history + email |
| `/api/acts` | GET/POST/PUT/DELETE | Medical acts price list incl. `review_months` (`active=false` soft delete) |
| `/api/sms` | POST | Manual SMS (`{phone,message}`), cron triggers (`cron`, `birthday`, `holiday`, `review`, `followup`), and `test-all` |
| `/api/sync-patient` | POST | Apps Script webhook: upsert patient into Supabase |
| `/api/sync-reconcile` | GET/POST | Nightly Supabase ↔ Sheets reconciliation (`dry_run` supported, `MAX_DELETES=25`) |
| `/api/reports` | GET | Invoice **activity log**: one row per `invoice_history` entry with per-entry `payment` delta; filters, totals, CSV export. All filtering in memory after deriving deltas |

**Auth**: `Authorization: Bearer TOKEN|PASSWORD` (pipe-separated, so passwords may contain `:`). Separate `SYNC_TOKEN` for machine endpoints. SMS cron triggers authenticate with `Bearer DASHBOARD_TOKEN` only (no password).

### Database Schema (Supabase)

Tables: `patients`, `invoices`, `invoice_items`, `invoice_history`, `medical_acts`, `reference_counters`. Phase 5 additions: patient SMS opt-out columns (`sms_optout_birthday/holiday/review/followup`), `medical_acts.review_months` (recall interval; null = no recall).

**Key function**: `get_next_reference()` — atomic counter on `reference_counters(year_prefix, last_value)`, format `RDC/YY/NNNN`, restarts at `2044` each year.

**Indexing**: GIN trigram indexes (`pg_trgm`) on `patients(name)`, `patients(phone)`, `patients(reference_number)` for `ilike` search.

### GitHub Actions (`.github/workflows`)

| Workflow | Schedule | Purpose |
|----------|----------|---------|
| `reconcile.yml` | Daily 02:00 UTC | `POST /api/sync-reconcile` with `SYNC_TOKEN` |
| `reminders.yml` | Daily 13:00 & 18:00 UTC | Appointment reminders (`trigger:"cron"`) |
| `sms-birthday.yml` | Daily 08:00 UTC | Birthday SMS |
| `sms-holiday.yml` | Daily 08:00 UTC | Holiday greetings (gender-filtered for Mother's/Father's Day) |
| `sms-review.yml` | Daily 08:00 UTC | Review/recall reminders (due within next 7 days) |
| `sms-followup.yml` | Daily 08:00 UTC | Follow-up retention SMS (only runs on 02-10, 05-15, 08-15, 11-15) |

### Systems outside the repo

- **Google Apps Script** (bound to the Google Sheet / intake Form): `onFormSubmit(e)` uppercases strings, fetches reference from `/api/patients?action=next-ref-public`, calls `POST /api/sync-patient`. Has its own 3 AM `runReconciliation` backup. Not in repo.
- **Supabase**: `patients.reference_number` → `invoices.reference_number` (ON DELETE CASCADE); `invoice_items.invoice_id` → `invoices.id` (ON DELETE CASCADE). The `on_patient_deleted` trigger was dropped in Phase 1.

## Gotchas

- **No ES modules** — all files share one global scope. Top-level `let`/`const` names must be unique across files (e.g. `viewingPatientMeta`, `apptHistoryCache`, `allSMSPatients`, `allActs`).
- **Never leave a name in `module.exports` after deleting its definition.** It crashes the whole function at load (see Cleanup log). `api/_validate.js` is required by `api/patients.js`, so a bad export there takes down all patient endpoints.
- **A plain-text "A server error has occurred" response** (browser error: `Unexpected token 'A'... is not valid JSON`) means the serverless function crashed at load, not that your handler returned an error. Check the Vercel function logs.
- **`showPage` is wrapped three times** (persistence in `nav.js`, then `acts-page.js` and `reminders-page.js`). New per-page init hooks should follow the same guarded-wrapper pattern, or better, be consolidated into one hook table in `nav.js`.
- **Duplicate IDs break things.** The Acts page owns `newActName`, `newActPrice`, `newActRecall`, `actsList`. Never re-add them elsewhere.
- **Inline `onclick` with escaped strings breaks on apostrophes** (`escAttr` yields `&#39;`, which the HTML parser decodes before JS runs, e.g. O'Brien). Prefer data attributes or global state for new handlers. Existing handlers such as `openInvoiceModal('${escAttr(...)}')` and `viewPatient('${escAttr(...)}')` still have this problem.
- **`api/appointments.js` export order**: set `module.exports = handler` FIRST, then attach `module.exports.invalidateCache`. Doing it the other way round wipes the property and `manage.js`'s cache invalidation silently fails.
- **History 500s**: `handleHistory` returns the real message in `detail`; check it (and Vercel logs `[appointments] history error:`) before guessing. `mapEvent` and `mapHistoryEvent` must both exist in the file.
- **Nav labels must be in `<span>`** for the collapsed sidebar to work.
- **A file starting with `(` (IIFE)** must follow a line ending in `;` or `}`.
- **`main.js` stays last** — auto-login needs every other function defined first.
- Hard-refresh (Ctrl+Shift+R) after JS edits, or add `?v=N` to script URLs.
- **SMS opt-out semantics are inconsistent**: `birthday/holiday/followup` crons send only to patients where `sms_optout_* = true` (so `true` actually means "receives it"), but `handleReview` skips patients where `sms_optout_review` is truthy. Pick one meaning.
- **`handleReview` does N+1 Supabase queries** (per act, per item, per invoice, per patient). Needs a join/batching before the patient base grows.
- **`calculateDueDate` in `api/sms.js`** mixes local `setMonth` with UTC getters (fine on Vercel/UTC, fragile elsewhere).
- **Typos to fix**: stray `1` after `FOLLOWUP_SMS_DATES` in `api/sms.js` (`];1`); `min-height:2a20px` in `style.css` (`.patients-left` mobile rule).
- **Misleading comment**: the header of `api/_auth.js` says `Bearer TOKEN:PASSWORD`; the code splits on `|`. Update the comment.

## Dead code / reuse candidates (verified against the files reviewed)

Delete only after a project-wide search confirms nothing else uses the name.

**Dead or unused**
- `sms.js`: the stray `1` after `FOLLOWUP_SMS_DATES`; the always-zero `skipped` counters in the birthday, holiday and followup handlers.
- `style.css` / `theme.css`: `.nav-divider`, `.pt-avatar`, `.inv-list-table` (only used by the history modal, keep if that stays), `#actsManagerBody`, `.stats-divider`, `.inv-action-btn.toggle`, `.im-payfull .inv-action-btn` selectors.
- Drawer / hamburger / split-handle code (HTML, CSS, `nav.js`): dead **only if** the deployed app uses the tab bar. See "Known drift".

**Reuse (backend)**
- `getSupabase()` is copy-pasted in `acts.js`, `invoices.js`, `patients.js`, `reports.js`, `sync-patient.js`, `sync-reconcile.js` (and `sms.js` has its own `getSupabaseClient`). Candidate: one `api/_supabase.js`.
- `getSheets()`, `GENDER_MAP`, `AGE_CATEGORY_MAP` and the row builder are duplicated between `patients.js` and `sync-reconcile.js`. Candidate: `api/_sheets.js`.
- The `try { body = JSON.parse… } catch` block repeats in about 8 places. Candidate: a `readBody(req)` helper.
- `sms.js`: `handleManual` re-implements `sendMnotify` (call it instead); birthday/holiday/followup/review share one send loop (candidate `sendBatch(tag, items, buildMsg)`); the `MNOTIFY_API_KEY` check repeats in every handler; `getTodayDateStr` / `getTomorrowDateStr` can be one `dateStr(offsetDays)`.

**Reuse (frontend)**
- `appointments.js`: `renderAll()` and `filterByDate()` share a ~25-line card template. Candidate: `apptCardHtml(a, isToday)` + `groupByDate(list)`.
- `invoice-print.js` and `invoice-email.js` both walk `[id^='invrow-']` and read the same fields; the save handler in `invoice-form.js` does too. Candidate: one `invCollect()`.
- `acts-page.js` and `reminders-page.js` repeat long inline `style="…"` on every `<th>`/`<td>` and have identical pagination footers. Candidates: `.mini-table` CSS classes and one `pagerHtml(cur, total, fnName)`.
- `showPage` wrappers: replace with one hook table in `nav.js`.

## Pending Fixes & Open Items

**Resolved**: F13 (`.split-drag-handle`), F14 (auto-login in `main.js`), F15 (Pointer Events split-pane), SQL 1b (trigger dropped), patient details erasure on partial PUT, nav logo 404 (`logo-96.webp`), `_validate.js` export crash.
**Deferred by owner**: F4 — rotate `SYNC_TOKEN` (value was in a chat; still in GitHub secret and Apps Script).

**Open bugs**:
1. "Today" count: the API fetches from start of today (`setHours(0,0,0,0)`), which depends on server timezone = UTC = Accra. **Verify on production.**
2. A password containing `:` breaks `authRequest` for old sessions (old `:` format; new login uses `|`).
3. `attemptLogin` sends credentials in the URL query string (`/api/appointments?token=...&password=...`). Fix: send `Authorization: Bearer ${API_TOKEN}|${pw}` instead; `authRequest` already accepts it.
4. Cron SMS can send duplicates (same appointment appears twice, 13:00 + 18:00) — needs a dedupe key.
5. No appointment delete/reschedule from the UI.
6. Invoice math is client-side; the server doesn't validate totals.
7. No per-user authentication or audit trail (invoice history lacks "who").
8. `GET /api/patients` list is capped at 2000 per request (SMS preferences page loads 1000); beyond that, the Reminders page needs real pagination.
9. Phone layout of the Acts, Reminders and Reports tables has not been redesigned yet.
10. `appointments.js`, `submitNewAppt` handler: the `else{ errEl… }` is attached to `if(typeof refreshPatientApptHistory==="function")` instead of `if(res.ok&&data.success)`, so failed bookings never show an error. Move the `refreshPatientApptHistory(true)` call inside the success block and attach the `else` to the `res.ok` check.

## Common Tasks

### Add a New API Endpoint
1. Create `/api/new-endpoint.js` exporting `async function handler(req, res)`
2. Call `applyCors(req, res)` at top; return early if true
3. Call `authRequest(req)` for auth
4. `vercel.json` already routes `api/**/*.js`
5. Run the load check from "Development Commands"

### Modify Patient Fields
1. Update `SHEET_COLUMNS` and `buildRow()` in `/api/patients.js` and `/api/sync-reconcile.js`
2. Update `validatePatient()` in `/api/_validate.js`
3. Update the frontend form in `patients.js` (`openEditPatientPane`) and the detail view (`viewPatient`)
4. Run reconciliation after deploy

### Add / edit a Medical Act
- UI: **Acts page** (not the patient page) → Add New Procedure (name, price, recall months)
- API: `POST /api/acts` with `{name, price, review_months}` (name uppercased)

### Add a patient detail tab
1. Add a `role="tab"` button with `data-tab` and `id="tabBtn-<name>"` to `.patient-tabs-nav` in `viewPatient`
2. Add a matching `role="tabpanel"` div `id="tabContent-<name>"` (use `hidden` for non-default tabs)
3. If it needs data, load it lazily from `switchPatientTab`

### Styling
- Theme overrides `style.css` only via class/ID selectors. Anything that must not affect phones goes inside `@media(min-width:861px)`; anything inside the 860px mobile block of `theme.css` can be accidentally overridden by later same-specificity rules, so wrap desktop overrides in a min-width media query.
- Checkmark icon toggle styles ("Mark Paid") and Reports table/stacked cards are in `theme.css`.
- `.rep-procedures{text-wrap:wrap !important}` at `max-width:860px`.

## File Reference Map

```
├── index.html              # Single-page app markup + modals (loads 15 scripts at end of <body>)
├── vercel.json             # functions 30s max; /api/* → function; static; fallback index.html
├── manifest.json           # PWA manifest (theme #0A3A63)
├── robots.txt              # Disallows /js/ and /css/
├── package.json            # Root deps: @supabase/supabase-js, googleapis, @vercel/functions; engines.node = 26.x
├── css/
│   ├── style.css           # Base design system
│   ├── theme.css           # Overrides + Reports + Phase 6 (sidebar, tabs, .ph-* history)
│   └── invoice-modal.css   # Invoice modal (im-*), loads after theme.css
├── js/
│   ├── config.js           # API base, token, authHeader(), shared state
│   ├── utils.js            # Escaping, date formatting, toast, debounce
│   ├── acts.js             # Medical acts loader + add/update/delete handlers
│   ├── auth.js             # Login/logout
│   ├── nav.js              # Page switching, sidebar logo toggle, page persistence, drawer + split (see Known drift)
│   ├── appointments.js     # Appointments page, new appt modal, autocomplete, reminders
│   ├── patients.js         # Patients page: list, view (tabs), appointment history, edit, delete
│   ├── invoice-list.js     # Invoice table, history, mark paid, delete, edit
│   ├── invoice-form.js     # Invoice modal logic
│   ├── invoice-print.js    # A4 print
│   ├── invoice-email.js    # Email invoice
│   ├── reports.js          # Reports page
│   ├── acts-page.js        # Acts page
│   ├── reminders-page.js   # Reminders page
│   └── main.js             # Boot: auto-login (MUST be last script)
├── api/
│   ├── _auth.js            # authRequest(req)
│   ├── _cors.js            # applyCors(req,res)
│   ├── _validate.js        # sanitiseStr(), validatePatient()   (exports must match definitions)
│   ├── appointments.js     # GET upcoming events; ?patient= history (mapEvent / mapHistoryEvent)
│   ├── manage.js           # POST/PUT/DELETE Calendar events
│   ├── patients.js         # CRUD + next-ref + Sheets mirroring + bulk SMS opt-out
│   ├── invoices.js         # CRUD + history + email (Gmail API)
│   ├── acts.js             # CRUD for medical_acts (soft delete)
│   ├── sms.js              # Manual SMS + cron triggers + test-all
│   ├── sync-patient.js     # Apps Script webhook
│   ├── sync-reconcile.js   # Supabase↔Sheets reconciliation
│   └── reports.js          # Invoice activity log + CSV
├── imgs/                   # rivers_dental_logo.png, rivers_dental_logo_96.webp, rivers_dental_logo_512.webp
├── sql/05-phase5-sms-expansion.sql  # Adds medical_acts.review_months
└── .github/workflows/      # reconcile, reminders, sms-birthday, sms-holiday, sms-review, sms-followup
```

## Conventions & Constraints

- **No build step** — changes to `index.html`, `css/`, `js/` are live on deploy
- **Vercel function timeout**: 30s max
- **Supabase row limit**: 1000 rows/request — any full-table read must paginate with `.range()` (see `sync-reconcile.js`, `reports.js`)
- **Google Sheets**: `values.append` is unreliable; use `values.update` at a calculated row index
- **Google Calendar**: appointment descriptions use `Patient:`, `Service:`, `Phone:`, `Email:` header lines (parsed by `parseDescription`); only dashboard/website bookings have them
- **Timezone**: Ghana = UTC+0 year-round; UTC date == Ghana date; display uses `timeZone:"Africa/Accra"`
- **Auth token format**: `Bearer TOKEN|PASSWORD`
- **Invoice number** = patient reference number (every invoice for a patient shares it)
- **Medical acts**: `medical_acts` table (id, name unique, price, active, review_months); cached in `ACTS`/`ACT_PRICES` on login
- **`patient_share`** always equals row total (no insurance/split logic yet)
- **Invoice `paid`** is derived: `amount_remaining <= 0.005`
- **Search**: debounced patient search inputs; trigram indexes for `ilike`
- **Request economy**: prefer lazy loading and client caches (see `apptHistoryCache`) over extra API calls
- Single shared staff password in `localStorage`; no per-user accounts, roles, or audit trail
- Invoice math is client-trusted; server doesn't validate totals
- No tests, no linting, no build step
