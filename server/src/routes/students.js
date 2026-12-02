import { Router } from 'express';
import { q, tx } from '../db.js';
import { auth, HttpError } from '../auth.js';
import { blockInDemo } from '../demo.js';
import { createUser, updateUser, resetPassword, USER_COLS } from '../users.js';
import { currentMonth, monthTimeline, schoolYearOf } from '../months.js';
import { CRECHE_LEVELS, isChildLevel } from '../levels.js';

const r = Router();
r.use(auth('admin'));

const STUDENT_COLS = `${USER_COLS}, u.can_login, s.level, s.stream, s.school, s.birth_date, s.parent_name, s.parent_phone, s.notes,
  s.health_notes, s.pickup_persons`;

// SQL : vrai si l'élève est un enfant de la section crèche
const IS_CHILD_SQL = `s.level IN (${CRECHE_LEVELS.map((l) => `'${l}'`).join(', ')})`;

r.get('/', (req, res) => {
  const search = `%${(req.query.search || '').trim()}%`;
  const level = req.query.level || '';
  // kind = child (enfants de crèche) | student (élèves) | vide (tous)
  const kind = ['child', 'student'].includes(req.query.kind) ? req.query.kind : null;
  res.json(
    q.all(
      `SELECT ${STUDENT_COLS},
         (SELECT COUNT(*) FROM enrollments e WHERE e.student_id = u.id AND e.active = 1) AS groups_count
       FROM users u JOIN students s ON s.user_id = u.id
       WHERE (? IS NULL OR s.level = ?)
         AND (? IS NULL OR (CASE WHEN ${IS_CHILD_SQL} THEN 'child' ELSE 'student' END) = ?)
         AND (u.first_name || ' ' || u.last_name || ' ' || IFNULL(u.first_name_ar, '') || ' ' || IFNULL(u.last_name_ar, '')
              || ' ' || IFNULL(u.phone, '') || ' ' || IFNULL(s.parent_phone, '') || ' ' || u.username) LIKE ?
       ORDER BY u.last_name, u.first_name`,
      level || '',
      level || '',
      kind,
      kind,
      search,
    ),
  );
});

/**
 * Fiche complète d'un élève pour une année scolaire :
 * cours suivis, statut de chaque mois (payé / partiel / impayé / à venir), présence, moyenne, remarques.
 */
