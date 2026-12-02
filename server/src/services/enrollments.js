// Service des inscriptions : capacité des groupes, remise, réinscription, désinscription.
// Utilisé à la création d'un élève et depuis sa fiche : une seule règle de capacité pour tout le logiciel.
import { q } from '../db.js';
import { HttpError } from '../auth.js';

const cleanDiscount = (discount) => Math.max(0, Math.round(Number(discount) || 0));

/**
 * Vérifie qu'il reste une place dans le groupe pour cet élève
 * (un élève déjà inscrit ne compte pas contre sa propre place).
 */
export function assertSeatAvailable(groupId, studentId) {
  const g = q.get(
    `SELECT g.capacity,
            (SELECT COUNT(*) FROM enrollments e WHERE e.group_id = g.id AND e.active = 1 AND e.student_id != ?) AS taken
     FROM class_groups g WHERE g.id = ?`,
    studentId ?? -1,
    groupId,
  );
  if (!g) throw new HttpError(404, 'not_found');
  if (g.capacity && g.taken >= g.capacity) throw new HttpError(409, 'group_full');
}

/**
 * Inscrire un élève à un groupe, ou le réinscrire (désinscrit puis revenu).
 * - nouvelle inscription : date du jour ;
 * - réinscription après désinscription : réactivée, nouvelle date ;
 * - déjà inscrit : seule la remise est mise à jour (la date d'inscription, donc la frise des mois, est conservée).
 * À appeler dans une transaction si plusieurs opérations doivent réussir ensemble.
 */
export function enroll(studentId, groupId, discount = 0) {
  assertSeatAvailable(groupId, studentId);
  q.run(
    `INSERT INTO enrollments (group_id, student_id, discount) VALUES (?, ?, ?)
     ON CONFLICT (group_id, student_id) DO UPDATE SET
       discount = excluded.discount,
       enrolled_at = CASE WHEN enrollments.active = 1 THEN enrollments.enrolled_at ELSE date('now') END,
       active = 1`,
    groupId,
    studentId,
    cleanDiscount(discount),
  );
}

/** Désinscription : l'inscription est désactivée (l'historique des paiements reste lié). */
export function unenroll(studentId, groupId) {
  q.run('UPDATE enrollments SET active = 0 WHERE student_id = ? AND group_id = ?', studentId, groupId);
}

export function setDiscount(studentId, groupId, discount) {
  q.run('UPDATE enrollments SET discount = ? WHERE student_id = ? AND group_id = ?', cleanDiscount(discount), studentId, groupId);
}
