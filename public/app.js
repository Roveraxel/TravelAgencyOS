/**
 * TravelAgencyOS: rute, evenimente și formulare. Ecranele sunt în views.js și public-pages.js.
 */
import { buildCsv, parseCsvText, planClientImport, VALID_CURRENCIES } from './csv-utils.js';
import { getTodayIso, joinDateRange } from './date-utils.js';
import { APPLICATION_STAGES, NEXT_STEP, ROOM_TYPES, buildApplication, buildHotelRoomingRows, cloneMasterTrip, computeMasterTripMetrics, hasRoomFor, holdsSpot, withStage } from './trip-utils.js';
import { MESSAGE_TEMPLATES, parseInboundEmailText } from './template-utils.js';
import { AD_CHANNELS, AD_STATUSES, buildApplyUrl, buildPromoPlan } from './ads-utils.js';
import { icon } from './icons.js';
import { byId, commit, createSeedState, customerOf, pullFromServer, stamp, state, subscribe, uid } from './store.js';
import { analyticsView, editView, esc, homeView, options, persons, tasksView, workspaceView } from './views.js';
import { applyView, boardView, submitApplication } from './public-pages.js';

const $ = (id) => document.getElementById(id);
// Ce este deschis pe ecran ține de acest dispozitiv și nu se salvează cu datele.
const ui = { tab: 'clienti', appId: '', pane: 'list', tplId: MESSAGE_TEMPLATES[0].id, tripId: '' };

/* ---------- RUTE ---------- */

