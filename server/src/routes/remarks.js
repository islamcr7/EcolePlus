import { Router } from 'express';
import { q } from '../db.js';
import { auth, teacherHasStudent, HttpError } from '../auth.js';

const r = Router();
const KINDS = ['positive', 'warning', 'info'];

const SELECT = `
  SELECT rk.*, a.first_name AS author_first, a.last_name AS author_last,
         a.first_name_ar AS author_first_ar, a.last_name_ar AS author_last_ar, a.role AS author_role,
         st.first_name AS student_first, st.last_name AS student_last,
         st.first_name_ar AS student_first_ar, st.last_name_ar AS student_last_ar,
         g.name AS group_name, sub.name_fr AS subject_fr, sub.name_ar AS subject_ar, sub.color
  FROM remarks rk
  LEFT JOIN users a ON a.id = rk.author_id
  JOIN users st ON st.id = rk.student_id
  LEFT JOIN class_groups g ON g.id = rk.group_id
  LEFT JOIN subjects sub ON sub.id = g.subject_id`;

r.get('/', auth(), (req, res) => {
  const { id, role } = req.user;
  const studentId = req.query.student_id || null;
  if (role === 'student') return res.json(q.all(`${SELECT} WHERE rk.student_id = ? ORDER BY rk.created_at DESC`, id));
  if (role === 'teacher')
    return res.json(
      q.all(`${SELECT} WHERE rk.author_id = ? AND (? IS NULL OR rk.student_id = ?) ORDER BY rk.created_at DESC`, id, studentId, studentId),
    );
  res.json(q.all(`${SELECT} WHERE (? IS NULL OR rk.student_id = ?) ORDER BY rk.created_at DESC LIMIT 500`, studentId, studentId));
});

r.post('/', auth('admin', 'teacher'), (req, res) => {
  const { student_id, group_id, kind, content } = req.body || {};
  if (!content?.trim()) throw new HttpError(400, 'content_required');
  if (!q.get("SELECT 1 FROM users WHERE id = ? AND role = 'student'", student_id)) throw new HttpError(404, 'not_found');
  if (req.user.role === 'teacher' && !teacherHasStudent(req.user.id, student_id)) throw new HttpError(403, 'forbidden');
  const { lastInsertRowid } = q.run(
    'INSERT INTO remarks (author_id, student_id, group_id, kind, content) VALUES (?, ?, ?, ?, ?)',
    req.user.id,
    student_id,
    group_id,
    KINDS.includes(kind) ? kind : 'info',
    content.trim(),
  );
  res.status(201).json({ id: Number(lastInsertRowid) });
});

r.post('/:id/read', auth('student'), (req, res) => {
  q.run("UPDATE remarks SET read_at = datetime('now') WHERE id = ? AND student_id = ? AND read_at IS NULL", req.params.id, req.user.id);
  res.json({ ok: true });
});

r.delete('/:id', auth('admin', 'teacher'), (req, res) => {
  const rk = q.get('SELECT author_id FROM remarks WHERE id = ?', req.params.id);
  if (!rk) throw new HttpError(404, 'not_found');
  if (req.user.role !== 'admin' && rk.author_id !== req.user.id) throw new HttpError(403, 'forbidden');
  q.run('DELETE FROM remarks WHERE id = ?', req.params.id);
  res.json({ ok: true });
});

export default r;
