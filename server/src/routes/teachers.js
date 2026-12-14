import { Router } from 'express';
import { q, tx } from '../db.js';
import { auth, HttpError } from '../auth.js';
import { blockInDemo } from '../demo.js';
import { createUser, updateUser, resetPassword, USER_COLS } from '../users.js';
import { addMonths, currentMonth, isSummer, schoolYearOf } from '../months.js';
import { assertMonth, normalizeMethod, readReason } from '../services/payments.js';

const r = Router();

// Liste accessible à tous les connectés (pour l'affichage), détails/gestion réservés à l'admin.
r.get('/', auth(), (req, res) => {
  const cols = req.user.role === 'admin' ? `${USER_COLS}, t.specialty, t.share_percent` : 'u.id, u.first_name, u.last_name, u.first_name_ar, u.last_name_ar, t.specialty';
  res.json(
    q.all(
      `SELECT ${cols},
         (SELECT COUNT(*) FROM class_groups g WHERE g.teacher_id = u.id AND g.active = 1) AS groups_count,
         (SELECT COUNT(DISTINCT e.student_id) FROM enrollments e JOIN class_groups g ON g.id = e.group_id
          WHERE g.teacher_id = u.id AND e.active = 1 AND g.active = 1) AS students_count,
         (SELECT GROUP_CONCAT(DISTINCT sub.color) FROM class_groups g JOIN subjects sub ON sub.id = g.subject_id
          WHERE g.teacher_id = u.id AND g.active = 1) AS colors
       FROM users u JOIN teachers t ON t.user_id = u.id
       ORDER BY u.last_name, u.first_name`,
    ),
  );
});

r.post('/', auth('admin'), (req, res) => {
  const b = req.body || {};
  const created = tx(() => {
    const user = createUser('teacher', b);
    q.run('INSERT INTO teachers (user_id, specialty, share_percent) VALUES (?, ?, ?)', user.id, b.specialty, Number(b.share_percent ?? 50));
    return user;
  });
  res.status(201).json(created);
});

r.put('/:id', auth('admin'), (req, res) => {
  const b = req.body || {};
  tx(() => {
    updateUser(req.params.id, b);
    q.run('UPDATE teachers SET specialty = ?, share_percent = ? WHERE user_id = ?', b.specialty, Number(b.share_percent ?? 50), req.params.id);
  });
  res.json({ ok: true });
});

r.delete('/:id', auth('admin'), (req, res) => {
  const n = q.get('SELECT COUNT(*) AS n FROM class_groups WHERE teacher_id = ? AND active = 1', req.params.id).n;
  if (n) throw new HttpError(409, 'teacher_has_groups');
  if (!q.get("SELECT 1 FROM users WHERE id = ? AND role = 'teacher'", req.params.id)) throw new HttpError(404, 'not_found');
  // Enseignant déjà payé : archivé (compte désactivé) pour garder l'historique des versements
  const archived = !!q.get('SELECT 1 FROM teacher_payouts WHERE teacher_id = ? LIMIT 1', req.params.id);
  if (archived) q.run('UPDATE users SET active = 0 WHERE id = ?', req.params.id);
  else q.run('DELETE FROM users WHERE id = ?', req.params.id);
  res.json({ ok: true, archived });
});

r.post('/:id/reset-password', auth('admin'), blockInDemo, (req, res) => res.json({ password: resetPassword(req.params.id) }));

const toMin = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/**
 * Fiche complète d'un enseignant pour une année scolaire :
 * groupes (effectif, encaissement du mois, présence), planning de la semaine,
 * et rémunération mois par mois (part due selon les mensualités encaissées / déjà versé).
 */
