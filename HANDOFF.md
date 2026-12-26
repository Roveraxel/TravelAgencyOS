# TravelAgencyOS — Handoff Log

**Last updated:** 26 December 2026
**Stage:** Local MVP prototype (not production-ready; `localStorage` plus `.local-store.json`)
**Branch:** `improve-trip-workspace`. The version before it is kept in `backup/2026-12-26`.

## Current State

- **Circuite (home):** one card per circuit, its departures as rows (seats, profit, what needs attention). `+ Plecare nouă` copies a departure with new dates, without clients or ads.
- **Inside a departure:** four tabs. `Clienți` keeps the three panes (list by stage, client, messages); `Camere`; `Anunțuri`; `Bani`. Below 1020px one pane shows at a time; below 720px the menu moves to the bottom.
- **Rules (`trip-utils.js`):** seats cannot be overbooked, `Listă de așteptare` stage, deposit and stage stay in sync, profit is marked `estimat` until someone confirms, reports keep EUR and RON apart.
- **Ads (`ads-utils.js`):** per departure, with budget, spend, clients brought and cost per confirmed seat. Each ad has its own link (`/?apply=<trip>&ad=<ad>`). Publishing stays manual.
- **Import:** paste rows from a sheet or pick a CSV, with a preview. Phone, email and CNP columns are ignored and reported.
- **Undo** after every change (`commit()` in `store.js`). Notes carry real dates.
- **Public pages:** `/?board=1` and `/?apply=<trip>`. An application is saved once, by the server; the browser copy is only a fallback.
- `POST /api/offer-draft` (Gemini proxy) still exists on the server. No screen uses it.

## Files Changed

- New: `public/store.js` (data, save, undo), `public/views.js` (agency screens), `public/public-pages.js`, `public/ads-utils.js`.
- Rewritten: `public/app.js` (routes, events, forms), `public/index.html`, `public/styles.css`.
- Extended: `public/trip-utils.js`, `csv-utils.js`, `date-utils.js`, `template-utils.js`, `icons.js`, `server.mjs`, `tests/app.test.mjs`.

## Test Results

- `npm test`: 26/26 passing, offline.
- Scripted browser walkthrough in Chrome at 390px, 1360px, and an overflow check at 320px: passed. Not tested on a physical phone.

## Known Limits

- No login. Two browsers on the same server overwrite each other (last save wins), so it is for one person at a time.
- No contact fields or consent records yet: they wait for the authenticated backend.

## Next Priorities (for Claude or Antigravity)

0. **Database, login and roles** (owner, trip leader, accountant), before any real client data. Item 4 below has the options.

1. **Trip Posting & Custom Qualification Questions (`PRD.md` §1):** Upgrade `/?apply=` into full `TripPosting` records (`Draft` / `Publicat` / `Locuri epuizate`) with custom per-trip qualification questions and an agency public trip board.
2. **Supplier Cut-Offs & Payment Tranches (`PRD.md` §3):** Add hotel/airline release dates and deposit tranches per Master Trip.
3. **Agency Discovery Interviews:** Validate the GarlicOS Trip-First ATS + Rooming + Excel sync with 3–5 Romanian agencies (`DISCOVERY.md`) before committing to Phase 1 hosting.
4. **Phase 1 Authenticated Backend (`ARCHITECTURE.md` §2–4):** Implement SQLite + Litestream (or EU Postgres), auth/tenancy, GDPR export/delete, and Gmail/Sheets sync only after discovery + privacy review.
5. **Compliance Gate (`COMPLIANCE.md`):** Have a Romanian accountant verify ANAF/e-Factura and travel-agency VAT margin rules before adding invoicing.
