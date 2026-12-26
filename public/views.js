/**
 * Ecranele agenției. Funcțiile primesc starea și întorc HTML; evenimentele sunt în app.js.
 */
import { VALID_CURRENCIES } from './csv-utils.js';
import { formatDateRange, formatDay, getDueLabel, getDueStatus, getTodayIso, parseDateRange } from './date-utils.js';
import { APPLICATION_STAGES, NEXT_STEP, POSTING_STATUSES, ROOM_TYPES, analyzeRooming, buildBillingExportRows, computeAnalytics, computeMasterTripMetrics, groupCircuits, hasRoomFor, holdsSpot, tripAttention, whatsappNumber } from './trip-utils.js';
import { MESSAGE_TEMPLATES, renderMessageTemplate } from './template-utils.js';
import { adPhase, adResults, sumByCurrency } from './ads-utils.js';
import { channelIcon, icon } from './icons.js';
import { byId, can, customerOf, isCloud, me, state } from './store.js';

export const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
export const fmtMoney = (n, cur) => `${Number(n || 0).toLocaleString('ro-RO', { maximumFractionDigits: 2 })} ${esc(cur || 'EUR')}`;
export const signed = (n, cur) => `${n > 0 ? '+' : ''}${fmtMoney(n, cur)}`;
export const options = (list, selected) => list.map((v) => { const [val, label] = Array.isArray(v) ? v : [v, v]; return `<option value="${esc(val)}" ${val === selected ? 'selected' : ''}>${esc(label)}</option>`; }).join('');
export const persons = (n) => (Number(n) === 1 ? '1 persoană' : `${n} persoane`);
const moneyByCurrency = (sums, key) => Object.entries(sums).map(([c, v]) => `<div>${key === 'profit' ? signed(v[key], c) : fmtMoney(key ? v[key] : v, c)}</div>`).join('') || '0';

export function coverStyle(trip) {
  const img = Array.isArray(trip.images) && trip.images[0];
  return img ? `style="background-image:linear-gradient(rgba(15,35,28,.45),rgba(15,35,28,.75)),url('${esc(encodeURI(decodeURI(img)).replace(/'/g, '%27'))}');background-size:cover;background-position:center"` : '';
}

const qualDot = (status, reasons = []) => {
  const [cls, label] = status === 'Calificat automat' ? ['is-ok', 'OK'] : status === 'Buget sub prag' ? ['is-low', 'Buget'] : ['is-warn', 'Verifică'];
  return `<span class="qual-dot ${cls}" title="${esc(reasons.join('; '))}">${label}</span>`;
};

function seatBar(trip, m) {
  const pc = (n) => Math.min(100, (n / Math.max(1, trip.maxPax)) * 100);
  return `<span class="seat-bar" role="img" aria-label="${m.confirmedPax} din ${trip.maxPax} locuri ocupate${trip.minPax ? `, minim ${trip.minPax}` : ''}"><i style="width:${pc(m.confirmedPax)}%"></i>${trip.minPax && trip.minPax < trip.maxPax ? `<b style="left:${pc(trip.minPax)}%"></b>` : ''}</span>`;
}

/* ---------- 1. CIRCUITE ---------- */

export function homeView() {
  const circuits = groupCircuits(state.trips);
  const isOpen = (c) => c.departures.some((t) => t.postingStatus !== 'Arhivat');
  const open = circuits.filter(isOpen).sort((a, b) => String(a.main.dates).localeCompare(String(b.main.dates)));
  const archived = circuits.filter((c) => !isOpen(c));
  return `
    <div class="page-header">
      <div><h1>Circuite</h1><p class="muted small">${can('leader') ? 'Plecările tale, cu participanții și camerele.' : 'Deschide o plecare ca să vezi clienții, camerele, anunțurile și banii.'}</p></div>
      <button type="button" class="btn btn-accent" data-act="new-trip">+ Circuit nou</button>
    </div>
    ${open.length ? `<div class="circuit-grid">${open.map(circuitCard).join('')}</div>` : `<div class="card muted">${can('leader') ? 'Nu ai încă nicio plecare. Proprietarul agenției ți le alocă din pagina Agenție.' : 'Niciun circuit încă. Adaugă primul circuit ca să începi înscrierile.'}</div>`}
    ${archived.length ? `<details class="archived"><summary>Arhivate (${archived.length})</summary><div class="circuit-grid">${archived.map(circuitCard).join('')}</div></details>` : ''}
    <footer class="home-foot no-print">
      <a href="#board${isCloud() ? `-${esc(me.agency.slug)}` : ''}">Vezi pagina publică</a>
      ${isCloud() ? '' : '<button type="button" class="link-btn" data-act="reset">Revino la datele demo</button>'}
    </footer>`;
}

