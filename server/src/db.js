import { DatabaseSync } from 'node:sqlite';

// Toutes les dates (jour courant, mois des mensualités) suivent l'heure d'Alger.
process.env.TZ = process.env.TZ || 'Africa/Algiers';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Dossier des données (base, fichiers déposés, clé secrète). DATA_DIR permet de le placer
// sur un disque persistant chez l'hébergeur (ex. /var/data sur Render).
export const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.resolve(__dirname, '../data');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
export const DB_FILE = process.env.DB_FILE || path.join(DATA_DIR, 'school.db'); // DB_FILE : base alternative (tests)

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const db = new DatabaseSync(DB_FILE);
db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

// Migrations : colonnes ajoutées après la création initiale (CREATE TABLE IF NOT EXISTS ne les ajoute pas).
// Ajout seulement, jamais de suppression : une ancienne version du code fonctionne toujours avec la base migrée.
function ensureColumn(table, column, definition) {
  const exists = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
  if (!exists) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}
ensureColumn('users', 'can_login', 'INTEGER NOT NULL DEFAULT 1'); // 0 = enfant de crèche (pas de compte)
ensureColumn('students', 'health_notes', 'TEXT'); // allergies, traitements…
ensureColumn('students', 'pickup_persons', 'TEXT'); // personnes autorisées à récupérer l'enfant
ensureColumn('daycare_days', 'diapers', 'INTEGER'); // nombre de changes (bébés)

/**
 * Historique financier protégé : les bases créées avant cette version suppriment en cascade les paiements
 * d'un élève, d'un groupe ou d'un enseignant supprimé. SQLite ne sait pas modifier une clé étrangère :
 * on reconstruit la table avec ON DELETE RESTRICT, après une copie de sauvegarde de la base.
 */
function protectFinancialHistory(tables) {
  const toFix = tables.filter((t) => /ON DELETE CASCADE/i.test(db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(t)?.sql || ''));
  if (!toFix.length) return;
  const backups = path.join(DATA_DIR, 'backups');
  fs.mkdirSync(backups, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
  db.exec(`VACUUM INTO '${path.join(backups, `school-avant-protection-paiements-${stamp}.db`).replace(/'/g, "''")}'`);
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    db.exec('BEGIN');
    for (const t of toFix) {
      const sql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(t).sql;
      const indexes = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL").all(t).map((i) => i.sql);
      const fixed = sql.replace(/ON DELETE CASCADE/gi, 'ON DELETE RESTRICT').replace(/^CREATE TABLE\s+("?\w+"?)/i, `CREATE TABLE "${t}__new"`);
      db.exec(fixed);
      db.exec(`INSERT INTO "${t}__new" SELECT * FROM "${t}"`);
      db.exec(`DROP TABLE "${t}"`);
      db.exec(`ALTER TABLE "${t}__new" RENAME TO "${t}"`);
      for (const i of indexes) db.exec(i);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
}
protectFinancialHistory(['payments', 'teacher_payouts']);

// node:sqlite refuse `undefined` et les booléens : on les normalise.
// Les chaînes vides (champs de formulaire laissés vides) deviennent NULL :
// dans les filtres SQL, utiliser `? IS NULL OR ...` plutôt que `? = ''`.
const clean = (params) =>
  params.map((v) => (v === undefined || v === '' ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));

export const q = {
  all: (sql, ...p) => db.prepare(sql).all(...clean(p)),
  get: (sql, ...p) => db.prepare(sql).get(...clean(p)),
  run: (sql, ...p) => db.prepare(sql).run(...clean(p)),
};

export function tx(fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
