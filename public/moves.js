/**
 * Ce urmează cu fiecare client. Aceeași regulă alimentează ecranul Azi și butonul din pagina clientului.
 */
import { parseDateRange } from './date-utils.js';
import { computeMasterTripMetrics, hasRoomFor, holdsSpot } from './trip-utils.js';

/** Etapele, așa cum le vede agenția. „Aplicat” și „Calificat” sunt amândouă cereri fără ofertă. */
export const STEPS = [
  { key: 'cerere', label: 'Cerere', plural: 'Cereri', stages: ['Aplicat', 'Calificat'], set: 'Calificat' },
  { key: 'oferta', label: 'Ofertă', plural: 'Ofertă trimisă', stages: ['Ofertă trimisă'], set: 'Ofertă trimisă' },
  { key: 'avans', label: 'Avans', plural: 'Avans primit', stages: ['Avans achitat'], set: 'Avans achitat' },
  { key: 'confirmat', label: 'Confirmat', plural: 'Confirmați', stages: ['Confirmat'], set: 'Confirmat' },
];
export const SIDE_STEPS = [
  { key: 'asteptare', label: 'Listă de așteptare', plural: 'Listă de așteptare', stages: ['Listă de așteptare'], set: 'Listă de așteptare' },
  { key: 'renuntat', label: 'Renunțat', plural: 'Au renunțat', stages: ['Respins'], set: 'Respins' },
];
export const stepOf = (stage) => [...STEPS, ...SIDE_STEPS].find((s) => s.stages.includes(stage)) || STEPS[0];

export const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
const ago = (n) => (n <= 0 ? 'azi' : n === 1 ? 'ieri' : `acum ${n} zile`);

const BALANCE_DAYS = 45; // de când se cere restul de plată
const REPLY_DAYS = 2; // cât se așteaptă un răspuns înainte de o reamintire

/**
 * Pasul următor pentru un client: { group, why, tpl, to, act, done, doneText, quiet }.
 * tpl = mesajul potrivit, to = etapa după trimitere, done = etapa la confirmarea plății,
 * quiet = nu cere nimic azi.
 */
export function nextMove(trip, applications, app, today) {
  const since = daysBetween(app.touchedAt || app.appliedAt || today, today);
  const { start, end } = parseDateRange(trip.dates);
  if (trip.postingStatus === 'Arhivat' || (end && end < today) || app.stage === 'Respins') return null;
  const room = hasRoomFor(trip, applications, app);
  switch (app.stage) {
    case 'Aplicat':
    case 'Calificat':
      return room
        ? { group: 'raspuns', act: 'Trimite oferta', tpl: 'offer-deposit', to: 'Ofertă trimisă', why: `cerere primită ${ago(daysBetween(app.appliedAt || today, today))}`, since }
        : { group: 'raspuns', act: 'Pune pe așteptare', move: 'Listă de așteptare', why: 'nu mai sunt destule locuri', since };
    case 'Ofertă trimisă':
      return { group: 'incasat', act: 'Amintește', tpl: 'deposit-reminder', done: 'Avans achitat', doneText: 'Avans primit', why: `ofertă, ultimul mesaj ${ago(since)}`, since, quiet: since < REPLY_DAYS };
    case 'Listă de așteptare':
      return room ? { group: 'raspuns', act: 'Oferă locul', tpl: 'offer-deposit', to: 'Ofertă trimisă', why: 's-a eliberat loc', since } : null;
    case 'Avans achitat':
      return { group: 'raspuns', act: 'Confirmă locul', tpl: 'booking-confirmed', to: 'Confirmat', why: `avans primit ${ago(since)}`, since };
    default: {
      const left = start ? daysBetween(today, start) : Infinity;
      if (app.paidInFull || left > BALANCE_DAYS) return null;
      return { group: 'incasat', act: 'Cere restul', tpl: 'payment-reminder', done: 'full', doneText: 'Rest primit', why: left > 0 ? `plecare în ${left} zile, rest neachitat` : 'plecat, rest neachitat', since, quiet: since < REPLY_DAYS };
    }
  }
}

/** Tot ce cere atenție azi, plus ce poate aștepta. */
export function todayList({ trips, applications, tasks, supplierDeadlines }, today) {
  const people = [];
  const org = [];
  for (const trip of trips) {
    const apps = applications.filter((a) => a.tripId === trip.id);
    for (const app of apps) {
      const move = nextMove(trip, applications, app, today);
      if (move) people.push({ trip, app, move });
    }
    const { end } = parseDateRange(trip.dates);
    if (trip.postingStatus === 'Arhivat' || (end && end < today)) continue;
    const noRoom = apps.filter((a) => holdsSpot(a.stage) && (a.roomCode || 'Neasignat') === 'Neasignat').length;
    if (noRoom && trip.stays?.length) org.push({ kind: 'rooms', trip, count: noRoom });
  }
  const due = [
    ...supplierDeadlines.filter((d) => !d.done).map((d) => ({ kind: 'supplierDeadlines', item: d, due: d.dueDate })),
    ...tasks.filter((t) => !t.done).map((t) => ({ kind: 'tasks', item: t, due: t.dueDate })),
  ].sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const soon = (d) => !d.due || daysBetween(today, d.due) <= 7;
  people.sort((a, b) => b.move.since - a.move.since);
  return {
    raspuns: people.filter((p) => p.move.group === 'raspuns'),
    incasat: people.filter((p) => p.move.group === 'incasat' && !p.move.quiet),
    organizat: [...due.filter(soon), ...org],
    later: { people: people.filter((p) => p.move.quiet), due: due.filter((d) => !soon(d)) },
  };
}

/** Locurile unei plecări, unul câte unul: ocupate, ofertate, libere. */
export function seatMap(trip, applications) {
  const m = computeMasterTripMetrics(trip, applications);
  const max = Number(trip.maxPax || 0);
  const offered = applications.filter((a) => a.tripId === trip.id && a.stage === 'Ofertă trimisă').reduce((n, a) => n + Number(a.pax || 1), 0);
  return { taken: m.confirmedPax, offered: Math.min(offered, Math.max(0, max - m.confirmedPax)), max, min: Number(trip.minPax || 0) };
}
