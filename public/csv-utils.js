/**
 * Utilitare CSV fără dependențe externe, partajate între browser și testele Node.
 * Suportă diacritice românești (UTF-8 BOM la export), ghilimele RFC 4180,
 * validare per rând și detecție de duplicate.
 */

export const VALID_CURRENCIES = ['EUR', 'RON', 'USD'];

export const ENQUIRY_STATUSES = [
  'Nouă',
  'Ofertată',
  'În negociere',
  'Convertită',
  'Pierdută',
];

export function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (/[",\r\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsv(headers, rows) {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => headers.map((h) => escapeCsvCell(row[h] ?? '')).join(',')),
  ];
  return '\uFEFF' + lines.join('\r\n');
}

/**
 * Parsează text CSV cu delimitator `,`, `;` sau tab (lipit din Excel / Google Sheets),
 * auto-detectat pe prima linie.
 */
export function parseCsvText(text) {
  const clean = String(text ?? '').replace(/^\uFEFF/, '').trim();
  if (!clean) return { headers: [], rows: [] };

  const firstLine = clean.split(/\r?\n/, 1)[0] || '';
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const delimiter = tabCount > Math.max(commaCount, semiCount) ? '\t' : semiCount > commaCount ? ';' : ',';

  const matrix = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"' && cell === '') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      matrix.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      matrix.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    matrix.push(row);
  }

  if (matrix.length === 0) return { headers: [], rows: [] };
  const headers = matrix[0].map((h) => h.trim());
  const rows = matrix
    .slice(1)
    .filter((r) => r.some((v) => v !== ''))
    .map((r, idx) => {
      const obj = { __line: idx + 2 };
      headers.forEach((h, i) => {
        obj[h] = r[i] ?? '';
      });
      return obj;
    });

  return { headers, rows };
}

