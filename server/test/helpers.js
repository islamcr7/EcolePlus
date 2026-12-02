// Outils de test : chaque fichier de test démarre l'application sur sa propre base temporaire.
// (node --test exécute chaque fichier dans un processus séparé : les bases ne se mélangent jamais.)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';

export const PASSWORDS = { admin: 'admin123', teacher: 'prof123', student: 'eleve123' };

export async function startTestServer({ demoData = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ecole-plus-test-'));
  process.env.DB_FILE = path.join(dir, 'test.db');
  delete process.env.DEMO;

  // Import après DB_FILE : la base est ouverte au chargement de db.js
  const { createApp } = await import('../src/app.js');
  const { seed } = await import('../src/seed.js');
  const { q, db } = await import('../src/db.js');
  if (demoData) seed();

  const server = createApp({ serveClient: false }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api`;

  /** Appel de l'API : renvoie { status, data }. */
  async function api(method, url, { token, body } = {}) {
    const res = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    return { status: res.status, data };
  }

  async function login(username, password = PASSWORDS.student) {
    const r = await api('POST', '/auth/login', { body: { username, password } });
    if (r.status !== 200) throw new Error(`connexion impossible (${username}) : ${JSON.stringify(r.data)}`);
    return r.data.token;
  }

  const close = () =>
    new Promise((resolve) => {
      server.closeAllConnections?.();
      server.close(() => {
        db.close(); // Windows refuse de supprimer une base encore ouverte
        fs.rmSync(dir, { recursive: true, force: true });
        resolve();
      });
    });

  return { api, login, q, close };
}

/** Identifiant d'un utilisateur par son nom d'utilisateur. */
export const userId = (q, username) => q.get('SELECT id FROM users WHERE username = ?', username).id;

/** Identifiant d'un groupe par son nom exact. */
export const groupId = (q, name) => q.get('SELECT id FROM class_groups WHERE name = ?', name).id;
