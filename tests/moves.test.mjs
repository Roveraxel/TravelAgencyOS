import test from 'node:test';
import assert from 'node:assert/strict';
import { nextMove, seatMap, todayList } from '../public/moves.js';

const trip = { id: 't', dates: '2027-03-01 → 2027-03-08', maxPax: 4, minPax: 2, postingStatus: 'Publicat', stays: [{ id: 's' }] };
const app = (id, stage, pax, extra = {}) => ({ id, tripId: 't', stage, pax, appliedAt: '2027-01-01', touchedAt: '2027-01-01', roomCode: 'Neasignat', ...extra });

test('each stage leads to one next step', () => {
  const at = (a, today = '2027-01-05', others = []) => nextMove(trip, [a, ...others], a, today);
  assert.deepEqual([at(app('a', 'Aplicat', 1)).to, at(app('a', 'Avans achitat', 1)).to], ['Ofertă trimisă', 'Confirmat']);
  assert.equal(at(app('a', 'Ofertă trimisă', 1)).quiet, false);
  assert.equal(at(app('a', 'Ofertă trimisă', 1), '2027-01-02').quiet, true);
  assert.equal(at(app('a', 'Calificat', 2), '2027-01-05', [app('b', 'Confirmat', 3)]).move, 'Listă de așteptare');
  assert.equal(at(app('a', 'Listă de așteptare', 2), '2027-01-05', [app('b', 'Confirmat', 3)]), null);
  assert.equal(at(app('a', 'Listă de așteptare', 1), '2027-01-05', [app('b', 'Confirmat', 3)]).act, 'Oferă locul');
});

test('the balance is asked for only near departure and only while unpaid', () => {
  const a = app('a', 'Confirmat', 1);
  assert.equal(nextMove(trip, [a], a, '2027-01-05'), null);
  assert.equal(nextMove(trip, [a], a, '2027-02-01').done, 'full');
  assert.equal(nextMove(trip, [a], { ...a, paidInFull: true }, '2027-02-01'), null);
  assert.equal(nextMove(trip, [a], a, '2027-03-09'), null);
});

test('today groups people, rooms and near deadlines; seats count offers apart', () => {
  const applications = [app('a', 'Aplicat', 1), app('b', 'Ofertă trimisă', 3), app('c', 'Confirmat', 2)];
  const list = todayList({ trips: [trip], applications, tasks: [{ id: 'k', title: 'x', dueDate: '2027-01-08' }, { id: 'l', title: 'y', dueDate: '2027-04-01' }], supplierDeadlines: [{ id: 'd', done: true }] }, '2027-01-05');
  assert.deepEqual([list.raspuns.length, list.incasat.length, list.organizat.map((o) => o.kind), list.later.due.length], [1, 1, ['tasks', 'rooms'], 1]);
  assert.deepEqual(seatMap(trip, applications), { taken: 2, offered: 2, max: 4, min: 2 });
});
