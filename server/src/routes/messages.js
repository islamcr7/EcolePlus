import { Router } from 'express';
import { q } from '../db.js';
import { auth, HttpError } from '../auth.js';

const r = Router();
r.use(auth());

/**
 * Qui peut écrire à qui :
 *  - admin : tout le monde
 *  - enseignant : l'administration + les élèves de ses groupes
 *  - élève : l'administration + les enseignants de ses groupes
 */
function contactsSql(user) {
  const base = 'SELECT u.id, u.first_name, u.last_name, u.first_name_ar, u.last_name_ar, u.role FROM users u WHERE u.active = 1 AND u.can_login = 1 AND u.id != ?';
  if (user.role === 'admin') return [`${base} ORDER BY u.role, u.last_name`, [user.id]];
  if (user.role === 'teacher')
    return [
      `${base} AND (u.role = 'admin' OR u.id IN (
         SELECT e.student_id FROM enrollments e JOIN class_groups g ON g.id = e.group_id
         WHERE g.teacher_id = ? AND e.active = 1 AND g.active = 1))
       ORDER BY u.role, u.last_name`,
      [user.id, user.id],
    ];
  return [
    `${base} AND (u.role = 'admin' OR u.id IN (
       SELECT g.teacher_id FROM enrollments e JOIN class_groups g ON g.id = e.group_id
       WHERE e.student_id = ? AND e.active = 1 AND g.active = 1))
     ORDER BY u.role, u.last_name`,
    [user.id, user.id],
  ];
}

const contacts = (user) => {
  const [sql, params] = contactsSql(user);
  return q.all(sql, ...params);
};

r.get('/contacts', (req, res) => res.json(contacts(req.user)));

r.get('/conversations', (req, res) => {
  const me = req.user.id;
  res.json(
    q.all(
      `SELECT u.id, u.first_name, u.last_name, u.first_name_ar, u.last_name_ar, u.role,
              m.content AS last_content, m.created_at AS last_at, m.sender_id AS last_sender,
              (SELECT COUNT(*) FROM messages x WHERE x.sender_id = u.id AND x.receiver_id = ? AND x.read_at IS NULL) AS unread
       FROM (
         SELECT CASE WHEN sender_id = ? THEN receiver_id ELSE sender_id END AS other, MAX(id) AS last_id
         FROM messages WHERE sender_id = ? OR receiver_id = ? GROUP BY other
       ) c
       JOIN users u ON u.id = c.other
       JOIN messages m ON m.id = c.last_id
       ORDER BY m.id DESC`,
      me,
      me,
      me,
      me,
    ),
  );
});

r.get('/unread-count', (req, res) => {
  res.json(q.get('SELECT COUNT(*) AS count FROM messages WHERE receiver_id = ? AND read_at IS NULL', req.user.id));
});

r.get('/with/:userId', (req, res) => {
  const me = req.user.id;
  const other = Number(req.params.userId);
  q.run("UPDATE messages SET read_at = datetime('now') WHERE sender_id = ? AND receiver_id = ? AND read_at IS NULL", other, me);
  res.json(
    q.all(
      `SELECT * FROM messages
       WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)
       ORDER BY id DESC LIMIT 200`,
      me,
      other,
      other,
      me,
    ).reverse(),
  );
});

r.post('/', (req, res) => {
  const { receiver_id, content } = req.body || {};
  if (!content?.trim()) throw new HttpError(400, 'content_required');
  const receiver = Number(receiver_id);
  // On peut toujours répondre à quelqu'un qui nous a écrit.
  const allowed =
    contacts(req.user).some((c) => c.id === receiver) ||
    q.get('SELECT 1 FROM messages WHERE sender_id = ? AND receiver_id = ?', receiver, req.user.id);
  if (!allowed) throw new HttpError(403, 'forbidden');
  const { lastInsertRowid } = q.run(
    'INSERT INTO messages (sender_id, receiver_id, content) VALUES (?, ?, ?)',
    req.user.id,
    receiver,
    content.trim().slice(0, 5000),
  );
  res.status(201).json(q.get('SELECT * FROM messages WHERE id = ?', lastInsertRowid));
});

export default r;
