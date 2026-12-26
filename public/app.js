/**
 * TravelAgencyOS: rute, evenimente și formulare. Ecranele sunt în views.js și public-pages.js.
 */
import { buildCsv, parseCsvText, planClientImport, VALID_CURRENCIES } from './csv-utils.js';
import { formatDateRange, getTodayIso, joinDateRange } from './date-utils.js';
import { nextMove, stepOf } from './moves.js';
import { APPLICATION_STAGES, ROOM_TYPES, buildApplication, buildHotelRoomingRows, cloneMasterTrip, computeMasterTripMetrics, hasRoomFor, holdsSpot, whatsappNumber, withStage } from './trip-utils.js';
import { MESSAGE_TEMPLATES, parseInboundEmailText, renderMessageTemplate } from './template-utils.js';
import { AD_CHANNELS, AD_STATUSES, buildApplyUrl, buildPromoPlan } from './ads-utils.js';
import { icon } from './icons.js';
import { byId, can, commit, createSeedState, customerOf, isCloud, me, openAgency, openDemo, refresh, stamp, state, subscribe, sync, syncStatus, uid } from './store.js';
import { cloudReady, errorText, rpc, signedIn, signOut, uploadPhoto } from './cloud.js';
import { agencyView, inviteView, loadInvite, loadTeam, loginView, messageView, noAgencyView, removeMember, ROLES, saveAgency, setLeader, submitAccount } from './account.js';
import { analyticsView, clientsView, editView, esc, fold, homeView, options, persons, tabsFor, todayView, workspaceView } from './views.js';
import { applyView, boardView, loadPublic, publicIsCloud, submitApplication } from './public-pages.js';

const $ = (id) => document.getElementById(id);
// Ce este deschis pe ecran ține de acest dispozitiv și nu se salvează cu datele.
const ui = { tab: 'clienti', appId: '', onClient: false };

/* ---------- RUTE ---------- */

