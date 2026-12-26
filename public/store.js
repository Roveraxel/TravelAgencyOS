/**
 * Datele aplicației: exemplu demo, salvare locală și modificări cu „Anulează”.
 */
import { getTodayIso, formatDay } from './date-utils.js';

const STORAGE_KEY = 'travelagencyos_garlic_v3';
const COLLECTIONS = ['trips', 'customers', 'applications', 'ads', 'supplierDeadlines', 'tasks'];

const inDays = (n) => new Date(Date.parse(`${getTodayIso()}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const daysAgo = (n, text) => `${formatDay(inDays(-n), false)} · ${text}`;

export function createSeedState() {
  const app = (id, tripId, customerId, pax, budgetPerPax, stage, roomType, roomCode, days, adId, notes) => ({
    id, tripId, customerId, pax, budgetPerPax, stage, roomType, roomCode, adId, notes,
    depositPaid: stage === 'Avans achitat' || stage === 'Confirmat',
    paidInFull: false,
    qualificationStatus: 'Calificat automat',
    qualificationReasons: ['Buget și locuri compatibile cu circuitul'],
    appliedAt: inDays(-days),
  });
  return {
    trips: [
      {
        id: 'trip-1', title: 'Svalbard Arctic Expedition', destination: 'Longyearbyen, Svalbard', dates: '2027-03-14 → 2027-03-21', coverTheme: 'arctic',
        minPax: 6, maxPax: 10, costPerPax: 1450, pricePerPax: 1850, fixedCost: 400, currency: 'EUR', postingStatus: 'Publicat', images: [],
        publicSummary: '7 zile în Arctica cu grup restrâns (max 10 persoane): snowmobil spre ghețarii de est, peștera de gheață și cabană nordică. Include cazare 7 nopți, ghid însoțitor și transfer aeroport.',
        stays: [{ id: 'stay-1', name: 'Basecamp Longyearbyen', nights: 7, doubleRooms: 4, singleRooms: 2 }],
      },
      {
        id: 'trip-1b', circuitId: 'trip-1', title: 'Svalbard Arctic Expedition', destination: 'Longyearbyen, Svalbard', dates: '2028-03-12 → 2028-03-19', coverTheme: 'arctic',
        minPax: 6, maxPax: 10, costPerPax: 1500, pricePerPax: 1950, fixedCost: 400, currency: 'EUR', postingStatus: 'Draft', images: [],
        publicSummary: '7 zile în Arctica cu grup restrâns (max 10 persoane): snowmobil spre ghețarii de est, peștera de gheață și cabană nordică.',
        stays: [{ id: 'stay-1b', name: 'Basecamp Longyearbyen', nights: 7, doubleRooms: 4, singleRooms: 2 }],
      },
      {
        id: 'trip-2', title: 'Maramureș & Bucovina Trail', destination: 'Maramureș, România', dates: '2027-05-01 → 2027-05-04', coverTheme: 'forest',
        minPax: 6, maxPax: 12, costPerPax: 1150, pricePerPax: 1550, fixedCost: 300, currency: 'RON', postingStatus: 'Publicat', images: [],
        publicSummary: 'Weekend prelungit pe poteci din Maramureș: drumeție Creasta Cocoșului, Mocănița și cazare autentică cu demipensiune în Breb.',
        stays: [{ id: 'stay-2', name: 'Pensiunea Breb', nights: 3, doubleRooms: 5, singleRooms: 2 }],
      },
      {
        id: 'trip-3', title: 'Vietnam & Cambodgia', destination: 'Hanoi, Ha Long, Siem Reap', dates: '2027-10-10 → 2027-10-24', coverTheme: 'tropical',
        minPax: 8, maxPax: 12, costPerPax: 1680, pricePerPax: 2150, fixedCost: 600, currency: 'EUR', postingStatus: 'Publicat', images: [],
        publicSummary: 'Circuit de 14 zile din nordul Vietnamului până la templele Angkor Wat: street food în Hanoi, croazieră 2 nopți în Ha Long Bay și răsărit la Angkor.',
        stays: [
          { id: 'stay-3', name: 'Hanoi Boutique', nights: 4, doubleRooms: 5, singleRooms: 2 },
          { id: 'stay-4', name: 'Ha Long Cruise', nights: 2, doubleRooms: 5, singleRooms: 1 },
          { id: 'stay-5', name: 'Siem Reap Hotel', nights: 5, doubleRooms: 5, singleRooms: 2 },
        ],
      },
    ],
    customers: [
      { id: 'cust-1', name: 'Radu Demo', channel: 'WhatsApp', note: 'A mai fost în Islanda' },
      { id: 'cust-2', name: 'Elena & Mihai Demo', channel: 'Instagram', note: 'Preferă grupuri mici' },
      { id: 'cust-3', name: 'Vlad Demo', channel: 'Email', note: 'Întreabă de rate' },
      { id: 'cust-4', name: 'Ana & Mara Demo', channel: 'WhatsApp', note: 'Drumeții de weekend' },
      { id: 'cust-5', name: 'Ioana Demo', channel: 'Facebook', note: '' },
      { id: 'cust-6', name: 'Paul & Dana Demo', channel: 'Facebook', note: '' },
    ],
    applications: [
      app('app-1', 'trip-1', 'cust-1', 2, 1900, 'Avans achitat', 'Double', 'Cam. 1', 24, 'ad-1', [daysAgo(12, 'Avans 30% achitat'), daysAgo(24, 'Aplicat prin pagina publică')]),
      app('app-2', 'trip-1', 'cust-2', 2, 1850, 'Confirmat', 'Double', 'Cam. 2', 30, 'ad-2', [daysAgo(20, 'Locuri confirmate')]),
      {
        ...app('app-3', 'trip-1', 'cust-3', 1, 1300, 'Aplicat', 'Twin (Partajabil)', 'Neasignat', 2, '', [daysAgo(2, 'Caută coleg de cameră')]),
        qualificationStatus: 'Buget sub prag', qualificationReasons: ['Buget (1300 EUR) sub pragul circuitului (1850 EUR)'],
      },
      app('app-5', 'trip-1', 'cust-5', 1, 1850, 'Ofertă trimisă', 'Single', 'Neasignat', 9, 'ad-1', [daysAgo(6, 'Ofertă trimisă pe WhatsApp')]),
      app('app-6', 'trip-1', 'cust-6', 2, 2000, 'Calificat', 'Double', 'Neasignat', 4, 'ad-1', [daysAgo(4, 'Aplicat prin pagina publică')]),
      app('app-4', 'trip-2', 'cust-4', 4, 1600, 'Ofertă trimisă', 'Double', 'Neasignat', 8, '', [daysAgo(7, 'Ofertă PDF trimisă pe WhatsApp')]),
    ],
    ads: [
      { id: 'ad-1', tripId: 'trip-1', name: 'Aurora boreală, reclamă locuri', channel: 'Facebook', status: 'Activ', startDate: inDays(-26), endDate: inDays(20), currency: 'EUR', budget: 200, spent: 124, text: 'Svalbard, martie 2027. O săptămână dincolo de Cercul Polar, într-un grup de cel mult 10 persoane.' },
      { id: 'ad-2', tripId: 'trip-1', name: 'Reel cu peștera de gheață', channel: 'Instagram', status: 'Oprit', startDate: inDays(-34), endDate: '', currency: 'EUR', budget: 80, spent: 46, text: '' },
    ],
    supplierDeadlines: [
      { id: 'sd-1', tripId: 'trip-1', supplierName: 'Basecamp Longyearbyen', kind: 'Rooming cut-off', dueDate: inDays(2), amount: 0, currency: 'EUR', done: false },
      { id: 'sd-2', tripId: 'trip-1', supplierName: 'Arctic Snowmobile DMC', kind: 'Avans furnizor', dueDate: inDays(9), amount: 1800, currency: 'EUR', done: false },
    ],
    tasks: [
      { id: 'tsk-1', title: 'Confirmă echipamentul polar pentru Svalbard', dueDate: inDays(1), done: false, tripId: 'trip-1' },
      { id: 'tsk-2', title: 'Revino la Ana & Mara pentru Maramureș', dueDate: inDays(5), done: false, tripId: 'trip-2' },
    ],
  };
}

/** Completează colecțiile lipsă, ca datele salvate de versiunile vechi să se deschidă. */
function normalize(raw) {
  const out = {};
  for (const key of COLLECTIONS) out[key] = Array.isArray(raw?.[key]) ? raw[key] : [];
  for (const a of out.applications) if (!Array.isArray(a.notes)) a.notes = [];
  return out;
}

export let state = load();

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch {
    // Stocare indisponibilă sau date corupte: pornim de la demo.
  }
  return createSeedState();
}

let onChange = () => {};
let onSaveError = () => {};
export function subscribe(render, saveError) {
  onChange = render;
  onSaveError = saveError;
}

export function save() {
  const body = JSON.stringify(state);
  try {
    localStorage.setItem(STORAGE_KEY, body);
  } catch {
    onSaveError();
  }
  fetch('/api/state', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body }).catch(() => {});
}

/** Aplică o modificare, o salvează și întoarce funcția care o anulează. */
export function commit(change) {
  const before = JSON.stringify(state);
  change(state);
  save();
  onChange();
  return () => {
    state = normalize(JSON.parse(before));
    save();
    onChange();
  };
}

export async function pullFromServer() {
  try {
    const res = await fetch('/api/state');
    const data = res.ok ? await res.json() : null;
    if (data?.state?.trips?.length) {
      state = normalize(data.state);
      return true;
    }
    if (data) save();
  } catch {
    // Fără server: rămân datele din browser.
  }
  return false;
}

export const uid = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
export const stamp = (text) => `${formatDay(getTodayIso(), false)} · ${text}`;
export const byId = (key, id) => state[key].find((x) => x.id === id);
export const customerOf = (app) => byId('customers', app?.customerId) || { name: 'Client', channel: '-', note: '' };
