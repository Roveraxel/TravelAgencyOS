/**
 * Legătura cu Supabase: sesiune, apeluri și traducerea rândurilor. Fără biblioteci.
 */
import { SUPABASE } from './config.js';
import { joinDateRange, parseDateRange } from './date-utils.js';

const KEY = 'travelagencyos_session';
export const cloudReady = Boolean(SUPABASE.url);

export class CloudError extends Error {
  constructor(code) { super(code); this.code = code; }
}

function readSession() {
  try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; }
}
function writeSession(s) {
  try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch { /* sesiunea ține doar cât pagina */ }
  memory = s;
}
let memory = readSession();
export const signedIn = () => Boolean(memory);
export const userEmail = () => memory?.email || '';

async function call(path, { method = 'POST', body, token, headers = {} } = {}) {
  let res;
  try {
    res = await fetch(SUPABASE.url + path, {
      method,
      headers: { apikey: SUPABASE.key, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body instanceof Blob ? {} : { 'Content-Type': 'application/json' }), ...headers },
      body: body === undefined || body instanceof Blob ? body : JSON.stringify(body),
    });
  } catch {
    throw new CloudError('OFFLINE');
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* răspuns fără JSON */ }
  if (res.ok) return data;
  if (res.status >= 502) throw new CloudError('OFFLINE');
  const error = new CloudError(data?.error_code || data?.message || `HTTP_${res.status}`);
  error.status = res.status;
  throw error;
}

const keep = (d) => writeSession({ access: d.access_token, refresh: d.refresh_token, expires: Date.now() + d.expires_in * 1000, email: d.user?.email || memory?.email || '' });

export async function signIn(email, password) {
  keep(await call('/auth/v1/token?grant_type=password', { body: { email: email.trim(), password } }));
}
export async function signOut() {
  const token = memory?.access;
  writeSession(null);
  if (token) await call('/auth/v1/logout?scope=local', { token }).catch(() => {});
}

/** Un singur tab reînnoiește sesiunea; celelalte o preiau. */
async function token() {
  if (!memory) throw new CloudError('SIGNED_OUT');
  if (memory.expires - Date.now() > 60_000) return memory.access;
  const refresh = async () => {
    const stored = readSession();
    if (stored && stored.expires - Date.now() > 60_000) { memory = stored; return; }
    try {
      keep(await call('/auth/v1/token?grant_type=refresh_token', { body: { refresh_token: (stored || memory).refresh } }));
    } catch (e) {
      if (e.code === 'OFFLINE' || e.status === 429) throw new CloudError('OFFLINE');
      writeSession(null);
      throw new CloudError('SIGNED_OUT');
    }
  };
  await (navigator.locks ? navigator.locks.request('travelagencyos-auth', refresh) : refresh());
  return memory.access;
}

export async function rpc(name, args = {}, { anonymous = false } = {}) {
  return call(`/rest/v1/rpc/${name}`, { body: args, token: anonymous ? '' : await token() });
}
export async function rest(path, method = 'GET', body) {
  return call(`/rest/v1/${path}`, { method, body, token: await token() });
}
export const join = (input) => call('/functions/v1/join', { body: input });

export async function uploadPhoto(agencyId, blob) {
  const path = `trip-photos/${agencyId}/${crypto.randomUUID()}.jpg`;
  await call(`/storage/v1/object/${path}`, { body: blob, token: await token(), headers: { 'Content-Type': 'image/jpeg' } });
  return `${SUPABASE.url}/storage/v1/object/public/${path}`;
}

/* ---------- RÂNDURI ---------- */