function route() {
  const [, name, rest = ''] = location.hash.match(/^#([a-z]+)-?(.*)$/) || [];
  const [id, adId = ''] = decodeURIComponent(rest).split('--');
  return { name: name || 'azi', id, adId };
}

function render() {
  const { name, id, adId } = route();
  const isPublic = name === 'board' || name === 'apply';
  const full = isPublic || !me.mode || name === 'cont' || name === 'invitatie';
  $('agency').hidden = full;
  $('public').hidden = !full;
  if (full) return;
  $('public').innerHTML = '';
  const owner = can('owner');
  const allowed = { azi: owner, clienti: owner, client: owner, editare: owner, rapoarte: !can('leader'), agentie: isCloud() };
  let screen = allowed[name] === false ? 'circuite' : name;
  const app = screen === 'client' ? byId('applications', id) : null;
  const trip = app ? byId('trips', app.tripId) : ['plecare', 'editare'].includes(screen) ? byId('trips', id) : null;
  if (!trip && ['client', 'plecare', 'editare'].includes(screen)) screen = 'circuite';
  document.querySelectorAll('[data-nav]').forEach((a) => {
    a.hidden = allowed[a.dataset.nav] === false;
    if (a.dataset.nav === (trip ? 'circuite' : screen)) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  if (trip) {
    const tabs = tabsFor().map(([k]) => k);
    const apps = state.applications.filter((a) => a.tripId === trip.id);
    // Fără client ales, pe ecran lat se arată primul din listă.
    Object.assign(ui, { tab: !app && tabs.includes(adId) ? adId : tabs[0], onClient: Boolean(app), appId: app?.id || APPLICATION_STAGES.map((s) => apps.find((a) => a.stage === s)).find(Boolean)?.id || '' });
  }
  const html = trip ? (screen === 'editare' ? editView(trip) : workspaceView(trip, ui)) : ({ azi: todayView, clienti: clientsView, rapoarte: analyticsView, agentie: agencyView }[screen] || homeView)();
  // Redesenarea păstrează focusul, ca tastatura să nu piardă locul.
  const focusId = document.activeElement?.id;
  $('screen').className = trip && screen !== 'editare' ? '' : `page-container${['editare', 'azi', 'clienti', 'agentie'].includes(screen) ? ' narrow' : ''}`;
  $('screen').innerHTML = html;
  if (!can('owner')) lockScreen();
  if (focusId && $('screen').querySelector(`#${CSS.escape(focusId)}`)) $(focusId).focus({ preventScroll: true });
}

/** Pentru roluri fără drept de modificare: butoanele lipsesc, iar serverul refuză oricum. */
const READ_ACTS = new Set(['rooming', 'copy-link', 'copy-ad', 'sign-out']);
function lockScreen() {
  $('screen').querySelectorAll('[data-act]').forEach((el) => { if (!READ_ACTS.has(el.dataset.act)) el.remove(); });
  $('screen').querySelectorAll('a[href^="#editare"]').forEach((el) => el.remove());
}

function showPill() {
  const [text, cls] = !isCloud() ? ['Demo local', ''] : { saved: ['Salvat', 'is-cloud'], saving: ['Se salvează…', 'is-cloud'], unsaved: ['Nesalvat', 'is-unsaved'] }[syncStatus];
  $('pill').textContent = text;
  $('pill').className = `local-pill ${cls}`;
  $('pill').href = isCloud() ? '#agentie' : '#cont';
  $('pill').title = isCloud() ? '' : 'Datele rămân pe acest dispozitiv. Nu introduce date personale reale.';
}
document.addEventListener('syncstatus', showPill);

/** Aduce ce îi trebuie paginii din adresă, apoi o desenează. */
let visit = 0;
async function open() {
  const mine = ++visit;
  const { name, id } = route();
  const paint = (html) => { if (mine === visit) { $('public').innerHTML = html; render(); } };
  try {
    if (name === 'board' || name === 'apply') {
      if (!publicIsCloud(name, id) && !me.mode) await openDemo();
      await loadPublic(name, id);
      return paint(name === 'board' ? boardView() : applyView(id));
    }
    if (name === 'invitatie') {
      await loadInvite(id);
      return paint(inviteView());
    }
    if (name === 'cont' && !signedIn()) return paint(cloudReady ? loginView(Boolean(pendingInvite)) : messageView('Doar demo', 'Această copie nu are conturi.'));
    if (!me.mode || (name === 'cont' && !isCloud())) {
      if (signedIn()) {
        const mineToo = await rpc('my_agencies');
        if (!mineToo.length) return paint(noAgencyView());
        await openAgency(mineToo[0]);
      } else if (cloudReady && !wantsDemo()) return paint(loginView(false));
      else await openDemo();
    }
    if (name === 'cont') { location.hash = 'azi'; return; }
    if (name === 'agentie') await loadTeam();
    if (mine !== visit) return;
    showPill();
    render();
  } catch (e) {
    if (e.code === 'SIGNED_OUT') { me.mode = ''; paint(loginView(false)); } else paint(messageView('Nu s-a putut deschide', errorText(e), true));
  }
}
const DEMO_KEY = 'travelagencyos_demo';
function wantsDemo() { try { return localStorage.getItem(DEMO_KEY) === '1'; } catch { return false; } }
function setDemo(on) { try { if (on) localStorage.setItem(DEMO_KEY, '1'); else localStorage.removeItem(DEMO_KEY); } catch { /* alegerea ține cât pagina */ } }
let pendingInvite = '';

const go = (hash) => { location.hash = hash; };
addEventListener('hashchange', () => { const stay = innerWidth > 900 && ui.onClient && route().name === 'client'; closeModal(); open(); if (!stay) scrollTo(0, 0); });

/* ---------- MESAJE SCURTE ȘI ANULARE ---------- */

let toastTimer = 0;
function toast(text, undo) {
  clearTimeout(toastTimer);
  const el = $('toast');
  el.innerHTML = `<span>${esc(text)}</span>${undo ? '<button type="button">Anulează</button>' : ''}`;
  el.hidden = false;
  el.querySelector('button')?.addEventListener('click', () => { undo(); toast('Modificarea a fost anulată'); });
  toastTimer = setTimeout(() => { el.hidden = true; }, undo ? 7000 : 3500);
}
/** Modifică datele și oferă „Anulează”. */
const change = (text, fn) => toast(text, commit(fn));

async function copy(text, ok) {
  try {
    await navigator.clipboard.writeText(text);
    toast(ok);
  } catch {
    openModal({ title: 'Copiază textul', fields: `<textarea class="input" rows="8" readonly aria-label="Text de copiat">${esc(text)}</textarea><p class="muted small">Copierea automată este blocată aici. Selectează textul și copiază-l.</p>`, submit: 'Gata', onSubmit: () => {} });
  }
}

/* ---------- MODAL ---------- */

let modal = null;
let lastFocus = null;
function openModal(config) {
  if (!modal) lastFocus = document.activeElement;
  modal = config;
  $('modal-title').textContent = config.title;
  $('modal-fields').innerHTML = config.fields;
  $('modal-submit').textContent = config.submit ?? 'Salvează';
  $('modal-submit').hidden = config.submit === '';
  $('modal-delete').hidden = !config.onDelete;
  $('modal-delete').textContent = config.deleteLabel || 'Șterge';
  $('modal-error').hidden = true;
  if (!$('app-modal').open) $('app-modal').showModal();
  config.onOpen?.();
}
function closeModal() {
  modal = null;
  if ($('app-modal').open) $('app-modal').close();
  if (lastFocus?.isConnected) lastFocus.focus({ preventScroll: true });
}
const modalError = (msg) => { $('modal-error').textContent = msg; $('modal-error').hidden = false; };
$('app-modal').addEventListener('close', () => { modal = null; });
$('app-modal').addEventListener('click', (e) => { if (e.target === $('app-modal') || e.target.closest('[data-close]')) closeModal(); });
$('modal-delete').addEventListener('click', () => { const fn = modal.onDelete; closeModal(); fn(); });
$('modal-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!modal) return;
  const { onSubmit } = modal;
  const error = onSubmit(Object.fromEntries(new FormData(e.target).entries()));
  if (error) modalError(error);
  else closeModal();
});

const field = (id, label, attrs = '', value = '') => `<div class="field"><label for="${id}">${label}</label><input id="${id}" name="${id}" class="input" ${attrs} value="${esc(value)}"></div>`;
const select = (id, label, list, value) => `<div class="field"><label for="${id}">${label}</label><select id="${id}" name="${id}" class="input">${options(list, value)}</select></div>`;
const area = (id, label, rows, value = '', attrs = '') => `<div class="field"><label for="${id}">${label}</label><textarea id="${id}" name="${id}" rows="${rows}" class="input" ${attrs}>${esc(value)}</textarea></div>`;
const two = (...x) => `<div class="two-col-tight">${x.join('')}</div>`;
const NUM = 'type="number" inputmode="numeric" min="0"';

const currentTrip = () => { const { name, id } = route(); return byId('trips', name === 'client' ? byId('applications', id)?.tripId : id); };
const currentApp = () => byId('applications', ui.appId);
const note = (app, text) => app.notes.unshift(stamp(text));

/* ---------- CLIENȚI ---------- */

const contacted = (app) => { app.touchedAt = getTodayIso(); };

function moveTo(app, stage, text = '') {
  const trip = byId('trips', app.tripId);
  if (app.stage === stage) return;
  if (!hasRoomFor(trip, state.applications, app, stage)) return toast('Nu mai sunt destule locuri. Pune clientul pe așteptare sau mărește grupul.');
  const label = stepOf(stage).label.toLowerCase();
  change(`${customerOf(app).name}: ${label}`, () => {
    Object.assign(app, withStage(app, stage));
    contacted(app);
    note(app, text || `Etapă: ${label}`);
  });
}
function paid(app, what) {
  if (what === 'full') change(`${customerOf(app).name}: plată completă`, () => { app.paidInFull = true; contacted(app); note(app, 'Rest primit'); });
  else if (holdsSpot(app.stage)) change('Avans notat', () => { app.depositPaid = true; note(app, 'Avans primit'); });
  else moveTo(app, 'Avans achitat', 'Avans primit');
}

/** Mesajul și etapa sunt un singur pas: cine primește oferta trece singur la „Ofertă”. */
function messageModal(app, step, first) {
  const trip = byId('trips', app.tripId);
  const cust = customerOf(app);
  const wa = whatsappNumber(cust.phone);
  const fill = (id) => renderMessageTemplate(id, { trip, app, customer: cust, metrics: computeMasterTripMetrics(trip, state.applications) });
  let { subject, body } = fill(first);
  openModal({
    title: cust.name,
    submit: '',
    fields: `<div class="field"><label for="tpl-select">Mesaj</label><select id="tpl-select" class="input">${options(MESSAGE_TEMPLATES.map((t) => [t.id, t.label]), first)}</select></div>
      <textarea id="tpl-body" rows="9" class="input" aria-label="Text mesaj">${esc(body)}</textarea>
      ${step ? `<p class="small">După trimitere trece la „${stepOf(step).label}”.</p>` : ''}
      <div class="send"><a class="btn btn-primary" id="wa-link" target="_blank" rel="noreferrer" href="https://wa.me/${esc(wa)}">Deschide WhatsApp</a><a class="btn btn-secondary" id="mail-link" href="mailto:">Email</a><button type="button" class="btn btn-secondary" id="copy-msg">Copiază</button></div>
      <button type="button" class="link-btn" id="already-sent">L-am trimis deja</button>`,
    onOpen() {
      const mark = (where) => {
        const text = `Mesaj${where}: ${MESSAGE_TEMPLATES.find((t) => t.id === $('tpl-select').value).label.toLowerCase()}`;
        closeModal();
        if (step) moveTo(app, step, text);
        else change('Mesaj notat', () => { contacted(app); note(app, text); });
      };
      const enc = () => encodeURIComponent($('tpl-body').value);
      $('tpl-select').addEventListener('change', (e) => { ({ subject, body } = fill(e.target.value)); $('tpl-body').value = body; });
      $('wa-link').addEventListener('click', (e) => { e.currentTarget.href = `https://wa.me/${wa}?text=${enc()}`; setTimeout(() => mark(' pe WhatsApp'), 300); });
      $('mail-link').addEventListener('click', (e) => { e.currentTarget.href = `mailto:${encodeURIComponent(cust.email || '').replace('%40', '@')}?subject=${encodeURIComponent(subject)}&body=${enc()}`; setTimeout(() => mark(' pe email'), 300); });
      $('copy-msg').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('tpl-body').value); $('copy-msg').textContent = 'Copiat'; } catch { $('tpl-body').select(); } });
      $('already-sent').addEventListener('click', () => mark(''));
    },
  });
}

