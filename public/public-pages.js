/**
 * Paginile pe care le vede clientul: lista plecărilor deschise și formularul de înscriere.
 */
import { formatDateRange, getTodayIso } from './date-utils.js';
import { ROOM_TYPES, buildApplication, buildPublicTripPostingView } from './trip-utils.js';
import { icon } from './icons.js';
import { byId, commit, isCloud, pullLocal, stamp, state, uid } from './store.js';
import { errorText, fromRow, rpc } from './cloud.js';
import { coverStyle, esc, fmtMoney, options, persons } from './views.js';

const spots = (n) => (n > 0 ? (n === 1 ? 'Un loc liber' : `${n} locuri libere`) : 'Listă de așteptare');
/**
 * Datele paginii publice. O plecare din contul unei agenții are id UUID și vine de la server,
 * care trimite doar ce poate vedea clientul; restul paginilor arată demo-ul local.
 */
const isUuid = (id) => /^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(id);
let page = { agency: null, trips: [] };
export const publicIsCloud = (name, id) => (name === 'board' ? Boolean(id) : isUuid(id));

export async function loadPublic(name, id) {
  if (!publicIsCloud(name, id)) {
    page = { agency: null, trips: state.trips.map((t) => ({ ...buildPublicTripPostingView(t, state.applications), images: Array.isArray(t.images) ? t.images : [] })) };
    return;
  }
  const data = await (name === 'board' ? rpc('public_board', { p_slug: id }, { anonymous: true }) : rpc('public_trip', { p_trip: id }, { anonymous: true }));
  page = data
    ? { agency: data.agency, trips: data.trips.map((r) => ({ ...fromRow('trips', r), spotsRemaining: r.spots_remaining, postingStatus: r.spots_remaining ? r.posting_status : 'Locuri epuizate' })) }
    : { agency: { name: 'Înscrieri', slug: '', privacy_url: '' }, trips: [] };
}
const isOpen = (t) => t.postingStatus === 'Publicat' || t.postingStatus === 'Locuri epuizate';
const boardHash = () => `#board${page.agency?.slug ? `-${esc(page.agency.slug)}` : ''}`;

const shell = (inner) => `
  <header class="topbar"><div class="brand"><img src="./favicon.svg" width="24" height="24" alt=""><span>${esc(page.agency?.name || 'Garlic Trips')}</span></div>${!page.agency || isCloud() ? '<a href="#circuite" class="top-link">Înapoi în aplicație</a>' : ''}</header>
  <main class="page-container">${inner}</main>`;

export function boardView() {
  const open = page.trips.filter(isOpen).sort((a, b) => String(a.dates).localeCompare(String(b.dates)));
  return shell(`
    <div class="page-header"><div><h1>Plecări deschise</h1><p class="muted">Grupuri mici. Alege circuitul și trimite cererea.</p></div></div>
    ${open.length ? `<div class="circuit-grid">${open.map((pub) => `
      <article class="circuit-card">
        <div class="pub-trip-cover theme-${esc(pub.coverTheme)}" ${coverStyle(pub)}><h2>${esc(pub.title)}</h2><p>${esc(formatDateRange(pub.dates))}</p></div>
        <div class="pub-trip-body"><p>${esc(pub.publicSummary)}</p>
          <div class="pub-foot"><span><strong>${fmtMoney(pub.pricePerPax, pub.currency)}</strong><small>de persoană. ${spots(pub.spotsRemaining)}</small></span><a href="#apply-${esc(pub.id)}" class="btn btn-accent">${pub.spotsRemaining > 0 ? 'Mă înscriu' : 'Listă de așteptare'}</a></div></div>
      </article>`).join('')}</div>` : '<div class="card muted">Nicio plecare deschisă acum.</div>'}`);
}

