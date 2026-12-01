import { Router } from 'express';
import { q, tx } from '../db.js';
import { auth, assertAccess, canManageGroup, HttpError } from '../auth.js';

const r = Router();

const GROUP_SELECT = `
  SELECT g.*, sub.name_fr AS subject_fr, sub.name_ar AS subject_ar, sub.color,
         t.first_name AS teacher_first, t.last_name AS teacher_last,
         t.first_name_ar AS teacher_first_ar, t.last_name_ar AS teacher_last_ar,
         rm.name AS room_name,
         (SELECT COUNT(*) FROM enrollments e WHERE e.group_id = g.id AND e.active = 1) AS student_count
  FROM class_groups g
  JOIN subjects sub ON sub.id = g.subject_id
  LEFT JOIN users t ON t.id = g.teacher_id
  LEFT JOIN rooms rm ON rm.id = g.room_id`;

const slotsOf = (groupId) =>
  q.all(
    `SELECT s.id, s.day, s.start_time, s.end_time, s.room_id, rm.name AS room_name
     FROM schedule_slots s LEFT JOIN rooms rm ON rm.id = s.room_id
     WHERE s.group_id = ? ORDER BY ((s.day + 1) % 7), s.start_time`,
    groupId,
  );

r.get('/', auth(), (req, res) => {
  const { id, role } = req.user;
  let rows;
  if (role === 'admin') rows = q.all(`${GROUP_SELECT} ORDER BY g.active DESC, sub.name_fr, g.name`);
  else if (role === 'teacher') rows = q.all(`${GROUP_SELECT} WHERE g.teacher_id = ? AND g.active = 1 ORDER BY sub.name_fr, g.name`, id);
  else
    rows = q.all(
      `${GROUP_SELECT} JOIN enrollments me ON me.group_id = g.id AND me.student_id = ? AND me.active = 1
       WHERE g.active = 1 ORDER BY sub.name_fr`,
      id,
    );
  for (const g of rows) g.slots = slotsOf(g.id);
  res.json(rows);
});

r.get('/:id', auth(), (req, res) => {
  assertAccess(req.user, req.params.id);
  const group = q.get(`${GROUP_SELECT} WHERE g.id = ?`, req.params.id);
  group.slots = slotsOf(group.id);
  if (canManageGroup(req.user, group.id)) {
    group.students = q.all(
      `SELECT u.id, u.first_name, u.last_name, u.first_name_ar, u.last_name_ar, u.phone, s.level, s.stream,
              s.parent_phone, e.discount, e.enrolled_at, s.birth_date, s.health_notes, s.pickup_persons, u.can_login
       FROM enrollments e JOIN users u ON u.id = e.student_id JOIN students s ON s.user_id = u.id
       WHERE e.group_id = ? AND e.active = 1 ORDER BY u.last_name, u.first_name`,
      group.id,
    );
  }
  res.json(group);
});

const groupValues = (b) => [
  b.name?.trim(),
  b.subject_id,
  b.teacher_id,
  b.level,
  b.stream,
  Number(b.monthly_fee) || 0,
  b.capacity ? Number(b.capacity) : null,
  b.room_id,
];

r.post('/', auth('admin'), (req, res) => {
  const b = req.body || {};
  if (!b.name?.trim() || !b.subject_id) throw new HttpError(400, 'name_required');
  const { lastInsertRowid } = q.run(
    `INSERT INTO class_groups (name, subject_id, teacher_id, level, stream, monthly_fee, capacity, room_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ...groupValues(b),
  );
  const id = Number(lastInsertRowid);
  if (Array.isArray(b.slots)) saveSlots(id, b.slots);
  res.status(201).json({ id });
});

r.put('/:id', auth('admin'), (req, res) => {
  const b = req.body || {};
  if (!b.name?.trim() || !b.subject_id) throw new HttpError(400, 'name_required');
  q.run(
    `UPDATE class_groups SET name = ?, subject_id = ?, teacher_id = ?, level = ?, stream = ?, monthly_fee = ?,
       capacity = ?, room_id = ?, active = ? WHERE id = ?`,
    ...groupValues(b),
    b.active === undefined ? 1 : b.active ? 1 : 0,
    req.params.id,
  );
  if (Array.isArray(b.slots)) saveSlots(req.params.id, b.slots);
  res.json({ ok: true });
});

r.delete('/:id', auth('admin'), (req, res) => {
  const hasPayments = q.get('SELECT 1 FROM payments WHERE group_id = ?', req.params.id);
  // On conserve l'historique financier : un groupe avec paiements est archivé plutôt que supprimé.
  if (hasPayments) q.run('UPDATE class_groups SET active = 0 WHERE id = ?', req.params.id);
  else q.run('DELETE FROM class_groups WHERE id = ?', req.params.id);
  res.json({ ok: true, archived: !!hasPayments });
});

r.put('/:id/slots', auth('admin'), (req, res) => {
  saveSlots(req.params.id, req.body?.slots || []);
  res.json({ ok: true });
});

/** Remplace les créneaux d'un groupe en vérifiant les conflits de salle et d'enseignant. */
function saveSlots(groupId, slots) {
  const group = q.get('SELECT id, teacher_id, room_id FROM class_groups WHERE id = ?', groupId);
  if (!group) throw new HttpError(404, 'not_found');
  for (const s of slots) {
    if (!(s.day >= 0 && s.day <= 6) || !s.start_time || !s.end_time || s.start_time >= s.end_time)
      throw new HttpError(400, 'invalid_slot');
    const roomId = Number(s.room_id || group.room_id) || null;
    const conflict = q.get(
      `SELECT g.name, s.start_time, s.end_time,
              CASE WHEN g.teacher_id = ? THEN 'teacher' ELSE 'room' END AS kind
       FROM schedule_slots s JOIN class_groups g ON g.id = s.group_id
       WHERE g.active = 1 AND s.group_id != ? AND s.day = ? AND s.start_time < ? AND s.end_time > ?
         AND ((? IS NOT NULL AND COALESCE(s.room_id, g.room_id) = ?) OR (? IS NOT NULL AND g.teacher_id = ?))`,
      group.teacher_id,
      groupId,
      s.day,
      s.end_time,
      s.start_time,
      roomId,
      roomId,
      group.teacher_id,
      group.teacher_id,
    );
    if (conflict) {
      const err = new HttpError(409, 'slot_conflict');
      err.details = conflict;
      throw err;
    }
  }
  tx(() => {
    q.run('DELETE FROM schedule_slots WHERE group_id = ?', groupId);
    for (const s of slots)
      q.run(
        'INSERT INTO schedule_slots (group_id, day, start_time, end_time, room_id) VALUES (?, ?, ?, ?, ?)',
        groupId,
        Number(s.day),
        s.start_time,
        s.end_time,
        s.room_id,
      );
  });
}

export default r;