function circuitCard({ main, departures }) {
  const today = getTodayIso();
  return `
    <article class="circuit-card">
      <div class="pub-trip-cover theme-${esc(main.coverTheme || 'forest')}" ${coverStyle(main)}>
        <h2>${esc(main.title)}</h2><p>${esc(main.destination)}</p>
      </div>
      <ul class="departures">
        ${departures.map((t) => {
          const m = computeMasterTripMetrics(t, state.applications);
          const todo = t.postingStatus === 'Arhivat' ? [] : tripAttention(t, state.applications, state.supplierDeadlines, today);
          return `<li><a href="#plecare-${esc(t.id)}">
            <span class="dep-top"><strong>${esc(formatDateRange(t.dates))}</strong>${t.postingStatus !== 'Publicat' ? `<span class="badge">${esc(t.postingStatus === 'Draft' ? 'Ciornă' : t.postingStatus)}</span>` : ''}</span>
            ${seatBar(t, m)}
            <span class="dep-line"><span>${m.confirmedPax} din ${esc(t.maxPax)} locuri</span>${m.basisPax && !can('leader') ? `<span class="${m.profit >= 0 ? 'profit-text' : 'loss-text'}">${signed(m.profit, t.currency)}${m.isEstimate ? ' estimat' : ''}</span>` : ''}</span>
            ${todo.length ? `<span class="dep-todo">${esc(todo.slice(0, 2).join('. '))}</span>` : ''}
          </a></li>`;
        }).join('')}
      </ul>
      <button type="button" class="btn btn-ghost btn-sm add-departure" data-act="new-departure" data-id="${esc(main.id)}">+ Plecare nouă</button>
    </article>`;
}

/* ---------- 2. O PLECARE ---------- */

const TABS = [['clienti', 'Clienți'], ['camere', 'Camere'], ['anunturi', 'Anunțuri'], ['bani', 'Bani']];
/** Ce vede fiecare rol. Baza de date trimite oricum doar datele permise. */
export const tabsFor = () => (can('leader') ? [['clienti', 'Participanți'], ['camere', 'Camere']] : can('accountant') ? [TABS[3], TABS[2]] : TABS);