function route() {
  const [, name, rest = ''] = location.hash.match(/^#([a-z]+)-?(.*)$/) || [];
  const [id, adId = ''] = decodeURIComponent(rest).split('--');
  return { name: name || 'circuite', id, adId };
}

function render() {
  const { name, id } = route();
  const isPublic = name === 'board' || name === 'apply';
  $('agency').hidden = isPublic;
  $('public').hidden = !isPublic;
  if (isPublic) {
    $('public').innerHTML = name === 'board' ? boardView() : applyView(id);
    return;
  }
  const trip = name === 'plecare' || name === 'editare' ? byId('trips', id) : null;
  const active = name === 'rapoarte' || name === 'sarcini' ? name : 'circuite';
  document.querySelectorAll('[data-nav]').forEach((a) => {
    if (a.dataset.nav === active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  const open = [...state.tasks, ...state.supplierDeadlines].filter((t) => !t.done).length;
  $('task-count').textContent = open || '';

  if (trip && name === 'plecare') {
    const apps = state.applications.filter((a) => a.tripId === trip.id);
    if (ui.tripId !== trip.id) Object.assign(ui, { tripId: trip.id, appId: '', pane: 'list', tab: 'clienti' });
    if (!apps.some((a) => a.id === ui.appId)) {
      ui.appId = APPLICATION_STAGES.map((s) => apps.find((a) => a.stage === s)).find(Boolean)?.id || '';
      ui.pane = 'list';
    }
  }
  const html = trip ? (name === 'plecare' ? workspaceView(trip, ui) : editView(trip)) : name === 'rapoarte' ? analyticsView() : name === 'sarcini' ? tasksView() : homeView();
  // Redesenarea păstrează focusul, ca tastatura să nu piardă locul.
  const focusId = document.activeElement?.id;
  $('screen').className = trip && name === 'plecare' ? '' : name === 'editare' ? 'page-container narrow' : 'page-container';
  $('screen').innerHTML = html;
  if (focusId && $('screen').querySelector(`#${CSS.escape(focusId)}`)) $(focusId).focus({ preventScroll: true });
}

const go = (hash) => { location.hash = hash; };
addEventListener('hashchange', () => { closeModal(); ui.pane = 'list'; render(); scrollTo(0, 0); });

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
  $('modal-submit').textContent = config.submit || 'Salvează';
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

const currentTrip = () => byId('trips', route().id);
const currentApp = () => byId('applications', ui.appId);
const note = (app, text) => app.notes.unshift(stamp(text));

/* ---------- CLIENȚI ---------- */

function moveTo(stage) {
  const trip = currentTrip();
  const app = currentApp();
  if (!app || app.stage === stage) return;
  if (!hasRoomFor(trip, state.applications, app, stage)) {
    toast('Nu mai sunt destule locuri. Folosește lista de așteptare sau mărește grupul.');
    return render();
  }
  change(`${customerOf(app).name}: ${stage}`, () => {
    Object.assign(app, withStage(app, stage));
    note(app, `Mutat la ${stage}`);
  });
}

function clientModal(app) {
  const trip = currentTrip();
  const cust = app ? customerOf(app) : null;
  const ads = state.ads.filter((a) => a.tripId === trip.id && a.status !== 'Ciornă');
  const channels = [...new Set(['WhatsApp', 'Instagram', 'Facebook', 'Email', 'Telefon', 'Pagina publică', cust?.channel].filter(Boolean))];
  openModal({
    title: app ? 'Editează clientul' : 'Client nou',
    fields: `<p class="demo-note">Prototip local: folosește nume inventate, fără CNP, pașaport sau telefon.</p>
      ${field('name', 'Nume', 'maxlength="80" autocomplete="off"', cust?.name)}
      ${two(field('pax', 'Persoane', 'type="number" inputmode="numeric" min="1" max="50"', app?.pax ?? 2), field('budgetPerPax', `Buget de persoană (${esc(trip.currency)})`, NUM, app?.budgetPerPax ?? trip.pricePerPax))}
      ${two(select('channel', 'Canal', channels, cust?.channel || 'WhatsApp'), app ? '' : select('roomType', 'Cameră preferată', ROOM_TYPES, 'Double'))}
      ${ads.length ? select('adId', 'A venit din anunțul', [['', 'Altă sursă'], ...ads.map((a) => [a.id, `${a.name} (${a.channel})`])], app?.adId || '') : ''}
      ${area('note', 'Observații', 2, cust?.note)}`,
    onSubmit(d) {
      const name = d.name.trim();
      const pax = Number(d.pax);
      if (!name) return 'Scrie numele clientului.';
      if (!Number.isInteger(pax) || pax < 1 || pax > 50) return 'Scrie un număr de persoane între 1 și 50.';
      if (app) {
        if (!hasRoomFor(trip, state.applications, app, app.stage, pax)) return 'Nu mai sunt destule locuri pentru atâtea persoane.';
        change('Client salvat', () => {
          Object.assign(app, { pax, budgetPerPax: Number(d.budgetPerPax) || 0, adId: d.adId || '' });
          const q = buildApplication(trip, state.applications.filter((a) => a.id !== app.id), { ...d, name, pax }, {}).application;
          Object.assign(app, { qualificationStatus: q.qualificationStatus, qualificationReasons: q.qualificationReasons });
          Object.assign(cust, { name, channel: d.channel, note: d.note.trim() });
        });
      } else {
        change('Client adăugat', (s) => {
          const { customer, application } = buildApplication(trip, s.applications, { ...d, name, pax, note: d.note.trim() }, { customerId: uid('cust'), applicationId: uid('app'), date: getTodayIso() });
          note(application, 'Adăugat în aplicație');
          s.customers.unshift(customer);
          s.applications.unshift(application);
          Object.assign(ui, { appId: application.id, pane: 'details' });
        });
      }
      return '';
    },
    deleteLabel: 'Scoate clientul',
    onDelete: app && (() => change('Client scos', (s) => {
      s.applications = s.applications.filter((a) => a.id !== app.id);
      if (!s.applications.some((a) => a.customerId === cust.id)) s.customers = s.customers.filter((c) => c.id !== cust.id);
    })),
  });
}

function importModal() {
  const trip = currentTrip();
  let plan = null;
  const refresh = () => {
    const parsed = parseCsvText($('raw').value);
    plan = planClientImport(parsed, {
      stages: APPLICATION_STAGES,
      existingNames: state.applications.filter((a) => a.tripId === trip.id).map((a) => customerOf(a).name),
      spotsRemaining: computeMasterTripMetrics(trip, state.applications).spotsRemaining,
    });
    $('import-preview').innerHTML = !$('raw').value.trim() ? '' : !plan.hasName ? '<p class="hint-warn">Nu găsesc coloana cu numele. Prima linie trebuie să fie antetul, de exemplu: Nume, Persoane, Buget, Etapă.</p>' : `
      <p><strong>${plan.clients.length === 1 ? 'Un client nou' : `${plan.clients.length} clienți noi`}</strong></p>
      <ul class="pays">${plan.clients.slice(0, 5).map((c) => `<li><span>${esc(c.name)}<small>${persons(c.pax)}</small></span><span>${esc(c.stage)}</span></li>`).join('')}</ul>
      ${plan.clients.length > 5 ? `<p class="muted small">și încă ${plan.clients.length - 5}</p>` : ''}
      ${plan.waitlisted ? '<p class="hint-warn">Nu încap toți. Cei fără loc intră pe lista de așteptare.</p>' : ''}
      ${plan.skipped.length ? `<p class="hint-warn">Nu se importă: ${plan.skipped.slice(0, 4).map((s) => `linia ${s.line} (${esc(s.reason.toLowerCase())})`).join(', ')}${plan.skipped.length > 4 ? ` și încă ${plan.skipped.length - 4}` : ''}.</p>` : ''}
      ${plan.ignoredColumns.length ? `<p class="muted small">Coloane ignorate: ${plan.ignoredColumns.map(esc).join(', ')}. Prototipul nu păstrează date de contact.</p>` : ''}`;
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
    fields: `${field('title', 'Ce ai de făcut')}${field('dueDate', 'Termen', 'type="date"')}${select('tripId', 'Plecare', [['', 'Fără plecare'], ...state.trips.map((t) => [t.id, `${t.title}, ${t.dates}`])], '')}`,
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
  'next-stage': () => moveTo(NEXT_STEP[currentApp().stage][0]),
  'copy-msg': () => copy($('tpl-body').value, 'Mesaj copiat'),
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
  reset: () => change('Datele demo au fost refăcute', (s) => Object.assign(s, createSeedState())),
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act],[data-tab],[data-app],button[data-pane]');
  if (el?.dataset.act) return ACTIONS[el.dataset.act]?.(el.dataset.id, el);
  if (el?.dataset.tab) { ui.tab = el.dataset.tab; return render(); }
  if (el?.dataset.app) { Object.assign(ui, { appId: el.dataset.app, pane: 'details' }); render(); if (innerWidth <= 1020) scrollTo(0, 0); return; }
  if (el?.dataset.pane) { ui.pane = el.dataset.pane; return render(); }

  // Linkurile iau textul așa cum l-a modificat agentul. Trimiterea o face el, în WhatsApp sau email.
  const wa = e.target.closest('#wa-link');
  const mail = e.target.closest('#mail-link');
  if (wa || mail) {
    const text = $('tpl-body').value;
    if (wa) wa.href = `https://wa.me/?text=${encodeURIComponent(text)}`;
    else mail.href = `mailto:?subject=${encodeURIComponent(mail.dataset.subject)}&body=${encodeURIComponent(text)}`;
    const label = MESSAGE_TEMPLATES.find((t) => t.id === ui.tplId).label;
    const app = currentApp();
    setTimeout(() => commit(() => note(app, `Mesaj deschis în ${wa ? 'WhatsApp' : 'email'}: ${label}`)), 300);
  }
});

document.addEventListener('change', (e) => {
  const t = e.target;
  const app = currentApp();
  if (t.id === 'departure-select') go(`plecare-${t.value}`);
  else if (t.id === 'stage-select') moveTo(t.value);
  else if (t.id === 'tpl-select') { ui.tplId = t.value; render(); }
  else if (t.id === 'deposit-toggle') {
    if (!t.checked) moveTo('Ofertă trimisă');
    else if (holdsSpot(app.stage)) change('Avans achitat', () => { app.depositPaid = true; note(app, 'Avans achitat'); });
    else moveTo('Avans achitat');
  } else if (t.id === 'full-toggle') change(t.checked ? 'Plată completă' : 'Rest neachitat', () => { app.paidInFull = t.checked; note(app, t.checked ? 'Rest achitat' : 'Rest marcat ca neachitat'); });
  else if (t.dataset.room) change('Cameră salvată', () => {
    const prev = app.roomByStay?.[t.dataset.stay] || { roomType: app.roomType, roomCode: app.roomCode };
    app.roomByStay = { ...app.roomByStay, [t.dataset.stay]: { ...prev, [t.dataset.room]: t.value } };
    if (currentTrip().stays[0].id === t.dataset.stay) app[t.dataset.room] = t.value;
  });
  else if (t.dataset.task) change(t.checked ? 'Sarcină rezolvată' : 'Sarcină redeschisă', () => { byId(t.dataset.task, t.dataset.id).done = t.checked; });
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
    change('Fotografie adăugată', () => (trip.images ??= []).push(c.toDataURL('image/jpeg', 0.8)));
    fillTripForm(draft);
  } catch {
    toast('Fișierul nu a putut fi citit ca imagine.');
  }
}
const readTripForm = () => Object.fromEntries(new FormData($('trip-edit-form')).entries());
const fillTripForm = (d) => { for (const [k, v] of Object.entries(d)) { const el = $('trip-edit-form')?.elements[k]; if (el) el.value = v; } };

document.addEventListener('submit', (e) => {
  if (e.target.id === 'note-form') {
    e.preventDefault();
    const text = $('note-input').value.trim();
    if (text) change('Notă adăugată', () => note(currentApp(), text));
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

subscribe(render, () => toast('Memoria browserului este plină. Șterge câteva fotografii.'));
// Linkurile trimise clienților folosesc ?apply=…&ad=…; în aplicație devin rute.
const q = new URLSearchParams(location.search);
if (q.get('apply')) location.replace(`${location.pathname}#apply-${encodeURIComponent(q.get('apply'))}${q.get('ad') ? `--${encodeURIComponent(q.get('ad'))}` : ''}`);
else if (q.get('board')) location.replace(`${location.pathname}#board`);
else {
  await pullFromServer();
  render();
}
