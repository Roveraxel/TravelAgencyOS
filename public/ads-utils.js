/**
 * Anunțuri de promovare pentru o plecare: stare, rezultate și plan de postări.
 * Anunțurile se publică din contul agenției; aici se țin textul, bugetul și rezultatele.
 */
import { formatDateRange, getTodayIso } from './date-utils.js';
import { buildPublicTripPostingView, holdsSpot } from './trip-utils.js';

export const AD_CHANNELS = ['Facebook', 'Instagram', 'Google', 'TikTok', 'Newsletter', 'Alt canal'];
export const AD_STATUSES = ['Ciornă', 'Activ', 'Oprit', 'Încheiat'];

/** Starea de azi: datele au prioritate față de starea salvată. */
export function adPhase(ad, today = getTodayIso()) {
  if (ad.status === 'Ciornă' || ad.status === 'Încheiat') return ad.status;
  if (ad.endDate && ad.endDate < today) return 'Încheiat';
  if (ad.status === 'Activ' && ad.startDate && ad.startDate > today) return 'Programat';
  return ad.status;
}

/** Aplicanți și locuri confirmate aduse de un anunț, cu costul pe fiecare. */
export function adResults(ad, applications = []) {
  const from = applications.filter((a) => a.adId === ad.id && a.tripId === ad.tripId);
  const spots = from.filter((a) => holdsSpot(a.stage)).reduce((n, a) => n + Number(a.pax || 1), 0);
  const spent = Number(ad.spent || 0);
  return {
    applicants: from.length,
    spots,
    costPerApplicant: from.length ? spent / from.length : null,
    costPerSpot: spots ? spent / spots : null,
  };
}

/** Totaluri pe monede, fără să adune EUR cu RON. */
export function sumByCurrency(ads, key) {
  const out = {};
  for (const ad of ads) out[ad.currency] = (out[ad.currency] || 0) + Number(ad[key] || 0);
  return out;
}

export function buildApplyUrl(origin, tripId, adId = '') {
  return `${origin.replace(/\/$/, '')}/?apply=${encodeURIComponent(tripId)}${adId ? `&ad=${encodeURIComponent(adId)}` : ''}`;
}

const addDays = (iso, days) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/**
 * Patru postări, una pe săptămână. Folosește doar date existente în sejur;
 * ce trebuie scris de agenție rămâne marcat cu [COMPLETEAZĂ].
 */
export function buildPromoPlan(trip, applications = [], startIso = getTodayIso(), makeId = (i) => `ad-plan-${i}`) {
  const pub = buildPublicTripPostingView(trip, applications);
  const when = formatDateRange(pub.dates);
  const price = `${pub.pricePerPax} ${pub.currency} de persoană [DE CONFIRMAT]`;
  const posts = [
    ['Teaser destinație', `${pub.destination}, ${when}.\n[COMPLETEAZĂ: de ce merită văzut locul acesta, în stilul tău]\nPlecăm cu un grup de cel mult ${pub.maxPax} persoane.`],
    ['Programul pe scurt', `${pub.title}, ${when}.\n${pub.publicSummary || '[COMPLETEAZĂ: programul pe scurt]'}\nTarif: ${price}.`],
    ['Poveste dintr-un circuit trecut', '[COMPLETEAZĂ: o întâmplare reală și o fotografie dintr-un circuit trecut]\n' + `Următoarea plecare: ${pub.title}, ${when}.`],
    ['Ultimele locuri', `${pub.title}, ${when}.\nMai sunt [VERIFICĂ: ${pub.spotsRemaining}] locuri din ${pub.maxPax}.\nTarif: ${price}.`],
  ];
  return posts.map(([name, text], i) => ({
    id: makeId(i),
    tripId: trip.id,
    name: `${i + 1}. ${name}`,
    channel: 'Instagram',
    status: 'Ciornă',
    startDate: addDays(startIso, i * 7),
    endDate: '',
    currency: trip.currency || 'EUR',
    budget: 0,
    spent: 0,
    text,
  }));
}
