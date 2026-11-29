import { Router } from 'express';
import { q, tx } from '../db.js';
import { auth, assertManage, HttpError } from '../auth.js';
import { requireFeature } from './settings.js';

const r = Router();
// Désactivable dans Paramètres : les notes déjà saisies sont conservées, mais inaccessibles.
r.use(requireFeature('grades_enabled'));

// Tableau des notes d'un groupe : évaluations × élèves
r.get('/group/:groupId', auth('admin', 'teacher'), (req, res) => {
  assertManage(req.user, req.params.groupId);
  const gid = req.params.groupId;
  res.json({
    assessments: q.all('SELECT * FROM assessments WHERE group_id = ? ORDER BY date, id', gid),
    students: q.all(
      `SELECT u.id, u.first_name, u.last_name, u.first_name_ar, u.last_name_ar
       FROM enrollments e JOIN users u ON u.id = e.student_id
       WHERE e.group_id = ? AND e.active = 1 ORDER BY u.last_name, u.first_name`,
      gid,
    ),
    grades: q.all(
      `SELECT gr.* FROM grades gr JOIN assessments a ON a.id = gr.assessment_id WHERE a.group_id = ?`,
      gid,
    ),
  });
});

r.post('/group/:groupId', auth('admin', 'teacher'), (req, res) => {
  assertManage(req.user, req.params.groupId);
  const { title, date, max_score, trimester } = req.body || {};
  if (!title?.trim() || !date) throw new HttpError(400, 'title_required');
  const { lastInsertRowid } = q.run(
    'INSERT INTO assessments (group_id, title, date, max_score, trimester) VALUES (?, ?, ?, ?, ?)',
    req.params.groupId,
    title.trim(),
    date,
    Number(max_score) || 20,
    trimester ? Number(trimester) : null,
  );
  res.status(201).json({ id: Number(lastInsertRowid) });
});

const loadAssessment = (user, id) => {
  const a = q.get('SELECT * FROM assessments WHERE id = ?', id);
  if (!a) throw new HttpError(404, 'not_found');
  assertManage(user, a.group_id);
  return a;
};

// Saisie des notes (et modification éventuelle de l'évaluation)
r.put('/assessment/:id', auth('admin', 'teacher'), (req, res) => {
  const a = loadAssessment(req.user, req.params.id);
  const { title, date, max_score, trimester, grades } = req.body || {};
  tx(() => {
    if (title)
      q.run(
        'UPDATE assessments SET title = ?, date = ?, max_score = ?, trimester = ? WHERE id = ?',
        title.trim(),
        date || a.date,
        Number(max_score) || a.max_score,
        trimester ? Number(trimester) : null,
        a.id,
      );
    const max = Number(max_score) || a.max_score;
    for (const g of grades || []) {
      const score = g.score === '' || g.score === null || g.score === undefined ? null : Number(g.score);
      if (score !== null && (Number.isNaN(score) || score < 0 || score > max)) throw new HttpError(400, 'invalid_score');
      q.run(
        `INSERT INTO grades (assessment_id, student_id, score, comment) VALUES (?, ?, ?, ?)
         ON CONFLICT (assessment_id, student_id) DO UPDATE SET score = excluded.score, comment = excluded.comment`,
        a.id,
        g.student_id,
        score,
        g.comment,
      );
    }
  });
  res.json({ ok: true });
});

r.delete('/assessment/:id', auth('admin', 'teacher'), (req, res) => {
  const a = loadAssessment(req.user, req.params.id);
  q.run('DELETE FROM assessments WHERE id = ?', a.id);
  res.json({ ok: true });
});

// Notes de l'élève connecté, avec la moyenne du groupe
r.get('/mine', auth('student'), (req, res) => {
  res.json(
    q.all(
      `SELECT a.id, a.title, a.date, a.max_score, a.trimester, gr.score, gr.comment,
              g.name AS group_name, sub.name_fr AS subject_fr, sub.name_ar AS subject_ar, sub.color,
              (SELECT ROUND(AVG(x.score), 2) FROM grades x WHERE x.assessment_id = a.id AND x.score IS NOT NULL) AS class_avg
       FROM assessments a
       JOIN class_groups g ON g.id = a.group_id
       JOIN subjects sub ON sub.id = g.subject_id
       JOIN enrollments e ON e.group_id = g.id AND e.student_id = ?
       LEFT JOIN grades gr ON gr.assessment_id = a.id AND gr.student_id = e.student_id
       ORDER BY a.date DESC`,
      req.user.id,
    ),
  );
});

export default r;
