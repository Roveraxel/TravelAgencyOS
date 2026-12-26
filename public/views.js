/**
 * Ecranele agenției. Funcțiile primesc starea și întorc HTML; evenimentele sunt în app.js.
 */
import { VALID_CURRENCIES } from './csv-utils.js';
import { formatDateRange, formatDay, getDueStatus, getTodayIso, parseDateRange } from './date-utils.js';
import { POSTING_STATUSES, ROOM_TYPES, analyzeRooming, buildBillingExportRows, computeAnalytics, computeMasterTripMetrics, groupCircuits, holdsSpot } from './trip-utils.js';
import { nextMove, seatMap, SIDE_STEPS, STEPS, stepOf, todayList } from './moves.js';
import { adPhase, adResults, sumByCurrency } from './ads-utils.js';
import { icon } from './icons.js';
import { byId, can, customerOf, isCloud, me, state } from './store.js';

export const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
export const fmtMoney = (n, cur) => `${Number(n || 0).toLocaleString('ro-RO', { maximumFractionDigits: 2 })} ${esc(cur || 'EUR')}`;
export const signed = (n, cur) => `${n > 0 ? '+' : ''}${fmtMoney(n, cur)}`;
export const options = (list, selected) => list.map((v) => { const [val, label] = Array.isArray(v) ? v : [v, v]; return `<option value="${esc(val)}" ${val === selected ? 'selected' : ''}>${esc(label)}</option>`; }).join('');
export const persons = (n) => (Number(n) === 1 ? '1 persoană' : `${n} persoane`);
const moneyByCurrency = (sums, key) => Object.entries(sums).map(([c, v]) => `<div>${key === 'profit' ? signed(v[key], c) : fmtMoney(key ? v[key] : v, c)}</div>`).join('') || '0';

