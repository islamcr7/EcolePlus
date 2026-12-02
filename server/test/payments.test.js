// Tests de l'API des paiements : encaissement, reçus, paiements groupés, annulations tracées.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, userId, groupId, PASSWORDS } from './helpers.js';
import { currentMonth } from '../src/months.js';

let t; // contexte de test
let admin;
const month = currentMonth();

before(async () => {
  t = await startTestServer();
  admin = await t.login('admin', PASSWORDS.admin);
});
after(() => t.close());

test('encaissement : reçu au format R<AAAAMM>-<n° sur 5 chiffres>', async () => {
  const r = await t.api('POST', '/payments', {
    token: admin,
    body: { student_id: userId(t.q, 'adam.zerrouki'), group_id: groupId(t.q, 'Maths BEM'), month, amount: 2000, method: 'cash' },
  });
  assert.equal(r.status, 201);
  assert.equal(r.data.receipt_no, `R${month.replace('-', '')}-${String(r.data.id).padStart(5, '0')}`);
  assert.equal(r.data.amount, 2000);
});

test('encaissement : montant, mois et inscription sont vérifiés', async () => {
  const body = { student_id: userId(t.q, 'adam.zerrouki'), group_id: groupId(t.q, 'Maths BEM'), month, amount: 2000 };
  assert.equal((await t.api('POST', '/payments', { token: admin, body: { ...body, amount: 0 } })).data.error, 'invalid_amount');
  assert.equal((await t.api('POST', '/payments', { token: admin, body: { ...body, month: '2026-13x' } })).data.error, 'invalid_month');
  const notEnrolled = await t.api('POST', '/payments', { token: admin, body: { ...body, group_id: groupId(t.q, 'Physique BAC') } });
  assert.equal(notEnrolled.data.error, 'not_enrolled');
});

test("état des mensualités : le mois encaissé passe à « payé »", async () => {
  const r = await t.api('GET', `/payments/status?month=${month}`, { token: admin });
  const row = r.data.rows.find((x) => x.student_id === userId(t.q, 'adam.zerrouki') && x.group_id === groupId(t.q, 'Maths BEM'));
  assert.equal(row.status, 'paid');
  assert.equal(row.payments_count, 1);
});

test('paiement groupé : seul le reste dû est encaissé, les mois déjà réglés sont ignorés', async () => {
  const sid = userId(t.q, 'adam.zerrouki');
  const gid = groupId(t.q, 'Maths BEM');
  const ov = await t.api('GET', `/students/${sid}/overview`, { token: admin });
  const owed = ov.data.courses.find((c) => c.group_id === gid).totals.owedMonths;
  const r = await t.api('POST', '/payments/batch', { token: admin, body: { student_id: sid, group_id: gid, months: [...owed, month], method: 'ccp' } });
  assert.equal(r.status, 201);
  assert.equal(r.data.count, owed.length); // le mois courant est déjà payé
  assert.equal(r.data.total, owed.length * 2000);
  const after = await t.api('GET', `/students/${sid}/overview`, { token: admin });
  assert.equal(after.data.courses.find((c) => c.group_id === gid).totals.remaining, 0);
});

test('annulation : motif obligatoire, paiement retiré des totaux et tracé', async () => {
  const list = await t.api('GET', `/payments?month=${month}`, { token: admin });
  const p = list.data[0];
  const before = (await t.api('GET', `/payments/status?month=${month}`, { token: admin })).data.totals.paid;

  const noReason = await t.api('POST', `/payments/${p.id}/cancel`, { token: admin, body: { reason: '' } });
  assert.equal(noReason.data.error, 'reason_required');

  const ok = await t.api('POST', `/payments/${p.id}/cancel`, { token: admin, body: { reason: 'Erreur de saisie' } });
  assert.equal(ok.status, 200);
  const afterTotals = (await t.api('GET', `/payments/status?month=${month}`, { token: admin })).data.totals.paid;
  assert.ok(afterTotals < before);

  const audit = await t.api('GET', '/payments/cancelled', { token: admin });
  const entry = audit.data.find((c) => c.id === p.id);
  assert.equal(entry.reason, 'Erreur de saisie');
  assert.equal(entry.receipt_no, p.receipt_no);
  assert.equal(entry.cancelled_by_first, 'Direction');
  assert.equal((await t.api('GET', `/payments/${p.id}`, { token: admin })).status, 404);
});

test('« marquer comme impayé » : annule tous les paiements du mois pour ce cours', async () => {
  const sid = userId(t.q, 'amine.saidi');
  const gid = groupId(t.q, 'Physique BAC');
  await t.api('POST', '/payments', { token: admin, body: { student_id: sid, group_id: gid, month: '2027-01', amount: 1000 } });
  await t.api('POST', '/payments', { token: admin, body: { student_id: sid, group_id: gid, month: '2027-01', amount: 2000 } });
  const r = await t.api('POST', '/payments/cancel-month', { token: admin, body: { student_id: sid, group_id: gid, month: '2027-01', reason: 'Mauvais mois' } });
  assert.equal(r.data.count, 2);
  assert.equal(r.data.total, 3000);
  const left = t.q.get('SELECT COUNT(*) AS n FROM payments WHERE student_id = ? AND group_id = ? AND month = ?', sid, gid, '2027-01').n;
  assert.equal(left, 0);
});

test('élève : ne voit que ses propres paiements et reçus', async () => {
  const amine = await t.login('amine.saidi');
  const mine = await t.api('GET', '/payments/mine', { token: amine });
  assert.equal(mine.status, 200);
  const otherReceipt = t.q.get('SELECT id FROM payments WHERE student_id != ? LIMIT 1', userId(t.q, 'amine.saidi')).id;
  assert.equal((await t.api('GET', `/payments/${otherReceipt}`, { token: amine })).status, 403);
  assert.equal((await t.api('GET', '/payments/status', { token: amine })).status, 403);
});

test('enseignant : pas accès aux paiements de l’école', async () => {
  const teacher = await t.login('k.benali', PASSWORDS.teacher);
  assert.equal((await t.api('GET', '/payments/status', { token: teacher })).status, 403);
  assert.equal((await t.api('POST', '/payments', { token: teacher, body: {} })).status, 403);
});

test('rémunération : un versement apparaît dans « Versé »', async () => {
  const tid = userId(t.q, 'k.benali');
  const r = await t.api('POST', `/teachers/${tid}/payouts`, { token: admin, body: { month, amount: 1500, method: 'cash' } });
  assert.equal(r.status, 201);
  const rows = (await t.api('GET', `/payments/teachers?month=${month}`, { token: admin })).data.rows;
  assert.equal(rows.find((x) => x.id === tid).paid_out, 1500);
});