export function workspaceView(trip, ui) {
  const m = computeMasterTripMetrics(trip, state.applications);
  const apps = state.applications.filter((a) => a.tripId === trip.id);
  const siblings = groupCircuits(state.trips).find((c) => c.departures.some((t) => t.id === trip.id)).departures;
  const counts = { clienti: apps.filter((a) => a.stage !== 'Respins').length, anunturi: state.ads.filter((a) => a.tripId === trip.id).length };
  const body = { clienti: can('leader') ? travellersTab : clientsTab, camere: roomsTab, anunturi: adsTab, bani: moneyTab }[ui.tab](trip, apps, m, ui);
  return `
    <div class="trip-subbar no-print">
      <div class="trip-id">
        <a class="back-link" href="#circuite">${icon('arrowLeft')} Circuite</a>
        <h1>${esc(trip.title)}</h1>
        <div class="trip-meta">
          ${siblings.length > 1
            ? `<select class="inline-select" id="departure-select" aria-label="Alege plecarea">${options(siblings.map((t) => [t.id, formatDateRange(t.dates)]), trip.id)}</select>`
            : `<span>${esc(formatDateRange(trip.dates))}</span>`}
          <span class="trip-seats">${seatBar(trip, m)} ${m.confirmedPax} din ${esc(trip.maxPax)} locuri</span>
          ${m.basisPax && !can('leader') ? `<span class="badge ${m.profit >= 0 ? 'badge-profit' : 'badge-danger'}">Profit ${m.isEstimate ? 'estimat ' : ''}${signed(m.profit, trip.currency)}</span>` : ''}
        </div>
      </div>
      <div class="header-actions">
        <button type="button" class="btn btn-secondary" data-act="copy-link">${icon('link')} Link înscriere</button>
        <a class="btn btn-secondary" href="#editare-${esc(trip.id)}">${icon('edit')} Editează</a>
      </div>
    </div>
    <div class="trip-tabs no-print" role="group" aria-label="Secțiuni plecare">
      ${tabsFor().map(([k, label]) => `<button type="button" data-tab="${k}" aria-pressed="${ui.tab === k}">${label}${counts[k] ? ` <span>${counts[k]}</span>` : ''}</button>`).join('')}
    </div>
    ${body}`;
}

function travellersTab(trip, apps) {
  const list = apps.filter((a) => holdsSpot(a.stage)).map((a) => ({ a, c: customerOf(a) })).sort((x, y) => x.c.name.localeCompare(y.c.name, 'ro'));
  return `<div class="page-container tab-page">${list.length ? `<ul class="card pays people">${list.map(({ a, c }) => `
    <li><span><strong>${esc(c.name)}</strong><small>${persons(a.pax)}</small></span><span>${c.phone ? `<a class="btn btn-secondary btn-sm" href="tel:${esc(c.phone.replace(/[^\d+]/g, ''))}">${esc(c.phone)}</a>` : '<small>Fără telefon</small>'}</span></li>`).join('')}</ul>` : '<div class="card muted">Niciun participant confirmat încă.</div>'}</div>`;
}

function clientsTab(trip, apps, m, ui) {
  const app = apps.find((a) => a.id === ui.appId);
  return `
    <div class="ats-shell" data-pane="${app ? ui.pane : 'list'}">
      <aside class="ats-rail-left" aria-label="Clienți">
        <div class="rail-actions">
          <button type="button" class="btn btn-accent" data-act="apply">${icon('userPlus')} Adaugă</button>
          <button type="button" class="btn btn-secondary" data-act="import">${icon('upload')} Importă</button>
        </div>
        ${apps.length ? APPLICATION_STAGES.map((stage) => {
          const items = apps.filter((a) => a.stage === stage);
          return items.length ? `<section><h2 class="stage-head">${esc(stage)} <span>${items.length}</span></h2>${items.map((a) => `
            <button type="button" class="trip-list-item ${a.id === ui.appId ? 'is-active' : ''}" data-app="${esc(a.id)}" ${a.id === ui.appId ? 'aria-current="true"' : ''}>
              <span class="trip-item-top"><span>${esc(customerOf(a).name)}</span>${qualDot(a.qualificationStatus, a.qualificationReasons)}</span>
              <span class="trip-item-meta">${persons(a.pax)}${a.notes[0] ? `, ${esc(a.notes[0])}` : ''}</span>
            </button>`).join('')}</section>` : '';
        }).join('') : '<p class="muted small pad">Niciun client încă. Adaugă unul sau importă lista din Excel.</p>'}
      </aside>
      ${app ? clientPanes(trip, apps, app, m, ui) : '<main class="ats-center"><div class="card muted">Alege un client din listă.</div></main><aside class="ats-rail-right"></aside>'}
    </div>`;
}