r.get('/:id/overview', auth('admin'), (req, res) => {
  const id = Number(req.params.id);
  const teacher = q.get(
    `SELECT ${USER_COLS}, u.created_at, t.specialty, t.share_percent FROM users u JOIN teachers t ON t.user_id = u.id WHERE u.id = ?`,
    id,
  );
  if (!teacher) throw new HttpError(404, 'not_found');

  const current = currentMonth();
  const year = Number(req.query.year) || schoolYearOf(current);
  const first = `${year}-09`;
  const last = `${year + 1}-08`;

  // Groupes et leurs indicateurs
  const groups = q.all(
    `SELECT g.id, g.name, g.level, g.stream, g.monthly_fee, g.capacity, g.active,
            sub.name_fr AS subject_fr, sub.name_ar AS subject_ar, sub.color, rm.name AS room_name,
            (SELECT COUNT(*) FROM enrollments e WHERE e.group_id = g.id AND e.active = 1) AS student_count,
            (SELECT IFNULL(SUM(MAX(g.monthly_fee - e.discount, 0)), 0) FROM enrollments e WHERE e.group_id = g.id AND e.active = 1) AS month_due,
            (SELECT IFNULL(SUM(p.amount), 0) FROM payments p WHERE p.group_id = g.id AND p.month = ?) AS month_paid,
            (SELECT COUNT(*) FROM sessions se WHERE se.group_id = g.id AND substr(se.date, 1, 7) = ?) AS month_sessions,
            (SELECT MAX(se.date) FROM sessions se WHERE se.group_id = g.id) AS last_session,
            (SELECT COUNT(*) FROM attendance a JOIN sessions se ON se.id = a.session_id WHERE se.group_id = g.id) AS att_total,
            (SELECT COUNT(*) FROM attendance a JOIN sessions se ON se.id = a.session_id WHERE se.group_id = g.id AND a.status IN ('present', 'late')) AS att_present
     FROM class_groups g
     JOIN subjects sub ON sub.id = g.subject_id
     LEFT JOIN rooms rm ON rm.id = g.room_id
     WHERE g.teacher_id = ?
     ORDER BY g.active DESC, sub.name_fr, g.name`,
    current,
    current,
    id,
  );
  const slots = q.all(
    `SELECT s.id, s.group_id, s.day, s.start_time, s.end_time, g.name AS group_name, g.level,
            sub.name_fr AS subject_fr, sub.name_ar AS subject_ar, sub.color, COALESCE(rs.name, rg.name) AS room_name
     FROM schedule_slots s JOIN class_groups g ON g.id = s.group_id JOIN subjects sub ON sub.id = g.subject_id
     LEFT JOIN rooms rs ON rs.id = s.room_id LEFT JOIN rooms rg ON rg.id = g.room_id
     WHERE g.teacher_id = ? AND g.active = 1
     ORDER BY ((s.day + 1) % 7), s.start_time`,
    id,
  );
  for (const g of groups) {
    g.active = !!g.active;
    g.slots = slots.filter((s) => s.group_id === g.id);
    g.attendance_rate = g.att_total ? Math.round((g.att_present / g.att_total) * 100) : null;
  }

  // Rémunération mois par mois
  const collectedByMonth = Object.fromEntries(
    q
      .all(
        `SELECT p.month, SUM(p.amount) AS total FROM payments p JOIN class_groups g ON g.id = p.group_id
         WHERE g.teacher_id = ? AND p.month BETWEEN ? AND ? GROUP BY p.month`,
        id,
        first,
        last,
      )
      .map((r) => [r.month, r.total]),
  );
  const payouts = q.all(
    `SELECT tp.*, rb.first_name AS recorder_first, rb.last_name AS recorder_last
     FROM teacher_payouts tp LEFT JOIN users rb ON rb.id = tp.recorded_by
     WHERE tp.teacher_id = ? AND tp.month BETWEEN ? AND ? ORDER BY tp.paid_at, tp.id`,
    id,
    first,
    last,
  );
  const months = [];
  for (let m = first; m <= last; m = addMonths(m, 1)) {
    const collected = collectedByMonth[m] || 0;
    const list = payouts.filter((p) => p.month === m);
    const paidOut = list.reduce((a, p) => a + p.amount, 0);
    if (isSummer(m) && !collected && !paidOut) continue;
    const due = Math.round((collected * teacher.share_percent) / 100);
    let status;
    if (!due && !paidOut) status = m > current ? 'future' : 'none';
    else if (paidOut >= due) status = 'paid';
    else if (paidOut > 0) status = 'partial';
    else status = m > current ? 'future' : 'unpaid';
    months.push({ month: m, collected, due, paidOut, remaining: Math.max(0, due - paidOut), status, payouts: list });
  }
  const owed = months.filter((m) => m.status === 'unpaid' || m.status === 'partial');
  const weeklyMinutes = slots.reduce((a, s) => a + toMin(s.end_time) - toMin(s.start_time), 0);
  const thisMonth = months.find((m) => m.month === current);
  const activeGroups = groups.filter((g) => g.active);

  res.json({
    teacher,
    year,
    current,
    years: (() => {
      const earliest = q.get(
        `SELECT MIN(m) AS m FROM (SELECT MIN(substr(created_at, 1, 7)) AS m FROM users WHERE id = ?
           UNION ALL SELECT MIN(p.month) FROM payments p JOIN class_groups g ON g.id = p.group_id WHERE g.teacher_id = ?)`,
        id,
        id,
      ).m;
      const list = [];
      for (let y = schoolYearOf(earliest || current); y <= schoolYearOf(current); y++) list.push(y);
      return list;
    })(),
    groups,
    slots,
    months,
    cancelledPayouts: q.all(
      `SELECT cp.*, cb.first_name AS by_first, cb.last_name AS by_last
       FROM cancelled_payouts cp LEFT JOIN users cb ON cb.id = cp.cancelled_by
       WHERE cp.teacher_id = ? ORDER BY cp.cancelled_at DESC, cp.id DESC LIMIT 30`,
      id,
    ),
    totals: {
      groups: activeGroups.length,
      students: q.get(
        `SELECT COUNT(DISTINCT e.student_id) AS n FROM enrollments e JOIN class_groups g ON g.id = e.group_id
         WHERE g.teacher_id = ? AND e.active = 1 AND g.active = 1`,
        id,
      ).n,
      weeklyMinutes,
      monthCollected: thisMonth?.collected || 0,
      monthDue: thisMonth?.due || 0,
      yearCollected: months.reduce((a, m) => a + m.collected, 0),
      yearDue: months.reduce((a, m) => a + m.due, 0),
      yearPaidOut: months.reduce((a, m) => a + m.paidOut, 0),
      remaining: owed.reduce((a, m) => a + m.remaining, 0),
      owedMonths: owed.map((m) => m.month),
    },
    activity: {
      materials: q.get('SELECT COUNT(*) AS n FROM materials WHERE author_id = ?', id).n,
      remarks: q.get('SELECT COUNT(*) AS n FROM remarks WHERE author_id = ?', id).n,
      lastSession: q.get('SELECT MAX(se.date) AS d FROM sessions se JOIN class_groups g ON g.id = se.group_id WHERE g.teacher_id = ?', id).d,
      sessions30: q.get(
        `SELECT COUNT(*) AS n FROM sessions se JOIN class_groups g ON g.id = se.group_id
         WHERE g.teacher_id = ? AND se.date >= date('now', '-30 days')`,
        id,
      ).n,
    },
  });
});


