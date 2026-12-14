// Intégrité de l'historique financier : supprimer un élève, un groupe ou un enseignant ne doit jamais
// effacer de paiement ni de versement ; un versement annulé laisse une trace avec son motif.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, userId, PASSWORDS } from './helpers.js';
import { currentMonth } from '../src/months.js';

let t;
let admin;

before(async () => {
  t = await startTestServer();
  admin = await t.login('admin', PASSWORDS.admin);
});
after(() => t.close());

const total = (sql, ...params) => t.q.get(sql, ...params);

test('élève avec paiements : archivé, paiements et reçus conservés, connexion refusée', async () => {
  const id = userId(t.q, 'amine.saidi');
  const before = total('SELECT COUNT(*) n, SUM(amount) s FROM payments WHERE student_id = ?', id);
  assert.ok(before.n > 0);

  const r = await t.api('DELETE', `/students/${id}`, { token: admin });
  assert.equal(r.status, 200);
  assert.equal(r.data.archived, true);
  assert.deepEqual({ ...total('SELECT COUNT(*) n, SUM(amount) s FROM payments WHERE student_id = ?', id) }, { ...before });
  assert.equal(total('SELECT active FROM users WHERE id = ?', id).active, 0);
  assert.equal(total('SELECT COUNT(*) n FROM enrollments WHERE student_id = ? AND active = 1', id).n, 0);
  assert.equal((await t.api('POST', '/auth/login', { body: { username: 'amine.saidi', password: PASSWORDS.student } })).status, 401);
});

test('élève sans paiement : réellement supprimé', async () => {
  const created = await t.api('POST', '/students', { token: admin, body: { first_name: 'Sans', last_name: 'Paiement', level: '2AM' } });
  const r = await t.api('DELETE', `/students/${created.data.id}`, { token: admin });
  assert.equal(r.data.archived, false);
  assert.equal(total('SELECT COUNT(*) n FROM users WHERE id = ?', created.data.id).n, 0);
});

test('la base refuse elle-même d’effacer un élève ou un groupe qui a des paiements', () => {
  const p = total('SELECT student_id, group_id FROM payments LIMIT 1');
  assert.throws(() => t.q.run('DELETE FROM users WHERE id = ?', p.student_id), /FOREIGN KEY/);
  assert.throws(() => t.q.run('DELETE FROM class_groups WHERE id = ?', p.group_id), /FOREIGN KEY/);
});

test('versement enseignant : annulation avec motif obligatoire, trace conservée ; enseignant payé archivé', async () => {
  const created = await t.api('POST', '/teachers', { token: admin, body: { first_name: 'Prof', last_name: 'Test', share_percent: 50 } });
  const tid = created.data.id;
  const month = currentMonth();
  const pay = await t.api('POST', `/teachers/${tid}/payouts`, { token: admin, body: { month, amount: 5000, method: 'cash' } });
  assert.equal(pay.status, 201);
  await t.api('POST', `/teachers/${tid}/payouts`, { token: admin, body: { month, amount: 1000, method: 'ccp' } });

  // L'ancienne suppression directe n'existe plus
  assert.equal((await t.api('DELETE', `/teachers/payouts/${pay.data.id}`, { token: admin })).status, 404);
  const noReason = await t.api('POST', `/teachers/payouts/${pay.data.id}/cancel`, { token: admin, body: { reason: '' } });
  assert.equal(noReason.data.error, 'reason_required');

  const ok = await t.api('POST', `/teachers/payouts/${pay.data.id}/cancel`, { token: admin, body: { reason: 'Doublon de saisie' } });
  assert.equal(ok.status, 200);
  assert.equal(total('SELECT COUNT(*) n FROM teacher_payouts WHERE id = ?', pay.data.id).n, 0);
  const trace = total('SELECT * FROM cancelled_payouts WHERE id = ?', pay.data.id);
  assert.equal(trace.amount, 5000);
  assert.equal(trace.reason, 'Doublon de saisie');
  assert.equal(trace.teacher_name, 'Prof Test');

  const overview = await t.api('GET', `/teachers/${tid}/overview`, { token: admin });
  assert.equal(overview.data.cancelledPayouts.length, 1);

  // Un versement reste : l'enseignant est archivé, pas supprimé
  const del = await t.api('DELETE', `/teachers/${tid}`, { token: admin });
  assert.equal(del.data.archived, true);
  assert.equal(total('SELECT COUNT(*) n FROM teacher_payouts WHERE teacher_id = ?', tid).n, 1);
});

test('enseignant : seul l’admin peut annuler un versement', async () => {
  const karim = await t.login('k.benali', PASSWORDS.teacher);
  const r = await t.api('POST', '/teachers/payouts/1/cancel', { token: karim, body: { reason: 'test test' } });
  assert.equal(r.status, 403);
});