export function applyView(tripId) {
  const pub = page.trips.find((t) => t.id === tripId);
  if (!pub || !isOpen(pub)) {
    return shell(`<div class="card"><h1>Plecarea nu este disponibilă</h1><p>Linkul nu mai este valabil sau plecarea nu e publicată.${page.agency && !page.agency.slug ? '' : ` <a href="${boardHash()}">Vezi plecările deschise</a>`}</p></div>`);
  }
  const { images } = pub;
  const cloud = Boolean(page.agency);
  const full = pub.spotsRemaining === 0;
  return shell(`
    <a class="back-link" href="${boardHash()}">${icon('arrowLeft')} Toate plecările</a>
    <div class="pub-hero theme-${esc(pub.coverTheme)}" ${coverStyle(pub)}>
      <h1>${esc(pub.title)}</h1>
      <div class="pub-meta-row">${pub.destination ? `<span>${icon('globe')} ${esc(pub.destination)}</span>` : ''}<span>${icon('calendar')} ${esc(formatDateRange(pub.dates))}</span><span>${icon('coins')} ${fmtMoney(pub.pricePerPax, pub.currency)} de persoană</span><span>${icon('users')} ${spots(pub.spotsRemaining)}</span></div>
    </div>
    <div class="pub-grid">
      <div class="stack"><section class="card"><h2>Despre circuit</h2><p class="pre">${esc(pub.publicSummary || 'Detaliile urmează.')}</p></section>
        ${images.length ? `<div class="gallery">${images.map((src, i) => `<img src="${esc(src)}" alt="Fotografia ${i + 1} din circuit">`).join('')}</div>` : ''}</div>
      <section class="card"><h2>${full ? 'Intră pe lista de așteptare' : 'Trimite cererea'}</h2>
        ${cloud && !page.agency.privacy_url ? '<p>Înscrierile online nu sunt deschise încă. Contactează agenția direct.</p>' : `<form id="public-apply-form" class="form-stack" novalidate>
          ${cloud ? '' : '<p class="demo-note">Versiune demo. Folosește un nume inventat.</p>'}
          <div class="field"><label for="pa-name">Nume</label><input id="pa-name" name="name" class="input" maxlength="80" autocomplete="${cloud ? 'name' : 'off'}"></div>
          ${cloud ? '<div class="field"><label for="pa-phone">Telefon</label><input id="pa-phone" name="phone" type="tel" class="input" maxlength="30" autocomplete="tel"></div><div class="field"><label for="pa-email">Email</label><input id="pa-email" name="email" type="email" class="input" maxlength="160" autocomplete="email"></div>' : ''}
          <div class="two-col-tight"><div class="field"><label for="pa-pax">Persoane</label><input id="pa-pax" name="pax" type="number" inputmode="numeric" min="1" max="50" class="input" value="2"></div>
            <div class="field"><label for="pa-budget">Buget de persoană (${esc(pub.currency)})</label><input id="pa-budget" name="budgetPerPax" type="number" inputmode="numeric" min="0" class="input" value="${esc(pub.pricePerPax)}"></div></div>
          <div class="field"><label for="pa-room">Cameră preferată</label><select id="pa-room" name="roomType" class="input">${options(ROOM_TYPES)}</select></div>
          ${cloud ? `<label class="check"><input type="checkbox" name="privacy" value="1"><span>Am citit <a href="${esc(page.agency.privacy_url)}" target="_blank" rel="noreferrer">informarea despre datele personale</a>.</span></label>` : ''}
          <div id="public-apply-error" class="feedback-msg is-error" role="alert" hidden></div>
          <button type="submit" class="btn btn-accent">Trimite cererea</button>
        </form>`}</section>
    </div>`);
}

/** Trimite cererea la server; fără server, o păstrează în browser. O singură dată, nu în ambele locuri. */
export async function submitApplication(tripId, adId, form) {
  const data = Object.fromEntries(new FormData(form).entries());
  const name = data.name.trim();
  const pax = Number(data.pax);
  const error = document.getElementById('public-apply-error');
  const fail = (msg) => { error.textContent = msg; error.hidden = false; };
  if (!name) return fail('Scrie numele.');
  if (!Number.isInteger(pax) || pax < 1 || pax > 50) return fail('Scrie câte persoane vin, între 1 și 50.');
  const button = form.querySelector('[type=submit]');
  const thanks = () => {
    const target = document.getElementById('public-apply-form');
    if (target) target.outerHTML = `<div class="feedback-msg is-ok" role="status"><strong>Cererea a fost trimisă.</strong><p>${esc(name)}, ${persons(pax)}. Agenția revine cu disponibilitatea și pașii următori.</p></div>`;
  };
  if (page.agency) {
    if (data.phone.replace(/\D/g, '').length < 7 && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(data.email.trim())) return fail('Lasă un telefon sau un email, ca agenția să îți poată răspunde.');
    if (!data.privacy) return fail('Bifează că ai citit informarea despre datele personale.');
    button.disabled = true;
    try {
      await rpc('public_apply', { p_trip: tripId, p_ad: isUuid(adId) ? adId : null, p_name: name, p_phone: data.phone, p_email: data.email, p_pax: pax, p_budget: Number(data.budgetPerPax) || 0, p_room_type: data.roomType, p_privacy: true }, { anonymous: true });
      return thanks();
    } catch (e) {
      button.disabled = false;
      return fail(errorText(e));
    }
  }
  button.disabled = true;

  const trip = byId('trips', tripId);
  const ad = state.ads.find((a) => a.id === adId && a.tripId === tripId);
  const input = { ...data, name, pax, tripId, adId: ad?.id || '' };
  let saved = false;
  try {
    const res = await fetch('./api/public/apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
    saved = res.ok && (await res.json()).ok === true;
    if (saved) await pullLocal();
  } catch {
    saved = false;
  }
  if (!saved) {
    commit((s) => {
      const { customer, application } = buildApplication(trip, s.applications, { ...input, channel: ad ? ad.channel : 'Pagina publică' }, { customerId: uid('cust'), applicationId: uid('app'), date: getTodayIso() });
      application.notes = [stamp(`Aplicat prin pagina publică${ad ? `, din anunțul „${ad.name}”` : ''}`)];
      s.customers.unshift(customer);
      s.applications.unshift(application);
    });
  }
  return thanks();
}