function clientPanes(trip, apps, app, m, ui) {
  const cust = customerOf(app);
  const pax = Number(app.pax || 1);
  const total = pax * Number(trip.pricePerPax || 0);
  const deposit = Math.round(total * 0.3);
  const next = NEXT_STEP[app.stage];
  const blocked = next && !hasRoomFor(trip, state.applications, app, next[0]);
  const ad = byId('ads', app.adId);
  const msg = renderMessageTemplate(ui.tplId, { trip, app, customer: cust, metrics: m });
  const paneNav = `<div class="pane-nav"><button type="button" class="btn btn-ghost" data-pane="list">${icon('arrowLeft')} Clienți</button><div class="seg"><button type="button" data-pane="details" aria-pressed="${ui.pane === 'details'}">Detalii</button><button type="button" data-pane="comms" aria-pressed="${ui.pane === 'comms'}">Mesaje</button></div></div>`;
  return `
    <main class="ats-center">
      ${paneNav}
      <div class="card">
        <div class="master-header">
          <div>
            <h2>${esc(cust.name)}</h2>
            <p class="muted small client-sub">${channelIcon(cust.channel)} ${esc(cust.channel)}, aplicat pe ${esc(formatDay(app.appliedAt))}${ad ? `, din anunțul „${esc(ad.name)}”` : ''}</p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-act="edit-client">${icon('edit')} Editează</button>
        </div>
        <div class="stage-row">
          <select class="input" id="stage-select" aria-label="Etapă">${options(APPLICATION_STAGES, app.stage)}</select>
          ${next ? `<button type="button" class="btn btn-primary" data-act="next-stage" ${blocked ? 'disabled' : ''}>${esc(next[1])}</button>` : ''}
        </div>
        ${blocked ? `<p class="hint-warn">Mai sunt ${m.spotsRemaining} locuri libere, iar clientul are nevoie de ${pax}. ${app.stage === 'Listă de așteptare' ? 'Rămâne pe lista de așteptare.' : 'Mută-l pe lista de așteptare sau mărește grupul.'}</p>` : ''}
        ${app.qualificationStatus !== 'Calificat automat' ? `<p class="hint-warn">${esc((app.qualificationReasons || []).join('. '))}</p>` : ''}
        ${cust.phone || cust.email ? `<p class="small contact">${cust.phone ? `<a href="tel:${esc(cust.phone.replace(/[^\d+]/g, ''))}">${esc(cust.phone)}</a>` : ''}${cust.email ? `<a href="mailto:${esc(cust.email)}">${esc(cust.email)}</a>` : ''}</p>` : ''}
        ${cust.note ? `<p class="small client-note">${esc(cust.note)}</p>` : ''}
        <dl class="facts">
          <div><dt>Persoane</dt><dd>${pax}</dd></div>
          <div><dt>Buget de persoană</dt><dd>${app.budgetPerPax ? fmtMoney(app.budgetPerPax, trip.currency) : 'Nespecificat'}</dd></div>
          <div><dt>Total de plată</dt><dd>${fmtMoney(total, trip.currency)}</dd></div>
        </dl>
        <div class="pay-row">
          <label><input type="checkbox" id="deposit-toggle" ${app.depositPaid ? 'checked' : ''}> Avans 30%: ${fmtMoney(deposit, trip.currency)}</label>
          <label><input type="checkbox" id="full-toggle" ${app.paidInFull ? 'checked' : ''} ${app.depositPaid ? '' : 'disabled'}> Rest: ${fmtMoney(total - deposit, trip.currency)}</label>
        </div>
      </div>
      <div class="card">
        <h3>${icon('bed')} Cameră</h3>
        ${(trip.stays || []).map((s) => {
          const slot = app.roomByStay?.[s.id] || app;
          return `<div class="stay-row"><span><strong>${esc(s.name)}</strong><small>${s.nights === 1 ? '1 noapte' : `${esc(s.nights)} nopți`}</small></span>
            <select class="input" data-room="roomType" data-stay="${esc(s.id)}" aria-label="Tip cameră, ${esc(s.name)}">${options(ROOM_TYPES, slot.roomType || 'Double')}</select>
            <select class="input" data-room="roomCode" data-stay="${esc(s.id)}" aria-label="Număr cameră, ${esc(s.name)}">${options(roomCodes(s), slot.roomCode || 'Neasignat')}</select></div>`;
        }).join('') || '<p class="muted small">Adaugă o cazare din secțiunea Camere.</p>'}
      </div>
    </main>
    <aside class="ats-rail-right" aria-label="Mesaje și note">
      ${paneNav}
      <h3>Mesaj</h3>
      <select id="tpl-select" class="input" aria-label="Șablon mesaj">${options(MESSAGE_TEMPLATES.map((t) => [t.id, t.label]), ui.tplId)}</select>
      <textarea id="tpl-body" rows="8" class="input" aria-label="Text mesaj">${esc(msg.body)}</textarea>
      <div class="form-actions">
        <a class="btn btn-primary" id="wa-link" target="_blank" rel="noreferrer" href="https://wa.me/" data-to="${esc(whatsappNumber(cust.phone))}">${icon('chat')} WhatsApp</a>
        <a class="btn btn-secondary" id="mail-link" href="mailto:" data-to="${esc(cust.email || '')}" data-subject="${esc(msg.subject)}">${icon('mail')} Email</a>
        <button type="button" class="btn btn-ghost" data-act="copy-msg">Copiază</button>
      </div>
      <h3>Note și istoric</h3>
      <form id="note-form" class="note-form"><input id="note-input" class="input" placeholder="Scrie o notă" aria-label="Notă nouă" autocomplete="off"><button class="btn btn-secondary">Adaugă</button></form>
      <ol class="notes">${app.notes.map((n) => `<li>${esc(n)}</li>`).join('') || '<li class="muted">Nimic încă.</li>'}</ol>
    </aside>`;
}

