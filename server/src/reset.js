// Réinitialise la base : supprime la base et les fichiers déposés, puis recharge les données de démo.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../data');
for (const f of ['school.db', 'school.db-wal', 'school.db-shm']) fs.rmSync(path.join(dataDir, f), { force: true });
fs.rmSync(path.join(dataDir, 'uploads'), { recursive: true, force: true });

const { seed } = await import('./seed.js');
seed();
console.log('Base réinitialisée avec les données de démonstration.');
