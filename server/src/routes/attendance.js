import { Router } from 'express';
import { q, tx } from '../db.js';
import { auth, assertManage, HttpError } from '../auth.js';

const r = Router();
const STATUSES = ['present', 'absent', 'late', 'excused'];

// Feuille d'appel d'un groupe pour une date
r.get('/group/:groupId', auth('admin', 'teacher'), (req, res) => {
  assertManage(req.user, req.params.groupId);
  const date = req.query.date || new Date().toLocaleString('sv-SE').slice(0, 10);
  const session = q.get('SELECT * FROM sessions WHERE group_id = ? AND date = ?', req.params.groupId, date) || null;
  const students = q.all(
    `SELECT u.id, u.first_name, u.last_name, u.first_name_ar, u.last_name_ar, a.status, s.health_notes
     FROM enrollments e JOIN users u ON u.id = e.student_id JOIN students s ON s.user_id = u.id
     LEFT JOIN attendance a ON a.student_id = u.id AND a.session_id = ?
     WHERE e.group_id = ? AND e.active = 1 ORDER BY u.last_name, u.first_name`,
    session?.id ?? -1,
    req.params.groupId,
  );
  res.json({ date, session, students });
});

r.put('/group/:groupId', auth('admin', 'teacher'), (req, res) => {
  assertManage(req.user, req.params.groupId);
  const { date, topic, records } = req.body || {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new HttpError(400, 'invalid_date');
  tx(() => {
    q.run(
      `INSERT INTO sessions (group_id, date, topic) VALUES (?, ?, ?)
       ON CONFLICT (group_id, date) DO UPDATE SET topic = excluded.topic`,
      req.params.groupId,
      date,
      topic,
    );
    const session = q.get('SELECT id FROM sessions WHERE group_id = ? AND date = ?', req.params.groupId, date);
    for (const rec of records || []) {
      if (!STATUSES.includes(rec.status)) continue;
      q.run(
        `INSERT INTO attendance (session_id, student_id, status) VALUES (?, ?, ?)
         ON CONFLICT (session_id, student_id) DO UPDATE SET status = excluded.status`,
        session.id,
        rec.student_id,
        rec.status,
      );
    }
  });
  res.json({ ok: true });
});

r.get('/group/:groupId/history', auth('admin', 'teacher'), (req, res) => {
  assertManage(req.user, req.params.groupId);
  res.json(
    q.all(
      `SELECT se.id, se.date, se.topic,
         SUM(a.status = 'present') AS present, SUM(a.status = 'absent') AS absent,
         SUM(a.status = 'late') AS late, SUM(a.status = 'excused') AS excused
       FROM sessions se LEFT JOIN attendance a ON a.session_id = se.id
       WHERE se.group_id = ? GROUP BY se.id ORDER BY se.date DESC`,
      req.params.groupId,
    ),
  );
});

// Présences de l'élève connecté
r.get('/mine', auth('student'), (req, res) => {
  res.json(
    q.all(
      `SELECT se.date, se.topic, a.status, g.name AS group_name, sub.name_fr AS subject_fr, sub.name_ar AS subject_ar, sub.color
       FROM attendance a
       JOIN sessions se ON se.id = a.session_id
       JOIN class_groups g ON g.id = se.group_id
       JOIN subjects sub ON sub.id = g.subject_id
       WHERE a.student_id = ? ORDER BY se.date DESC`,
      req.user.id,
    ),
  );
});

export default r;
