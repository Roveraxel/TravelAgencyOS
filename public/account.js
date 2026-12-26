/**
 * Intrarea în cont, invitațiile și pagina agenției.
 */
import { errorText, join, rest, rpc, signedIn, signIn, userEmail } from './cloud.js';
import { formatDateRange } from './date-utils.js';
import { can, isCloud, me, state } from './store.js';
import { esc } from './views.js';

export const ROLES = { owner: 'Proprietar', leader: 'Lider de circuit', accountant: 'Contabil' };
const ROLE_HELP = { owner: 'vede și modifică tot', leader: 'vede participanții confirmați, telefoanele și camerele din plecările lui', accountant: 'vede plăți, costuri și anunțuri, fără contacte și note' };

const frame = (inner) => `<div class="auth"><div class="brand"><img src="./favicon.svg" width="28" height="28" alt=""><span>GarlicOS</span></div>${inner}</div>`;
const field = (id, label, attrs) => `<div class="field"><label for="${id}">${label}</label><input id="${id}" name="${id}" class="input" ${attrs}></div>`;
const error = '<div id="auth-error" class="feedback-msg is-error" role="alert" hidden></div>';

export const loginView = (hasInvite) => frame(`<div class="card"><h1>Intră în cont</h1>
  <form id="login-form" class="form-stack" novalidate>${hasInvite ? '<p class="small muted">După ce intri, revii la invitație.</p>' : ''}
    ${field('email', 'Email', 'type="email" autocomplete="username"')}${field('password', 'Parolă', 'type="password" autocomplete="current-password"')}${error}
    <button type="submit" class="btn btn-primary">Intră</button></form></div>
  <p class="auth-foot">Contul se deschide printr-o invitație. <button type="button" class="link-btn" data-act="open-demo">Încearcă demo-ul</button></p>`);

export const noAgencyView = () => frame(`<div class="card stack"><h1>Fără agenție</h1><p>Contul ${esc(userEmail())} nu face parte din nicio agenție. Deschide linkul de invitație primit de la agenție.</p><button type="button" class="btn btn-secondary" data-act="sign-out">Ieși din cont</button></div>`);

export const messageView = (title, text, retry) => frame(`<div class="card stack"><h1>${esc(title)}</h1><p>${esc(text)}</p>${retry ? '<button type="button" class="btn btn-primary" data-act="retry">Încearcă din nou</button>' : ''}</div>`);

let invite = null;
export async function loadInvite(code) {
  invite = await rpc('invite_info', { p_code: code }, { anonymous: true });
}
export function inviteView() {
  if (!invite) return messageView('Invitație nevalabilă', 'Linkul a expirat sau a fost deja folosit. Cere altul de la cine ți l-a trimis.');
  const known = signedIn();
  return frame(`<div class="card"><h1>${invite.agency ? esc(invite.agency) : 'Deschide agenția'}</h1>
    <p class="muted small">${invite.agency ? `Ești invitat ca ${ROLES[invite.role].toLowerCase()}: ${ROLE_HELP[invite.role]}.` : 'Vei fi proprietarul agenției și îi poți invita pe ceilalți.'}</p>
    <form id="invite-form" class="form-stack" novalidate>
      ${invite.agency ? '' : field('agencyName', 'Numele agenției', 'maxlength="80" autocomplete="organization"')}
      ${field('name', 'Numele tău', 'maxlength="80" autocomplete="name"')}
      ${known ? `<p class="small">Contul tău: ${esc(userEmail())}</p>` : `${field('email', 'Email', 'type="email" autocomplete="username"')}${field('password', 'Alege o parolă, cel puțin 10 caractere', 'type="password" minlength="10" maxlength="72" autocomplete="new-password"')}`}
      ${error}<button type="submit" class="btn btn-primary">${invite.agency ? 'Intră în echipă' : 'Deschide agenția'}</button></form></div>
    ${known ? '' : '<p class="auth-foot">Ai deja cont? <button type="button" class="link-btn" data-act="login-for-invite">Intră în cont</button></p>'}`);
}

/** Trimite formularul de intrare sau de invitație; întoarce true dacă omul a intrat. */
export async function submitAccount(form, code) {
  const d = Object.fromEntries(new FormData(form).entries());
  const box = form.querySelector('#auth-error');
  const fail = (t) => { box.textContent = t; box.hidden = false; return false; };
  box.hidden = true;
  if (form.id === 'invite-form') {
    if ('agencyName' in d && !d.agencyName.trim()) return fail('Scrie numele agenției.');
    if (!d.name.trim()) return fail('Scrie numele tău.');
    if ('password' in d && d.password.length < 10) return fail('Parola are nevoie de cel puțin 10 caractere.');
  }
  if ('email' in d && !/^\S+@\S+\.\S+$/.test(d.email.trim())) return fail('Scrie o adresă de email valabilă.');
  if ('password' in d && !d.password) return fail('Scrie parola.');
  const button = form.querySelector('[type=submit]');
  button.disabled = true;
  try {
    if (form.id === 'invite-form') {
      if (signedIn()) await rpc('join_agency', { p_code: code, p_name: d.name, p_agency_name: d.agencyName || '' });
      else await join({ code, ...d });
    }
    if (!signedIn()) await signIn(d.email, d.password);
    return true;
  } catch (e) {
    button.disabled = false;
    return fail(errorText(e));
  }
}

