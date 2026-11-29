import { Router } from 'express';
import { q } from '../db.js';
import { auth, HttpError } from '../auth.js';

// Matières et salles
const r = Router();

r.get('/subjects', auth(), (req, res) => res.json(q.all('SELECT * FROM subjects ORDER BY name_fr')));

r.post('/subjects', auth('admin'), (req, res) => {
  const { name_fr, name_ar, color } = req.body || {};
  if (!name_fr?.trim()) throw new HttpError(400, 'name_required');
  const { lastInsertRowid } = q.run('INSERT INTO subjects (name_fr, name_ar, color) VALUES (?, ?, ?)', name_fr.trim(), name_ar, color || '#2563eb');
  res.status(201).json({ id: Number(lastInsertRowid) });
});

r.put('/subjects/:id', auth('admin'), (req, res) => {
  const { name_fr, name_ar, color } = req.body || {};
  if (!name_fr?.trim()) throw new HttpError(400, 'name_required');
  q.run('UPDATE subjects SET name_fr = ?, name_ar = ?, color = ? WHERE id = ?', name_fr.trim(), name_ar, color || '#2563eb', req.params.id);
  res.json({ ok: true });
});

r.delete('/subjects/:id', auth('admin'), (req, res) => {
  if (q.get('SELECT 1 FROM class_groups WHERE subject_id = ?', req.params.id)) throw new HttpError(409, 'subject_in_use');
  q.run('DELETE FROM subjects WHERE id = ?', req.params.id);
  res.json({ ok: true });
});

r.get('/rooms', auth(), (req, res) => res.json(q.all('SELECT * FROM rooms ORDER BY name')));

r.post('/rooms', auth('admin'), (req, res) => {
  const { name, capacity } = req.body || {};
  if (!name?.trim()) throw new HttpError(400, 'name_required');
  const { lastInsertRowid } = q.run('INSERT INTO rooms (name, capacity) VALUES (?, ?)', name.trim(), capacity ? Number(capacity) : null);
  res.status(201).json({ id: Number(lastInsertRowid) });
});

r.put('/rooms/:id', auth('admin'), (req, res) => {
  const { name, capacity } = req.body || {};
  if (!name?.trim()) throw new HttpError(400, 'name_required');
  q.run('UPDATE rooms SET name = ?, capacity = ? WHERE id = ?', name.trim(), capacity ? Number(capacity) : null, req.params.id);
  res.json({ ok: true });
});

r.delete('/rooms/:id', auth('admin'), (req, res) => {
  q.run('DELETE FROM rooms WHERE id = ?', req.params.id);
  res.json({ ok: true });
});

export default r;