r.get('/:id/overview', (req, res) => {
  const id = Number(req.params.id);
  const student = q.get(`SELECT ${STUDENT_COLS} FROM users u JOIN students s ON s.user_id = u.id WHERE u.id = ?`, id);
  if (!student) throw new HttpError(404, 'not_found');

  const current = currentMonth();
  const year = Number(req.query.year) || schoolYearOf(current);
  const first = `${year}-09`;
  const last = `${year + 1}-08`;

  const enrollments = q.all(
    `SELECT e.id, e.group_id, e.discount, e.enrolled_at, e.active, g.name AS group_name, g.monthly_fee, g.level AS group_level,
            sub.name_fr AS subject_fr, sub.name_ar AS subject_ar, sub.color,
            t.id AS teacher_id, t.first_name AS teacher_first, t.last_name AS teacher_last,
            t.first_name_ar AS teacher_first_ar, t.last_name_ar AS teacher_last_ar,
            (SELECT MIN(month) FROM payments p WHERE p.student_id = e.student_id AND p.group_id = e.group_id) AS first_paid
     FROM enrollments e
     JOIN class_groups g ON g.id = e.group_id
     JOIN subjects sub ON sub.id = g.subject_id
     LEFT JOIN users t ON t.id = g.teacher_id
     WHERE e.student_id = ? ORDER BY e.active DESC, sub.name_fr`,
    id,
  );
  const payments = q.all(
    `SELECT id, group_id, month, amount, method, receipt_no, paid_at, note
     FROM payments WHERE student_id = ? AND month BETWEEN ? AND ? ORDER BY paid_at, id`,
    id,
    first,
    last,
  );

  const courses = [];
  for (const e of enrollments) {
    const pays = payments.filter((p) => p.group_id === e.group_id);
    if (!e.active && !pays.length) continue; // ancien groupe sans paiement cette année
    const due = Math.max(e.monthly_fee - e.discount, 0);
    // Début = mois d'inscription, ou premier paiement s'il est antérieur (données importées, réinscription…)
    let start = e.enrolled_at.slice(0, 7);
    if (e.first_paid && e.first_paid < start) start = e.first_paid;
    if (start > last && !pays.length) continue; // pas encore inscrit cette année-là
    const months = monthTimeline({ year, start, due, active: !!e.active, payments: pays, current });
    const owed = months.filter((m) => m.status === 'unpaid' || m.status === 'partial');
    const att = q.get(
      `SELECT COUNT(*) AS total, IFNULL(SUM(a.status IN ('present', 'late')), 0) AS present, IFNULL(SUM(a.status = 'absent'), 0) AS absent
       FROM attendance a JOIN sessions se ON se.id = a.session_id WHERE a.student_id = ? AND se.group_id = ?`,
      id,
      e.group_id,
    );
    const grades = q.get(
      `SELECT ROUND(AVG(gr.score * 20.0 / a.max_score), 2) AS avg, COUNT(gr.score) AS n
       FROM grades gr JOIN assessments a ON a.id = gr.assessment_id
       WHERE gr.student_id = ? AND a.group_id = ? AND gr.score IS NOT NULL`,
      id,
      e.group_id,
    );
    courses.push({
      ...e,
      active: !!e.active,
      due,
      start,
      months,
      attendance: att,
      grades,
      totals: {
        paid: pays.reduce((a, p) => a + p.amount, 0),
        remaining: owed.reduce((a, m) => a + m.remaining, 0),
        owedMonths: owed.map((m) => m.month),
        monthsPaid: months.filter((m) => m.status === 'paid' && m.month <= current).length,
        monthsCounted: months.filter((m) => ['paid', 'partial', 'unpaid'].includes(m.status) && m.month <= current).length,
      },
    });
  }

  // Années scolaires disponibles : de la première inscription/paiement à l'année en cours
  const earliest = q.get(
    `SELECT MIN(m) AS m FROM (
       SELECT MIN(substr(enrolled_at, 1, 7)) AS m FROM enrollments WHERE student_id = ?
       UNION ALL SELECT MIN(month) FROM payments WHERE student_id = ?)`,
    id,
    id,
  ).m;
  const years = [];
  for (let y = schoolYearOf(earliest || current); y <= schoolYearOf(current); y++) years.push(y);

  const att = courses.reduce((a, c) => ({ total: a.total + c.attendance.total, present: a.present + c.attendance.present }), { total: 0, present: 0 });
  const graded = courses.filter((c) => c.grades.avg !== null);
  res.json({
    student,
    year,
    years,
    current,
    courses,
    totals: {
      remaining: courses.reduce((a, c) => a + c.totals.remaining, 0),
      paid: courses.reduce((a, c) => a + c.totals.paid, 0),
      monthsPaid: courses.reduce((a, c) => a + c.totals.monthsPaid, 0),
      monthsCounted: courses.reduce((a, c) => a + c.totals.monthsCounted, 0),
      attendanceRate: att.total ? Math.round((att.present / att.total) * 100) : null,
      average: graded.length ? Math.round((graded.reduce((a, c) => a + c.grades.avg, 0) / graded.length) * 100) / 100 : null,
    },
    remarks: q.all(
      `SELECT rk.id, rk.kind, rk.content, rk.created_at, rk.read_at,
              a.first_name AS author_first, a.last_name AS author_last, a.first_name_ar AS author_first_ar, a.last_name_ar AS author_last_ar,
              sub.name_fr AS subject_fr, sub.name_ar AS subject_ar, sub.color, rk.group_id
       FROM remarks rk LEFT JOIN users a ON a.id = rk.author_id
       LEFT JOIN class_groups g ON g.id = rk.group_id LEFT JOIN subjects sub ON sub.id = g.subject_id
       WHERE rk.student_id = ? ORDER BY rk.created_at DESC LIMIT 5`,
      id,
    ),
  });
});

r.get('/:id', (req, res) => {
  const student = q.get(`SELECT ${STUDENT_COLS} FROM users u JOIN students s ON s.user_id = u.id WHERE u.id = ?`, req.params.id);
  if (!student) throw new HttpError(404, 'not_found');
  // Mensualités du mois courant par groupe, pour encaisser directement depuis la fiche.
  const month = new Date().toLocaleString('sv-SE').slice(0, 7);
  student.month = month;
  student.enrollments = q.all(
    `SELECT e.id, e.group_id, e.discount, e.enrolled_at, g.name AS group_name, g.monthly_fee, g.level AS group_level,
            sub.name_fr AS subject_fr, sub.name_ar AS subject_ar, sub.color,
            t.first_name AS teacher_first, t.last_name AS teacher_last,
            t.first_name_ar AS teacher_first_ar, t.last_name_ar AS teacher_last_ar,
            MAX(g.monthly_fee - e.discount, 0) AS due,
            IFNULL((SELECT SUM(p.amount) FROM payments p
                    WHERE p.student_id = e.student_id AND p.group_id = e.group_id AND p.month = ?), 0) AS paid
     FROM enrollments e
     JOIN class_groups g ON g.id = e.group_id
     JOIN subjects sub ON sub.id = g.subject_id
     LEFT JOIN users t ON t.id = g.teacher_id
     WHERE e.student_id = ? AND e.active = 1 ORDER BY sub.name_fr`,
    month,
    req.params.id,
  );
  student.payments = q.all(
    `SELECT p.id, p.month, p.amount, p.method, p.receipt_no, p.paid_at, g.name AS group_name,
            sub.name_fr AS subject_fr, sub.name_ar AS subject_ar, sub.color
     FROM payments p JOIN class_groups g ON g.id = p.group_id JOIN subjects sub ON sub.id = g.subject_id
     WHERE p.student_id = ? ORDER BY p.paid_at DESC, p.id DESC LIMIT 6`,
    req.params.id,
  );
  res.json(student);
});

