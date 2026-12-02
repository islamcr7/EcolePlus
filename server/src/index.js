// Démarrage du serveur : données de démonstration éventuelles, avertissements, puis écoute du port.
import { q } from './db.js';
import { seed } from './seed.js';
import { weakAccounts } from './users.js';
import { isDemo, startDemoResets } from './demo.js';
import { createApp } from './app.js';

// `--port` (utilisé en dev) a priorité sur la variable PORT (utilisée par les hébergeurs).
const portArg = process.argv.indexOf('--port');
const PORT = Number(portArg > -1 ? process.argv[portArg + 1] : process.env.PORT) || 4000;

// Données de démonstration : uniquement si on le demande (`--demo`, utilisé par `npm run dev`).
// En production, la base démarre vide et l'écran de première installation fait créer l'administrateur.
// DEMO=1 : version de démonstration publique (voir demo.js).
if (q.get('SELECT COUNT(*) AS n FROM users').n === 0) {
  if (process.argv.includes('--demo') || isDemo) {
    seed();
    console.log('Base initialisée avec les données de démonstration.');
  } else {
    console.log("Base vide : ouvrez l'application pour créer le compte administrateur.");
  }
}
if (isDemo) startDemoResets();

const weak = weakAccounts();
if (weak.length)
  console.warn(
    `⚠ ${weak.length} compte(s) utilisent encore un mot de passe de démonstration (${weak.map((u) => u.username).join(', ')}). ` +
      'Changez-les avant toute mise en ligne.',
  );

createApp().listen(PORT, () => console.log(`API prête sur http://localhost:${PORT}`));
