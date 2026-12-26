import test from 'node:test';
import assert from 'node:assert/strict';
import { applySaved, diffWorkspace, readWorkspace } from '../public/cloud.js';
import { parseCsvText, planClientImport } from '../public/csv-utils.js';
import { APPLICATION_STAGES, whatsappNumber } from '../public/trip-utils.js';

test('workspace rows: nothing to save after loading, then only what changed', () => {
  const { state, base } = readWorkspace({
    trips: [{ id: 't', version: 3, circuit_id: null, title: 'Delta', start_date: '2027-06-01', end_date: '2027-06-05', max_pax: 4, images: [], stays: [] }],
    tasks: [{ id: 'k', version: 1, trip_id: null, title: 'Sună', due_date: null, done: false }],
  });
  assert.equal(state.trips[0].dates, '2027-06-01 → 2027-06-05');
  assert.deepEqual(diffWorkspace(state, base), []);
  state.trips[0].dates = '2027-06-02';
  state.tasks = [];
  state.customers.push({ id: 'c', name: 'Ana', phone: '' });
  const changes = diffWorkspace(state, base);
  assert.deepEqual(changes.map((c) => [c.table, c.id, c.version, Boolean(c.row)]), [['trips', 't', 3, true], ['customers', 'c', undefined, true], ['tasks', 'k', undefined, false]]);
  assert.equal(changes[0].row.end_date, '2027-06-02');
  applySaved(base, changes, { t: 4, c: 1 });
  assert.deepEqual(diffWorkspace(state, base), []);
});

test('contact columns are imported only for an agency account, CNP never', () => {
  const p = planClientImport(parseCsvText('Nume;Telefon;Email;CNP\nAna;0722;a@b.ro;1'), { stages: APPLICATION_STAGES, contacts: true });
  assert.deepEqual([p.clients[0].phone, p.clients[0].email, p.ignoredColumns], ['0722', 'a@b.ro', ['CNP']]);
});

test('whatsappNumber turns Romanian and international numbers into wa.me form', () => {
  assert.deepEqual(['0722 111 222', '+40 722 111 222', '0049 151 1234567', '12'].map(whatsappNumber), ['40722111222', '40722111222', '491511234567', '']);
});