function clientModal(app) {
  const here = currentTrip();
  const open = state.trips.filter((t) => t.postingStatus !== 'Arhivat').sort((a, b) => String(a.dates).localeCompare(String(b.dates)));
  let trip = here || open[0];
  if (!trip) return departureModal(null);
  const cust = app ? customerOf(app) : null;
  const ads = state.ads.filter((a) => a.tripId === trip.id && a.status !== 'Ciornă');
  const channels = [...new Set(['WhatsApp', 'Instagram', 'Facebook', 'Email', 'Telefon', 'Pagina publică', cust?.channel].filter(Boolean))];
  openModal({
    title: app ? 'Editează clientul' : 'Client nou',
    fields: `${isCloud() ? '' : '<p class="demo-note">Demo local: folosește nume inventate, fără CNP, pașaport sau telefon.</p>'}
      ${here ? '' : select('tripId', 'Plecare', open.map((t) => [t.id, `${t.title}, ${formatDateRange(t.dates)}`]), trip.id)}
      ${field('name', 'Nume', 'maxlength="80" autocomplete="off"', cust?.name)}
      ${isCloud() ? two(field('phone', 'Telefon', 'type="tel" maxlength="30" autocomplete="off"', cust?.phone), field('email', 'Email', 'type="email" maxlength="160" autocomplete="off"', cust?.email)) : ''}
      ${two(field('pax', 'Persoane', 'type="number" inputmode="numeric" min="1" max="50"', app?.pax ?? 2), field('budgetPerPax', here ? `Buget de persoană (${esc(trip.currency)})` : 'Buget de persoană', NUM, app?.budgetPerPax ?? (here ? trip.pricePerPax : '')))}
      ${two(select('channel', 'Canal', channels, cust?.channel || 'WhatsApp'), app ? '' : select('roomType', 'Cameră preferată', ROOM_TYPES, 'Double'))}
      ${ads.length && here ? select('adId', 'A venit din anunțul', [['', 'Altă sursă'], ...ads.map((a) => [a.id, `${a.name} (${a.channel})`])], app?.adId || '') : ''}
      ${area('note', 'Observații', 2, cust?.note, 'maxlength="2000"')}${isCloud() && app ? '<button type="button" class="link-btn" id="copy-client" style="align-self:flex-start">Copiază datele clientului, dacă ți le cere</button>' : ''}`,
    onOpen() {
      $('copy-client')?.addEventListener('click', () => copy(clientFile(cust), 'Datele clientului au fost copiate'));
    },
    onSubmit(d) {
      if (!here) trip = byId('trips', d.tripId);
      const name = d.name.trim();
      const pax = Number(d.pax);
      const contact = isCloud() ? { phone: d.phone.trim(), email: d.email.trim() } : {};
      if (!name) return 'Scrie numele clientului.';
      if (!Number.isInteger(pax) || pax < 1 || pax > 50) return 'Scrie un număr de persoane între 1 și 50.';
      if (app) {
        if (!hasRoomFor(trip, state.applications, app, app.stage, pax)) return 'Nu mai sunt destule locuri pentru atâtea persoane.';
        change('Client salvat', () => {
          Object.assign(app, { pax, budgetPerPax: Number(d.budgetPerPax) || 0, adId: d.adId || '' });
          const q = buildApplication(trip, state.applications.filter((a) => a.id !== app.id), { ...d, name, pax }, {}).application;
          Object.assign(app, { qualificationStatus: q.qualificationStatus, qualificationReasons: q.qualificationReasons });
          Object.assign(cust, { name, channel: d.channel, note: d.note.trim(), ...contact });
        });
      } else {
        change('Client adăugat', (s) => {
          const { customer, application } = buildApplication(trip, s.applications, { ...d, ...contact, name, pax, note: d.note.trim() }, { customerId: uid('cust'), applicationId: uid('app'), date: getTodayIso() });
          note(application, 'Adăugat în aplicație');
          s.customers.unshift(customer);
          s.applications.unshift(application);
          setTimeout(() => go(`client-${application.id}`));
        });
      }
      return '';
    },
    deleteLabel: 'Scoate clientul',
    onDelete: app && (() => { go(`plecare-${trip.id}`); change('Client scos', (s) => {
      s.applications = s.applications.filter((a) => a.id !== app.id);
      if (!s.applications.some((a) => a.customerId === cust.id)) s.customers = s.customers.filter((c) => c.id !== cust.id);
    }); }),
  });
}

