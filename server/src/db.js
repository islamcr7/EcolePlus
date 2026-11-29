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
