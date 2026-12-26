/**
 * Utilitare de dată pentru termene de follow-up, scadențe rezervări și sarcini.
 */

export function getTodayIso(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returnează starea unui termen YYYY-MM-DD față de data curentă:
 * - 'none'    : fără dată
 * - 'overdue' : înainte de azi
 * - 'today'   : azi
 * - 'soon'    : în următoarele 3 zile
 * - 'ok'      : mai departe de 3 zile
 */
export function getDueStatus(isoDate, todayIso = getTodayIso()) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return 'none';
  }
  if (isoDate < todayIso) return 'overdue';
  if (isoDate === todayIso) return 'today';

  const target = new Date(`${isoDate}T00:00:00Z`).getTime();
  const today = new Date(`${todayIso}T00:00:00Z`).getTime();
  const diffDays = Math.round((target - today) / 86_400_000);
  if (diffDays <= 3) return 'soon';
  return 'ok';
}

/** Desface „2027-03-14 → 2027-03-21” în { start, end }. Textul liber rămâne nedesfăcut. */
export function parseDateRange(dates = '') {
  const found = String(dates).match(/\d{4}-\d{2}-\d{2}/g) || [];
  return { start: found[0] || '', end: found[1] || found[0] || '' };
}

export function joinDateRange(start, end) {
  if (!start) return '';
  return end && end !== start ? `${start} → ${end}` : start;
}

export function formatDay(iso, withYear = true) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return iso || '';
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('ro-RO', {
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });
}

/** „14 – 21 mar. 2027”; întoarce textul original dacă nu conține date ISO. */
export function formatDateRange(dates = '') {
  const { start, end } = parseDateRange(dates);
  if (!start) return String(dates || 'Dată nestabilită');
  if (start === end) return formatDay(start);
  const from = start.slice(0, 7) === end.slice(0, 7) ? String(Number(start.slice(8))) : formatDay(start, start.slice(0, 4) !== end.slice(0, 4));
  return `${from} – ${formatDay(end)}`;
}

export function getDueLabel(status) {
  switch (status) {
    case 'overdue':
      return 'Restant';
    case 'today':
      return 'Azi';
    case 'soon':
      return 'În curând';
    default:
      return '';
  }
}