export const roomCodes = (stay) => ['Neasignat', ...Array.from({ length: Math.max(8, Number(stay.doubleRooms || 0) + Number(stay.singleRooms || 0)) }, (_, i) => `Cam. ${i + 1}`)];

function roomsTab(trip, apps) {
  return `<div class="page-container tab-page">
    <div class="page-header"><h2>Camere</h2><button type="button" class="btn btn-secondary" data-act="add-stay">+ Cazare</button></div>
    ${(trip.stays || []).map((s) => {
      const r = analyzeRooming(apps, state.customers, s);
      const rooms = [...r.rooms].sort((a, b) => (b.roomCode === 'Neasignat') - (a.roomCode === 'Neasignat') || a.roomCode.localeCompare(b.roomCode, 'ro', { numeric: true }));
      return `<section class="card stay-card">
        <div class="master-header"><div><h3>${esc(s.name)}</h3><p class="muted small">${s.nights === 1 ? '1 noapte' : `${esc(s.nights)} nopți`}. Duble ocupate: ${r.usedDouble} din ${esc(s.doubleRooms)}. Single: ${r.usedSingle} din ${esc(s.singleRooms)}.</p></div>
          <div class="header-actions"><button type="button" class="btn btn-ghost btn-sm" data-act="edit-stay" data-id="${esc(s.id)}">Editează</button><button type="button" class="btn btn-secondary btn-sm" data-act="rooming" data-id="${esc(s.id)}">${icon('download')} Listă pentru hotel</button></div></div>
        ${r.inventoryWarnings.map((w) => `<p class="hint-warn">${esc(w)}</p>`).join('')}
        ${rooms.length ? `<ul class="rooms">${rooms.map((x) => `<li class="${x.roomCode === 'Neasignat' ? 'is-open' : ''}"><strong>${esc(x.roomCode === 'Neasignat' ? 'Fără cameră' : x.roomCode)}</strong><span>${x.guests.map(esc).join(', ')}</span><small>${x.roomCode === 'Neasignat' ? persons(x.pax) : `${esc(x.roomType)}, ${persons(x.pax)}`}${x.alert && x.roomCode !== 'Neasignat' ? `. <b>${esc(x.alert)}</b>` : ''}</small></li>`).join('')}</ul>` : '<p class="muted small">Niciun client de cazat încă.</p>'}
      </section>`;
    }).join('') || '<div class="card muted">Nicio cazare. Adaugă hotelul sau pensiunea ca să aloci camere.</div>'}
  </div>`;
}