function isValidIsoDateOrEmpty(value) {
  if (!value) return true;
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/**
 * Validează rândurile CSV pentru importul de Cereri (enquiries) și detectează duplicatele.
 * Cheie de duplicat: (clientName + destination + travelDate) normalizat.
 */
export function validateEnquiryImportRows(parsedRows, existingEnquiries = [], existingCustomers = []) {
  const customerById = new Map(existingCustomers.map((c) => [c.id, c.name]));
  const existingKeyToId = new Map();

  for (const enq of existingEnquiries) {
    const cName = enq.customerName || customerById.get(enq.customerId) || '';
    const key = normalizeEnquiryKey(cName, enq.destination, enq.travelDate);
    if (key) existingKeyToId.set(key, enq.id);
  }

  const seenInFile = new Set();

  return parsedRows.map((raw) => {
    const errors = [];
    const customerName = (raw.client || raw.customerName || raw.Client || '').trim();
    const destination = (raw.destinatie || raw.destination || raw.Destinatie || '').trim();
    const source = (raw.sursa || raw.source || raw.Sursa || 'Import CSV').trim();
    const travelDate = (raw.data_plecare || raw.travelDate || raw.DataPlecare || '').trim();
    const followUpDate = (raw.follow_up || raw.followUpDate || raw.FollowUp || '').trim();
    const budgetRaw = (raw.buget || raw.budget || raw.Buget || '').trim();
    const currencyRaw = (raw.moneda || raw.currency || raw.Moneda || 'EUR').trim().toUpperCase();
    const statusRaw = (raw.status || raw.Status || 'Nouă').trim();
    const notes = (raw.note || raw.notes || raw.Note || '').trim();

    if (!customerName) errors.push('Lipsește numele clientului (coloana client)');
    if (!destination) errors.push('Lipsește destinația (coloana destinatie)');
    if (!isValidIsoDateOrEmpty(travelDate)) {
      errors.push('Data plecării trebuie să fie YYYY-MM-DD');
    }
    if (!isValidIsoDateOrEmpty(followUpDate)) {
      errors.push('Data follow-up trebuie să fie YYYY-MM-DD');
    }

    let budget = 0;
    if (budgetRaw !== '') {
      const num = Number(budgetRaw.replace(',', '.'));
      if (!Number.isFinite(num) || num < 0) {
        errors.push('Buget invalid (trebuie număr pozitiv)');
      } else {
        budget = Math.round(num);
      }
    }

    const currency = VALID_CURRENCIES.includes(currencyRaw) ? currencyRaw : null;
    if (!currency) {
      errors.push(`Monedă invalidă (${currencyRaw}); folosiți EUR, RON sau USD`);
    }

    const status = ENQUIRY_STATUSES.includes(statusRaw) ? statusRaw : 'Nouă';

    const key = normalizeEnquiryKey(customerName, destination, travelDate);
    let duplicateOfId = null;
    let duplicateInFile = false;

    if (key) {
      if (existingKeyToId.has(key)) {
        duplicateOfId = existingKeyToId.get(key);
      }
      if (seenInFile.has(key)) {
        duplicateInFile = true;
      }
      seenInFile.add(key);
    }

    return {
      line: raw.__line,
      valid: errors.length === 0,
      errors,
      duplicateOfId,
      duplicateInFile,
      data: {
        customerName,
        destination,
        source,
        travelDate,
        followUpDate,
        budget,
        currency: currency || 'EUR',
        status,
        notes,
      },
    };
  });
}

const fold = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

const CLIENT_COLUMNS = {
  name: /^(client|nume|name|participant|turist)/,
  pax: /^(pax|persoane|nr\.? ?(de )?pers)/,
  budget: /^(buget|budget)/,
  channel: /^(canal|sursa|source|channel)/,
  stage: /^(etapa|status|stage|stare)/,
  note: /^(not|obs|coment)/,
};
const CONTACT_COLUMNS = { phone: /^(tel|mobil|whatsapp|phone)/, email: /^(e-?mail|adresa de email)/ };

function stageFromText(value, stages) {
  const v = fold(value);
  if (!v) return 'Aplicat';
  const exact = stages.find((s) => fold(s) === v);
  if (exact) return exact;
  if (/astept/.test(v)) return 'Listă de așteptare';
  if (/respins|anulat|renunt/.test(v)) return 'Respins';
  if (/confirmat|achitat integral|platit integral/.test(v)) return 'Confirmat';
  if (/avans/.test(v)) return 'Avans achitat';
  if (/ofert/.test(v)) return 'Ofertă trimisă';
  if (/calific|aprob/.test(v)) return 'Calificat';
  return 'Aplicat';
}

/**
 * Pregătește importul de clienți într-o plecare. Citește doar coloanele cunoscute;
 * CNP, pașaport și orice altă coloană sunt ignorate și raportate. Telefonul și emailul
 * se citesc doar cu `contacts`, adică în contul agenției; demo-ul nu le păstrează.
 */
export function planClientImport({ headers, rows }, { stages, existingNames = [], spotsRemaining = Infinity, contacts = false }) {
  const known = contacts ? { ...CONTACT_COLUMNS, ...CLIENT_COLUMNS } : CLIENT_COLUMNS;
  const col = {};
  const ignoredColumns = [];
  for (const h of headers) {
    const key = Object.keys(known).find((k) => !col[k] && known[k].test(fold(h)));
    if (key) col[key] = h;
    else if (h) ignoredColumns.push(h);
  }
  const plan = { hasName: Boolean(col.name), ignoredColumns, clients: [], skipped: [], waitlisted: 0 };
  if (!plan.hasName) return plan;

  const seen = new Set(existingNames.map(fold));
  let spots = spotsRemaining;
  for (const row of rows) {
    const name = (row[col.name] || '').trim().slice(0, 80);
    const pax = Number(row[col.pax] || 1);
    const budget = Number(String(row[col.budget] || '0').replace(/[^\d.,]/g, '').replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.'));
    const skip = (reason) => plan.skipped.push({ line: row.__line, name, reason });
    if (!name) skip('Fără nume');
    else if (seen.has(fold(name))) skip('Există deja la această plecare');
    else if (!Number.isInteger(pax) || pax < 1 || pax > 50) skip('Număr de persoane invalid');
    else if (!Number.isFinite(budget)) skip('Buget invalid');
    else {
      seen.add(fold(name));
      let stage = stageFromText(row[col.stage], stages);
      if (stage === 'Avans achitat' || stage === 'Confirmat') {
        if (pax > spots) {
          stage = 'Listă de așteptare';
          plan.waitlisted += 1;
        } else spots -= pax;
      }
      plan.clients.push({ name, pax, budgetPerPax: budget, channel: (row[col.channel] || 'Import').trim().slice(0, 40), stage, note: (row[col.note] || '').trim().slice(0, 300), ...(contacts ? { phone: (row[col.phone] || '').trim().slice(0, 30), email: (row[col.email] || '').trim().slice(0, 160) } : {}) });
    }
  }
  return plan;
}

function normalizeEnquiryKey(customerName, destination, travelDate) {
  const c = String(customerName || '').trim().toLowerCase();
  const d = String(destination || '').trim().toLowerCase();
  const t = String(travelDate || '').trim();
  if (!c || !d) return '';
  return `${c}|${d}|${t}`;
}