/** Tot ce păstrează agenția despre un client, în text simplu. */
function clientFile(cust) {
  const trips = state.applications.filter((a) => a.customerId === cust.id).map((a) => {
    const t = byId('trips', a.tripId);
    return [`${t.title}, ${t.dates}`, `  Etapă: ${a.stage}. ${persons(a.pax)}. Buget: ${a.budgetPerPax} ${t.currency}. Cameră: ${a.roomType}, ${a.roomCode}`, ...a.notes.map((n) => `  ${n}`)].join('\n');
  });
  return [`Nume: ${cust.name}`, `Telefon: ${cust.phone || '-'}`, `Email: ${cust.email || '-'}`, `Canal: ${cust.channel || '-'}`, `Observații: ${cust.note || '-'}`, '', ...trips].join('\n');
}

function importModal() {
  const trip = currentTrip();
  let plan = null;
  const refresh = () => {
    const parsed = parseCsvText($('raw').value);
    plan = planClientImport(parsed, {
      stages: APPLICATION_STAGES,
      contacts: isCloud(),
      existingNames: state.applications.filter((a) => a.tripId === trip.id).map((a) => customerOf(a).name),
      spotsRemaining: computeMasterTripMetrics(trip, state.applications).spotsRemaining,
    });
    $('import-preview').innerHTML = !$('raw').value.trim() ? '' : !plan.hasName ? '<p class="hint-warn">Nu găsesc coloana cu numele. Prima linie trebuie să fie antetul, de exemplu: Nume, Persoane, Buget, Etapă.</p>' : `
      <p><strong>${plan.clients.length === 1 ? 'Un client nou' : `${plan.clients.length} clienți noi`}</strong></p>
      <ul class="pays">${plan.clients.slice(0, 5).map((c) => `<li><span>${esc(c.name)}<small>${persons(c.pax)}</small></span><span>${esc(c.stage)}</span></li>`).join('')}</ul>
      ${plan.clients.length > 5 ? `<p class="muted small">și încă ${plan.clients.length - 5}</p>` : ''}
      ${plan.waitlisted ? '<p class="hint-warn">Nu încap toți. Cei fără loc intră pe lista de așteptare.</p>' : ''}
      ${plan.skipped.length ? `<p class="hint-warn">Nu se importă: ${plan.skipped.slice(0, 4).map((s) => `linia ${s.line} (${esc(s.reason.toLowerCase())})`).join(', ')}${plan.skipped.length > 4 ? ` și încă ${plan.skipped.length - 4}` : ''}.</p>` : ''}
      ${plan.ignoredColumns.length ? `<p class="muted small">Coloane ignorate: ${plan.ignoredColumns.map(esc).join(', ')}.${isCloud() ? '' : ' Demo-ul nu păstrează date de contact.'}</p>` : ''}`;
  };
  openModal({
    title: 'Importă clienți',
    submit: 'Importă',
    fields: `<p class="small">Copiază rândurile din Excel sau Google Sheets, cu antet, și lipește-le aici.</p>
      ${area('raw', 'Rânduri copiate', 6, '', 'spellcheck="false" placeholder="Nume    Persoane    Buget    Etapă"')}
      <div class="header-actions"><label class="btn btn-secondary btn-sm file-btn">Alege fișier CSV<input id="import-file" type="file" accept=".csv,.tsv,.txt,text/csv"></label></div><div id="import-preview" class="stack" aria-live="polite"></div>`,
    onOpen() {
      $('raw').addEventListener('input', refresh);
      $('import-file').addEventListener('change', async (e) => { const f = e.target.files[0]; if (f && $('raw')) { $('raw').value = await f.text(); refresh(); } });
    },
    onSubmit() {
      if (!plan?.clients.length) return 'Nu este niciun client nou de importat.';
      change(plan.clients.length === 1 ? 'Un client importat' : `${plan.clients.length} clienți importați`, (s) => {
        for (const c of plan.clients) {
          const { customer, application } = buildApplication(trip, s.applications, c, { customerId: uid('cust'), applicationId: uid('app'), date: getTodayIso() });
          Object.assign(application, withStage(application, c.stage));
          note(application, 'Importat din tabel');
          s.customers.push(customer);
          s.applications.push(application);
        }
      });
      return '';
    },
  });
}

