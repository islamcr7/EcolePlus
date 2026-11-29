// Limite les tentatives de connexion ratées (protection contre les robots qui testent des mots de passe).
// En mémoire : suffisant pour un seul serveur ; remis à zéro au redémarrage.

const WINDOW_MS = 15 * 60 * 1000; // fenêtre d'observation
const BLOCK_MS = 15 * 60 * 1000; // durée du blocage
const MAX_PER_ACCOUNT = 5; // échecs pour un même compte depuis une même adresse
const MAX_PER_IP = 20; // échecs toutes identités confondues depuis une même adresse

const buckets = new Map(); // clé -> { fails: [timestamps], blockedUntil }

function bucket(key) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b) buckets.set(key, (b = { fails: [], blockedUntil: 0 }));
  b.fails = b.fails.filter((t) => now - t < WINDOW_MS);
  return b;
}

const keys = (ip, username) => [`ip:${ip}`, `acct:${ip}:${String(username || '').toLowerCase()}`];

/** Minutes restantes de blocage (0 si la tentative est autorisée). */
export function blockedMinutes(ip, username) {
  const now = Date.now();
  const until = Math.max(...keys(ip, username).map((k) => bucket(k).blockedUntil));
  return until > now ? Math.ceil((until - now) / 60000) : 0;
}

export function recordFailure(ip, username) {
  const now = Date.now();
  keys(ip, username).forEach((k, i) => {
    const b = bucket(k);
    b.fails.push(now);
    if (b.fails.length >= (i === 0 ? MAX_PER_IP : MAX_PER_ACCOUNT)) b.blockedUntil = now + BLOCK_MS;
  });
}

export function recordSuccess(ip, username) {
  buckets.delete(keys(ip, username)[1]);
}

// Nettoyage périodique pour ne pas accumuler d'entrées
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) if (b.blockedUntil < now && b.fails.every((t) => now - t > WINDOW_MS)) buckets.delete(k);
}, WINDOW_MS).unref();
