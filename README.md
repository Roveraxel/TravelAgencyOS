# TravelAgencyOS (Prototip local MVP)

Spațiu de lucru operațional în limba română pentru agenții de turism independente din România (1–5 persoane) care își coordonează în prezent cererile, ofertele, rezervările și follow-up-urile în Excel, WhatsApp și email.

> **Atenție:** Modul **demo** păstrează datele doar pe dispozitiv și este pentru date inventate. Modul **cont** salvează în baza de date a agenției (Supabase, Frankfurt), cu roluri. Nu introduceți date reale de clienți până la revizia de conformitate din `COMPLIANCE.md`.

## Pornire rapidă (Node.js 20+)

```bash
npm start
```

Deschideți în browser: `http://127.0.0.1:4173`

Pentru teste automate (fără dependențe externe):

```bash
npm test
```

## Conturi și baza de date

- Schema și regulile de acces: `supabase/migrations/`. Crearea conturilor din invitații: `supabase/functions/join/`.
- Proiectul folosit este în `public/config.js`. Cheia de acolo este publică prin natura ei; cheia secretă nu se pune în repo.
- Test de acces: `supabase/tests/access.sql` (rulează într-o tranzacție anulată). Local, întâi `local_stub.sql`, apoi migrările.

## Funcționalități incluse în prototip

- **Azi:** cine așteaptă un răspuns, o plată sau o cameră, cu un singur buton pentru fiecare.
- **Circuite:** plecările fiecărui circuit, cu locurile desenate și profitul.
- **Clienți:** etape de la cerere la confirmare, listă de așteptare, avans și rest, mesaje pregătite pentru WhatsApp și email, note.
- **Camere:** alocare pe fiecare cazare și listă pentru hotel, de copiat sau descărcat.
- **Anunțuri:** buget, cheltuieli, clienți aduși și cost pe loc confirmat. Fiecare anunț are link propriu. Publicarea se face manual.
- **Bani:** încasat, de încasat și profit, separat pe monede.
- **Import:** rânduri lipite din Excel sau fișier CSV, cu previzualizare. Coloanele cu telefon, email sau CNP sunt ignorate.
- **Rapoarte**, plus paginile publice `/?board=1` și `/?apply=<plecare>`.

## Documentație proiect

- [`CLAUDE.md`](./CLAUDE.md) — instrucțiuni de lucru pentru agenți (Antigravity & Claude).
- [`HANDOFF.md`](./HANDOFF.md) — jurnal de predare-primire cu stadiul curent și pașii următori.
- [`PRD.md`](./PRD.md) — cerințe MVP și criterii de acceptare.
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — arhitectura curentă vs. arhitectura propusă pentru pilot.
- [`COMPLIANCE.md`](./COMPLIANCE.md) — fluxul de conformitate România / UE (ANAF, e-Factura, GDPR, pachete de servicii).
- [`DISCOVERY.md`](./DISCOVERY.md) — cercetare competitori (cu separarea afirmațiilor publice de faptele verificate).
- [`ROADMAP.md`](./ROADMAP.md) — fazele proiectului, buget (~€1.000) și timp (10–15h/săptămână).