/* ---------- CAMERE ---------- */

function stayModal(stay) {
  const trip = currentTrip();
  openModal({
    title: stay ? 'Editează cazarea' : 'Cazare nouă',
    fields: `${field('name', 'Hotel sau pensiune', '', stay?.name)}${field('nights', 'Nopți', 'type="number" inputmode="numeric" min="1"', stay?.nights ?? 3)}${two(field('doubleRooms', 'Camere duble sau twin', NUM, stay?.doubleRooms ?? 5), field('singleRooms', 'Camere single', NUM, stay?.singleRooms ?? 2))}`,
    onSubmit(d) {
      if (!d.name.trim()) return 'Scrie numele cazării.';
      change('Cazare salvată', () => {
        const next = { name: d.name.trim(), nights: Math.max(1, Number(d.nights) || 1), doubleRooms: Number(d.doubleRooms) || 0, singleRooms: Number(d.singleRooms) || 0 };
        if (stay) Object.assign(stay, next);
        else (trip.stays ??= []).push({ id: uid('stay'), ...next });
      });
      return '';
    },
    deleteLabel: 'Șterge cazarea',
    onDelete: stay && (() => change('Cazare ștearsă', () => { trip.stays = trip.stays.filter((s) => s.id !== stay.id); })),
  });
}

function roomingModal(stay) {
  const trip = currentTrip();
  const rows = buildHotelRoomingRows(state.applications.filter((a) => a.tripId === trip.id), state.customers, stay).sort((a, b) => a.camera.localeCompare(b.camera, 'ro', { numeric: true }));
  if (!rows.length) return toast('Alocă întâi cel puțin o cameră.');
  const text = [`${stay.name}, ${trip.title}`, ...rows.map((r) => `${r.camera}, ${r.tip_camera}, ${persons(r.pax)}: ${r.oaspeti}`)].join('\n');
  openModal({
    title: 'Listă pentru hotel',
    submit: 'Copiază lista',
    fields: `<p class="muted small">Fără prețuri sau alte date interne.</p><textarea class="input" rows="${Math.min(12, rows.length + 2)}" readonly aria-label="Lista de camere">${esc(text)}</textarea><div><button type="button" class="btn btn-secondary" id="rooming-csv">${icon('download')} Descarcă pentru Excel</button></div>`,
    onOpen() {
      $('rooming-csv').addEventListener('click', () => {
        const url = URL.createObjectURL(new Blob([buildCsv(['cazare', 'camera', 'tip_camera', 'oaspeti', 'pax', 'observatii'], rows)], { type: 'text/csv;charset=utf-8' }));
        const a = Object.assign(document.createElement('a'), { href: url, download: `camere-${stay.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')}.csv` });
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      });
    },
    onSubmit() { setTimeout(() => copy(text, 'Lista a fost copiată')); return ''; },
  });
}

/* ---------- ANUNȚURI ---------- */