/** Enregistrer un versement à l'enseignant pour un mois donné. */
r.post('/:id/payouts', auth('admin'), (req, res) => {
  const { month, amount, method, note } = req.body || {};
  assertMonth(month);
  if (!(Number(amount) > 0)) throw new HttpError(400, 'invalid_amount');
  if (!q.get('SELECT 1 FROM teachers WHERE user_id = ?', req.params.id)) throw new HttpError(404, 'not_found');
  const { lastInsertRowid } = q.run(
    'INSERT INTO teacher_payouts (teacher_id, month, amount, method, note, recorded_by) VALUES (?, ?, ?, ?, ?, ?)',
    req.params.id,
    month,
    Math.round(Number(amount)),
    normalizeMethod(method),
    note,
    req.user.id,
  );
  res.status(201).json({ id: Number(lastInsertRowid) });
});

// Annuler un versement : motif obligatoire, copie conservée dans cancelled_payouts (jamais de suppression sans trace)
r.post('/payouts/:pid/cancel', auth('admin'), (req, res) => {
  const reason = readReason(req.body?.reason);
  const p = q.get(
    `SELECT tp.*, u.first_name || ' ' || u.last_name AS teacher_name
     FROM teacher_payouts tp JOIN users u ON u.id = tp.teacher_id WHERE tp.id = ?`,
    req.params.pid,
  );
  if (!p) throw new HttpError(404, 'not_found');
  tx(() => {
    q.run(
      `INSERT INTO cancelled_payouts (id, teacher_id, teacher_name, month, amount, method, note, recorded_by, paid_at, cancelled_by, reason)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      p.id, p.teacher_id, p.teacher_name, p.month, p.amount, p.method, p.note, p.recorded_by, p.paid_at, req.user.id, reason,
    );
    q.run('DELETE FROM teacher_payouts WHERE id = ?', p.id);
  });
  res.json({ ok: true });
});

export default r;
