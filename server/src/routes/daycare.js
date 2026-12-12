// Section crèche : journée de chaque enfant (arrivée, départ, cahier de liaison) et installation en un clic.
import { Router } from 'express';
import { q, tx } from '../db.js';
import { auth, HttpError } from '../auth.js';
import { CRECHE_LEVELS } from '../levels.js';
import { today } from '../months.js';
import { requireFeature } from './settings.js';

const r = Router();

const LEVELS_SQL = `(${CRECHE_LEVELS.map((l) => `'${l}'`).join(', ')})`;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MEALS = ['all', 'half', 'little', 'none'];
const MOODS = ['happy', 'calm', 'tired', 'upset'];

/** Sections crèche visibles par l'utilisateur (admin : toutes ; éducatrice : les siennes). */
function sectionsFor(user) {
  return q.all(
    `SELECT g.id, g.name, g.level, g.capacity, sub.color, rm.name AS room_name,
            t.first_name AS teacher_first, t.last_name AS teacher_last, t.first_name_ar AS teacher_first_ar, t.last_name_ar AS teacher_last_ar
     FROM class_groups g
     JOIN subjects sub ON sub.id = g.subject_id
     LEFT JOIN users t ON t.id = g.teacher_id
     LEFT JOIN rooms rm ON rm.id = g.room_id
     WHERE g.active = 1 AND g.level IN ${LEVELS_SQL} AND (? = 'admin' OR g.teacher_id = ?)
     ORDER BY CASE g.level WHEN 'CRB' THEN 1 WHEN 'CRM' THEN 2 WHEN 'CRG' THEN 3 ELSE 4 END, g.name`,
    user.role,
    user.id,
  );
}

/** L'utilisateur peut-il remplir la journée de cet enfant ? */
function assertChildAccess(user, childId) {
  const child = q.get(`SELECT 1 FROM students s WHERE s.user_id = ? AND s.level IN ${LEVELS_SQL}`, childId);
  if (!child) throw new HttpError(404, 'not_found');
  if (user.role === 'admin') return;
  const ok = q.get(
    `SELECT 1 FROM enrollments e JOIN class_groups g ON g.id = e.group_id
     WHERE e.student_id = ? AND e.active = 1 AND g.active = 1 AND g.level IN ${LEVELS_SQL} AND g.teacher_id = ?`,
    childId,
    user.id,
  );
  if (!ok) throw new HttpError(403, 'forbidden');
}

// Tableau du jour : sections, enfants, pointage et cahier de liaison
r.get('/today', auth('admin', 'teacher'), requireFeature('creche_enabled'), (req, res) => {
  const date = DATE_RE.test(req.query.date || '') ? req.query.date : today();
  const sections = sectionsFor(req.user);
  for (const s of sections) {
    s.children = q.all(
      `SELECT u.id, u.first_name, u.last_name, u.first_name_ar, u.last_name_ar,
              st.birth_date, st.health_notes, st.pickup_persons, st.parent_name, st.parent_phone,
              d.arrived_at, d.left_at, d.picked_up_by, d.meal, d.nap_from, d.nap_to, d.mood, d.note, d.diapers, d.updated_at
       FROM enrollments e
       JOIN users u ON u.id = e.student_id
       JOIN students st ON st.user_id = u.id
       LEFT JOIN daycare_days d ON d.child_id = u.id AND d.date = ?
       WHERE e.group_id = ? AND e.active = 1 AND u.active = 1
       ORDER BY u.first_name, u.last_name`,
      date,
      s.id,
    );
  }
  res.json({ date, today: today(), sections });
});

