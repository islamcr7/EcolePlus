// Tests des inscriptions : capacité, remise, réinscription, création d'élève avec cours, enfants de crèche.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, userId, groupId, PASSWORDS } from './helpers.js';

let t;
let admin;
let smallGroup; // groupe de capacité 1

before(async () => {
  t = await startTestServer();
  admin = await t.login('admin', PASSWORDS.admin);
  const subject = t.q.get("SELECT id FROM subjects WHERE name_fr = 'Mathématiques'").id;
  const r = await t.api('POST', '/groups', { token: admin, body: { name: 'Petit groupe', subject_id: subject, level: '3AS', monthly_fee: 4000, capacity: 1 } });
  smallGroup = r.data.id;
});
after(() => t.close());

test('inscription avec remise, puis groupe complet refusé', async () => {
  const lina = userId(t.q, 'lina.kaci');
  const ok = await t.api('POST', `/students/${lina}/enrollments`, { token: admin, body: { group_id: smallGroup, discount: 500 } });
  assert.equal(ok.status, 200);
  assert.equal(t.q.get('SELECT discount FROM enrollments WHERE student_id = ? AND group_id = ?', lina, smallGroup).discount, 500);

  const full = await t.api('POST', `/students/${userId(t.q, 'yanis.belkacem')}/enrollments`, { token: admin, body: { group_id: smallGroup } });
  assert.equal(full.status, 409);
  assert.equal(full.data.error, 'group_full');
});

test('désinscription puis réinscription : une seule ligne, réactivée avec la nouvelle remise', async () => {
  const lina = userId(t.q, 'lina.kaci');
  await t.api('DELETE', `/students/${lina}/enrollments/${smallGroup}`, { token: admin });
  assert.equal(t.q.get('SELECT active FROM enrollments WHERE student_id = ? AND group_id = ?', lina, smallGroup).active, 0);

  const again = await t.api('POST', `/students/${lina}/enrollments`, { token: admin, body: { group_id: smallGroup, discount: 300 } });
  assert.equal(again.status, 200);
  const rows = t.q.all('SELECT active, discount FROM enrollments WHERE student_id = ? AND group_id = ?', lina, smallGroup);
  assert.equal(rows.length, 1);
  assert.deepEqual({ ...rows[0] }, { active: 1, discount: 300 });
});

test('création d’un élève avec ses cours et leurs remises', async () => {
  const maths = groupId(t.q, 'Maths BEM');
  const fr = groupId(t.q, 'Français BEM');
  const r = await t.api('POST', '/students', {
    token: admin,
    body: { first_name: 'Nouvel', last_name: 'Élève', level: '4AM', enrollments: [{ group_id: maths, discount: 200 }, { group_id: fr }] },
  });
  assert.equal(r.status, 201);
  assert.ok(r.data.username && r.data.password, 'identifiants renvoyés une seule fois');
  const rows = t.q.all('SELECT group_id, discount FROM enrollments WHERE student_id = ? ORDER BY group_id', r.data.id);
  assert.deepEqual(rows.map((x) => ({ ...x })), [
    { group_id: maths, discount: 200 },
    { group_id: fr, discount: 0 },
  ].sort((a, b) => a.group_id - b.group_id));
});

test('création dans un groupe complet : refusée et rien n’est créé (transaction)', async () => {
  const before = t.q.get('SELECT COUNT(*) AS n FROM users').n;
  const r = await t.api('POST', '/students', {
    token: admin,
    body: { first_name: 'Trop', last_name: 'Tard', level: '3AS', enrollments: [{ group_id: smallGroup }] },
  });
  assert.equal(r.status, 409);
  assert.equal(r.data.error, 'group_full');
  assert.equal(t.q.get('SELECT COUNT(*) AS n FROM users').n, before);
});

test('enfant de crèche : date de naissance et parent obligatoires, pas de compte', async () => {
  const noBirth = await t.api('POST', '/students', { token: admin, body: { first_name: 'Bébé', last_name: 'Test', level: 'CRB', parent_phone: '0555' } });
  assert.equal(noBirth.data.error, 'birth_date_required');
  const noParent = await t.api('POST', '/students', { token: admin, body: { first_name: 'Bébé', last_name: 'Test', level: 'CRB', birth_date: '2025-06-01' } });
  assert.equal(noParent.data.error, 'parent_phone_required');

  const ok = await t.api('POST', '/students', {
    token: admin,
    body: { first_name: 'Bébé', last_name: 'Test', level: 'CRB', birth_date: '2025-06-01', parent_phone: '0555 00 00 00', health_notes: 'Lait sans lactose' },
  });
  assert.equal(ok.status, 201);
  assert.equal(ok.data.child, true);
  assert.equal(ok.data.password, undefined);
  assert.equal(t.q.get('SELECT can_login FROM users WHERE id = ?', ok.data.id).can_login, 0);
  const username = t.q.get('SELECT username FROM users WHERE id = ?', ok.data.id).username;
  assert.equal((await t.api('POST', '/auth/login', { body: { username, password: 'nimportequoi' } })).status, 401);
  assert.equal((await t.api('POST', `/students/${ok.data.id}/reset-password`, { token: admin })).data.error, 'child_no_account');
});

test('élève déjà inscrit : réinscription = mise à jour de la remise, date conservée, pas compté deux fois', async () => {
  const lina = userId(t.q, 'lina.kaci');
  // Lina occupe la seule place du petit groupe (tests précédents) : se réinscrire ne doit pas être « complet »
  t.q.run("UPDATE enrollments SET enrolled_at = '2026-09-05' WHERE student_id = ? AND group_id = ?", lina, smallGroup);
  const r = await t.api('POST', `/students/${lina}/enrollments`, { token: admin, body: { group_id: smallGroup, discount: 800 } });
  assert.equal(r.status, 200);
  const row = t.q.get('SELECT enrolled_at, discount, active FROM enrollments WHERE student_id = ? AND group_id = ?', lina, smallGroup);
  assert.deepEqual({ ...row }, { enrolled_at: '2026-09-05', discount: 800, active: 1 });
});

test('remise négative ramenée à 0', async () => {
  const lina = userId(t.q, 'lina.kaci');
  await t.api('PATCH', `/students/${lina}/enrollments/${smallGroup}`, { token: admin, body: { discount: -500 } });
  assert.equal(t.q.get('SELECT discount FROM enrollments WHERE student_id = ? AND group_id = ?', lina, smallGroup).discount, 0);
});
