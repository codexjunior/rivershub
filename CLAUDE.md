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

## Phase 6 details (December 2026)

### Sidebar
- **Collapsible, desktop (≥861px) only.** The **logo/brand button (`#navBrandToggle`) is the toggle** (there is no separate collapse button any more). State persists in `localStorage["rdSidebarCollapsed"]`. On phones the logo is inert (`pointer-events:none`); see Mobile layout.
- Collapsed = **icons only**. Nav labels must be wrapped in `<span>` (CSS visually hides spans with a clip technique, not `display:none`, so screen readers keep the label). Each nav button also has a `title` for hover tooltips.
- **Sign Out** is an icon + label button (`.logout-btn`) pinned to the bottom of `.nav-links` via `margin-top:auto`; collapsed it becomes a 48px icon square.
- `body.sidebar-collapsed` only sets `--side:76px`; `.nav` width and `.app` padding-left both read `var(--side)`. All collapsed rules live inside `@media(min-width:861px)` so a saved collapsed state can never break the mobile top bar.
- Patient list drawer collapse (`#patientsToggleBtn`, `.patients-left.collapsed`) is unchanged.

### Mobile layout (≤860px) — redesigned, no drawer
- **Removed on phones**: hamburger, slide-out drawer (`.drawer*`), drag handle (`#splitDragHandle`), split pane, and the patient-list collapse toggle (any saved `.collapsed` state is cleared on phones).
- **Top bar** (the same `<nav class="nav">`): logo · page title (`#navPageTitle`, updated by `showPage`) · sign-out icon (`#mobileLogout`).
- **Bottom tab bar** (`<nav class="tabbar">`, `.tabbar-link[data-page]`): Appts · Patients · Acts · Reminders · Reports. Safe-area aware; active tab has a teal top indicator and `aria-current="page"`. `.app` gets `padding-bottom: var(--tabbar-h)`; floating items (`#newApptBtn`, `.toast`) are offset above the bar.
- **Patients = two screens, not a split**: `.patients-split` toggles `.show-detail`. `setPatientsMobileView("list"|"detail")` (defined in `patients.js`) is called by `viewPatient`, `openEditPatientPane`, `deletePatient`, and by tapping the Patients tab (returns to the list). Detail screens start with a `‹ Patients` back button (`PT_BACK_BTN`, `.pt-back`, hidden on desktop).
- Desktop is unchanged; the phone-only classes (`.tabbar`, `.nav-page-title`, `.nav-signout-m`, `.pt-back`) are `display:none` by default and shown inside `@media(max-width:860px)`.

### Patient detail pane (`#patientsRight`)
- Tabs: **Details · Appointment History · Invoices**. Underline tab bar (`.patient-tabs-nav`, `.patient-tab-btn`) with ARIA (`role=tablist/tab/tabpanel`, `aria-selected`, roving `tabindex`), arrow-key navigation, inactive panels use the `hidden` attribute. Switch with `switchPatientTab(name)` (buttons carry `data-tab`).
- **Wider pane**: `.detail-pane` padding is `1.5rem 2rem 2.5rem`, `max-width:1040px`, centered, on desktop (`style.css` had 8rem side padding; overridden in `theme.css` inside `@media(min-width:861px)`).
- **Manage Medical Acts card removed** from the patient page. Acts are managed only on the dedicated Acts page.
- `viewingPatientMeta = {name, ref, phone, email}` (global in `patients.js`) is set in `viewPatient()` and used by handlers instead of inline-escaped strings.
- `viewPatient()` renders all three tab panels itself (Details has Basic Information, Emergency Contact, Medical Notes cards). Keep the Details cards inside the template; a placeholder comment there leaves the tab empty. `.patient-tab-content[hidden]{display:none}` is enforced in `theme.css`.