function adsTab(trip, apps) {
  const order = ['Activ', 'Programat', 'Oprit', 'Ciornă', 'Încheiat'];
  const ads = state.ads.filter((a) => a.tripId === trip.id).sort((a, b) => order.indexOf(adPhase(a)) - order.indexOf(adPhase(b)) || String(a.startDate).localeCompare(String(b.startDate)));
  const all = ads.map((a) => adResults(a, apps));
  const sum = (k) => all.reduce((n, r) => n + r[k], 0);
  return `<div class="page-container tab-page">
    <div class="page-header"><h2>Anunțuri</h2><div class="header-actions"><button type="button" class="btn btn-secondary" data-act="promo-plan">Plan pe 4 săptămâni</button><button type="button" class="btn btn-accent" data-act="new-ad">+ Anunț</button></div></div>
    ${ads.length ? `
      <dl class="facts wide"><div><dt>Cheltuit</dt><dd>${moneyByCurrency(sumByCurrency(ads, 'spent'))}</dd></div><div><dt>Clienți aduși</dt><dd>${sum('applicants')}</dd></div><div><dt>Locuri confirmate</dt><dd>${sum('spots')}</dd></div></dl>
      <ul class="ad-list">${ads.map((a) => {
        const r = adResults(a, apps);
        const phase = adPhase(a);
        const period = a.startDate && a.endDate ? formatDateRange(`${a.startDate} → ${a.endDate}`) : a.startDate ? `din ${formatDay(a.startDate)}` : 'fără dată';
        return `<li class="card">
          <div class="ad-top"><div><h3>${esc(a.name)}</h3><p class="muted small">${esc(a.channel)}, ${esc(period)}</p></div><span class="phase phase-${{ Activ: 'on', Programat: 'soon', Oprit: 'off' }[phase] || 'idle'}">${esc(phase)}</span></div>
          ${a.text ? `<p class="ad-text">${esc(a.text)}</p>` : ''}
          <dl class="facts"><div><dt>Cheltuit</dt><dd>${fmtMoney(a.spent, a.currency)}${Number(a.budget) ? `<small>din ${fmtMoney(a.budget, a.currency)}</small>` : ''}</dd></div>
            <div><dt>Clienți aduși</dt><dd>${r.applicants}${r.costPerApplicant ? `<small>${fmtMoney(r.costPerApplicant, a.currency)} fiecare</small>` : ''}</dd></div>
            <div><dt>Locuri confirmate</dt><dd>${r.spots}${r.costPerSpot ? `<small>${fmtMoney(r.costPerSpot, a.currency)} pe loc</small>` : ''}</dd></div></dl>
          <div class="header-actions"><button type="button" class="btn btn-secondary btn-sm" data-act="copy-ad" data-id="${esc(a.id)}">Copiază textul și linkul</button><button type="button" class="btn btn-ghost btn-sm" data-act="edit-ad" data-id="${esc(a.id)}">${icon('edit')} Editează</button></div>
        </li>`;
      }).join('')}</ul>` : '<div class="card muted">Niciun anunț pentru această plecare. Adaugă unul sau pornește de la planul pe 4 săptămâni: teaser, program, poveste, ultimele locuri.</div>'}
    <p class="muted small foot-note">Anunțurile se publică din contul tău. Linkul fiecărui anunț arată din ce reclamă a venit clientul.</p>
  </div>`;
}

