import { Router } from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { q, UPLOAD_DIR } from '../db.js';
import { auth, assertAccess, assertManage, HttpError } from '../auth.js';

const r = Router();

const ALLOWED_EXT = /\.(pdf|docx?|pptx?|xlsx?|txt|png|jpe?g|gif|webp|mp3|mp4|zip)$/i;
const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${path.extname(file.originalname).toLowerCase()}`),
  }),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(ALLOWED_EXT.test(file.originalname) ? null : new HttpError(400, 'file_type'), true),
});

// Multer lit le nom de fichier en latin1 ; les navigateurs l'envoient en UTF-8 (é, noms arabes…).
function decodeFilename(name) {
  const utf8 = Buffer.from(name, 'latin1').toString('utf8');
  return utf8.includes('�') ? name : utf8;
}

const SELECT = `
  SELECT m.id, m.group_id, m.title, m.description, m.file_name, m.file_size, m.link, m.created_at, m.author_id,
         g.name AS group_name, sub.name_fr AS subject_fr, sub.name_ar AS subject_ar, sub.color,
         a.first_name AS author_first, a.last_name AS author_last
  FROM materials m
  JOIN class_groups g ON g.id = m.group_id
  JOIN subjects sub ON sub.id = g.subject_id
  LEFT JOIN users a ON a.id = m.author_id`;

r.get('/', auth(), (req, res) => {
  const { id, role } = req.user;
  const groupId = req.query.group_id || null;
  if (groupId) assertAccess(req.user, groupId);
  let scope = '1 = 1';
  const params = [];
  if (role === 'teacher') {
    scope = 'g.teacher_id = ?';
    params.push(id);
  } else if (role === 'student') {
    scope = 'EXISTS (SELECT 1 FROM enrollments e WHERE e.group_id = g.id AND e.student_id = ? AND e.active = 1)';
    params.push(id);
  }
  res.json(q.all(`${SELECT} WHERE ${scope} AND (? IS NULL OR m.group_id = ?) ORDER BY m.created_at DESC`, ...params, groupId, groupId));
});

r.post('/', auth('admin', 'teacher'), upload.single('file'), (req, res) => {
  const b = req.body || {};
  const cleanup = () => req.file && fs.rmSync(req.file.path, { force: true });
  try {
    assertManage(req.user, b.group_id);
    if (!b.title?.trim()) throw new HttpError(400, 'title_required');
    if (!req.file && !b.link?.trim()) throw new HttpError(400, 'file_or_link_required');
    if (b.link && !/^https?:\/\//i.test(b.link.trim())) throw new HttpError(400, 'invalid_link');
  } catch (e) {
    cleanup();
    throw e;
  }
  const { lastInsertRowid } = q.run(
    `INSERT INTO materials (group_id, author_id, title, description, file_name, file_path, file_size, link)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    b.group_id,
    req.user.id,
    b.title.trim(),
    b.description,
    req.file ? decodeFilename(req.file.originalname) : null,
    req.file?.filename,
    req.file?.size,
    b.link?.trim(),
  );
  res.status(201).json({ id: Number(lastInsertRowid) });
});

r.get('/:id/download', auth(), (req, res) => {
  const m = q.get('SELECT * FROM materials WHERE id = ?', req.params.id);
  if (!m || !m.file_path) throw new HttpError(404, 'not_found');
  assertAccess(req.user, m.group_id);
  res.download(path.join(UPLOAD_DIR, path.basename(m.file_path)), m.file_name);
});

r.delete('/:id', auth('admin', 'teacher'), (req, res) => {
  const m = q.get('SELECT * FROM materials WHERE id = ?', req.params.id);
  if (!m) throw new HttpError(404, 'not_found');
  assertManage(req.user, m.group_id);
  q.run('DELETE FROM materials WHERE id = ?', m.id);
  if (m.file_path) fs.rmSync(path.join(UPLOAD_DIR, path.basename(m.file_path)), { force: true });
  res.json({ ok: true });
});

export default r;
