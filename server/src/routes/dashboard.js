import { Router } from 'express';
import { q } from '../db.js';
import { auth } from '../auth.js';
import { announcementsFor } from './announcements.js';
import { weakAccounts } from '../users.js';

const r = Router();

const today = () => new Date().toLocaleString('sv-SE').slice(0, 10);
const thisMonth = () => new Date().toLocaleString('sv-SE').slice(0, 7);

const SLOT_SELECT = `
  SELECT s.day, s.start_time, s.end_time, g.id AS group_id, g.name AS group_name,
         sub.name_fr AS subject_fr, sub.name_ar AS subject_ar, sub.color,
         t.first_name AS teacher_first, t.last_name AS teacher_last,
         t.first_name_ar AS teacher_first_ar, t.last_name_ar AS teacher_last_ar, COALESCE(rs.name, rg.name) AS room_name
  FROM schedule_slots s
  JOIN class_groups g ON g.id = s.group_id
  JOIN subjects sub ON sub.id = g.subject_id
  LEFT JOIN users t ON t.id = g.teacher_id
  LEFT JOIN rooms rs ON rs.id = s.room_id
  LEFT JOIN rooms rg ON rg.id = g.room_id`;

r.get('/', auth(), (req, res) => {
  const { id, role } = req.user;
  const day = new Date().getDay();
  const unreadMessages = q.get('SELECT COUNT(*) AS n FROM messages WHERE receiver_id = ? AND read_at IS NULL', id).n;
  const announcements = announcementsFor(req.user, 5);

  if (role === 'admin') {
    const month = thisMonth();
    const enrolled = q.get(
      `SELECT IFNULL(SUM(MAX(g.monthly_fee - e.discount, 0)), 0) AS due
       FROM enrollments e JOIN class_groups g ON g.id = e.group_id WHERE e.active = 1 AND g.active = 1`,
    );
    const collected = q.get('SELECT IFNULL(SUM(amount), 0) AS v FROM payments WHERE month = ?', month).v;
    const unpaid = q.get(
      `SELECT COUNT(*) AS n FROM enrollments e JOIN class_groups g ON g.id = e.group_id
       WHERE e.active = 1 AND g.active = 1 AND g.monthly_fee - e.discount >
         IFNULL((SELECT SUM(amount) FROM payments p WHERE p.student_id = e.student_id AND p.group_id = e.group_id AND p.month = ?), 0)`,
      month,
    ).n;
    const revenueByMonth = q.all(
      `SELECT month, SUM(amount) AS total FROM payments GROUP BY month ORDER BY month DESC LIMIT 6`,
    ).reverse();
    const bySubject = q.all(
      `SELECT sub.name_fr AS subject_fr, sub.name_ar AS subject_ar, sub.color, COUNT(DISTINCT e.student_id) AS students
       FROM subjects sub JOIN class_groups g ON g.subject_id = sub.id AND g.active = 1
       JOIN enrollments e ON e.group_id = g.id AND e.active = 1
       GROUP BY sub.id ORDER BY students DESC`,
    );
    return res.json({
      role,
      month,
      stats: {
        students: q.get("SELECT COUNT(*) AS n FROM users WHERE role = 'student' AND active = 1").n,
        teachers: q.get("SELECT COUNT(*) AS n FROM users WHERE role = 'teacher' AND active = 1").n,
        groups: q.get('SELECT COUNT(*) AS n FROM class_groups WHERE active = 1').n,
        expected: enrolled.due,
        collected,
        unpaid,
      },
      revenueByMonth,
      bySubject,
      today: q.all(`${SLOT_SELECT} WHERE g.active = 1 AND s.day = ? ORDER BY s.start_time`, day),
      announcements,
      unreadMessages,
      weakAccounts: weakAccounts().length,
    });
  }

  if (role === 'teacher') {
    return res.json({
      role,
      stats: {
        groups: q.get('SELECT COUNT(*) AS n FROM class_groups WHERE teacher_id = ? AND active = 1', id).n,
        students: q.get(
          `SELECT COUNT(DISTINCT e.student_id) AS n FROM enrollments e JOIN class_groups g ON g.id = e.group_id
           WHERE g.teacher_id = ? AND e.active = 1 AND g.active = 1`,
          id,
        ).n,
        materials: q.get('SELECT COUNT(*) AS n FROM materials WHERE author_id = ?', id).n,
        unreadMessages,
      },
      today: q.all(`${SLOT_SELECT} WHERE g.active = 1 AND g.teacher_id = ? AND s.day = ? ORDER BY s.start_time`, id, day),
      attendanceToday: q.all('SELECT group_id FROM sessions WHERE date = ?', today()).map((s) => s.group_id),
      announcements,
      unreadMessages,
    });
  }

  // Élève
  const mine = 'EXISTS (SELECT 1 FROM enrollments e WHERE e.group_id = g.id AND e.student_id = ? AND e.active = 1)';
  const att = q.get(
    `SELECT COUNT(*) AS total, SUM(status IN ('present', 'late')) AS present FROM attendance WHERE student_id = ?`,
    id,
  );
  const month = thisMonth();
  const balance = q.get(
    `SELECT IFNULL(SUM(MAX(g.monthly_fee - e.discount, 0)), 0) AS due,
            IFNULL((SELECT SUM(amount) FROM payments WHERE student_id = ? AND month = ?), 0) AS paid
     FROM enrollments e JOIN class_groups g ON g.id = e.group_id
     WHERE e.student_id = ? AND e.active = 1 AND g.active = 1`,
    id,
    month,
    id,
  );
  res.json({
    role,
    stats: {
      groups: q.get('SELECT COUNT(*) AS n FROM enrollments WHERE student_id = ? AND active = 1', id).n,
      attendanceRate: att.total ? Math.round((att.present / att.total) * 100) : null,
      unreadRemarks: q.get('SELECT COUNT(*) AS n FROM remarks WHERE student_id = ? AND read_at IS NULL', id).n,
      unreadMessages,
      due: balance.due,
      paid: balance.paid,
    },
    today: q.all(`${SLOT_SELECT} WHERE g.active = 1 AND ${mine} AND s.day = ? ORDER BY s.start_time`, id, day),
    week: q.all(`${SLOT_SELECT} WHERE g.active = 1 AND ${mine} ORDER BY ((s.day + 1) % 7), s.start_time`, id),
    remarks: q.all(
      `SELECT rk.id, rk.kind, rk.content, rk.created_at, rk.read_at, a.first_name AS author_first, a.last_name AS author_last,
              a.first_name_ar AS author_first_ar, a.last_name_ar AS author_last_ar,
              sub.name_fr AS subject_fr, sub.name_ar AS subject_ar
       FROM remarks rk LEFT JOIN users a ON a.id = rk.author_id
       LEFT JOIN class_groups g ON g.id = rk.group_id LEFT JOIN subjects sub ON sub.id = g.subject_id
       WHERE rk.student_id = ? ORDER BY rk.created_at DESC LIMIT 3`,
      id,
    ),
    materials: q.all(
      `SELECT m.id, m.title, m.created_at, m.file_name, m.link, sub.name_fr AS subject_fr, sub.name_ar AS subject_ar, sub.color
       FROM materials m JOIN class_groups g ON g.id = m.group_id JOIN subjects sub ON sub.id = g.subject_id
       WHERE ${mine} ORDER BY m.created_at DESC LIMIT 4`,
      id,
    ),
    announcements,
    unreadMessages,
  });
});

export default r;
