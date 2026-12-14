// Migration : une base créée avant la protection (ON DELETE CASCADE) est reconstruite en RESTRICT,
// sans perdre de paiement, après une copie de sauvegarde.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ecole-plus-migr-'));
let db;
after(() => {
  db?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('ancienne base en cascade → RESTRICT, données et index conservés, sauvegarde créée', async () => {
  const file = path.join(dir, 'old.db');
  const old = new DatabaseSync(file);
  old.exec('PRAGMA foreign_keys = OFF'); // base minimale : le groupe 7 n'existe pas ici
  old.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
      role TEXT NOT NULL, first_name TEXT NOT NULL, last_name TEXT NOT NULL);
    CREATE TABLE payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      group_id INTEGER NOT NULL REFERENCES class_groups(id) ON DELETE CASCADE,
      month TEXT NOT NULL, amount INTEGER NOT NULL CHECK (amount > 0), method TEXT NOT NULL DEFAULT 'cash',
      receipt_no TEXT UNIQUE, note TEXT, recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      paid_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE INDEX idx_payments_month ON payments(month, group_id);
    INSERT INTO users (username, password_hash, role, first_name, last_name) VALUES ('e1', 'x', 'student', 'A', 'B');
    INSERT INTO payments (student_id, group_id, month, amount, receipt_no) VALUES (1, 7, '2025-10', 3000, 'R1'), (1, 7, '2025-11', 2500, 'R2');
  `);
  old.close();

  process.env.DB_FILE = file;
  process.env.DATA_DIR = dir;
  ({ db } = await import('../src/db.js'));

  const fks = db.prepare('PRAGMA foreign_key_list(payments)').all();
  assert.ok(fks.filter((f) => f.from !== 'recorded_by').every((f) => f.on_delete === 'RESTRICT'));
  assert.deepEqual({ ...db.prepare('SELECT COUNT(*) n, SUM(amount) s FROM payments').get() }, { n: 2, s: 5500 });
  assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'idx_payments_month'").get());
  assert.throws(() => db.prepare('DELETE FROM users WHERE id = 1').run(), /FOREIGN KEY/);
  // Les nouveaux paiements continuent la numérotation
  db.exec('PRAGMA foreign_keys = OFF'); // le groupe 7 n'existe pas dans cette base minimale
  db.prepare("INSERT INTO payments (student_id, group_id, month, amount) VALUES (1, 7, '2025-12', 100)").run();
  db.exec('PRAGMA foreign_keys = ON');
  assert.equal(db.prepare("SELECT id FROM payments WHERE month = '2025-12'").get().id, 3);
  assert.equal(fs.readdirSync(path.join(dir, 'backups')).filter((f) => f.startsWith('school-avant-protection-paiements')).length, 1);
});
