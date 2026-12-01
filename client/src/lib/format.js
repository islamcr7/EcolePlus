// Les horodatages SQLite (datetime('now')) sont en UTC sans fuseau : on l'ajoute avant de parser.
const parse = (v) => {
  if (!v) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return new Date(`${v}T00:00:00`);
  return new Date(v.includes('T') ? v : `${v.replace(' ', 'T')}Z`);
};

export const fmtDate = (v, locale) =>
  parse(v)?.toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' }) ?? '';

export const fmtDateTime = (v, locale) =>
  parse(v)?.toLocaleString(locale, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) ?? '';

export const fmtTime = (v, locale) => parse(v)?.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) ?? '';

export const fmtMonth = (ym, locale) => {
  if (!ym) return '';
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' });
};

/** Montant en dinars : 3 000 DA */
// Espaces insécables : le montant ne se coupe jamais sur deux lignes.
// Le nombre est isolé (U+2066 … U+2069) : en arabe, « 2 500 » ne s'affiche pas « 500 2 ».
export const fmtDA = (n, t) => {
  const num = Math.round(Number(n) || 0).toLocaleString('fr-FR').replace(/\s/g, ' ');
  return `⁦${num}⁩ ${t ? t('common.da') : 'DA'}`;
};

const pad = (n) => String(n).padStart(2, '0');
export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const currentMonth = () => todayISO().slice(0, 7);

export const shiftMonth = (ym, delta) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};

export const fmtSize = (bytes) => {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / 1024 / 1024).toFixed(1)} Mo`;
};

export const initials = (p) => `${p?.first_name?.[0] || p?.first?.[0] || ''}${p?.last_name?.[0] || p?.last?.[0] || ''}`.toUpperCase();

/** Année scolaire « 2026–2027 », isolée pour ne pas s'inverser en arabe. */
export const fmtSchoolYear = (y) => `⁦${y}–${y + 1}⁩`;

/** Créneau « 09:00–11:00 », isolé pour ne pas s'afficher « 11:00–09:00 » en arabe. */
export const fmtRange = (start, end) => `⁦${start}–${end}⁩`;

/** Âge à partir d'une date de naissance : « 3 ans 4 mois », « 8 mois ». */
export const fmtAge = (birth, t) => {
  if (!birth) return '';
  const b = new Date(`${birth}T00:00:00`);
  const now = new Date();
  let months = (now.getFullYear() - b.getFullYear()) * 12 + now.getMonth() - b.getMonth();
  if (now.getDate() < b.getDate()) months -= 1;
  if (months < 0) return '';
  const y = Math.floor(months / 12);
  const m = months % 12;
  if (!y) return t('age.months', { n: m });
  return m ? `${t('age.years', { n: y })} ${t('age.months', { n: m })}` : t('age.years', { n: y });
};