### Appointment History (real history: past + upcoming)
- `GET /api/appointments?patient=<name>` searches the **whole calendar** (Google `q` filter, paginated, then every name part must appear in title/description). It returns a **slim payload** via `mapHistoryEvent`: `id, title, patient, service (procedure), phone, time, dateRaw`, and uses a Google `fields` filter (`nextPageToken,items(id,summary,description,start)`). No server cache.
- The tab loads **lazily** (first time it is opened) via `refreshPatientApptHistory(force)`. Results are cached client-side in `apptHistoryCache` (key = lowercase patient name, 5 min TTL). An in-flight guard (`data-loading`) prevents duplicate requests. `refreshPatientApptHistory(true)` clears the cache and reloads. It is called after a new appointment is created.
- Rendered by `renderPatientAppointmentHistory(list, patientName)`: grouped **Upcoming** (soonest first) and **Past** (newest first). Each row shows date block, weekday · time, patient name, procedure, and tap-to-call phone. **Notes are intentionally not shown** (so no cache invalidation on notes save).
- Uses its own `.ph-*` row layout (`.ph-list`, `.ph-item`, `.ph-date`, `.ph-body`, `.ph-group` ...), **not** `.appt-card`. `.appt-card` has `white-space:nowrap` time pills that collapse badly in narrow containers.
- Limits: matching is by name. Events typed straight into Google Calendar may lack `Service:`/`Phone:` lines (only dashboard/website bookings have them); for those, the raw title is shown and often already contains the procedure and number.
- **"+ Create Appt"** button in the tab's card header calls `openNewApptModal(viewingPatientMeta)`: prefills name/phone/email and focuses the date field.