// Mise à jour partielle de la journée d'un enfant (un champ à la fois depuis la tablette)
r.put('/day/:childId/:date', auth('admin', 'teacher'), requireFeature('creche_enabled'), (req, res) => {
  const childId = Number(req.params.childId);
  const { date } = req.params;
  if (!DATE_RE.test(date)) throw new HttpError(400, 'invalid_date');
  assertChildAccess(req.user, childId);

  const b = req.body || {};
  const current = q.get('SELECT * FROM daycare_days WHERE child_id = ? AND date = ?', childId, date) || {};
  const next = { ...current };
  for (const key of ['arrived_at', 'left_at', 'nap_from', 'nap_to']) {
    if (!(key in b)) continue;
    if (b[key] && !TIME_RE.test(b[key])) throw new HttpError(400, 'invalid_time');
    next[key] = b[key] || null;
  }
  if ('meal' in b) next.meal = MEALS.includes(b.meal) ? b.meal : null;
  if ('mood' in b) next.mood = MOODS.includes(b.mood) ? b.mood : null;
  if ('picked_up_by' in b) next.picked_up_by = String(b.picked_up_by || '').trim().slice(0, 120) || null;
  if ('note' in b) next.note = String(b.note || '').trim().slice(0, 1000) || null;
  if ('diapers' in b) {
    const n = b.diapers === null || b.diapers === '' ? null : Math.round(Number(b.diapers));
    if (n !== null && !(n >= 0 && n <= 20)) throw new HttpError(400, 'invalid_value');
    next.diapers = n;
  }
  if (next.arrived_at && next.left_at && next.left_at < next.arrived_at) throw new HttpError(400, 'invalid_time');

  tx(() => {
    q.run(
      `INSERT INTO daycare_days (child_id, date, arrived_at, left_at, picked_up_by, meal, nap_from, nap_to, mood, note, diapers, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT (child_id, date) DO UPDATE SET
         arrived_at = excluded.arrived_at, left_at = excluded.left_at, picked_up_by = excluded.picked_up_by,
         meal = excluded.meal, nap_from = excluded.nap_from, nap_to = excluded.nap_to, mood = excluded.mood,
         note = excluded.note, diapers = excluded.diapers, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      childId, date, next.arrived_at, next.left_at, next.picked_up_by, next.meal, next.nap_from, next.nap_to, next.mood, next.note, next.diapers ?? null, req.user.id,
    );
    // L'arrivée vaut présence dans l'appel de la section (même historique que les autres groupes)
    if (next.arrived_at && !current.arrived_at) {
      const groups = q.all(
        `SELECT g.id FROM enrollments e JOIN class_groups g ON g.id = e.group_id
         WHERE e.student_id = ? AND e.active = 1 AND g.active = 1 AND g.level IN ${LEVELS_SQL}`,
        childId,
      );
      for (const g of groups) {
        q.run('INSERT INTO sessions (group_id, date) VALUES (?, ?) ON CONFLICT (group_id, date) DO NOTHING', g.id, date);
        const session = q.get('SELECT id FROM sessions WHERE group_id = ? AND date = ?', g.id, date);
        q.run(
          `INSERT INTO attendance (session_id, student_id, status) VALUES (?, ?, 'present')
           ON CONFLICT (session_id, student_id) DO UPDATE SET status = 'present'`,
          session.id,
          childId,
        );
      }
    }
  });
  res.json(q.get('SELECT * FROM daycare_days WHERE child_id = ? AND date = ?', childId, date));
});

// Historique du cahier de liaison d'un enfant (fiche de l'enfant)
r.get('/child/:childId', auth('admin', 'teacher'), requireFeature('creche_enabled'), (req, res) => {
  const childId = Number(req.params.childId);
  assertChildAccess(req.user, childId);
  res.json(
    q.all(
      `SELECT d.*, u.first_name AS by_first, u.last_name AS by_last
       FROM daycare_days d LEFT JOIN users u ON u.id = d.updated_by
       WHERE d.child_id = ? ORDER BY d.date DESC LIMIT ?`,
      childId,
      Math.min(Number(req.query.limit) || 15, 90),
    ),
  );
});

// Bilan du mois : jours de présence, heures moyennes et durée totale par enfant (facturation, suivi)
const toMin = (hhmm) => (hhmm ? Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)) : null);
const toHHMM = (min) => (min == null ? null : `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(Math.round(min % 60)).padStart(2, '0')}`);
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

r.get('/report', auth('admin', 'teacher'), requireFeature('creche_enabled'), (req, res) => {
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(req.query.month || '') ? req.query.month : today().slice(0, 7);
  const sections = sectionsFor(req.user);
  for (const s of sections) {
    const children = q.all(
      `SELECT u.id, u.first_name, u.last_name, u.first_name_ar, u.last_name_ar
       FROM enrollments e JOIN users u ON u.id = e.student_id
       WHERE e.group_id = ? AND e.active = 1 AND u.active = 1
       ORDER BY u.first_name, u.last_name`,
      s.id,
    );
    for (const c of children) {
      const days = q.all(
        `SELECT date, arrived_at, left_at FROM daycare_days
         WHERE child_id = ? AND date LIKE ? AND arrived_at IS NOT NULL ORDER BY date`,
        c.id,
        `${month}-%`,
      );
      const arrivals = days.map((d) => toMin(d.arrived_at));
      const departures = days.filter((d) => d.left_at).map((d) => toMin(d.left_at));
      const minutes = days.reduce((sum, d) => sum + (d.left_at ? toMin(d.left_at) - toMin(d.arrived_at) : 0), 0);
      Object.assign(c, {
        days: days.map((d) => Number(d.date.slice(8, 10))),
        present_days: days.length,
        avg_arrival: toHHMM(avg(arrivals)),
        avg_departure: toHHMM(avg(departures)),
        hours: Math.round(minutes / 6) / 10,
      });
    }
    s.children = children;
  }
  const [y, m] = month.split('-').map(Number);
  res.json({ month, days_in_month: new Date(y, m, 0).getDate(), sections });
});

// ---------- Installation en un clic ----------
const DEFAULT_NAMES = {
  CRB: 'Crèche — Bébés',
  CRM: 'Crèche — Moyens',
  CRG: 'Crèche — Grands',
  PRE: 'Préscolaire',
};

r.get('/setup', auth('admin'), (req, res) => {
  res.json({
    existingLevels: q.all(`SELECT DISTINCT level FROM class_groups WHERE active = 1 AND level IN ${LEVELS_SQL}`).map((x) => x.level),
    hasCantine: !!q.get("SELECT 1 FROM class_groups WHERE active = 1 AND lower(name) LIKE '%cantine%'"),
    defaultNames: DEFAULT_NAMES,
  });
});

/**
 * Crée la matière « Crèche », les sections choisies et l'option cantine, puis active la section crèche.
 * Ne recrée jamais une section qui existe déjà.
 */
r.post('/setup', auth('admin'), (req, res) => {
  const { sections = [], cantine_fee } = req.body || {};
  const created = tx(() => {
    let subject = q.get("SELECT id FROM subjects WHERE lower(name_fr) IN ('crèche', 'creche')");
    if (!subject)
      subject = { id: Number(q.run("INSERT INTO subjects (name_fr, name_ar, color) VALUES ('Crèche', 'الحضانة', '#0891b2')").lastInsertRowid) };
    const names = [];
    for (const s of sections) {
      if (!CRECHE_LEVELS.includes(s.level)) continue;
      if (q.get('SELECT 1 FROM class_groups WHERE active = 1 AND level = ?', s.level)) continue;
      const name = String(s.name || DEFAULT_NAMES[s.level]).trim().slice(0, 80);
      q.run(
        'INSERT INTO class_groups (name, subject_id, level, monthly_fee, capacity) VALUES (?, ?, ?, ?, ?)',
        name,
        subject.id,
        s.level,
        Math.max(0, Math.round(Number(s.fee) || 0)),
        s.capacity ? Number(s.capacity) : null,
      );
      names.push(name);
    }
    if (Number(cantine_fee) > 0 && !q.get("SELECT 1 FROM class_groups WHERE active = 1 AND lower(name) LIKE '%cantine%'")) {
      q.run('INSERT INTO class_groups (name, subject_id, monthly_fee) VALUES (?, ?, ?)', 'Cantine (option crèche)', subject.id, Math.round(Number(cantine_fee)));
      names.push('Cantine (option crèche)');
    }
    q.run("INSERT INTO settings (key, value) VALUES ('creche_enabled', '1') ON CONFLICT (key) DO UPDATE SET value = '1'");
    return names;
  });
  res.status(201).json({ created });
});

export default r;
