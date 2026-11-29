import { Router } from 'express';
import { q } from '../db.js';
import { auth, assertManage, HttpError } from '../auth.js';

const r = Router();

const SELECT = `
  SELECT an.*, u.first_name AS author_first, u.last_name AS author_last, u.role AS author_role,
         g.name AS group_name, sub.name_fr AS subject_fr, sub.name_ar AS subject_ar, sub.color
  FROM announcements an
  LEFT JOIN users u ON u.id = an.author_id
  LEFT JOIN class_groups g ON g.id = an.group_id
  LEFT JOIN subjects sub ON sub.id = g.subject_id`;

export function announcementsFor(user, limit = 100) {
  if (user.role === 'admin') return q.all(`${SELECT} ORDER BY an.created_at DESC LIMIT ?`, limit);
  if (user.role === 'teacher')
    return q.all(
      `${SELECT} WHERE an.group_id IS NULL OR g.teacher_id = ? ORDER BY an.created_at DESC LIMIT ?`,
      user.id,
      limit,
    );
  return q.all(
    `${SELECT} WHERE an.group_id IS NULL
       OR an.group_id IN (SELECT group_id FROM enrollments WHERE student_id = ? AND active = 1)
     ORDER BY an.created_at DESC LIMIT ?`,
    user.id,
    limit,
  );
}

r.get('/', auth(), (req, res) => res.json(announcementsFor(req.user)));

r.post('/', auth('admin', 'teacher'), (req, res) => {
  const { title, content, group_id } = req.body || {};
  if (!title?.trim() || !content?.trim()) throw new HttpError(400, 'title_required');
  // Un enseignant ne publie que dans ses propres groupes.
  if (req.user.role === 'teacher') {
    if (!group_id) throw new HttpError(403, 'forbidden');
    assertManage(req.user, group_id);
  }
  const { lastInsertRowid } = q.run(
    'INSERT INTO announcements (author_id, group_id, title, content) VALUES (?, ?, ?, ?)',
    req.user.id,
    group_id,
    title.trim(),
    content.trim(),
  );
  res.status(201).json({ id: Number(lastInsertRowid) });
});

r.delete('/:id', auth('admin', 'teacher'), (req, res) => {
  const an = q.get('SELECT author_id FROM announcements WHERE id = ?', req.params.id);
  if (!an) throw new HttpError(404, 'not_found');
  if (req.user.role !== 'admin' && an.author_id !== req.user.id) throw new HttpError(403, 'forbidden');
  q.run('DELETE FROM announcements WHERE id = ?', req.params.id);
  res.json({ ok: true });
});

export default r;