### Appointments
- `openNewApptModal(prefill)` in `appointments.js` (used by `#newApptBtn` with no args and by the patient History tab with the patient's details).
- Patient autocomplete in the New Appointment modal: live search on `/api/patients`, autofills phone + email.
- `mapEvent()` in `api/appointments.js` is the shared full-event mapper; the upcoming list endpoint uses it, history uses `mapHistoryEvent`.

### Other
- Active page persistence: `localStorage["rdActivePage"]`.
- **Performance & accessibility audit (Nov 2026)**: valid `robots.txt`, meta description, `<main>` landmark, WCAG AA contrast fixes for `.day-count`, bulk SMS batching (`/api/patients` bulk PUT with single `.in()` update), batched reminders loading (`limit=1000`), thin progress bar for bulk ops, fix for patient details erasure on partial PUT.

## Development Commands

There is **no build system, bundler, or dev server**. The app runs as static files + serverless functions.

| Task | Command |
|------|---------|
| Serve locally (static) | `npx serve .` or `python3 -m http.server 8000` |
| Run Vercel locally | `npx vercel dev` (requires Vercel CLI + linked project) |
| Install API deps | `cd api && npm install` |
| Check syntax | `node --check api/*.js` |

### Testing

**No test framework is configured.** No linting/formatting either. Code is plain ES6 with shared global scope across `js/*.js` files.

## Environment Variables

| Variable | Purpose |
|----------|---------|
| `DASHBOARD_TOKEN` | Shared secret for dashboard API auth (also the Bearer token for SMS cron triggers) |
| `DASHBOARD_PASSWORD` | Staff password (kept in `currentPassword` + `localStorage["rdDashPassword"]`) |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Service account key (JSON string) for Calendar/Sheets/Gmail |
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

1. `config.js` — `API_TOKEN`, `API_BASE=""`, `authHeader()`, `authQuery()`, `PAGE_SIZE=10`, `PATIENT_LIMIT=20`, shared state (`allAppointments`, `allPatients`, `viewingPatient`, `editingPatient`, `currentPassword`, `currentPage`)
2. `utils.js` — `escHtml`, `escAttr`, `genderLabel`, `ageCatLabel`, `dateLabel`, `debounce`, `showToast`, `getAccraToday`
3. `acts.js` — `ACT_PRICES`, `ACTS`, `loadMedicalActs()` (on login), `saveNewAct`, `updateAct`, `deleteAct`
4. `auth.js` — `attemptLogin`, `doLogout` (bound to `#logoutBtn` and `#mobileLogout`)
5. `nav.js` — `showPage` (updates nav/tab bar/page title), page nav click wiring, Escape closes modals, desktop sidebar toggle (logo), patient list collapse (desktop), active page persistence. No drawer or drag-handle code any more
6. `appointments.js` — `renderAll()`, `changePage()`, notes edit (event-delegated), `sendManualReminder`, `openNewApptModal(prefill)`, appointment autocomplete
7. `patients.js` — `loadPatients()`, `renderPatientList`, `viewPatient(ref)`, tabs (`switchPatientTab`), appointment history (`refreshPatientApptHistory`, `renderPatientAppointmentHistory`, `apptHistoryCache`), `openEditPatientPane`, `submitPatientForm`, `deletePatient`
8. `invoice-list.js` — `renderInvoiceList`, `viewInvoiceHistory`, `markInvoiceFullyPaid`, `deleteInvoice`, `editInvoice`, `refreshInvoiceList`
9. `invoice-form.js` — `invAddActRow`, `invRecalcRow/Totals`, `openInvoiceModal`, submit
10. `invoice-print.js` — `invPrint` (A4 layout, watermark, PAID stamp)
11. `invoice-email.js` — `invEmail` (inline-styled HTML, posts to `/api/invoices` `action:"email"`)
12. `reports.js` — Reports page
13. `acts-page.js` — Acts page (search, pagination, inline edit). **Redefines `renderActsList()`** and wraps `showPage`
14. `reminders-page.js` — Reminders page: test SMS, manual SMS, per-patient SMS preferences table (search, filters, pagination, bulk opt in/out). Wraps `showPage`
15. `main.js` — **must be last**: saved-password auto-login

**Pages** (markup in `index.html`):
- `#loginScreen` — password gate
- `<nav class="nav">` — desktop sidebar / phone top bar; `<nav class="tabbar">` — phone bottom tab bar
- `#page-appointments` — stats bar (Upcoming / Today / This Week), search, date filter, refresh, "Create Appt", `#apptContent`
- `#page-patients` — `.patients-split`: left list (`#patientListScroll`), right pane `#patientsRight` (on phones these are two full-screen views)
- `#page-acts` — Medical Acts & Recall Intervals (owns IDs `newActName`, `newActPrice`, `newActRecall`, `actsList`, `actsSearchInput`)
- `#page-reminders` — SMS tools and preferences
- `#page-reports` — invoice activity log
- `#printInvoiceArea` — hidden, filled before `window.print()`
- Modals: `#newApptModal`, `#invoiceModal` (`im-*` classes), invoice-history modal created dynamically

**CSS** (load order in `index.html`: `style.css` → `theme.css` → `invoice-modal.css`):
- `css/style.css` — base design system (tokens, base, login, shell, appointments, patients, forms, modals, print, toast, responsive)
- `css/theme.css` — Phase 3 theme + Phase 4 Reports + Phase 6 additions (autocomplete dropdown, underline patient tabs, collapsible sidebar rules, `.ph-*` appointment history list, Phase 6c phone layout: top bar, `.tabbar`, list→detail patients). Loaded after `style.css`, overrides via class/ID selectors
- `css/invoice-modal.css` — invoice modal (`im-*` classes)

### Backend API (`/api`)

Shared middleware: `applyCors()` (origins `rivershub.vercel.app`, `localhost:3000`), `authRequest()` (Bearer header → body → query), `validatePatient()`.

| Endpoint | Methods | Purpose |
|----------|---------|---------|
| `/api/appointments` | GET | Upcoming Google Calendar events from start of today (5s cache; max 150). With `?patient=<name>`: all past + upcoming events for that patient (paginated, slim payload, no cache; 500 responses include `detail` with the real error) |
| `/api/manage` | POST/PUT/DELETE | Create/update/delete Calendar events |
| `/api/patients` | GET/POST/PUT/DELETE | Patient CRUD + Sheets mirroring + reference generation; bulk PUT (`bulk:true, references:[...]`) for SMS opt-outs |
| `/api/invoices` | GET/POST/PATCH/PUT/DELETE | Invoice CRUD + history + email |
| `/api/acts` | GET/POST/PUT/DELETE | Medical acts price list incl. `review_months` (`active=false` soft delete) |
| `/api/sms` | POST | Manual SMS (`{phone,message}`), cron triggers (`cron`, `birthday`, `holiday`, `review`, `followup`), and `test-all` |
| `/api/sync-patient` | POST | Apps Script webhook: upsert patient into Supabase |
| `/api/sync-reconcile` | GET/POST | Nightly Supabase ↔ Sheets reconciliation (`dry_run` supported, `MAX_DELETES=25`) |
| `/api/reports` | GET | Invoice **activity log**: one row per `invoice_history` entry with per-entry `payment` delta; filters, totals, CSV export. All filtering in memory after deriving deltas |

**Auth**: `Authorization: Bearer TOKEN|PASSWORD` (pipe-separated). Separate `SYNC_TOKEN` for machine endpoints. SMS cron triggers authenticate with `Bearer DASHBOARD_TOKEN` only (no password).

### Database Schema (Supabase)

Tables: `patients`, `invoices`, `invoice_items`, `invoice_history`, `medical_acts`, `reference_counters`. Phase 5 additions: patient SMS opt-out columns (`sms_optout_birthday/holiday/review/followup`), `medical_acts.review_months` (recall interval; null = no recall). Optional: holidays/sms_log tables (see `RIVERSHUB_CONTEXT (1).md`).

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
- **Supabase**: `patients.reference_number` → `invoices.reference_number` (ON DELETE CASCADE); `invoice_items.invoice_id` → `invoices.id` (ON DELETE CASCADE). The `on_patient_deleted` trigger was dropped in Phase 1 (confirmed 0 rows).

## Gotchas

- **No ES modules** — all files share one global scope. Top-level `let`/`const` names must be unique across files (e.g. `viewingPatientMeta`, `apptHistoryCache`, `allSMSPatients`, `allActs`).
- **`showPage` is wrapped three times** (persistence in `nav.js`, then `acts-page.js` and `reminders-page.js`). New per-page init hooks should follow the same guarded-wrapper pattern, or better, be consolidated into one.
- **Duplicate IDs break things.** The Acts page owns `newActName`, `newActPrice`, `newActRecall`, `actsList`. Never re-add them elsewhere (the old patient-page acts manager did, and shadowed the Acts page).
- **Inline `onclick` with escaped strings breaks on apostrophes** (`escAttr` yields `&#39;`, which the HTML parser decodes before JS runs, e.g. O'Brien). Prefer data attributes or global state for new handlers. Existing handlers such as `openInvoiceModal('${escAttr(...)}')` still have this problem.
- **`api/appointments.js` export order**: set `module.exports = handler` FIRST, then attach `module.exports.invalidateCache`. Doing it the other way round wipes the property and `manage.js`'s cache invalidation silently fails.
- **History 500s**: `handleHistory` returns the real message in `detail`; check it (and Vercel logs `[appointments] history error:`) before guessing. `mapEvent` and `mapHistoryEvent` must both exist in the file.
- **Mobile**: `setPatientsMobileView` lives in `patients.js` and is called from `nav.js` at click time (fine because all scripts are loaded by then). Floating UI on phones must offset by `--tabbar-h`.
- **Nav labels must be in `<span>`** for the collapsed sidebar to work (see Phase 6).
- **A file starting with `(` (IIFE)** must follow a line ending in `;` or `}`.
- **`main.js` stays last** — auto-login needs every other function defined first.
- Hard-refresh (Ctrl+Shift+R) after JS edits, or add `?v=N` to script URLs.
- **Dead code**: `toggleActsManager()` and the first `renderActsList()` in `js/acts.js` (superseded by `acts-page.js`); unused `.drawer*`, `.hamburger`, and `.split-drag-*` CSS in `style.css`/`theme.css`; `.sidebar-collapse-btn` rules if any remain. Delete when convenient.
- **SMS opt-out semantics are inconsistent**: `birthday/holiday/followup` crons send only to patients where `sms_optout_* = true` (so `true` actually means "receives it"), but `handleReview` skips patients where `sms_optout_review` is truthy. Pick one meaning.
- **`handleReview` does N+1 Supabase queries** (per act, per item, per invoice, per patient). Needs a join/batching before the patient base grows.
- **`calculateDueDate` in `api/sms.js`** mixes local `setMonth` with UTC getters (fine on Vercel/UTC, fragile elsewhere).
- Typos to fix: stray `1` after `FOLLOWUP_SMS_DATES` in `api/sms.js` (`];1`); `min-height:2a20px` in `style.css` (`.patients-left` mobile rule); `.hamburger`/nav duplicates are harmless.

## Pending Fixes & Open Items

**Resolved**: F13 (`.split-drag-handle`), F14 (auto-login in `main.js`), F15 (Pointer Events split-pane), SQL 1b (trigger dropped), patient details erasure on partial PUT.
**Deferred by owner**: F4 — rotate `SYNC_TOKEN` (value was in a chat; still in GitHub secret and Apps Script).

**Open bugs**:
1. "Today" count: the API now fetches from start of today (`setHours(0,0,0,0)`), which depends on server timezone = UTC = Accra. **Verify on production.**
2. Password containing `:` still breaks `authRequest` for old sessions (old `:` format; new login uses `|`).
3. `attemptLogin` still sends credentials in the URL query string (`/api/appointments?token=...&password=...`).
4. Cron SMS can send duplicates (same appointment appears twice, 13:00 + 18:00) — needs a dedupe key.
5. No appointment delete/reschedule from the UI.
6. Invoice math is client-side; the server doesn't validate totals.
7. No per-user authentication or audit trail (invoice history lacks "who").
8. `GET /api/patients` list is capped at 2000 per request (SMS preferences page loads 1000); beyond that, the Reminders page needs real pagination.
9. Phone layout of the Acts, Reminders and Reports tables has not been redesigned yet (only the shell, Patients, and floating controls were).

## Common Tasks

### Add a New API Endpoint
1. Create `/api/new-endpoint.js` exporting `async function handler(req, res)`
2. Call `applyCors(req, res)` at top; return early if true
3. Call `authRequest(req)` for auth
4. `vercel.json` already routes `api/**/*.js`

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
- Checkmark icon toggle styles ("Mark Paid") and Reports table/stacked cards are at the end of `theme.css`.
- `.rep-procedures{text-wrap:wrap !important}` at `max-width:860px`.

## File Reference Map

```
├── index.html              # Single-page app markup + modals (loads 15 scripts at end of <body>)
├── vercel.json             # functions 30s max; /api/* → function; static; fallback index.html
├── manifest.json           # PWA manifest (theme #0A3A63)
├── package.json            # Root deps: @supabase/supabase-js, googleapis, @vercel/functions; engines.node = 26.x
├── css/
│   ├── style.css           # Base design system
│   ├── theme.css           # Overrides + Reports + Phase 6 (sidebar, tabs, .ph-* history)
│   └── invoice-modal.css   # Invoice modal (im-*), loads after theme.css
├── js/
│   ├── config.js           # API base, token, auth helpers, shared state
│   ├── utils.js            # Escaping, date formatting, toast, debounce
│   ├── acts.js             # Medical acts loader + add/update/delete handlers
│   ├── auth.js             # Login/logout (desktop + mobile sign-out buttons)
│   ├── nav.js              # Page switching (+ tab bar/title), desktop sidebar logo toggle, page persistence
│   ├── appointments.js     # Appointments page, new appt modal (openNewApptModal), autocomplete, reminders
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
│   ├── _validate.js        # permit(), sanitiseStr(), validatePatient()
│   ├── appointments.js     # GET upcoming events; ?patient= history (mapEvent / mapHistoryEvent)
│   ├── manage.js           # POST/PUT/DELETE Calendar events
│   ├── patients.js         # CRUD + next-ref + Sheets mirroring + bulk SMS opt-out
│   ├── invoices.js         # CRUD + history + email (Gmail API)
│   ├── acts.js             # CRUD for medical_acts (soft delete)
│   ├── sms.js              # Manual SMS + cron triggers + test-all
│   ├── sync-patient.js     # Apps Script webhook
│   ├── sync-reconcile.js   # Supabase↔Sheets reconciliation
│   └── reports.js          # Invoice activity log + CSV
├── sql/05-phase5-sms-expansion.sql  # Adds medical_acts.review_months
├── imgs/rivers_dental_logo.png
├── .github/workflows/      # reconcile, reminders, sms-birthday, sms-holiday, sms-review, sms-followup
└── RIVERSHUB_CONTEXT (1).md  # Original spec doc (not in repo codebase)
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
- **Search**: 300ms `debounce()` on patient search inputs; trigram indexes for `ilike`
- **Request economy**: prefer lazy loading and client caches (see `apptHistoryCache`) over extra API calls; Google Calendar history is only fetched when the History tab is opened
- Single shared staff password in `localStorage`; no per-user accounts, roles, or audit trail
- Invoice math is client-trusted; server doesn't validate totals
- No tests, no linting, no build step