/* ---------- PAGINA AGENȚIEI ---------- */

let team = { members: [], leaders: [] };
export async function loadTeam() {
  if (!isCloud() || !can('owner')) return;
  const q = `agency_id=eq.${me.agency.id}`;
  const [members, leaders] = await Promise.all([rest(`members?${q}&select=user_id,role,name&order=created_at`), rest(`trip_leaders?${q}&select=trip_id,user_id`)]);
  team = { members, leaders };
}
export const setLeader = (userId, tripId, on) => (on
  ? rest('trip_leaders', 'POST', { agency_id: me.agency.id, trip_id: tripId, user_id: userId })
  : rest(`trip_leaders?trip_id=eq.${tripId}&user_id=eq.${userId}`, 'DELETE'));
export const removeMember = (userId) => rest(`members?agency_id=eq.${me.agency.id}&user_id=eq.${userId}`, 'DELETE');
export async function saveAgency(name, privacyUrl) {
  await rest(`agencies?id=eq.${me.agency.id}`, 'PATCH', { name, privacy_url: privacyUrl });
  Object.assign(me.agency, { name, privacy_url: privacyUrl });
}

export function agencyView() {
  const out = `<section class="card"><h2>Contul tău</h2><p>${esc(me.agency.member_name)}, ${ROLES[me.role].toLowerCase()}. ${esc(userEmail())}</p><p style="margin-top:12px"><button type="button" class="btn btn-secondary" data-act="sign-out">Ieși din cont</button></p></section>`;
  const head = `<div class="page-header"><h1>${esc(me.agency.name)}</h1></div>`;
  if (!can('owner')) return `${head}<div class="sections">${out}</div>`;
  const trips = state.trips.filter((t) => t.postingStatus !== 'Arhivat');
  return `${head}<div class="sections">
    <section class="card"><h2>Echipa</h2>
      ${team.members.map((m) => `<div class="member"><div class="member-top"><span><strong>${esc(m.name)}</strong><small>${ROLES[m.role]}, ${ROLE_HELP[m.role]}</small></span>
        ${m.role === 'owner' ? '' : `<button type="button" class="btn btn-ghost btn-sm" data-act="remove-member" data-id="${esc(m.user_id)}">Scoate</button>`}</div>
        ${m.role === 'leader' ? trips.map((t) => `<label class="check"><input type="checkbox" data-leader="${esc(m.user_id)}" data-id="${esc(t.id)}" ${team.leaders.some((l) => l.user_id === m.user_id && l.trip_id === t.id) ? 'checked' : ''}><span>${esc(t.title)}, ${esc(formatDateRange(t.dates))}</span></label>`).join('') || '<p class="muted small">Adaugă o plecare ca să i-o poți aloca.</p>' : ''}</div>`).join('')}
      <div class="header-actions" style="margin-top:14px">${Object.entries(ROLES).map(([k, v]) => `<button type="button" class="btn btn-secondary btn-sm" data-act="invite" data-id="${k}">+ ${v}</button>`).join('')}</div></section>
    <section class="card"><h2>Datele agenției</h2><form id="agency-form" class="form-stack" novalidate>
      <div class="field"><label for="ag-name">Nume</label><input id="ag-name" name="name" class="input" maxlength="80" value="${esc(me.agency.name)}"></div>
      <div class="field"><label for="ag-privacy">Pagina cu informarea despre date personale</label><input id="ag-privacy" name="privacy" type="url" class="input" placeholder="https://" value="${esc(me.agency.privacy_url)}"><small>Fără ea, înscrierile online rămân închise.</small></div>
      <div id="agency-error" class="feedback-msg is-error" role="alert" hidden></div>
      <div class="form-actions"><button type="submit" class="btn btn-primary">Salvează</button><button type="button" class="btn btn-secondary" data-act="copy-board">Copiază linkul paginii publice</button></div></form></section>
    <section class="card"><h2>Copie de siguranță</h2><p class="small">Descarcă toate datele agenției într-un fișier. Conține contactele clienților, deci păstrează-l într-un loc sigur.</p><p style="margin-top:12px"><button type="button" class="btn btn-secondary" data-act="export-all">Descarcă datele</button></p></section>
    ${out}</div>`;
}
