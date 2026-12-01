import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { q } from './db.js';
import { seed } from './seed.js';
import { weakAccounts } from './users.js';
import { isDemo, startDemoResets } from './demo.js';

import authRoutes from './routes/auth.js';
import studentRoutes from './routes/students.js';
import teacherRoutes from './routes/teachers.js';
import referenceRoutes from './routes/reference.js';
import groupRoutes from './routes/groups.js';
import timetableRoutes from './routes/timetable.js';
import attendanceRoutes from './routes/attendance.js';
import gradeRoutes from './routes/grades.js';
import paymentRoutes from './routes/payments.js';
import materialRoutes from './routes/materials.js';
import remarkRoutes from './routes/remarks.js';
import messageRoutes from './routes/messages.js';
import announcementRoutes from './routes/announcements.js';
import dashboardRoutes from './routes/dashboard.js';
import settingsRoutes from './routes/settings.js';
import daycareRoutes from './routes/daycare.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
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

const app = express();
app.disable('x-powered-by');
// Derrière un proxy (nginx, Caddy…) : TRUST_PROXY=1 pour connaître la vraie adresse IP des visiteurs.
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);

// En-têtes de sécurité du navigateur
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff', // le navigateur ne devine pas le type d'un fichier
    'X-Frame-Options': 'DENY', // le site ne peut pas être intégré dans une page piégée
    'Referrer-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy': [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
      "form-action 'self'",
    ].join('; '),
  });
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
});

app.use(express.json({ limit: '1mb' }));

app.use('/api/auth', authRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/teachers', teacherRoutes);
app.use('/api', referenceRoutes);
app.use('/api/groups', groupRoutes);
app.use('/api/timetable', timetableRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/grades', gradeRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/materials', materialRoutes);
app.use('/api/remarks', remarkRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/announcements', announcementRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/daycare', daycareRoutes);
app.use('/api', (req, res) => res.status(404).json({ error: 'not_found' }));

// En production, le serveur sert aussi le frontend compilé (client/dist).
const dist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/.*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.status && err.status < 500) return res.status(err.status).json({ error: err.code || err.message, details: err.details });
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'file_too_large' });
  if (/UNIQUE constraint/.test(err.message)) return res.status(409).json({ error: 'duplicate' });
  if (/FOREIGN KEY constraint/.test(err.message)) return res.status(400).json({ error: 'invalid_reference' });
  console.error(err);
  res.status(500).json({ error: 'server_error' });
});

app.listen(PORT, () => console.log(`API prête sur http://localhost:${PORT}`));
