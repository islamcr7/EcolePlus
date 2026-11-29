import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DB_FILE, q } from './db.js';

/**
 * Clé qui signe les sessions. Priorité à la variable JWT_SECRET (≥ 32 caractères) ;
 * sinon une clé aléatoire est générée au premier démarrage et conservée à côté de la base.
 * Ne jamais partager ce fichier : quiconque le possède peut se faire passer pour n'importe quel compte.
 */
function loadSecret() {
  const fromEnv = process.env.JWT_SECRET;
  if (fromEnv) {
    if (fromEnv.length < 32) throw new Error('JWT_SECRET doit contenir au moins 32 caractères.');
    return fromEnv;
  }
  const file = path.join(path.dirname(DB_FILE), 'jwt-secret.key');
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  const secret = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

const SECRET = loadSecret();

export const signToken = (user) => jwt.sign({ id: user.id, role: user.role }, SECRET, { expiresIn: '7d' });

export class HttpError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

/** Middleware : exige un utilisateur connecté, éventuellement avec l'un des rôles donnés. */
export function auth(...roles) {
  return (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'unauthorized' });
    let payload;
    try {
      payload = jwt.verify(token, SECRET);
    } catch {
      return res.status(401).json({ error: 'unauthorized' });
    }
    const user = q.get('SELECT id, role, active FROM users WHERE id = ?', payload.id);
    if (!user || !user.active) return res.status(401).json({ error: 'unauthorized' });
    if (roles.length && !roles.includes(user.role)) return res.status(403).json({ error: 'forbidden' });
    req.user = { id: user.id, role: user.role };
    next();
  };
}

/** L'utilisateur peut-il voir ce groupe ? */
export function canAccessGroup(user, groupId) {
  if (user.role === 'admin') return true;
  if (user.role === 'teacher') return !!q.get('SELECT 1 FROM class_groups WHERE id = ? AND teacher_id = ?', groupId, user.id);
  return !!q.get('SELECT 1 FROM enrollments WHERE group_id = ? AND student_id = ? AND active = 1', groupId, user.id);
}

/** L'utilisateur peut-il gérer ce groupe (appel, notes, cours) ? */
export function canManageGroup(user, groupId) {
  if (user.role === 'admin') return true;
  if (user.role === 'teacher') return !!q.get('SELECT 1 FROM class_groups WHERE id = ? AND teacher_id = ?', groupId, user.id);
  return false;
}

export function assertManage(user, groupId) {
  if (!q.get('SELECT 1 FROM class_groups WHERE id = ?', groupId)) throw new HttpError(404, 'not_found');
  if (!canManageGroup(user, groupId)) throw new HttpError(403, 'forbidden');
}

export function assertAccess(user, groupId) {
  if (!q.get('SELECT 1 FROM class_groups WHERE id = ?', groupId)) throw new HttpError(404, 'not_found');
  if (!canAccessGroup(user, groupId)) throw new HttpError(403, 'forbidden');
}

/** Un enseignant a-t-il cet élève dans l'un de ses groupes ? */
export function teacherHasStudent(teacherId, studentId) {
  return !!q.get(
    `SELECT 1 FROM enrollments e JOIN class_groups g ON g.id = e.group_id
     WHERE g.teacher_id = ? AND e.student_id = ? AND e.active = 1`,
    teacherId,
    studentId,
  );
}