function moneyTab(trip, apps, m) {
  const rows = buildBillingExportRows(trip, apps, state.customers);
  const sum = (k) => rows.reduce((n, r) => n + r[k], 0);
  const ads = state.ads.filter((a) => a.tripId === trip.id);
  return `<div class="page-container tab-page">
    <div class="page-header"><h2>Bani</h2><a class="btn btn-secondary" href="#editare-${esc(trip.id)}">Editează costurile</a></div>
    <dl class="facts wide">
      <div><dt>Încasat</dt><dd>${fmtMoney(sum('incasat'), trip.currency)}</dd></div>
      <div><dt>De încasat</dt><dd>${fmtMoney(sum('rest_plata'), trip.currency)}</dd></div>
      <div><dt>Profit ${m.isEstimate ? 'estimat' : 'din locurile confirmate'}</dt><dd class="${m.profit >= 0 ? 'profit-text' : 'loss-text'}">${signed(m.profit, trip.currency)}</dd></div>
    </dl>
    <div class="two-col">
      <section class="card"><h3>Plăți clienți</h3>
        ${rows.length ? `<ul class="pays">${rows.map((r) => `<li><span><strong>${esc(r.client)}</strong><small>${esc(r.etapa)}, ${persons(r.pax)}</small></span><span><strong>${r.rest_plata ? fmtMoney(r.rest_plata, r.moneda) : 'Achitat'}</strong><small>${r.rest_plata ? `rest din ${fmtMoney(r.total, r.moneda)}` : fmtMoney(r.total, r.moneda)}</small></span></li>`).join('')}</ul>` : '<p class="muted small">Clienții apar aici după ce primesc oferta.</p>'}
      </section>
      <section class="card"><h3>Calcul ${m.isEstimate ? 'estimat' : ''} pentru ${persons(m.basisPax)}</h3>
        <dl class="sum"><div><dt>Încasări: ${m.basisPax} × ${fmtMoney(trip.pricePerPax, trip.currency)}</dt><dd>${fmtMoney(m.totalRevenue, trip.currency)}</dd></div>
          <div><dt>Furnizori: ${m.basisPax} × ${fmtMoney(trip.costPerPax, trip.currency)}</dt><dd>−${fmtMoney(m.basisPax * trip.costPerPax, trip.currency)}</dd></div>
          <div><dt>Cost fix pe grup</dt><dd>−${fmtMoney(m.basisPax ? trip.fixedCost : 0, trip.currency)}</dd></div>
          <div class="is-total"><dt>Profit</dt><dd>${signed(m.profit, trip.currency)}</dd></div></dl>
        ${ads.some((a) => Number(a.spent)) ? `<p class="muted small">Reclamele nu sunt incluse: ${Object.entries(sumByCurrency(ads, 'spent')).map(([c, v]) => fmtMoney(v, c)).join(' și ')}.</p>` : ''}
      </section>
    </div>
  </div>`;
}

/* ---------- 3. EDITARE ---------- */