function adModal(ad) {
  const trip = currentTrip();
  openModal({
    title: ad ? 'Editează anunțul' : 'Anunț nou',
    fields: `${field('name', 'Nume', '', ad?.name)}
      ${two(select('channel', 'Canal', AD_CHANNELS, ad?.channel || 'Facebook'), select('status', 'Stare', AD_STATUSES, ad?.status || 'Ciornă'))}
      ${two(field('startDate', 'Începe', 'type="date"', ad?.startDate), field('endDate', 'Se termină', 'type="date"', ad?.endDate))}
      ${two(field('budget', 'Buget', NUM + ' step="0.01"', ad?.budget ?? ''), field('spent', 'Cheltuit până acum', NUM + ' step="0.01"', ad?.spent ?? ''))}
      ${select('currency', 'Monedă', VALID_CURRENCIES, ad?.currency || trip.currency)}
      ${area('text', 'Text', 6, ad?.text)}`,
    onSubmit(d) {
      if (!d.name.trim()) return 'Dă un nume anunțului.';
      if (d.startDate && d.endDate && d.endDate < d.startDate) return 'Data de final este înaintea celei de început.';
      change('Anunț salvat', (s) => {
        const next = { ...d, name: d.name.trim(), text: d.text.trim(), budget: Math.max(0, Number(d.budget) || 0), spent: Math.max(0, Number(d.spent) || 0) };
        if (ad) Object.assign(ad, next);
        else s.ads.unshift({ id: uid('ad'), tripId: trip.id, ...next });
      });
      return '';
    },
    deleteLabel: 'Șterge anunțul',
    onDelete: ad && (() => change('Anunț șters', (s) => {
      s.ads = s.ads.filter((a) => a.id !== ad.id);
      for (const a of s.applications) if (a.adId === ad.id) a.adId = '';
    })),
  });
}

/* ---------- CIRCUITE ȘI SARCINI ---------- */

function departureModal(source) {
  openModal({
    title: source ? 'Plecare nouă' : 'Circuit nou',
    submit: 'Creează',
    fields: `${source ? `<p class="small">Preia programul, prețurile și cazările de la „${esc(source.title)}”, fără clienți și anunțuri.</p>` : field('title', 'Nume circuit') + field('destination', 'Destinație')}${two(field('start', 'Plecare', 'type="date"'), field('end', 'Întoarcere', 'type="date"'))}`,
    onSubmit(d) {
      if (!source && !d.title.trim()) return 'Scrie numele circuitului.';
      if (!d.start) return 'Alege data plecării.';
      if (d.end && d.end < d.start) return 'Întoarcerea este înaintea plecării.';
      const id = uid('trip');
      const dates = joinDateRange(d.start, d.end);
      change(source ? 'Plecare creată ca ciornă' : 'Circuit creat ca ciornă', (s) => {
        s.trips.push(source
          ? { ...cloneMasterTrip(source, id), title: source.title, dates }
          : { id, title: d.title.trim(), destination: d.destination.trim(), dates, coverTheme: 'forest', minPax: 6, maxPax: 10, costPerPax: 0, pricePerPax: 0, fixedCost: 0, currency: 'EUR', postingStatus: 'Draft', publicSummary: '', images: [], stays: [] });
      });
      setTimeout(() => go(`editare-${id}`));
      return '';
    },
  });
}

function taskModal() {
  openModal({
    title: 'Sarcină nouă',
    fields: `<button type="button" class="link-btn" data-act="parse-email">Ia termenul din emailul unui furnizor</button>${field('title', 'Ce ai de făcut')}${field('dueDate', 'Termen', 'type="date"')}${select('tripId', 'Plecare', [['', 'Fără plecare'], ...state.trips.map((t) => [t.id, `${t.title}, ${t.dates}`])], '')}`,
    onSubmit(d) {
      if (!d.title.trim()) return 'Scrie ce ai de făcut.';
      change('Sarcină adăugată', (s) => s.tasks.unshift({ id: uid('tsk'), title: d.title.trim(), dueDate: d.dueDate, tripId: d.tripId, done: false }));
      return '';
    },
  });
}

function emailModal() {
  openModal({
    title: 'Termen din email',
    submit: 'Creează termenul',
    fields: `<p class="small">Lipește emailul furnizorului. Aplicația găsește data și suma, pe acest dispozitiv.</p>${area('raw', 'Textul emailului', 6, '', 'placeholder="Vă rugăm să achitați 1200 EUR până la 25.11.2027."')}${select('tripId', 'Plecare', state.trips.map((t) => [t.id, `${t.title}, ${t.dates}`]))}`,
    onSubmit(d) {
      if (!d.raw.trim()) return 'Lipește textul emailului.';
      const x = parseInboundEmailText(d.raw);
      change(x.dueDate ? 'Termen creat' : 'Termen creat, dar fără dată. Nu am găsit una în email.', (s) => s.supplierDeadlines.unshift({ id: uid('sd'), tripId: d.tripId, supplierName: x.title, kind: x.amount > 0 ? 'Avans furnizor' : 'Rooming cut-off', dueDate: x.dueDate, amount: x.amount, currency: x.currency, done: false }));
      return '';
    },
  });
}

/* ---------- ACȚIUNI ---------- */

