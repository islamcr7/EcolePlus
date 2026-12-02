// Tests de sécurité et de droits d'accès : connexion, limite de tentatives, rôles, paramètres, crèche.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, userId, groupId, PASSWORDS } from './helpers.js';
import { currentMonth } from '../src/months.js';

let t;
let admin;

before(async () => {
  t = await startTestServer();
  admin = await t.login('admin', PASSWORDS.admin);
});
after(() => t.close());

test('connexion : mauvais mot de passe refusé, bon accepté', async () => {
  assert.equal((await t.api('POST', '/auth/login', { body: { username: 'admin', password: 'faux' } })).status, 401);
  assert.ok(await t.login('admin', PASSWORDS.admin));
});

test('limite de tentatives : blocage après 5 échecs, même avec le bon mot de passe', async () => {
  for (let i = 0; i < 5; i++) await t.api('POST', '/auth/login', { body: { username: 's.haddad', password: `faux${i}` } });
  const blocked = await t.api('POST', '/auth/login', { body: { username: 's.haddad', password: PASSWORDS.teacher } });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.data.error, 'too_many_attempts');
  assert.ok(blocked.data.details.minutes > 0);
  // les autres comptes ne sont pas bloqués
  assert.ok(await t.login('k.benali', PASSWORDS.teacher));
});

test('mot de passe : 8 caractères minimum', async () => {
  const amine = await t.login('amine.saidi');
  const r = await t.api('POST', '/auth/password', { token: amine, body: { current: PASSWORDS.student, next: 'court' } });
  assert.equal(r.data.error, 'password_too_short');
});

test('sans connexion : accès refusé', async () => {
  assert.equal((await t.api('GET', '/students')).status, 401);
  assert.equal((await t.api('GET', '/students', { token: 'jeton-invalide' })).status, 401);
});

test('élève : ni la liste des élèves, ni les groupes des autres', async () => {
  const amine = await t.login('amine.saidi');
  assert.equal((await t.api('GET', '/students', { token: amine })).status, 403);
  assert.equal((await t.api('GET', `/groups/${groupId(t.q, 'Maths BEM')}`, { token: amine })).status, 403);
  assert.equal((await t.api('GET', `/groups/${groupId(t.q, 'Maths BAC — Sciences exp.')}`, { token: amine })).status, 200);
});

test("enseignant : seulement l'appel et les notes de ses groupes", async () => {
  const karim = await t.login('k.benali', PASSWORDS.teacher);
  assert.equal((await t.api('GET', `/attendance/group/${groupId(t.q, 'Maths BEM')}`, { token: karim })).status, 200);
  assert.equal((await t.api('GET', `/attendance/group/${groupId(t.q, 'Physique BAC')}`, { token: karim })).status, 403);
  assert.equal((await t.api('GET', '/students', { token: karim })).status, 403);
});

test('paramètres : réservés à l’admin ; notes désactivées = API des notes fermée', async () => {
  const karim = await t.login('k.benali', PASSWORDS.teacher);
  assert.equal((await t.api('PUT', '/settings', { token: karim, body: { grades_enabled: false } })).status, 403);

  await t.api('PUT', '/settings', { token: admin, body: { grades_enabled: false } });
  const amine = await t.login('amine.saidi');
  assert.equal((await t.api('GET', '/grades/mine', { token: amine })).status, 403);
  await t.api('PUT', '/settings', { token: admin, body: { grades_enabled: true } });
  assert.equal((await t.api('GET', '/grades/mine', { token: amine })).status, 200);
});

test('crèche : seule l’éducatrice de la section remplit la journée ; l’arrivée vaut présence', async () => {
  const child = userId(t.q, 'maria.aitali');
  const today = new Date().toLocaleString('sv-SE').slice(0, 10);
  const karim = await t.login('k.benali', PASSWORDS.teacher);
  assert.equal((await t.api('GET', '/daycare/today', { token: karim })).data.sections.length, 0);
  assert.equal((await t.api('PUT', `/daycare/day/${child}/${today}`, { token: karim, body: { arrived_at: '08:30' } })).status, 403);

  const fatima = await t.login('f.amrani', PASSWORDS.teacher);
  const bad = await t.api('PUT', `/daycare/day/${child}/${today}`, { token: fatima, body: { arrived_at: '25:00' } });
  assert.equal(bad.data.error, 'invalid_time');
  const ok = await t.api('PUT', `/daycare/day/${child}/${today}`, { token: fatima, body: { arrived_at: '08:30' } });
  assert.equal(ok.status, 200);
  const status = t.q.get(
    `SELECT a.status FROM attendance a JOIN sessions s ON s.id = a.session_id
     WHERE a.student_id = ? AND s.date = ?`,
    child,
    today,
  );
  assert.equal(status.status, 'present');
  const early = await t.api('PUT', `/daycare/day/${child}/${today}`, { token: fatima, body: { left_at: '07:00' } });
  assert.equal(early.data.error, 'invalid_time');
});

test('messagerie : un enfant de crèche n’apparaît pas dans les contacts', async () => {
  const fatima = await t.login('f.amrani', PASSWORDS.teacher);
  const contacts = (await t.api('GET', '/messages/contacts', { token: fatima })).data;
  assert.ok(!contacts.some((c) => c.id === userId(t.q, 'maria.aitali')));
});

test('tableau de bord admin : chiffres du mois cohérents avec les paiements', async () => {
  const d = (await t.api('GET', '/dashboard', { token: admin })).data;
  const sum = t.q.get('SELECT IFNULL(SUM(amount), 0) AS s FROM payments WHERE month = ?', currentMonth()).s;
  assert.equal(d.stats.collected, sum);
});
