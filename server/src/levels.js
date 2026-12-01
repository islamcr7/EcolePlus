// Niveaux de la section crèche / préscolaire. Un « enfant » est un élève qui a l'un de ces niveaux :
// pas de compte de connexion, date de naissance et contact parent obligatoires.
export const CRECHE_LEVELS = ['CRB', 'CRM', 'CRG', 'PRE'];
export const isChildLevel = (level) => CRECHE_LEVELS.includes(level);