const origin = () => location.origin + location.pathname.replace(/\/(index\.html)?$/, '');
const ACTIONS = {
  'new-trip': () => departureModal(null),
  'new-departure': (id) => departureModal(byId('trips', id)),
  'del-trip': () => {
    const { id } = route();
    go('circuite');
    change('Plecare ștearsă', (s) => {
      s.trips = s.trips.filter((t) => t.id !== id);
      for (const k of ['ads', 'supplierDeadlines', 'tasks']) s[k] = s[k].filter((x) => x.tripId !== id);
    });
  },
  'del-img': (i) => {
    const draft = readTripForm();
    change('Fotografie ștearsă', () => currentTrip().images.splice(Number(i), 1));
    fillTripForm(draft);
  },
  'photo-url': () => {
    const draft = readTripForm();
    openModal({
      title: 'Fotografie din link',
      submit: 'Adaugă',
      fields: field('url', 'Adresa imaginii', 'type="url" inputmode="url" placeholder="https://"'),
      onSubmit({ url }) {
        if (!/^https?:\/\/\S+\.\S+/.test(url.trim())) return 'Lipește o adresă care începe cu https://';
        const trip = currentTrip();
        change('Fotografie adăugată', () => (trip.images ??= []).push(url.trim()));
        fillTripForm(draft);
        return '';
      },
    });
  },
  'copy-link': () => copy(buildApplyUrl(origin(), route().id), currentTrip().postingStatus === 'Publicat' ? 'Link copiat' : 'Link copiat. Va merge după ce publici plecarea.'),
  apply: () => clientModal(null),
  'edit-client': () => clientModal(currentApp()),
  import: importModal,
  message: (id) => { const app = byId('applications', id); const m = nextMove(byId('trips', app.tripId), state.applications, app, getTodayIso()); messageModal(app, m.to, m.tpl); },
  write: (id) => { const app = byId('applications', id); messageModal(app, '', holdsSpot(app.stage) ? 'pre-departure' : 'confirm-apply'); },
  move: (id) => { const app = byId('applications', id); moveTo(app, nextMove(byId('trips', app.tripId), state.applications, app, getTodayIso()).move); },
  paid: (id) => { const app = byId('applications', id); paid(app, holdsSpot(app.stage) ? 'full' : 'deposit'); },
  'paid-deposit': (id) => paid(byId('applications', id), 'deposit'),
  'paid-full': (id) => paid(byId('applications', id), 'full'),
  'set-step': (stage) => moveTo(currentApp(), stage),
  'add-stay': () => stayModal(null),
  'edit-stay': (id) => stayModal(currentTrip().stays.find((s) => s.id === id)),
  rooming: (id) => roomingModal(currentTrip().stays.find((s) => s.id === id)),
  'new-ad': () => adModal(null),
  'edit-ad': (id) => adModal(byId('ads', id)),
  'copy-ad': (id) => { const ad = byId('ads', id); copy([ad.text, buildApplyUrl(origin(), ad.tripId, ad.id)].filter(Boolean).join('\n\n'), 'Text și link copiate'); },
  'promo-plan': () => change('Patru ciorne adăugate', (s) => s.ads.push(...buildPromoPlan(currentTrip(), s.applications, getTodayIso(), () => uid('ad')))),
  'new-task': taskModal,
  'parse-email': emailModal,
  'del-task': (id, el) => change('Sarcină ștearsă', (s) => { s[el.dataset.kind] = s[el.dataset.kind].filter((x) => x.id !== id); }),
  'open-demo': () => { setDemo(true); if (route().name === 'cont') go('azi'); else open(); },
  retry: () => open(),
  'login-for-invite': () => { pendingInvite = route().id; go('cont'); },
  'sign-out': async () => {
    if (syncStatus !== 'saved') { await sync(); if (syncStatus !== 'saved') return toast('Ai modificări nesalvate. Așteaptă să revină internetul.'); }
    await signOut();
    setDemo(false);
    location.hash = 'azi';
    location.reload();
  },
  'copy-board': () => copy(`${origin()}/#board-${me.agency.slug}`, 'Link copiat'),
  invite: async (role) => {
    try {
      const link = `${origin()}/#invitatie-${await rpc('create_invite', { p_agency: me.agency.id, p_role: role })}`;
      openModal({
        title: `Invitație: ${ROLES[role].toLowerCase()}`,
        submit: 'Copiază linkul',
        fields: `<p class="small">Trimite linkul doar persoanei invitate. Merge o singură dată, timp de 7 zile.</p><textarea class="input" id="invite-link" rows="4" readonly aria-label="Link de invitație">${esc(link)}</textarea>`,
        onSubmit() { setTimeout(() => copy(link, 'Link copiat')); return ''; },
      });
    } catch (e) { toast(errorText(e)); }
  },
  'remove-member': (id) => openModal({
    title: 'Scoate din echipă',
    submit: 'Scoate',
    fields: '<p>Persoana nu va mai vedea datele agenției. O poți invita din nou.</p>',
    onSubmit() { removeMember(id).then(open, (e) => toast(errorText(e))); return ''; },
  }),
  'export-all': () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ agentie: me.agency.name, data: getTodayIso(), ...state }, null, 2)], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: `copie-${me.agency.slug}-${getTodayIso()}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
  reset: () => change('Datele demo au fost refăcute', (s) => Object.assign(s, createSeedState())),
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el) ACTIONS[el.dataset.act]?.(el.dataset.id, el);
});

document.addEventListener('input', (e) => {
  if (e.target.id !== 'client-search') return;
  const words = fold(e.target.value).split(/\s+/).filter(Boolean);
  let any = false;
  document.querySelectorAll('#client-list [data-find]').forEach((li) => { li.hidden = !words.every((w) => li.dataset.find.includes(w)); any ||= !li.hidden; });
  $('client-none').hidden = any;
});

document.addEventListener('change', (e) => {
  const t = e.target;
  const app = currentApp();
  if (t.id === 'departure-select') go(`plecare-${t.value}`);
  else if (t.dataset.room) change('Cameră salvată', () => {
    const prev = app.roomByStay?.[t.dataset.stay] || { roomType: app.roomType, roomCode: app.roomCode };
    app.roomByStay = { ...app.roomByStay, [t.dataset.stay]: { ...prev, [t.dataset.room]: t.value } };
    if (currentTrip().stays[0].id === t.dataset.stay) app[t.dataset.room] = t.value;
  });
  else if (t.dataset.leader) {
    t.disabled = true;
    setLeader(t.dataset.leader, t.dataset.id, t.checked).then(() => toast('Salvat'), (x) => { t.checked = !t.checked; toast(errorText(x)); }).finally(() => { t.disabled = false; });
  } else if (t.dataset.task) change(t.checked ? 'Sarcină rezolvată' : 'Sarcină redeschisă', () => { byId(t.dataset.task, t.dataset.id).done = t.checked; });
  else if (t.id === 'et-img-file' && t.files[0]) addPhoto(t.files[0]);
});

/** Micșorează fotografia înainte de salvare, ca să încapă în memoria browserului. */
async function addPhoto(file) {
  const draft = readTripForm();
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1200 / Math.max(bmp.width, bmp.height));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const trip = currentTrip();
    let src = '';
    if (isCloud()) {
      toast('Se încarcă fotografia…');
      src = await uploadPhoto(me.agency.id, await new Promise((r) => { c.toBlob(r, 'image/jpeg', 0.8); }));
      Object.assign(draft, currentTrip()?.id === trip.id ? readTripForm() : {});
    } else src = c.toDataURL('image/jpeg', 0.8);
    change('Fotografie adăugată', () => (trip.images ??= []).push(src));
    fillTripForm(draft);
  } catch (e) {
    toast(e.code ? errorText(e) : 'Fișierul nu a putut fi citit ca imagine.');
  }
}
const readTripForm = () => Object.fromEntries(new FormData($('trip-edit-form')).entries());
const fillTripForm = (d) => { for (const [k, v] of Object.entries(d)) { const el = $('trip-edit-form')?.elements[k]; if (el) el.value = v; } };

document.addEventListener('submit', (e) => {
  if (e.target.id === 'note-form') {
    e.preventDefault();
    const text = $('note-input').value.trim();
    if (text) change('Notă adăugată', () => note(currentApp(), text));
  } else if (e.target.id === 'login-form' || e.target.id === 'invite-form') {
    e.preventDefault();
    submitAccount(e.target, route().id).then((ok) => {
      if (!ok) return;
      const back = e.target.id === 'login-form' ? pendingInvite : '';
      pendingInvite = '';
      setDemo(false);
      me.mode = '';
      const next = back ? `#invitatie-${back}` : '#azi';
      if (location.hash === next) open(); else location.hash = next;
    });
  } else if (e.target.id === 'agency-form') {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target).entries());
    const url = d.privacy.trim();
    const error = !d.name.trim() ? 'Scrie numele agenției.' : url && !/^https:\/\/[^\s"<>]+$/i.test(url) ? 'Adresa trebuie să înceapă cu https://' : '';
    $('agency-error').textContent = error;
    $('agency-error').hidden = !error;
    if (!error) saveAgency(d.name.trim(), url).then(() => { render(); toast('Datele agenției au fost salvate'); }, (x) => toast(errorText(x)));
  } else if (e.target.id === 'public-apply-form') {
    e.preventDefault();
    const { id, adId } = route();
    submitApplication(id, adId, e.target);
  } else if (e.target.id === 'trip-edit-form') {
    e.preventDefault();
    const trip = currentTrip();
    const d = readTripForm();
    const n = (k) => Math.max(0, Number(d[k]) || 0);
    const taken = computeMasterTripMetrics(trip, state.applications).confirmedPax;
    const error = !d.title.trim() ? 'Scrie numele circuitului.'
      : !d.start && d.end ? 'Alege și data plecării.'
      : d.end && d.end < d.start ? 'Întoarcerea este înaintea plecării.'
      : n('maxPax') < 1 ? 'Grupul maxim trebuie să fie cel puțin 1.'
      : n('minPax') > n('maxPax') ? 'Grupul minim este mai mare decât cel maxim.'
      : n('maxPax') < taken ? `Sunt deja ${taken} locuri ocupate. Grupul maxim nu poate fi mai mic.` : '';
    $('edit-error').textContent = error;
    $('edit-error').hidden = !error;
    if (error) return;
    const { start, end, ...rest } = d;
    change('Plecare salvată', () => Object.assign(trip, rest, {
      title: d.title.trim(), destination: d.destination.trim(), publicSummary: d.publicSummary.trim(), dates: start ? joinDateRange(start, end) : trip.dates,
      minPax: n('minPax'), maxPax: n('maxPax'), pricePerPax: n('pricePerPax'), costPerPax: n('costPerPax'), fixedCost: n('fixedCost'),
    }));
    go(`plecare-${trip.id}`);
  }
});

/* ---------- PORNIRE ---------- */

subscribe(render, toast);
addEventListener('online', () => { if (syncStatus === 'unsaved') sync(); });
setInterval(() => { if (isCloud() && syncStatus === 'unsaved' && signedIn()) sync(); }, 15_000);
addEventListener('beforeunload', (e) => { if (isCloud() && syncStatus !== 'saved') e.preventDefault(); });
document.addEventListener('visibilitychange', () => {
  const typing = document.activeElement?.matches('input, textarea, select');
  if (document.visibilityState === 'visible' && !modal && !typing) refresh().catch(() => {});
});
// Linkurile trimise clienților folosesc ?apply=…&ad=…; în aplicație devin rute.
const q = new URLSearchParams(location.search);
if (q.get('apply')) location.replace(`${location.pathname}#apply-${encodeURIComponent(q.get('apply'))}${q.get('ad') ? `--${encodeURIComponent(q.get('ad'))}` : ''}`);
else if (q.get('board')) location.replace(`${location.pathname}#board`);
else await open();
