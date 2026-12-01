// Système éducatif algérien
export const LEVEL_GROUPS = [
  {
    key: 'primaire',
    fr: 'Primaire',
    ar: 'الابتدائي',
    levels: [
      ['1AP', '1re année primaire', 'السنة الأولى ابتدائي'],
      ['2AP', '2e année primaire', 'السنة الثانية ابتدائي'],
      ['3AP', '3e année primaire', 'السنة الثالثة ابتدائي'],
      ['4AP', '4e année primaire', 'السنة الرابعة ابتدائي'],
      ['5AP', '5e année primaire', 'السنة الخامسة ابتدائي'],
    ],
  },
  {
    key: 'moyen',
    fr: 'Moyen (CEM)',
    ar: 'المتوسط',
    levels: [
      ['1AM', '1re année moyenne', 'السنة الأولى متوسط'],
      ['2AM', '2e année moyenne', 'السنة الثانية متوسط'],
      ['3AM', '3e année moyenne', 'السنة الثالثة متوسط'],
      ['4AM', '4e année moyenne (BEM)', 'السنة الرابعة متوسط (ش.ت.م)'],
    ],
  },
  {
    key: 'secondaire',
    fr: 'Secondaire (Lycée)',
    ar: 'الثانوي',
    levels: [
      ['1AS', '1re année secondaire', 'السنة الأولى ثانوي'],
      ['2AS', '2e année secondaire', 'السنة الثانية ثانوي'],
      ['3AS', '3e année secondaire (BAC)', 'السنة الثالثة ثانوي (بكالوريا)'],
    ],
  },
  {
    // Section crèche / préscolaire : visible seulement si activée dans Paramètres
    key: 'creche',
    fr: 'Crèche / Préscolaire',
    ar: 'الحضانة / التحضيري',
    feature: 'creche_enabled',
    levels: [
      ['CRB', 'Bébés (moins de 18 mois)', 'الرضّع (أقل من 18 شهراً)'],
      ['CRM', 'Moyens (18 mois – 3 ans)', 'المتوسطون (18 شهراً – 3 سنوات)'],
      ['CRG', 'Grands (3 – 4 ans)', 'الكبار (3 – 4 سنوات)'],
      ['PRE', 'Préscolaire (5 ans)', 'التحضيري (5 سنوات)'],
    ],
  },
  {
    key: 'autre',
    fr: 'Autres',
    ar: 'أخرى',
    levels: [
      ['UNIV', 'Universitaire', 'جامعي'],
      ['ADULT', 'Adultes / Langues', 'كبار / لغات'],
    ],
  },
];

export const LEVELS = LEVEL_GROUPS.flatMap((g) => g.levels);

export const STREAMS = [
  ['tcst', 'Tronc commun Sciences & Technologie', 'جذع مشترك علوم وتكنولوجيا'],
  ['tcl', 'Tronc commun Lettres', 'جذع مشترك آداب'],
  ['se', 'Sciences expérimentales', 'علوم تجريبية'],
  ['m', 'Mathématiques', 'رياضيات'],
  ['tm', 'Technique mathématique', 'تقني رياضي'],
  ['ge', 'Gestion & économie', 'تسيير واقتصاد'],
  ['lp', 'Lettres & philosophie', 'آداب وفلسفة'],
  ['le', 'Langues étrangères', 'لغات أجنبية'],
];

export const isSecondary = (level) => ['1AS', '2AS', '3AS'].includes(level);

export const levelLabel = (code, lang) => {
  const l = LEVELS.find((x) => x[0] === code);
  return l ? (lang === 'ar' ? l[2] : l[1]) : code || '';
};

export const streamLabel = (code, lang) => {
  const s = STREAMS.find((x) => x[0] === code);
  return s ? (lang === 'ar' ? s[2] : s[1]) : '';
};

// Jours : la semaine algérienne commence le samedi. Valeurs = Date.getDay().
export const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5];
export const DAYS = {
  fr: ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'],
  ar: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
};

export const PAYMENT_METHODS = ['cash', 'ccp', 'baridimob', 'transfer'];
export const ATTENDANCE_STATUSES = ['present', 'absent', 'late', 'excused'];
export const REMARK_KINDS = ['positive', 'warning', 'info'];

// Enfant de crèche : pas de compte de connexion, date de naissance et parent obligatoires
export const CRECHE_LEVELS = ['CRB', 'CRM', 'CRG', 'PRE'];
export const isChild = (level) => CRECHE_LEVELS.includes(level);