export function editView(trip) {
  const { start, end } = parseDateRange(trip.dates);
  const images = Array.isArray(trip.images) ? trip.images : [];
  const hasClients = state.applications.some((a) => a.tripId === trip.id);
  const num = (name, label, min = 0) => `<div class="field"><label for="et-${name}">${label}</label><input id="et-${name}" name="${name}" type="number" inputmode="numeric" min="${min}" class="input" value="${esc(trip[name] ?? '')}"></div>`;
  return `
    <a class="back-link" href="#plecare-${esc(trip.id)}">${icon('arrowLeft')} Înapoi la plecare</a>
    <div class="page-header"><h1>Editează plecarea</h1></div>
    <form id="trip-edit-form" class="card form-stack" novalidate>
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
        <div class="field"><label for="et-theme">Culoare copertă</label><select id="et-theme" name="coverTheme" class="input">${options([['forest', 'Munte'], ['arctic', 'Arctic'], ['tropical', 'Tropical']], trip.coverTheme)}</select></div>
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

/* ---------- 4. RAPOARTE ---------- */

export function analyticsView() {
  const live = state.trips.filter((t) => t.postingStatus !== 'Arhivat');
  const a = computeAnalytics(live, state.applications.filter((x) => live.some((t) => t.id === x.tripId)));
  const maxFunnel = Math.max(1, ...a.funnel.map((f) => f.count));
  const maxRev = {};
  for (const t of a.byTrip) maxRev[t.currency] = Math.max(1, maxRev[t.currency] || 0, t.revenue);
  return `
    <div class="page-header"><div><h1>Rapoarte</h1><p class="muted small">Plecările nearhivate. Sumele rămân separate pe monede.</p></div></div>
    <dl class="facts wide">
      <div><dt>Profit${a.byTrip.some((t) => t.revenue && t.isEstimate) ? ', cu estimări' : ''}</dt><dd class="profit-text">${moneyByCurrency(a.byCurrency, 'profit')}</dd></div>
      <div><dt>Venituri</dt><dd>${moneyByCurrency(a.byCurrency, 'revenue')}</dd></div>
      <div><dt>Locuri ocupate</dt><dd>${a.occupancyPct}%</dd></div>
    </dl>
    <div class="two-col">
      <section class="card"><h2>Pe plecări</h2>${a.byTrip.map((t) => `
        <a class="bar-row" href="#plecare-${esc(t.id)}"><span><strong>${esc(t.title)}</strong><small>${esc(formatDateRange(t.dates))}, ${t.confirmedPax} din ${t.maxPax} locuri</small></span>
          <span class="bar-track"><i style="width:${Math.round((t.revenue / maxRev[t.currency]) * 100)}%"></i></span>
          <span class="bar-val"><strong>${t.revenue ? signed(t.profit, t.currency) : 'Fără vânzări'}</strong>${t.revenue && t.isEstimate ? '<small>estimat</small>' : ''}</span></a>`).join('')}</section>
      <section class="card"><h2>Pe etape</h2>${a.funnel.map((f) => `
        <div class="bar-row is-compact"><span>${esc(f.stage)}</span><span class="bar-track"><i class="is-accent" style="width:${Math.round((f.count / maxFunnel) * 100)}%"></i></span><strong class="bar-val">${f.count}</strong></div>`).join('')}</section>
    </div>`;
}

/* ---------- 5. SARCINI ---------- */

export function tasksView() {
  const today = getTodayIso();
  const items = [
    ...state.supplierDeadlines.map((d) => ({ kind: 'supplierDeadlines', id: d.id, title: d.supplierName, sub: `${d.kind === 'Rooming cut-off' ? 'Lista de camere' : esc(d.kind)}${d.amount ? `, ${fmtMoney(d.amount, d.currency)}` : ''}`, ...pick(d) })),
    ...state.tasks.map((t) => ({ kind: 'tasks', id: t.id, title: t.title, sub: '', ...pick(t) })),
  ].sort((a, b) => a.done - b.done || (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
  return `
    <div class="page-header"><div><h1>Sarcini</h1><p class="muted small">Termene de furnizori și lucruri de făcut, în ordinea datei.</p></div>
      <div class="header-actions"><button type="button" class="btn btn-secondary" data-act="parse-email">+ Din email</button><button type="button" class="btn btn-accent" data-act="new-task">+ Sarcină</button></div></div>
    ${items.length ? `<ul class="card task-list">${items.map((x) => {
      const due = x.done ? 'none' : getDueStatus(x.dueDate, today);
      const trip = byId('trips', x.tripId);
      return `<li class="${x.done ? 'is-done' : ''}"><label><input type="checkbox" data-task="${x.kind}" data-id="${esc(x.id)}" ${x.done ? 'checked' : ''}><span><strong>${esc(x.title)}</strong><small>${[x.sub, x.dueDate && formatDay(x.dueDate), trip && esc(trip.title)].filter(Boolean).join(', ')}</small></span></label>
        ${getDueLabel(due) ? `<span class="badge ${due === 'overdue' ? 'badge-danger' : 'badge-warning'}">${getDueLabel(due)}</span>` : ''}
        <button type="button" class="btn btn-ghost btn-sm" data-act="del-task" data-kind="${x.kind}" data-id="${esc(x.id)}" aria-label="Șterge ${esc(x.title)}">Șterge</button></li>`;
    }).join('')}</ul>` : '<div class="card muted">Nicio sarcină. Lipește un email de la furnizor ca să creezi un termen din el.</div>'}`;
}
const pick = ({ dueDate, done, tripId }) => ({ dueDate, done: Boolean(done), tripId });
