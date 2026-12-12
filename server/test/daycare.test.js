// Crèche : compteur de changes et bilan mensuel.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, userId, PASSWORDS } from './helpers.js';

let t;
let fatima;
let child;

before(async () => {
  t = await startTestServer();
  fatima = await t.login('f.amrani', PASSWORDS.teacher);
  child = userId(t.q, 'maria.aitali');
});
after(() => t.close());

const put = (date, body) => t.api('PUT', `/daycare/day/${child}/${date}`, { token: fatima, body });

test('changes : nombre entre 0 et 20, effaçable, sans toucher au reste de la journée', async () => {
  await put('2025-03-02', { arrived_at: '08:00', meal: 'all' });
  assert.equal((await put('2025-03-02', { diapers: 3 })).data.diapers, 3);
  assert.equal((await put('2025-03-02', { diapers: 21 })).data.error, 'invalid_value');
  assert.equal((await put('2025-03-02', { diapers: -1 })).data.error, 'invalid_value');
  const cleared = (await put('2025-03-02', { diapers: null })).data;
  assert.equal(cleared.diapers, null);
  assert.equal(cleared.meal, 'all');
  assert.equal(cleared.arrived_at, '08:00');
});

test('bilan du mois : jours, heures moyennes et total', async () => {
  await put('2025-03-02', { arrived_at: '08:00', left_at: '16:00' }); // 8 h
  await put('2025-03-03', { arrived_at: '09:00', left_at: '15:00' }); // 6 h
  await put('2025-03-04', { arrived_at: '08:30' }); // départ non saisi : compte le jour, pas les heures
  await put('2025-04-01', { arrived_at: '08:00', left_at: '12:00' }); // autre mois

  const r = await t.api('GET', '/daycare/report?month=2025-03', { token: fatima });
  assert.equal(r.status, 200);
  assert.equal(r.data.days_in_month, 31);
  const row = r.data.sections.flatMap((s) => s.children).find((c) => c.id === child);
  assert.deepEqual(row.days, [2, 3, 4]);
  assert.equal(row.present_days, 3);
  assert.equal(row.avg_arrival, '08:30');
  assert.equal(row.avg_departure, '15:30');
  assert.equal(row.hours, 14);
});

test('bilan du mois : un enseignant sans section crèche ne voit rien', async () => {
  const karim = await t.login('k.benali', PASSWORDS.teacher);
  const r = await t.api('GET', '/daycare/report?month=2025-03', { token: karim });
  assert.equal(r.data.sections.length, 0);
});
