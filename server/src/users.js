import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { q } from './db.js';
import { HttpError } from './auth.js';

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

export function randomPassword(length = 8) {
  const bytes = crypto.randomBytes(length);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

const slug = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');

export function generateUsername(firstName, lastName) {
  const base = [slug(firstName), slug(lastName)].filter(Boolean).join('.') || 'user';
  let candidate = base;
  let i = 1;
  while (q.get('SELECT 1 FROM users WHERE username = ?', candidate)) candidate = `${base}${++i}`;
  return candidate;
}

export const MIN_PASSWORD = 8;

export const hashPassword = (pwd) => {
  weakCache = null; // un mot de passe change : la liste des comptes faibles est à recalculer
  return bcrypt.hashSync(pwd, 10);
};
export const checkPassword = (pwd, hash) => bcrypt.compareSync(pwd, hash);

// Mots de passe des données de démonstration : un compte qui les garde est vulnérable.
const DEMO_PASSWORDS = { admin: 'admin123', teacher: 'prof123', student: 'eleve123' };
let weakCache = null;

/** Comptes actifs qui utilisent encore le mot de passe de démonstration (résultat mis en cache). */
export function weakAccounts() {
  if (process.env.DEMO === '1') return []; // démo publique : mots de passe connus volontairement
  if (!weakCache)
    weakCache = q
      .all('SELECT id, username, role, first_name, last_name, first_name_ar, last_name_ar, password_hash FROM users WHERE active = 1 AND can_login = 1')
      .filter((u) => checkPassword(DEMO_PASSWORDS[u.role], u.password_hash))
      .map(({ password_hash, ...u }) => u);
  return weakCache;
}

/** Crée un utilisateur ; renvoie l'identifiant et le mot de passe en clair (à communiquer une seule fois). */
export function createUser(role, body) {
  const first = body.first_name?.trim();
  const last = body.last_name?.trim();
  if (!first || !last) throw new HttpError(400, 'name_required');
  const username = body.username?.trim().toLowerCase() || generateUsername(first, last);
  if (q.get('SELECT 1 FROM users WHERE username = ?', username)) throw new HttpError(409, 'username_taken');
  const password = body.password || randomPassword();
  const { lastInsertRowid } = q.run(
    `INSERT INTO users (role, username, password_hash, first_name, last_name, first_name_ar, last_name_ar, phone, email)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    role,
    username,
    hashPassword(password),
    first,
    last,
    body.first_name_ar?.trim(),
    body.last_name_ar?.trim(),
    body.phone?.trim(),
    body.email?.trim(),
  );
  return { id: Number(lastInsertRowid), username, password };
}

export function updateUser(id, body) {
  const current = q.get('SELECT * FROM users WHERE id = ?', id);
  if (!current) throw new HttpError(404, 'not_found');
  const username = body.username?.trim().toLowerCase() || current.username;
  if (username !== current.username && q.get('SELECT 1 FROM users WHERE username = ?', username))
    throw new HttpError(409, 'username_taken');
  // Démo publique : on ne laisse pas un visiteur renommer ou désactiver un compte (les suivants ne pourraient plus se connecter)
  if (process.env.DEMO === '1' && (username !== current.username || (body.active !== undefined && !body.active)))
    throw new HttpError(403, 'demo_readonly');
  q.run(
    `UPDATE users SET username = ?, first_name = ?, last_name = ?, first_name_ar = ?, last_name_ar = ?,
       phone = ?, email = ?, active = ? WHERE id = ?`,
    username,
    body.first_name?.trim() || current.first_name,
    body.last_name?.trim() || current.last_name,
    body.first_name_ar?.trim() ?? current.first_name_ar,
    body.last_name_ar?.trim() ?? current.last_name_ar,
    body.phone?.trim() ?? current.phone,
    body.email?.trim() ?? current.email,
    body.active === undefined ? current.active : body.active ? 1 : 0,
    id,
  );
}

export function resetPassword(id) {
  const password = randomPassword();
  const r = q.run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(password), id);
  if (!r.changes) throw new HttpError(404, 'not_found');
  return password;
}

/** Colonnes publiques d'un utilisateur (alias u). */
export const USER_COLS = 'u.id, u.username, u.first_name, u.last_name, u.first_name_ar, u.last_name_ar, u.phone, u.email, u.active, u.role';
