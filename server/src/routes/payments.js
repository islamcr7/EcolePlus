import { Router } from 'express';
import { q } from '../db.js';
import { auth, HttpError } from '../auth.js';
import { currentMonth } from '../months.js';
import { cancelMonth, cancelPayment, MONTH_RE, recordMonths, recordPayment } from '../services/payments.js';

const r = Router();
const monthOrCurrent = (m) => (MONTH_RE.test(m || '') ? m : currentMonth());

/**
 * État des mensualités pour un mois : une ligne par inscription active,
 * avec le montant dû (tarif - remise), le montant payé et le statut.
 */
r.get('/status', auth('admin'), (req, res) => {
  const month = monthOrCurrent(req.query.month);
  const rows = q.all(
    `SELECT e.student_id, e.group_id, e.discount, g.name AS group_name, g.monthly_fee,
            sub.name_fr AS subject_fr, sub.name_ar AS subject_ar, sub.color,
            u.first_name, u.last_name, u.first_name_ar, u.last_name_ar, u.phone, s.parent_phone, s.level,
            MAX(g.monthly_fee - e.discount, 0) AS due,
            IFNULL((SELECT SUM(p.amount) FROM payments p
                    WHERE p.student_id = e.student_id AND p.group_id = e.group_id AND p.month = ?), 0) AS paid,
            (SELECT COUNT(*) FROM payments p
              WHERE p.student_id = e.student_id AND p.group_id = e.group_id AND p.month = ?) AS payments_count
     FROM enrollments e
     JOIN class_groups g ON g.id = e.group_id
     JOIN subjects sub ON sub.id = g.subject_id
     JOIN users u ON u.id = e.student_id
     JOIN students s ON s.user_id = u.id
     WHERE e.active = 1 AND g.active = 1 AND (? IS NULL OR e.group_id = ?)
     ORDER BY u.last_name, u.first_name, sub.name_fr`,
    month,
    month,
    req.query.group_id,
    req.query.group_id,
  );
  for (const row of rows) row.status = row.paid >= row.due ? 'paid' : row.paid > 0 ? 'partial' : 'unpaid';
  const filtered = req.query.status ? rows.filter((r) => r.status === req.query.status) : rows;
  const totals = rows.reduce(
    (acc, r) => ({ due: acc.due + r.due, paid: acc.paid + Math.min(r.paid, r.due) }),
    { due: 0, paid: 0 },
  );
  res.json({ month, rows: filtered, totals });
});

// Historique des paiements
r.get('/', auth('admin'), (req, res) => {
  res.json(
    q.all(
      `SELECT p.*, u.first_name, u.last_name, u.first_name_ar, u.last_name_ar, g.name AS group_name,
              sub.name_fr AS subject_fr, sub.name_ar AS subject_ar
       FROM payments p
       JOIN users u ON u.id = p.student_id
       JOIN class_groups g ON g.id = p.group_id
       JOIN subjects sub ON sub.id = g.subject_id
       WHERE (? IS NULL OR p.student_id = ?) AND (? IS NULL OR p.month = ?)
       ORDER BY p.paid_at DESC, p.id DESC LIMIT 500`,
      req.query.student_id,
      req.query.student_id,
      req.query.month,
      req.query.month,
    ),
  );
});

// Encaisser une mensualité
r.post('/', auth('admin'), (req, res) => {
  const b = req.body || {};
  const id = recordPayment({
    studentId: b.student_id,
    groupId: b.group_id,
    month: b.month,
    amount: b.amount,
    method: b.method,
    note: b.note,
    recordedBy: req.user.id,
  });
  res.status(201).json(receiptOf(id));
});

// Régler plusieurs mois d'un coup (seul le reste dû de chaque mois est encaissé)
r.post('/batch', auth('admin'), (req, res) => {
  const b = req.body || {};
  const result = recordMonths({ studentId: b.student_id, groupId: b.group_id, months: b.months, method: b.method, note: b.note, recordedBy: req.user.id });
  res.status(201).json(result);
});

// Annuler un paiement (trace conservée)
r.post('/:id/cancel', auth('admin'), (req, res) => {
  cancelPayment({ paymentId: req.params.id, userId: req.user.id, reason: req.body?.reason });
  res.json({ ok: true });
});

