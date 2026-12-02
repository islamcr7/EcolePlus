// Outils sur les mois (format 'YYYY-MM') et l'année scolaire algérienne (septembre → juin).

export const currentMonth = () => new Date().toLocaleString('sv-SE').slice(0, 7);

export function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Année scolaire d'un mois : septembre 2026 → juin 2027 (+ été) = 2026. */
export function schoolYearOf(month) {
  const [y, m] = month.split('-').map(Number);
  return m >= 9 ? y : y - 1;
}

export const isSummer = (month) => month.endsWith('-07') || month.endsWith('-08');

/**
 * Statut de chaque mois de l'année scolaire pour une inscription.
 *  - none    : pas encore inscrit (ou plus inscrit)
 *  - future  : mois à venir, rien payé
 *  - paid / partial / unpaid : mois échu ou en cours
 * Juillet/août ne sont affichés que s'il y a un paiement ou une inscription en été.
 */
export function monthTimeline({ year, start, due, active, payments, current = currentMonth() }) {
  const months = [];
  for (let m = `${year}-09`; m <= `${year + 1}-08`; m = addMonths(m, 1)) {
    const list = payments.filter((p) => p.month === m);
    const paid = list.reduce((a, p) => a + p.amount, 0);
    if (isSummer(m) && !paid && !(start >= `${year + 1}-07` && m >= start)) continue;
    let status;
    if (!paid && (m < start || !active)) status = 'none';
    else if (m > current) status = paid >= due ? 'paid' : paid > 0 ? 'partial' : 'future';
    else status = paid >= due ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
    months.push({ month: m, status, due, paid, remaining: Math.max(0, due - paid), payments: list });
  }
  return months;
}

/** Date du jour 'YYYY-MM-DD' (heure d'Alger, voir db.js). */
export const today = () => new Date().toLocaleString('sv-SE').slice(0, 10);
