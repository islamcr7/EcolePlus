// Service des paiements : toutes les règles métier des mensualités au même endroit
// (validation, numéro de reçu, paiement de plusieurs mois, annulations tracées).
// Les routes HTTP ne font qu'appeler ces fonctions.
import { q, tx } from '../db.js';
import { HttpError } from '../auth.js';

export const PAYMENT_METHODS = ['cash', 'ccp', 'baridimob', 'transfer'];
export const MONTH_RE = /^\d{4}-\d{2}$/;

/** Mode de paiement connu, sinon « espèces ». */
export const normalizeMethod = (method) => (PAYMENT_METHODS.includes(method) ? method : 'cash');

/** Numéro de reçu : R + AAAAMM du mois payé + identifiant sur 5 chiffres (ex. R202611-00024). */
export const receiptNumber = (month, id) => `R${month.replace('-', '')}-${String(id).padStart(5, '0')}`;

export function assertMonth(month) {
  if (!MONTH_RE.test(month || '')) throw new HttpError(400, 'invalid_month');
}

/** Motif d'annulation obligatoire (3 caractères minimum). */
export function readReason(reason) {
  const text = String(reason || '').trim();
  if (text.length < 3) throw new HttpError(400, 'reason_required');
  return text.slice(0, 500);
}

/** Mensualité due par l'élève pour ce groupe (tarif − remise), ou null s'il n'y est pas inscrit. */
export function monthlyDue(studentId, groupId) {
  const row = q.get(
    `SELECT MAX(g.monthly_fee - e.discount, 0) AS due FROM enrollments e JOIN class_groups g ON g.id = e.group_id
     WHERE e.student_id = ? AND e.group_id = ?`,
    studentId,
    groupId,
  );
  return row ? row.due : null;
}

export const paidForMonth = (studentId, groupId, month) =>
  q.get('SELECT IFNULL(SUM(amount), 0) AS v FROM payments WHERE student_id = ? AND group_id = ? AND month = ?', studentId, groupId, month).v;

/**
 * Insère un paiement et lui attribue son numéro de reçu. Pas de validation : à utiliser
 * dans une transaction, après les contrôles (ou pour les données de démonstration).
 */
export function insertPayment({ studentId, groupId, month, amount, method, note, recordedBy, paidAt }) {
  const { lastInsertRowid } = q.run(
    `INSERT INTO payments (student_id, group_id, month, amount, method, note, recorded_by, paid_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))`,
    studentId,
    groupId,
    month,
    Math.round(Number(amount)),
    normalizeMethod(method),
    note,
    recordedBy,
    paidAt,
  );
  const id = Number(lastInsertRowid);
  q.run('UPDATE payments SET receipt_no = ? WHERE id = ?', receiptNumber(month, id), id);
  return id;
}

/** Encaisser une mensualité (montant libre : permet les paiements partiels). Renvoie l'id du paiement. */
export function recordPayment({ studentId, groupId, month, amount, method, note, recordedBy }) {
  assertMonth(month);
  if (!(Number(amount) > 0)) throw new HttpError(400, 'invalid_amount');
  if (monthlyDue(studentId, groupId) === null) throw new HttpError(400, 'not_enrolled');
  return tx(() => insertPayment({ studentId, groupId, month, amount, method, note, recordedBy }));
}

/**
 * Régler plusieurs mois d'un coup : pour chaque mois, seul le reste dû est encaissé (un reçu par mois).
 * Les mois déjà réglés sont ignorés.
 */
export function recordMonths({ studentId, groupId, months, method, note, recordedBy }) {
  if (!Array.isArray(months) || !months.length) throw new HttpError(400, 'invalid_month');
  months.forEach(assertMonth);
  const due = monthlyDue(studentId, groupId);
  if (due === null) throw new HttpError(400, 'not_enrolled');
  const payments = tx(() =>
    [...new Set(months)].sort().flatMap((month) => {
      const amount = due - paidForMonth(studentId, groupId, month);
      if (amount <= 0) return [];
      return [{ id: insertPayment({ studentId, groupId, month, amount, method, note, recordedBy }), month, amount }];
    }),
  );
  return { count: payments.length, total: payments.reduce((a, p) => a + p.amount, 0), payments };
}

const PAYMENT_WITH_NAMES = `
  SELECT p.*, u.first_name || ' ' || u.last_name AS student_name, g.name AS group_name
  FROM payments p JOIN users u ON u.id = p.student_id JOIN class_groups g ON g.id = p.group_id`;

/** Déplace un paiement vers le journal des annulations (dans une transaction). */
function archive(p, userId, reason) {
  q.run(
    `INSERT INTO cancelled_payments (id, student_id, group_id, student_name, group_name, month, amount, method, receipt_no, note,
                                     recorded_by, paid_at, cancelled_by, reason)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    p.id, p.student_id, p.group_id, p.student_name, p.group_name, p.month, p.amount, p.method, p.receipt_no, p.note,
    p.recorded_by, p.paid_at, userId, reason,
  );
  q.run('DELETE FROM payments WHERE id = ?', p.id);
}

/** Annuler un paiement : il sort des totaux, une trace complète est conservée (qui, quand, pourquoi). */
export function cancelPayment({ paymentId, userId, reason }) {
  const why = readReason(reason);
  const p = q.get(`${PAYMENT_WITH_NAMES} WHERE p.id = ?`, paymentId);
  if (!p) throw new HttpError(404, 'not_found');
  tx(() => archive(p, userId, why));
}

/** « Marquer comme impayé » : annule tous les paiements d'un élève pour un cours et un mois. */
export function cancelMonth({ studentId, groupId, month, userId, reason }) {
  const why = readReason(reason);
  assertMonth(month);
  const list = q.all(`${PAYMENT_WITH_NAMES} WHERE p.student_id = ? AND p.group_id = ? AND p.month = ?`, studentId, groupId, month);
  if (!list.length) throw new HttpError(404, 'not_found');
  tx(() => list.forEach((p) => archive(p, userId, why)));
  return { count: list.length, total: list.reduce((a, p) => a + p.amount, 0) };
}
