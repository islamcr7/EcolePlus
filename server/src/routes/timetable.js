import { Router } from 'express';
import { q } from '../db.js';
import { auth } from '../auth.js';

const r = Router();

/** Emploi du temps hebdomadaire filtré selon le rôle (admin : tout, ou par enseignant/salle). */
r.get('/', auth(), (req, res) => {
  const { id, role } = req.user;
  const where = ['g.active = 1'];
  const params = [];
  if (role === 'teacher') {
    where.push('g.teacher_id = ?');
    params.push(id);
  } else if (role === 'student') {
    where.push('EXISTS (SELECT 1 FROM enrollments e WHERE e.group_id = g.id AND e.student_id = ? AND e.active = 1)');
    params.push(id);
  } else {
    // Les paramètres d'URL sont du texte : on les convertit en nombre, car SQLite ne convertit
    // pas automatiquement quand on compare une expression (COALESCE) à du texte ('1' ≠ 1).
    if (req.query.teacher_id) {
      where.push('g.teacher_id = ?');
      params.push(Number(req.query.teacher_id));
    }
    if (req.query.room_id) {
      where.push('COALESCE(s.room_id, g.room_id) = ?');
      params.push(Number(req.query.room_id));
    }
  }
  res.json(
    q.all(
      `SELECT s.id, s.day, s.start_time, s.end_time, g.id AS group_id, g.name AS group_name, g.level,
              sub.name_fr AS subject_fr, sub.name_ar AS subject_ar, sub.color,
              t.first_name AS teacher_first, t.last_name AS teacher_last,
              t.first_name_ar AS teacher_first_ar, t.last_name_ar AS teacher_last_ar,
              COALESCE(rs.name, rg.name) AS room_name
       FROM schedule_slots s
       JOIN class_groups g ON g.id = s.group_id
       JOIN subjects sub ON sub.id = g.subject_id
       LEFT JOIN users t ON t.id = g.teacher_id
       LEFT JOIN rooms rs ON rs.id = s.room_id
       LEFT JOIN rooms rg ON rg.id = g.room_id
       WHERE ${where.join(' AND ')}
       ORDER BY s.day, s.start_time`,
      ...params,
    ),
  );
});

export default r;