// « Marquer comme impayé » : annule tous les paiements du mois pour ce cours
r.post('/cancel-month', auth('admin'), (req, res) => {
  const b = req.body || {};
  const result = cancelMonth({ studentId: b.student_id, groupId: b.group_id, month: b.month, userId: req.user.id, reason: b.reason });
  res.json({ ok: true, ...result });
});

// Journal des paiements annulés
r.get('/cancelled', auth('admin'), (req, res) => {
  res.json(
    q.all(
      `SELECT c.*, cb.first_name AS cancelled_by_first, cb.last_name AS cancelled_by_last,
              rb.first_name AS recorder_first, rb.last_name AS recorder_last
       FROM cancelled_payments c
       LEFT JOIN users cb ON cb.id = c.cancelled_by
       LEFT JOIN users rb ON rb.id = c.recorded_by
       WHERE (? IS NULL OR c.month = ?)
       ORDER BY c.cancelled_at DESC LIMIT 500`,
      req.query.month,
      req.query.month,
    ),
  );
});

// Paiements de l'élève connecté + ce qu'il doit ce mois-ci
r.get('/mine', auth('student'), (req, res) => {
  const month = currentMonth();
  res.json({
    month,
    current: q.all(
      `SELECT g.name AS group_name, sub.name_fr AS subject_fr, sub.name_ar AS subject_ar, sub.color,
              MAX(g.monthly_fee - e.discount, 0) AS due,
              IFNULL((SELECT SUM(amount) FROM payments p WHERE p.student_id = e.student_id AND p.group_id = e.group_id AND p.month = ?), 0) AS paid
       FROM enrollments e JOIN class_groups g ON g.id = e.group_id JOIN subjects sub ON sub.id = g.subject_id
       WHERE e.student_id = ? AND e.active = 1 AND g.active = 1`,
      month,
      req.user.id,
    ),
    history: q.all(
      `SELECT p.id, p.month, p.amount, p.method, p.receipt_no, p.paid_at, g.name AS group_name,
              sub.name_fr AS subject_fr, sub.name_ar AS subject_ar
       FROM payments p JOIN class_groups g ON g.id = p.group_id JOIN subjects sub ON sub.id = g.subject_id
       WHERE p.student_id = ? ORDER BY p.paid_at DESC`,
      req.user.id,
    ),
  });
});

// Rémunération des enseignants : part (%) des mensualités encaissées pour leurs groupes
r.get('/teachers', auth('admin'), (req, res) => {
  const month = monthOrCurrent(req.query.month);
  res.json({
    month,
    rows: q.all(
      `SELECT u.id, u.first_name, u.last_name, u.first_name_ar, u.last_name_ar, t.share_percent,
              (SELECT COUNT(*) FROM class_groups g WHERE g.teacher_id = u.id AND g.active = 1) AS groups_count,
              IFNULL((SELECT SUM(p.amount) FROM payments p JOIN class_groups g ON g.id = p.group_id
                      WHERE g.teacher_id = u.id AND p.month = ?), 0) AS collected,
              IFNULL((SELECT SUM(tp.amount) FROM teacher_payouts tp WHERE tp.teacher_id = u.id AND tp.month = ?), 0) AS paid_out
       FROM users u JOIN teachers t ON t.user_id = u.id
       ORDER BY u.last_name`,
      month,
      month,
    ).map((row) => ({ ...row, payout: Math.round((row.collected * row.share_percent) / 100) })),
  });
});

r.get('/:id', auth(), (req, res) => {
  const receipt = receiptOf(req.params.id);
  if (!receipt) throw new HttpError(404, 'not_found');
  if (req.user.role !== 'admin' && receipt.student_id !== req.user.id) throw new HttpError(403, 'forbidden');
  res.json(receipt);
});

function receiptOf(id) {
  return q.get(
    `SELECT p.*, u.first_name, u.last_name, u.first_name_ar, u.last_name_ar, s.level,
            g.name AS group_name, sub.name_fr AS subject_fr, sub.name_ar AS subject_ar,
            rb.first_name AS recorder_first, rb.last_name AS recorder_last
     FROM payments p
     JOIN users u ON u.id = p.student_id
     JOIN students s ON s.user_id = u.id
     JOIN class_groups g ON g.id = p.group_id
     JOIN subjects sub ON sub.id = g.subject_id
     LEFT JOIN users rb ON rb.id = p.recorded_by
     WHERE p.id = ?`,
    id,
  );
}

export default r;
