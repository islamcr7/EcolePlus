// Mode démonstration (DEMO=1) : version publique pour présenter le logiciel à des clients.
//  - la base est remplie avec les données fictives au démarrage ;
//  - les visiteurs ne peuvent pas changer les mots de passe ni les identifiants (ils bloqueraient les suivants) ;
//  - toutes les données sont remises à zéro régulièrement (DEMO_RESET_HOURS, 6 h par défaut).
import fs from 'node:fs';
import { db, q, tx, UPLOAD_DIR } from './db.js';
import { seed } from './seed.js';

export const isDemo = process.env.DEMO === '1';

/** Middleware : refuse l'action dans la démo publique. */
export const blockInDemo = (req, res, next) => (isDemo ? res.status(403).json({ error: 'demo_readonly' }) : next());

/** Vide toutes les tables et recharge les données de démonstration (dates recalculées à aujourd'hui). */
export function resetDemoData() {
  const tables = q.all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").map((t) => t.name);
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    tx(() => {
      for (const t of tables) q.run(`DELETE FROM "${t}"`);
      q.run('DELETE FROM sqlite_sequence'); // les identifiants repartent de 1 (les sessions ouvertes restent valides)
    });
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
  fs.rmSync(UPLOAD_DIR, { recursive: true, force: true });
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  seed();
}

export function startDemoResets() {
  const hours = Number(process.env.DEMO_RESET_HOURS) || 6;
  setInterval(() => {
    try {
      resetDemoData();
      console.log('Données de démonstration réinitialisées.');
    } catch (err) {
      console.error('Réinitialisation de la démo impossible :', err);
    }
  }, hours * 3600 * 1000).unref();
  console.log(`Mode démonstration : réinitialisation automatique toutes les ${hours} h.`);
}