const TABLES = {
  trips: ['trips', ['circuitId', 'title', 'destination', 'startDate', 'endDate', 'coverTheme', 'minPax', 'maxPax', 'costPerPax', 'pricePerPax', 'fixedCost', 'currency', 'postingStatus', 'publicSummary', 'images', 'stays']],
  ads: ['ads', ['tripId', 'name', 'channel', 'status', 'startDate', 'endDate', 'currency', 'budget', 'spent', 'text']],
  customers: ['customers', ['name', 'channel', 'phone', 'email', 'note']],
  applications: ['applications', ['tripId', 'customerId', 'adId', 'pax', 'budgetPerPax', 'stage', 'depositPaid', 'paidInFull', 'roomType', 'roomCode', 'roomByStay', 'qualificationStatus', 'qualificationReasons', 'appliedAt', 'touchedAt', 'notes']],
  supplierDeadlines: ['supplier_deadlines', ['tripId', 'supplierName', 'kind', 'dueDate', 'amount', 'currency', 'done']],
  tasks: ['tasks', ['tripId', 'title', 'dueDate', 'done']],
};
const NULLABLE = new Set(['circuitId', 'adId', 'startDate', 'endDate', 'dueDate', 'touchedAt']);
const snake = (s) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

export function toRow(key, item) {
  const src = key === 'trips' ? { ...item, startDate: parseDateRange(item.dates).start, endDate: parseDateRange(item.dates).end } : item;
  const row = {};
  for (const f of TABLES[key][1]) {
    let v = src[f];
    if (v === '' && (NULLABLE.has(f) || (key === 'tasks' && f === 'tripId'))) v = null;
    if (v !== undefined) row[snake(f)] = v;
  }
  return row;
}

export function fromRow(key, row) {
  const item = { id: row.id };
  for (const f of TABLES[key][1]) if (snake(f) in row) item[f] = row[snake(f)] ?? '';
  if (key === 'trips') {
    item.dates = joinDateRange(item.startDate, item.endDate);
    delete item.startDate;
    delete item.endDate;
  }
  return item;
}

/** Transformă răspunsul workspace() în starea aplicației și în baza de comparație. */
export function readWorkspace(data) {
  const state = {};
  const base = {};
  for (const [key, [table]] of Object.entries(TABLES)) {
    const rows = data[table] || [];
    state[key] = rows.map((r) => fromRow(key, r));
    base[key] = new Map(rows.map((r, i) => [r.id, { version: r.version, json: JSON.stringify(toRow(key, state[key][i])) }]));
  }
  return { state, base };
}

/** Ce s-a schimbat față de server: rânduri noi, modificate și șterse. */
export function diffWorkspace(state, base) {
  const changes = [];
  for (const [key, [table]] of Object.entries(TABLES)) {
    const seen = new Set();
    for (const item of state[key]) {
      seen.add(item.id);
      const row = toRow(key, item);
      const old = base[key].get(item.id);
      if (old?.json !== JSON.stringify(row)) changes.push({ key, table, id: item.id, ...(old ? { version: old.version } : {}), row });
    }
    for (const id of base[key].keys()) if (!seen.has(id)) changes.push({ key, table, id });
  }
  return changes;
}

export function applySaved(base, changes, versions) {
  for (const c of changes) {
    if (c.row) base[c.key].set(c.id, { version: versions[c.id], json: JSON.stringify(c.row) });
    else base[c.key].delete(c.id);
  }
}

const MESSAGES = {
  OFFLINE: 'Nu există legătură la internet. Încearcă din nou.',
  SIGNED_OUT: 'Sesiunea a expirat. Intră din nou în cont.',
  invalid_credentials: 'Emailul sau parola nu se potrivesc.',
  over_request_rate_limit: 'Prea multe încercări. Așteaptă câteva minute.',
  EXISTS: 'Există deja un cont cu acest email. Intră în cont, apoi deschide din nou linkul de invitație.',
  WEAK_PASSWORD: 'Parola este prea simplă. Alege una mai lungă.',
  INVITE_INVALID: 'Invitația a expirat sau a fost deja folosită. Cere alta.',
  BAD_INPUT: 'Verifică datele introduse.',
  CONFLICT: 'Altcineva a modificat între timp. Am încărcat varianta nouă; refă ultima modificare.',
  TRIP_FULL: 'Nu mai sunt destule locuri. Am încărcat situația la zi.',
  NOT_OPEN: 'Înscrierile la această plecare sunt închise.',
  TOO_MANY: 'Sunt prea multe cereri acum. Încearcă peste o oră.',
};
export const errorText = (e) => MESSAGES[e?.code] || 'Nu a mers. Încearcă din nou.';
