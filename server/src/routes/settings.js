import { Router } from 'express';
import { q } from '../db.js';
import { auth } from '../auth.js';
import { weakAccounts } from '../users.js';

// Paramètres de l'école. Valeurs par défaut si rien n'est encore enregistré.
const DEFAULTS = { grades_enabled: '1', creche_enabled: '0' };
const BOOLEANS = ['grades_enabled', 'creche_enabled'];

export function getSettings() {
  const raw = { ...DEFAULTS };
  for (const row of q.all('SELECT key, value FROM settings')) raw[row.key] = row.value;
  return { ...Object.fromEntries(BOOLEANS.map((k) => [k, raw[k] === '1'])), demo: process.env.DEMO === '1' };
}

/** Middleware : bloque une route si la fonctionnalité est désactivée dans les paramètres. */
export const requireFeature = (key) => (req, res, next) =>
  getSettings()[key] ? next() : res.status(403).json({ error: 'feature_disabled' });

const r = Router();

r.get('/', auth(), (req, res) => {
  const s = getSettings();
  // Éducatrice : le menu « Crèche » n'apparaît que si une section crèche lui est attribuée
  if (req.user.role === 'teacher')
    s.my_creche = !!q.get("SELECT 1 FROM class_groups WHERE active = 1 AND teacher_id = ? AND level IN ('CRB', 'CRM', 'CRG', 'PRE')", req.user.id);
  res.json(s);
});

// Sécurité : comptes qui utilisent encore un mot de passe de démonstration
r.get('/security', auth('admin'), (req, res) => res.json({ weakAccounts: weakAccounts() }));

r.put('/', auth('admin'), (req, res) => {
  for (const key of BOOLEANS) {
    if (!(key in (req.body || {}))) continue;
    q.run(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
      key,
      req.body[key] ? '1' : '0',
    );
  }
  res.json(getSettings());
});

export default r;
