import { Router } from 'express';
import { q, tx } from '../db.js';
import { auth, HttpError } from '../auth.js';

const r = Router();
const METHODS = ['cash', 'ccp', 'baridimob', 'transfer'];
const MONTH_RE = /^\d{4}-\d{2}$/;
const thisMonth = () => new Date().toLocaleString('sv-SE').slice(0, 7);

/**
 * État des mensualités pour un mois : une ligne par inscription active,
 * avec le montant dû (tarif - remise), le montant payé et le statut.
 */
r.get('/status', auth('admin'), (req, res) => {
  const month = MONTH_RE.test(req.query.month || '') ? req.query.month : thisMonth();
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

r.post('/', auth('admin'), (req, res) => {
  const { student_id, group_id, month, amount, method, note } = req.body || {};
  if (!MONTH_RE.test(month || '')) throw new HttpError(400, 'invalid_month');
  if (!(Number(amount) > 0)) throw new HttpError(400, 'invalid_amount');
  if (!q.get('SELECT 1 FROM enrollments WHERE student_id = ? AND group_id = ?', student_id, group_id))
    throw new HttpError(400, 'not_enrolled');
  const id = tx(() => {
    const { lastInsertRowid } = q.run(
      `INSERT INTO payments (student_id, group_id, month, amount, method, note, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      student_id,
      group_id,
      month,
      Math.round(Number(amount)),
      METHODS.includes(method) ? method : 'cash',
      note,
      req.user.id,
    );
    const pid = Number(lastInsertRowid);
    const receipt = `R${month.replace('-', '')}-${String(pid).padStart(5, '0')}`;
    q.run('UPDATE payments SET receipt_no = ? WHERE id = ?', receipt, pid);
    return pid;
  });
  res.status(201).json(receiptOf(id));
});

/**
 * Régler plusieurs mois d'un coup (ex. un parent qui paie octobre + novembre).
 * Pour chaque mois, on encaisse uniquement ce qui reste dû ; un reçu par mois.
 */
r.post('/batch', auth('admin'), (req, res) => {
  const { student_id, group_id, months, method, note } = req.body || {};
  if (!Array.isArray(months) || !months.length || !months.every((m) => MONTH_RE.test(m))) throw new HttpError(400, 'invalid_month');
  const e = q.get(
    `SELECT MAX(g.monthly_fee - e.discount, 0) AS due FROM enrollments e JOIN class_groups g ON g.id = e.group_id
     WHERE e.student_id = ? AND e.group_id = ?`,
    student_id,
    group_id,
  );
  if (!e) throw new HttpError(400, 'not_enrolled');
  const created = tx(() =>
    [...new Set(months)].sort().flatMap((month) => {
      const paid = q.get('SELECT IFNULL(SUM(amount), 0) AS v FROM payments WHERE student_id = ? AND group_id = ? AND month = ?', student_id, group_id, month).v;
      const amount = e.due - paid;
      if (amount <= 0) return [];
      const { lastInsertRowid } = q.run(
        'INSERT INTO payments (student_id, group_id, month, amount, method, note, recorded_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
        student_id,
        group_id,
        month,
        amount,
        METHODS.includes(method) ? method : 'cash',
        note,
        req.user.id,
      );
      const id = Number(lastInsertRowid);
      q.run('UPDATE payments SET receipt_no = ? WHERE id = ?', `R${month.replace('-', '')}-${String(id).padStart(5, '0')}`, id);
      return [{ id, month, amount }];
    }),
  );
  res.status(201).json({ count: created.length, total: created.reduce((a, p) => a + p.amount, 0), payments: created });
});

/**
 * Annuler un paiement (erreur de saisie, remboursement…).
 * Le paiement sort des totaux, mais une trace complète est conservée : qui, quand, pourquoi.
 * Il n'y a volontairement plus de suppression « silencieuse ».
 */
const PAYMENT_WITH_NAMES = `
  SELECT p.*, u.first_name || ' ' || u.last_name AS student_name, g.name AS group_name
  FROM payments p JOIN users u ON u.id = p.student_id JOIN class_groups g ON g.id = p.group_id`;

const readReason = (body) => {
  const reason = String(body?.reason || '').trim();
  if (reason.length < 3) throw new HttpError(400, 'reason_required');
  return reason.slice(0, 500);
};

/** Déplace un paiement vers le journal des annulations (à appeler dans une transaction). */
function archiveAndRemove(p, userId, reason) {
  q.run(
    `INSERT INTO cancelled_payments (id, student_id, group_id, student_name, group_name, month, amount, method, receipt_no, note,
                                     recorded_by, paid_at, cancelled_by, reason)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    p.id, p.student_id, p.group_id, p.student_name, p.group_name, p.month, p.amount, p.method, p.receipt_no, p.note,
    p.recorded_by, p.paid_at, userId, reason,
  );
  q.run('DELETE FROM payments WHERE id = ?', p.id);
}

r.post('/:id/cancel', auth('admin'), (req, res) => {
  const reason = readReason(req.body);
  const p = q.get(`${PAYMENT_WITH_NAMES} WHERE p.id = ?`, req.params.id);
  if (!p) throw new HttpError(404, 'not_found');
  tx(() => archiveAndRemove(p, req.user.id, reason));
  res.json({ ok: true });
});

/**
 * « Marquer comme impayé » : annule tous les paiements d'un élève pour un cours et un mois
 * (ex. mois enregistré payé par erreur). Chaque reçu annulé reste tracé avec le motif.
 */
r.post('/cancel-month', auth('admin'), (req, res) => {
  const reason = readReason(req.body);
  const { student_id, group_id, month } = req.body || {};
  if (!MONTH_RE.test(month || '')) throw new HttpError(400, 'invalid_month');
  const list = q.all(`${PAYMENT_WITH_NAMES} WHERE p.student_id = ? AND p.group_id = ? AND p.month = ?`, student_id, group_id, month);
  if (!list.length) throw new HttpError(404, 'not_found');
  tx(() => list.forEach((p) => archiveAndRemove(p, req.user.id, reason)));
  res.json({ ok: true, count: list.length, total: list.reduce((a, p) => a + p.amount, 0) });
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
  const month = thisMonth();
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
  const month = MONTH_RE.test(req.query.month || '') ? req.query.month : thisMonth();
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