const photo = (trip) => { const img = Array.isArray(trip.images) && trip.images[0]; return img ? esc(encodeURI(decodeURI(img)).replace(/'/g, '%27')) : ''; };
export const coverStyle = (trip) => (photo(trip) ? `style="background-image:linear-gradient(rgba(0,0,0,.25),rgba(0,0,0,.7)),url('${photo(trip)}')"` : '');
export const fold = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Fiecare loc este desenat: plin = ocupat, contur = ofertat, gri = liber. Linia arată grupul minim. */
export function seats(trip, applications) {
  const m = seatMap(trip, applications);
  const label = `${m.taken} din ${m.max} locuri ocupate${m.offered ? `, ${m.offered} ofertate` : ''}${m.min ? `, minim ${m.min}` : ''}`;
  if (m.max > 24) return `<span class="seats is-bar" role="img" aria-label="${label}"><i style="width:${Math.min(100, (m.taken / m.max) * 100)}%"></i></span>`;
  return `<span class="seats" role="img" aria-label="${label}">${Array.from({ length: m.max }, (_, i) => `<i class="${i < m.taken ? 'on' : i < m.taken + m.offered ? 'offer' : ''}${m.min && m.min < m.max && i === m.min - 1 ? ' min' : ''}"></i>`).join('')}</span>`;
}

/* ---------- 1. AZI ---------- */

const tripShort = (t) => `${esc(t.title)}, ${esc(formatDateRange(t.dates))}`;

export function todayView() {
  const today = getTodayIso();
  const list = todayList(state, today);
  const count = list.raspuns.length + list.incasat.length + list.organizat.length;
  const title = new Date(`${today}T12:00:00Z`).toLocaleDateString('ro-RO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const section = (name, html) => (html ? `<section class="block"><h2>${name}</h2><ul class="rows">${html}</ul></section>` : '');
  const { people, due } = list.later;
  return `
    <div class="page-header"><h1 class="cap">${esc(title)}</h1><div class="header-actions"><button type="button" class="btn btn-secondary" data-act="new-task">+ Sarcină</button><button type="button" class="btn btn-secondary" data-act="apply">+ Client</button></div></div>
    ${section('De răspuns', list.raspuns.map(personRow).join(''))}
    ${section('De încasat', list.incasat.map(personRow).join(''))}
    ${section('De organizat', list.organizat.map((x) => dueRow(x, today)).join(''))}
    ${count ? '' : `<p class="empty">${state.trips.length ? 'Nimic de făcut azi. <a href="#circuite">Vezi circuitele</a>' : 'Începe cu un circuit. Clienții lui apar apoi aici. <a href="#circuite">Adaugă un circuit</a>'}</p>`}
    ${people.length + due.length ? `<details class="later"><summary>Mai târziu (${people.length + due.length})</summary><ul class="rows">${people.map(personRow).join('')}${due.map((x) => dueRow(x, today)).join('')}</ul></details>` : ''}`;
}

/** Pasul următor: un buton care scrie mesajul și, la bani, unul care notează plata. */
const moveButtons = (app, move) => `<button type="button" class="btn ${move.quiet ? 'btn-secondary' : 'btn-primary'}" data-act="${move.tpl ? 'message' : 'move'}" data-id="${esc(app.id)}">${esc(move.act)}</button>${move.done ? `<button type="button" class="btn btn-secondary" data-act="paid" data-id="${esc(app.id)}">${esc(move.doneText)}</button>` : ''}`;

const personRow = ({ trip, app, move }) => `<li class="row"><a class="row-main" href="#client-${esc(app.id)}"><strong>${esc(customerOf(app).name)}</strong><span>${tripShort(trip)}</span><small>${persons(app.pax)}, ${esc(move.why)}</small></a><span class="row-acts">${moveButtons(app, move)}</span></li>`;

function dueRow(x, today) {
  if (x.kind === 'rooms') {
    const to = `#plecare-${esc(x.trip.id)}--camere`;
    return `<li class="row"><a class="row-main" href="${to}"><strong>${x.count === 1 ? 'Un client confirmat fără cameră' : `${x.count} clienți confirmați fără cameră`}</strong><span>${tripShort(x.trip)}</span></a><span class="row-acts"><a class="btn btn-secondary" href="${to}">Alocă</a></span></li>`;
  }
  const { item } = x;
  const trip = byId('trips', item.tripId);
  const supplier = x.kind === 'supplierDeadlines';
  const late = getDueStatus(x.due, today) === 'overdue';
  const what = item.kind === 'Rooming cut-off' ? 'Trimite lista de camere' : esc(item.kind);
  return `<li class="row is-task"><label class="row-main"><input type="checkbox" data-task="${x.kind}" data-id="${esc(item.id)}"><span><strong>${esc(supplier ? item.supplierName : item.title)}</strong>${supplier ? `<span>${what}${item.amount ? `, ${fmtMoney(item.amount, item.currency)}` : ''}</span>` : ''}<small class="${late ? 'late' : ''}">${[x.due && `${late ? 'trebuia până pe' : 'până pe'} ${formatDay(x.due, false)}`, trip && esc(trip.title)].filter(Boolean).join(', ')}</small></span></label>
    <button type="button" class="btn btn-ghost" data-act="del-task" data-kind="${x.kind}" data-id="${esc(item.id)}" aria-label="Șterge">✕</button></li>`;
}

/* ---------- 2. CLIENȚI ---------- */

export function clientsView() {
  const rows = state.applications.map((a) => ({ a, c: customerOf(a), t: byId('trips', a.tripId) })).filter((x) => x.t).sort((x, y) => x.c.name.localeCompare(y.c.name, 'ro'));
  const words = ({ c, t }) => fold([c.name, c.phone, String(c.phone || '').replace(/\D/g, ''), c.email, t.title, t.destination].join(' '));
  return `<div class="page-header"><h1>Clienți</h1><button type="button" class="btn btn-secondary" data-act="apply">+ Client</button></div>
    <input id="client-search" class="input search" type="search" placeholder="Nume, telefon, email sau circuit" aria-label="Caută un client" autocomplete="off">
    ${rows.length ? `<ul class="rows" id="client-list">${rows.map((x) => `<li class="row" data-find="${esc(words(x))}"><a class="row-main" href="#client-${esc(x.a.id)}"><strong>${esc(x.c.name)}</strong><span>${tripShort(x.t)}</span></a><span class="row-side">${esc(stepOf(x.a.stage).label)}</span></li>`).join('')}</ul>` : ''}
    <p class="empty" id="client-none" ${rows.length ? 'hidden' : ''}>Niciun client găsit.</p>`;
}

/* ---------- 3. CIRCUITE ---------- */

export function homeView() {
  const circuits = groupCircuits(state.trips);
  const isOpen = (c) => c.departures.some((t) => t.postingStatus !== 'Arhivat');
  const open = circuits.filter(isOpen).sort((a, b) => String(a.main.dates).localeCompare(String(b.main.dates)));
  const archived = circuits.filter((c) => !isOpen(c));
  return `
    <div class="page-header"><h1>Circuite</h1><button type="button" class="btn btn-secondary" data-act="new-trip">+ Circuit nou</button></div>
    ${open.length ? open.map(circuitBlock).join('') : `<p class="empty">${can('leader') ? 'Nu ai încă nicio plecare. Proprietarul agenției ți le alocă din pagina Agenție.' : 'Niciun circuit încă.'}</p>`}
    ${archived.length ? `<details class="later"><summary>Arhivate (${archived.length})</summary>${archived.map(circuitBlock).join('')}</details>` : ''}
    <footer class="home-foot no-print">
      <span class="seat-key seats"><i class="on"></i>ocupat <i class="offer"></i>ofertat <i></i>liber <i class="min"></i>grup minim</span>
      <a href="#board${isCloud() ? `-${esc(me.agency.slug)}` : ''}">Pagina publică</a>
      ${isCloud() ? '' : '<button type="button" class="link-btn" data-act="reset">Revino la datele demo</button>'}
    </footer>`;
}

function circuitBlock({ main, departures }) {
  return `<section class="circuit">
    <header>${photo(main) ? `<img src="${photo(main)}" alt="">` : ''}<div><h2>${esc(main.title)}</h2><p>${esc(main.destination)}</p></div><button type="button" class="btn btn-ghost" data-act="new-departure" data-id="${esc(main.id)}">+ Plecare nouă</button></header>
    ${departures.map((t) => {
      const m = computeMasterTripMetrics(t, state.applications);
      const wait = state.applications.filter((a) => a.tripId === t.id && stepOf(a.stage).key === 'cerere').length;
      const status = t.postingStatus !== 'Publicat' ? esc(t.postingStatus === 'Draft' ? 'Ciornă' : t.postingStatus) : wait ? (wait === 1 ? 'o cerere' : `${wait} cereri`) : '';
      return `<a class="departure" href="#plecare-${esc(t.id)}"><strong>${esc(formatDateRange(t.dates))}</strong>
        <span class="dep-seats">${seats(t, state.applications)}<b>${m.confirmedPax}/${esc(t.maxPax)}</b></span><span class="dep-wait">${status}</span>
        <span class="dep-money ${m.profit < 0 ? 'loss-text' : ''}">${m.basisPax && !can('leader') ? `${signed(m.profit, t.currency)}<small>profit${m.isEstimate ? ' estimat' : ''}</small>` : ''}</span></a>`;
    }).join('')}</section>`;
}

/* ---------- 4. O PLECARE ---------- */

const TABS = [['clienti', 'Clienți'], ['camere', 'Camere'], ['anunturi', 'Anunțuri'], ['bani', 'Bani']];
/** Ce vede fiecare rol. Baza de date trimite oricum doar datele permise. */
export const tabsFor = () => (can('leader') ? [['clienti', 'Participanți'], ['camere', 'Camere']] : can('accountant') ? [TABS[3], TABS[2]] : TABS);

export function workspaceView(trip, ui) {
  const m = computeMasterTripMetrics(trip, state.applications);
  const apps = state.applications.filter((a) => a.tripId === trip.id);
  const siblings = groupCircuits(state.trips).find((c) => c.departures.some((t) => t.id === trip.id)).departures;
  const body = { clienti: can('leader') ? travellersTab : clientsTab, camere: roomsTab, anunturi: adsTab, bani: moneyTab }[ui.tab](trip, apps, m, ui);
  return `
    <div class="trip-head no-print ${ui.onClient ? 'on-client' : ''}">
      <div class="trip-title"><h1>${esc(trip.title)}</h1><div class="header-actions"><button type="button" class="btn btn-ghost" data-act="copy-link">Copiază linkul de înscriere</button><a class="btn btn-ghost" href="#editare-${esc(trip.id)}">Editează</a></div></div>
      <div class="trip-meta">
        ${siblings.length > 1 ? `<select class="inline-select" id="departure-select" aria-label="Alege plecarea">${options(siblings.map((t) => [t.id, formatDateRange(t.dates)]), trip.id)}</select>` : `<strong>${esc(formatDateRange(trip.dates))}</strong>`}
        <span class="dep-seats">${seats(trip, state.applications)}<b>${m.confirmedPax}/${esc(trip.maxPax)}</b></span></div>
      <nav class="trip-tabs" aria-label="Secțiuni plecare">${tabsFor().map(([k, label], i) => `<a href="#plecare-${esc(trip.id)}${i ? `--${k}` : ''}" ${ui.tab === k ? 'aria-current="page"' : ''}>${label}</a>`).join('')}</nav>
    </div>
    ${body}`;
}

function travellersTab(trip, apps) {
  const list = apps.filter((a) => holdsSpot(a.stage)).map((a) => ({ a, c: customerOf(a) })).sort((x, y) => x.c.name.localeCompare(y.c.name, 'ro'));
  return `<div class="page-container">${list.length ? `<ul class="rows">${list.map(({ a, c }) => `<li class="row"><span class="row-main"><strong>${esc(c.name)}</strong><span>${persons(a.pax)}</span></span><span class="row-side">${c.phone ? `<a href="tel:${tel(c.phone)}">${esc(c.phone)}</a>` : 'fără telefon'}</span></li>`).join('')}</ul>` : '<p class="empty">Niciun participant confirmat încă.</p>'}</div>`;
}
const tel = (p) => esc(String(p).replace(/[^\d+]/g, ''));

function clientsTab(trip, apps, m, ui) {
  const app = apps.find((a) => a.id === ui.appId);
  return `
    <div class="split ${ui.onClient ? 'on-client' : ''}">
      <aside class="people-list" aria-label="Clienți">
        <div class="list-acts"><button type="button" class="btn btn-secondary" data-act="apply">+ Client</button><button type="button" class="btn btn-ghost" data-act="import">Importă din Excel</button></div>
        ${apps.length ? [...STEPS, ...SIDE_STEPS].map((step) => {
          const items = apps.filter((a) => step.stages.includes(a.stage));
          return items.length ? `<section><h2>${step.plural}<span>${items.length}</span></h2>${items.map((a) => `<a class="person ${a.id === ui.appId ? 'is-active' : ''}" href="#client-${esc(a.id)}"><strong>${esc(customerOf(a).name)}</strong><span>${persons(a.pax)}</span></a>`).join('')}</section>` : '';
        }).join('') : '<p class="empty">Niciun client încă.</p>'}
      </aside>
      ${app ? clientPage(trip, app) : '<div class="client"></div>'}
    </div>`;
}

function clientPage(trip, app) {
  const cust = customerOf(app);
  const pax = Number(app.pax || 1);
  const total = pax * Number(trip.pricePerPax || 0);
  const deposit = Math.round(total * 0.3);
  const move = nextMove(trip, state.applications, app, getTodayIso());
  const at = stepOf(app.stage);
  const now = STEPS.indexOf(at);
  const ad = byId('ads', app.adId);
  const id = esc(app.id);
  const money = (label, sum, paid, act, text) => `<div><dt>${label}</dt><dd>${fmtMoney(sum, trip.currency)}</dd><dd>${paid ? '<span class="ok">Achitat</span>' : act ? `<button type="button" class="link-btn" data-act="${act}" data-id="${id}">${text}</button>` : '<span class="muted">Neachitat</span>'}</dd></div>`;
  const setStep = (stage, text) => `<button type="button" class="link-btn" data-act="set-step" data-id="${stage}">${text}</button>`;
  return `
    <article class="client">
      <a class="back-link" href="#plecare-${esc(trip.id)}">${icon('arrowLeft')} ${esc(trip.title)}</a>
      <header><h2>${esc(cust.name)}</h2><button type="button" class="btn btn-ghost" data-act="edit-client">Editează</button></header>
      <p>${persons(pax)}, ${app.budgetPerPax ? `buget ${fmtMoney(app.budgetPerPax, trip.currency)} de persoană` : 'buget nespecificat'}. ${esc(cust.channel)}${ad ? `, din anunțul „${esc(ad.name)}”` : ''}, ${esc(formatDay(app.appliedAt, false))}</p>
      ${cust.note ? `<p class="client-note">${esc(cust.note)}</p>` : ''}
      ${app.qualificationStatus !== 'Calificat automat' && at.key === 'cerere' ? `<p class="late">${esc((app.qualificationReasons || []).join('. '))}</p>` : ''}
      <p class="contact">${cust.phone ? `<a href="tel:${tel(cust.phone)}">${esc(cust.phone)}</a>` : ''}${cust.email ? `<a href="mailto:${esc(cust.email)}">${esc(cust.email)}</a>` : ''}</p>
      <ol class="steps" aria-label="Etapă">${STEPS.map((s, i) => `<li class="${i < now ? 'past' : i === now ? 'now' : ''}"><button type="button" data-act="set-step" data-id="${s.set}" ${i === now ? 'aria-current="step"' : ''}>${s.label}</button></li>`).join('')}</ol>
      <div class="next">
        ${now < 0 ? `<strong>${at.label}</strong>` : ''}
        ${move ? moveButtons(app, move) : ''}<button type="button" class="btn btn-secondary" data-act="write" data-id="${id}">Alt mesaj</button>
        <span class="next-side">${at.key === 'renuntat' ? setStep('Calificat', 'Redeschide cererea') : `${at.key === 'asteptare' ? '' : setStep('Listă de așteptare', 'Pune pe așteptare')}${setStep('Respins', 'A renunțat')}`}</span>
      </div>
      <section><h3>Plată</h3><dl class="ledger">
        ${money('Avans 30%', deposit, app.depositPaid, 'paid-deposit', 'Notează')}
        ${money('Rest', total - deposit, app.paidInFull, app.depositPaid ? 'paid-full' : '', 'Notează')}
        <div class="sum-line"><dt>Total</dt><dd>${fmtMoney(total, trip.currency)}</dd><dd></dd></div></dl></section>
      <section><h3>Cameră</h3>${(trip.stays || []).map((s) => {
        const slot = app.roomByStay?.[s.id] || app;
        return `<div class="stay-row"><span>${esc(s.name)}<small>${s.nights === 1 ? '1 noapte' : `${esc(s.nights)} nopți`}</small></span>
          <select class="input" data-room="roomType" data-stay="${esc(s.id)}" aria-label="Tip cameră, ${esc(s.name)}">${options(ROOM_TYPES, slot.roomType || 'Double')}</select>
          <select class="input" data-room="roomCode" data-stay="${esc(s.id)}" aria-label="Număr cameră, ${esc(s.name)}">${options(roomCodes(s).map((c) => [c, c === 'Neasignat' ? 'Fără cameră' : c]), slot.roomCode || 'Neasignat')}</select></div>`;
      }).join('') || `<p>Plecarea nu are cazare. <a href="#plecare-${esc(trip.id)}--camere">Adaugă una</a></p>`}</section>
      <section><h3>Istoric</h3>
        <form id="note-form" class="note-form"><input id="note-input" class="input" placeholder="Scrie o notă" aria-label="Notă nouă" autocomplete="off"><button class="btn btn-secondary">Adaugă</button></form>
        <ol class="notes">${app.notes.map((n) => { const i = n.indexOf(' · '); return `<li><time>${esc(i > 0 ? n.slice(0, i) : '')}</time><span>${esc(i > 0 ? n.slice(i + 3) : n)}</span></li>`; }).join('')}</ol></section>
    </article>`;
}

export const roomCodes = (stay) => ['Neasignat', ...Array.from({ length: Math.max(8, Number(stay.doubleRooms || 0) + Number(stay.singleRooms || 0)) }, (_, i) => `Cam. ${i + 1}`)];

function roomsTab(trip, apps) {
  return `<div class="page-container">
    <div class="page-header"><h2>Camere</h2><button type="button" class="btn btn-secondary" data-act="add-stay">+ Cazare</button></div>
    ${(trip.stays || []).map((s) => {
      const r = analyzeRooming(apps, state.customers, s);
      const rooms = [...r.rooms].sort((a, b) => (b.roomCode === 'Neasignat') - (a.roomCode === 'Neasignat') || a.roomCode.localeCompare(b.roomCode, 'ro', { numeric: true }));
      return `<section class="stay-card">
        <div class="master-header"><div><h3>${esc(s.name)}</h3><p class="muted small">${s.nights === 1 ? '1 noapte' : `${esc(s.nights)} nopți`}. Duble ocupate: ${r.usedDouble} din ${esc(s.doubleRooms)}. Single: ${r.usedSingle} din ${esc(s.singleRooms)}.</p></div>
          <div class="header-actions"><button type="button" class="btn btn-ghost btn-sm" data-act="edit-stay" data-id="${esc(s.id)}">Editează</button><button type="button" class="btn btn-secondary btn-sm" data-act="rooming" data-id="${esc(s.id)}">${icon('download')} Listă pentru hotel</button></div></div>
        ${r.inventoryWarnings.map((w) => `<p class="hint-warn">${esc(w)}</p>`).join('')}
        ${rooms.length ? `<ul class="rooms">${rooms.map((x) => `<li class="${x.roomCode === 'Neasignat' ? 'is-open' : ''}"><strong>${esc(x.roomCode === 'Neasignat' ? 'Fără cameră' : x.roomCode)}</strong><span>${x.guests.map(esc).join(', ')}</span><small>${x.roomCode === 'Neasignat' ? persons(x.pax) : `${esc(x.roomType)}, ${persons(x.pax)}`}${x.alert && x.roomCode !== 'Neasignat' ? `. <b>${esc(x.alert)}</b>` : ''}</small></li>`).join('')}</ul>` : '<p class="muted small">Niciun client de cazat încă.</p>'}
      </section>`;
    }).join('') || '<div class="empty">Nicio cazare. Adaugă hotelul sau pensiunea ca să aloci camere.</div>'}
  </div>`;
}

function adsTab(trip, apps) {
  const order = ['Activ', 'Programat', 'Oprit', 'Ciornă', 'Încheiat'];
  const ads = state.ads.filter((a) => a.tripId === trip.id).sort((a, b) => order.indexOf(adPhase(a)) - order.indexOf(adPhase(b)) || String(a.startDate).localeCompare(String(b.startDate)));
  const all = ads.map((a) => adResults(a, apps));
  const sum = (k) => all.reduce((n, r) => n + r[k], 0);
  return `<div class="page-container">
    <div class="page-header"><h2>Anunțuri</h2><div class="header-actions"><button type="button" class="btn btn-secondary" data-act="promo-plan">Plan pe 4 săptămâni</button><button type="button" class="btn btn-accent" data-act="new-ad">+ Anunț</button></div></div>
    ${ads.length ? `
      <dl class="facts wide"><div><dt>Cheltuit</dt><dd>${moneyByCurrency(sumByCurrency(ads, 'spent'))}</dd></div><div><dt>Clienți aduși</dt><dd>${sum('applicants')}</dd></div><div><dt>Locuri confirmate</dt><dd>${sum('spots')}</dd></div></dl>
      <ul class="ad-list">${ads.map((a) => {
        const r = adResults(a, apps);
        const phase = adPhase(a);
        const period = a.startDate && a.endDate ? formatDateRange(`${a.startDate} → ${a.endDate}`) : a.startDate ? `din ${formatDay(a.startDate)}` : 'fără dată';
        return `<li>
          <div class="ad-top"><div><h3>${esc(a.name)}</h3><p class="muted small">${esc(a.channel)}, ${esc(period)}</p></div><span class="phase phase-${{ Activ: 'on', Programat: 'soon', Oprit: 'off' }[phase] || 'idle'}">${esc(phase)}</span></div>
          ${a.text ? `<p class="ad-text">${esc(a.text)}</p>` : ''}
          <dl class="facts"><div><dt>Cheltuit</dt><dd>${fmtMoney(a.spent, a.currency)}${Number(a.budget) ? `<small>din ${fmtMoney(a.budget, a.currency)}</small>` : ''}</dd></div>
            <div><dt>Clienți aduși</dt><dd>${r.applicants}${r.costPerApplicant ? `<small>${fmtMoney(r.costPerApplicant, a.currency)} fiecare</small>` : ''}</dd></div>
            <div><dt>Locuri confirmate</dt><dd>${r.spots}${r.costPerSpot ? `<small>${fmtMoney(r.costPerSpot, a.currency)} pe loc</small>` : ''}</dd></div></dl>
          <div class="header-actions"><button type="button" class="btn btn-secondary btn-sm" data-act="copy-ad" data-id="${esc(a.id)}">Copiază textul și linkul</button><button type="button" class="btn btn-ghost btn-sm" data-act="edit-ad" data-id="${esc(a.id)}">${icon('edit')} Editează</button></div>
        </li>`;
      }).join('')}</ul>` : '<div class="empty">Niciun anunț pentru această plecare. Adaugă unul sau pornește de la planul pe 4 săptămâni: teaser, program, poveste, ultimele locuri.</div>'}
    <p class="muted small foot-note">Anunțurile se publică din contul tău. Linkul fiecărui anunț arată din ce reclamă a venit clientul.</p>
  </div>`;
}

function moneyTab(trip, apps, m) {
  const rows = buildBillingExportRows(trip, apps, state.customers);
  const sum = (k) => rows.reduce((n, r) => n + r[k], 0);
  const ads = state.ads.filter((a) => a.tripId === trip.id);
  return `<div class="page-container">
    <div class="page-header"><h2>Bani</h2><a class="btn btn-secondary" href="#editare-${esc(trip.id)}">Editează costurile</a></div>
    <dl class="facts wide">
      <div><dt>Încasat</dt><dd>${fmtMoney(sum('incasat'), trip.currency)}</dd></div>
      <div><dt>De încasat</dt><dd>${fmtMoney(sum('rest_plata'), trip.currency)}</dd></div>
      <div><dt>Profit ${m.isEstimate ? 'estimat' : 'din locurile confirmate'}</dt><dd class="${m.profit >= 0 ? 'profit-text' : 'loss-text'}">${signed(m.profit, trip.currency)}</dd></div>
    </dl>
    <div class="two-col">
      <section><h3>Plăți clienți</h3>
        ${rows.length ? `<ul class="pays">${rows.map((r) => `<li><span><strong>${esc(r.client)}</strong><small>${esc(r.etapa)}, ${persons(r.pax)}</small></span><span><strong>${r.rest_plata ? fmtMoney(r.rest_plata, r.moneda) : 'Achitat'}</strong><small>${r.rest_plata ? `rest din ${fmtMoney(r.total, r.moneda)}` : fmtMoney(r.total, r.moneda)}</small></span></li>`).join('')}</ul>` : '<p class="muted small">Clienții apar aici după ce primesc oferta.</p>'}
      </section>
      <section><h3>Calcul ${m.isEstimate ? 'estimat' : ''} pentru ${persons(m.basisPax)}</h3>
        <dl class="sum"><div><dt>Încasări: ${m.basisPax} × ${fmtMoney(trip.pricePerPax, trip.currency)}</dt><dd>${fmtMoney(m.totalRevenue, trip.currency)}</dd></div>
          <div><dt>Furnizori: ${m.basisPax} × ${fmtMoney(trip.costPerPax, trip.currency)}</dt><dd>−${fmtMoney(m.basisPax * trip.costPerPax, trip.currency)}</dd></div>
          <div><dt>Cost fix pe grup</dt><dd>−${fmtMoney(m.basisPax ? trip.fixedCost : 0, trip.currency)}</dd></div>
          <div class="is-total"><dt>Profit</dt><dd>${signed(m.profit, trip.currency)}</dd></div></dl>
        ${ads.some((a) => Number(a.spent)) ? `<p class="muted small">Reclamele nu sunt incluse: ${Object.entries(sumByCurrency(ads, 'spent')).map(([c, v]) => fmtMoney(v, c)).join(' și ')}.</p>` : ''}
      </section>
    </div>
  </div>`;
}

/* ---------- 5. EDITARE ---------- */

export function editView(trip) {
  const { start, end } = parseDateRange(trip.dates);
  const images = Array.isArray(trip.images) ? trip.images : [];
  const hasClients = state.applications.some((a) => a.tripId === trip.id);
  const num = (name, label, min = 0) => `<div class="field"><label for="et-${name}">${label}</label><input id="et-${name}" name="${name}" type="number" inputmode="numeric" min="${min}" class="input" value="${esc(trip[name] ?? '')}"></div>`;
  return `
    <a class="back-link" href="#plecare-${esc(trip.id)}">${icon('arrowLeft')} ${esc(trip.title)}</a>
    <div class="page-header"><h1>Editează plecarea</h1></div>
    <form id="trip-edit-form" class="form-stack" novalidate>
      <div class="field"><label for="et-title">Nume circuit</label><input id="et-title" name="title" class="input" required value="${esc(trip.title)}"></div>
      <div class="field"><label for="et-dest">Destinație</label><input id="et-dest" name="destination" class="input" value="${esc(trip.destination)}"></div>
      <div class="two-col-tight">
        <div class="field"><label for="et-start">Plecare</label><input id="et-start" name="start" type="date" class="input" value="${esc(start)}"></div>
        <div class="field"><label for="et-end">Întoarcere</label><input id="et-end" name="end" type="date" class="input" value="${esc(end)}"></div>
        ${num('minPax', 'Grup minim')}${num('maxPax', 'Grup maxim', 1)}
        ${num('pricePerPax', 'Preț de persoană')}${num('costPerPax', 'Cost furnizori de persoană')}
        ${num('fixedCost', 'Cost fix pe grup')}
        <div class="field"><label for="et-cur">Monedă</label><select id="et-cur" name="currency" class="input">${options(VALID_CURRENCIES, trip.currency)}</select></div>
        <div class="field"><label for="et-status">Stare</label><select id="et-status" name="postingStatus" class="input">${options(POSTING_STATUSES.map((s) => [s, s === 'Draft' ? 'Ciornă' : s]), trip.postingStatus || 'Publicat')}</select></div>
      </div>
      <div class="field"><label for="et-desc">Descriere pentru clienți</label><textarea id="et-desc" name="publicSummary" rows="5" class="input" placeholder="Programul, ce este inclus, detalii utile">${esc(trip.publicSummary)}</textarea></div>
      <div class="field"><span class="label">Fotografii</span>
        ${images.length ? `<div class="img-preview-strip">${images.map((src, i) => `<div class="img-thumb-wrap"><img src="${esc(src)}" alt="Fotografia ${i + 1}"><button type="button" class="img-thumb-del" data-act="del-img" data-id="${i}" aria-label="Șterge fotografia ${i + 1}">✕</button></div>`).join('')}</div>` : ''}
        <div class="header-actions"><label class="btn btn-secondary file-btn">${icon('camera')} Încarcă fotografie<input id="et-img-file" type="file" accept="image/*"></label><button type="button" class="btn btn-ghost" data-act="photo-url">Adaugă din link</button></div>
      </div>
      <div id="edit-error" class="feedback-msg is-error" role="alert" hidden></div>
      <div class="form-actions"><button type="submit" class="btn btn-primary">Salvează</button>
        ${hasClients ? '<span class="muted small">Are clienți, deci nu se poate șterge. O poți arhiva din câmpul Stare.</span>' : `<button type="button" class="btn btn-ghost danger" data-act="del-trip">Șterge plecarea</button>`}</div>
    </form>`;
}

/* ---------- 6. RAPOARTE ---------- */

export function analyticsView() {
  const live = state.trips.filter((t) => t.postingStatus !== 'Arhivat');
  const a = computeAnalytics(live, state.applications.filter((x) => live.some((t) => t.id === x.tripId)));
  const maxFunnel = Math.max(1, ...a.funnel.map((f) => f.count));
  const maxRev = {};
  for (const t of a.byTrip) maxRev[t.currency] = Math.max(1, maxRev[t.currency] || 0, t.revenue);
  return `
    <div class="page-header"><div><h1>Rapoarte</h1></div></div>
    <dl class="facts wide">
      <div><dt>Profit${a.byTrip.some((t) => t.revenue && t.isEstimate) ? ', cu estimări' : ''}</dt><dd class="profit-text">${moneyByCurrency(a.byCurrency, 'profit')}</dd></div>
      <div><dt>Venituri</dt><dd>${moneyByCurrency(a.byCurrency, 'revenue')}</dd></div>
      <div><dt>Locuri ocupate</dt><dd>${a.occupancyPct}%</dd></div>
    </dl>
    <div class="two-col">
      <section><h2>Pe plecări</h2>${a.byTrip.map((t) => `
        <a class="bar-row" href="#plecare-${esc(t.id)}"><span><strong>${esc(t.title)}</strong><small>${esc(formatDateRange(t.dates))}, ${t.confirmedPax} din ${t.maxPax} locuri</small></span>
          <span class="bar-track"><i style="width:${Math.round((t.revenue / maxRev[t.currency]) * 100)}%"></i></span>
          <span class="bar-val"><strong>${t.revenue ? signed(t.profit, t.currency) : 'Fără vânzări'}</strong>${t.revenue && t.isEstimate ? '<small>estimat</small>' : ''}</span></a>`).join('')}</section>
      <section><h2>Pe etape</h2>${a.funnel.map((f) => `
        <div class="bar-row is-compact"><span>${esc(f.stage)}</span><span class="bar-track"><i class="is-accent" style="width:${Math.round((f.count / maxFunnel) * 100)}%"></i></span><strong class="bar-val">${f.count}</strong></div>`).join('')}</section>
    </div>`;
}
