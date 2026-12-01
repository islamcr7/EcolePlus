import { Router } from 'express';
import { q } from '../db.js';
import { auth, signToken, HttpError } from '../auth.js';
import { checkPassword, createUser, hashPassword, MIN_PASSWORD, USER_COLS } from '../users.js';
import { blockedMinutes, recordFailure, recordSuccess } from '../ratelimit.js';
import { blockInDemo, isDemo } from '../demo.js';

const r = Router();

r.post('/login', (req, res) => {
  const { username, password } = req.body || {};
  const name = String(username || '').trim().toLowerCase();

  const wait = blockedMinutes(req.ip, name);
  if (wait) {
    const err = new HttpError(429, 'too_many_attempts');
    err.details = { minutes: wait };
    throw err;
  }

  const user = q.get('SELECT * FROM users WHERE username = ?', name);
  if (!user || !user.active || !user.can_login || !checkPassword(String(password || ''), user.password_hash)) {
    recordFailure(req.ip, name);
    throw new HttpError(401, 'invalid_credentials');
  }
  recordSuccess(req.ip, name);
  res.json({ token: signToken(user), user: publicMe(user.id) });
});

r.get('/me', auth(), (req, res) => res.json(publicMe(req.user.id)));

r.post('/password', auth(), blockInDemo, (req, res) => {
  const { current, next } = req.body || {};
  const user = q.get('SELECT password_hash FROM users WHERE id = ?', req.user.id);
  if (!checkPassword(String(current || ''), user.password_hash)) throw new HttpError(400, 'wrong_password');
  if (!next || String(next).length < MIN_PASSWORD) throw new HttpError(400, 'password_too_short');
  q.run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(String(next)), req.user.id);
  res.json({ ok: true });
});

/**
 * Première installation : tant qu'aucun compte n'existe, on peut créer l'administrateur.
 * Ensuite, ces routes ne font plus rien (needsSetup = false, création refusée).
 */
const needsSetup = () => q.get('SELECT COUNT(*) AS n FROM users').n === 0;

// demo : la page de connexion affiche alors les comptes de démonstration
r.get('/setup', (req, res) => res.json({ needsSetup: needsSetup(), demo: isDemo }));

r.post('/setup', (req, res) => {
  if (!needsSetup()) throw new HttpError(403, 'forbidden');
  const b = req.body || {};
  if (!b.username?.trim()) throw new HttpError(400, 'name_required');
  if (!b.password || String(b.password).length < MIN_PASSWORD) throw new HttpError(400, 'password_too_short');
  const created = createUser('admin', { ...b, password: String(b.password) });
  const user = q.get('SELECT * FROM users WHERE id = ?', created.id);
  res.status(201).json({ token: signToken(user), user: publicMe(user.id) });
});

function publicMe(id) {
  const user = q.get(`SELECT ${USER_COLS} FROM users u WHERE u.id = ?`, id);
  if (user.role === 'student') Object.assign(user, q.get('SELECT level, stream FROM students WHERE user_id = ?', id));
  if (user.role === 'teacher') Object.assign(user, q.get('SELECT specialty FROM teachers WHERE user_id = ?', id));
  return user;
}

export default r;
