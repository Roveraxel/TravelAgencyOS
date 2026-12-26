# TravelAgencyOS — Handoff Log

**Last updated:** 26 December 2026
**Stage:** Pilot build. Demo mode is local; account mode uses Supabase. Not hosted yet.
**Branch:** `improve-trip-workspace`. The version before it is kept in `backup/2026-12-26`.

## Current State

- **Azi (home):** who needs a reply, a payment or a room today, with one button each. The rule is `nextMove()` in `moves.js`; the same button shows on the client page. Sending the message also moves the client to the next stage. `touchedAt` is the last contact.
- **Circuite:** one block per circuit, its departures as rows, every seat drawn (taken, offered, free, minimum group).
- **Inside a departure:** tabs `Clienți`, `Camere`, `Anunțuri`, `Bani`. A client has one page (`#client-<id>`): stage, next step, payment, room, history. Messages open as a sheet.
- **Clienți:** search across all departures. Tasks and supplier deadlines live in Azi.
- **Look:** Garlic Trail's black, white and mint, titles in Dosis (`public/fonts`, OFL). Lines, no boxes.
- **Rules (`trip-utils.js`):** seats cannot be overbooked, `Listă de așteptare` stage, deposit and stage stay in sync, profit is marked `estimat` until someone confirms, reports keep EUR and RON apart.
- **Ads (`ads-utils.js`):** per departure, with budget, spend, clients brought and cost per confirmed seat. Each ad has its own link (`/?apply=<trip>&ad=<ad>`). Publishing stays manual.
- **Import:** paste rows from a sheet or pick a CSV, with a preview. Phone, email and CNP columns are ignored and reported.
- **Undo** after every change (`commit()` in `store.js`). Notes carry real dates.
- **Public pages:** `/?board=1` and `/?apply=<trip>`. An application is saved once, by the server; the browser copy is only a fallback.
- `POST /api/offer-draft` (Gemini proxy) still exists on the server. No screen uses it.

## Accounts (Supabase project `roomqdfyedwlqlojlhhv`, free plan, eu-central-1)

- **Roles:** the owner sees and edits everything. A trip leader sees only assigned departures: confirmed travellers, phones, rooms. The accountant sees payments, costs and ads, without contacts or notes. `workspace()` strips the rest in the database; only owners have direct table access.
- **Saving:** `store.js` compares the state with the last server copy and sends the changed rows to `save_changes()`, all or nothing. A `version` per row catches two people editing the same thing. Offline changes stay in the open page and are retried.
- **Overbooking** is also refused by the database (`TRIP_FULL`), including simultaneous edits.
- **Joining:** single-use invitation links, valid 7 days (`#invitatie-<code>`). The `join` edge function creates the account, so no email service is needed.
- **Public sign-up** (`public_apply`) stays closed until the agency adds its privacy notice link.
- `CLAUDE.md` rules on personal data still apply to demo mode.

## Files Changed

- Accounts: `public/config.js`, `public/cloud.js`, `public/account.js`, `supabase/`, `tests/cloud.test.mjs`.
- Flow: `public/moves.js`, `tests/moves.test.mjs`, `supabase/migrations/0003_last_contact.sql` (applied live).
- New: `public/store.js` (data, save, undo), `public/views.js` (agency screens), `public/public-pages.js`, `public/ads-utils.js`.
- Rewritten: `public/app.js` (routes, events, forms), `public/index.html`, `public/styles.css`.
- Extended: `public/trip-utils.js`, `csv-utils.js`, `date-utils.js`, `template-utils.js`, `icons.js`, `server.mjs`, `tests/app.test.mjs`.

## Test Results

- `npm test`: 32/32 passing, offline.
- `supabase/tests/access.sql`: passes locally; a shorter version passes on the live project.
- Scripted flow with owner, leader, accountant and a client, in Chrome against a local Postgres and PostgREST with a stand-in for Supabase Auth and Storage: passed.
- **Not tested yet:** the browser app against the live Supabase project (login, `join` function, photo upload).
- Scripted browser walkthrough in Chrome at 390px, 1360px, and an overflow check at 320px: passed. Not tested on a physical phone.

## Known Limits

- No password reset by email: Supabase's built-in email only reaches the project's own team. Needs an email service.
- The free plan has no automatic backups and pauses after about a week without use. `Agenție > Descarcă datele` makes a manual copy.
- A person in several agencies always opens the first one.
- Deleted photos stay in storage.

## Next Priorities (for Claude or Antigravity)

0. **Host the app** (static files in `public/`), then test login, invitation and photo upload on the live project. After that: privacy review, email service, paid plan before real client data.

1. **Trip Posting & Custom Qualification Questions (`PRD.md` §1):** Upgrade `/?apply=` into full `TripPosting` records (`Draft` / `Publicat` / `Locuri epuizate`) with custom per-trip qualification questions and an agency public trip board.
2. **Supplier Cut-Offs & Payment Tranches (`PRD.md` §3):** Add hotel/airline release dates and deposit tranches per Master Trip.
3. **Agency Discovery Interviews:** Validate the GarlicOS Trip-First ATS + Rooming + Excel sync with 3–5 Romanian agencies (`DISCOVERY.md`) before committing to Phase 1 hosting.
4. **Phase 1 Authenticated Backend (`ARCHITECTURE.md` §2–4):** Implement SQLite + Litestream (or EU Postgres), auth/tenancy, GDPR export/delete, and Gmail/Sheets sync only after discovery + privacy review.
5. **Compliance Gate (`COMPLIANCE.md`):** Have a Romanian accountant verify ANAF/e-Factura and travel-agency VAT margin rules before adding invoicing.