const studentValues = (b) => {
  const child = isChildLevel(b.level);
  return [
    b.level,
    child ? null : b.stream,
    child ? null : b.school,
    b.birth_date,
    b.parent_name,
    b.parent_phone,
    b.notes,
    b.health_notes,
    b.pickup_persons,
  ];
};

/** Un enfant de crèche doit avoir une date de naissance et un téléphone de parent. */
function validate(b) {
  if (!b.level) throw new HttpError(400, 'level_required');
  if (isChildLevel(b.level)) {
    if (!b.birth_date) throw new HttpError(400, 'birth_date_required');
    if (!String(b.parent_phone || '').trim()) throw new HttpError(400, 'parent_phone_required');
  }
}

r.post('/', (req, res) => {
  const b = req.body || {};
  validate(b);
  const child = isChildLevel(b.level);
  const created = tx(() => {
    const user = createUser('student', b);
    // Enfant de crèche : pas de compte de connexion (identifiant interne seulement)
    if (child) q.run('UPDATE users SET can_login = 0 WHERE id = ?', user.id);
    q.run(
      `INSERT INTO students (user_id, level, stream, school, birth_date, parent_name, parent_phone, notes, health_notes, pickup_persons)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      user.id,
      ...studentValues(b),
    );
    // Cours choisis à la création : [{ group_id, discount }] (ancien format group_ids accepté)
    const enrollments = b.enrollments || (b.group_ids || []).map((group_id) => ({ group_id }));
    for (const e of enrollments) {
      const g = q.get(
        'SELECT name, capacity, (SELECT COUNT(*) FROM enrollments WHERE group_id = g.id AND active = 1) AS n FROM class_groups g WHERE g.id = ?',
        e.group_id,
      );
      if (!g) throw new HttpError(404, 'not_found');
      if (g.capacity && g.n >= g.capacity) throw new HttpError(409, 'group_full');
      q.run('INSERT INTO enrollments (group_id, student_id, discount) VALUES (?, ?, ?)', e.group_id, user.id, Math.max(0, Number(e.discount) || 0));
    }
    return child ? { id: user.id, child: true } : user;
  });
  res.status(201).json(created);
});

r.put('/:id', (req, res) => {
  const b = req.body || {};
  validate(b);
  tx(() => {
    updateUser(req.params.id, b);
    // Passage élève ↔ enfant : la connexion suit le niveau
    q.run('UPDATE users SET can_login = ? WHERE id = ?', isChildLevel(b.level) ? 0 : 1, req.params.id);
    q.run(
      `UPDATE students SET level = ?, stream = ?, school = ?, birth_date = ?, parent_name = ?, parent_phone = ?, notes = ?,
         health_notes = ?, pickup_persons = ?
       WHERE user_id = ?`,
      ...studentValues(b),
      req.params.id,
    );
  });
  res.json({ ok: true });
});

r.delete('/:id', (req, res) => {
  q.run("DELETE FROM users WHERE id = ? AND role = 'student'", req.params.id);
  res.json({ ok: true });
});

r.post('/:id/reset-password', blockInDemo, (req, res) => {
  const u = q.get('SELECT can_login FROM users WHERE id = ?', req.params.id);
  if (u && !u.can_login) throw new HttpError(400, 'child_no_account');
  res.json({ password: resetPassword(req.params.id) });
});

// Inscription à un groupe (ou réactivation)
r.post('/:id/enrollments', (req, res) => {
  const { group_id, discount } = req.body || {};
  const group = q.get(
    `SELECT g.capacity, (SELECT COUNT(*) FROM enrollments WHERE group_id = g.id AND active = 1) AS n
     FROM class_groups g WHERE g.id = ?`,
    group_id,
  );
  if (!group) throw new HttpError(404, 'not_found');
  if (group.capacity && group.n >= group.capacity) throw new HttpError(409, 'group_full');
  q.run(
    `INSERT INTO enrollments (group_id, student_id, discount) VALUES (?, ?, ?)
     ON CONFLICT (group_id, student_id) DO UPDATE SET active = 1, discount = excluded.discount, enrolled_at = date('now')`,
    group_id,
    req.params.id,
    Number(discount) || 0,
  );
  res.json({ ok: true });
});

r.patch('/:id/enrollments/:groupId', (req, res) => {
  q.run('UPDATE enrollments SET discount = ? WHERE student_id = ? AND group_id = ?', Number(req.body?.discount) || 0, req.params.id, req.params.groupId);
  res.json({ ok: true });
});

r.delete('/:id/enrollments/:groupId', (req, res) => {
  q.run('UPDATE enrollments SET active = 0 WHERE student_id = ? AND group_id = ?', req.params.id, req.params.groupId);
  res.json({ ok: true });
});

export default r;
