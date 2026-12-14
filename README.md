# École Plus — Gestion d'école privée (modèle algérien)

Plateforme de gestion pour une école de cours de soutien (mathématiques, physique, langues…)
du primaire au BAC, avec un portail élève / enseignant. Interface bilingue **français / arabe** (RTL).

## Démarrage

Prérequis : **Node.js 22.13+** (la base SQLite est intégrée à Node, rien d'autre à installer).

```powershell
npm run install:all
npm run dev
```

- Interface : http://localhost:5173
- API : http://localhost:4000

En développement (`npm run dev`), une base vide est remplie avec des **données de démonstration fictives** :

| Rôle | Identifiant | Mot de passe |
|---|---|---|
| Administration | `admin` | `admin123` |
| Enseignant | `k.benali` | `prof123` |
| Élève | `amine.saidi` | `eleve123` |

Pour recharger les données de démo : arrêter le serveur, puis `npm run reset-db` (efface toutes les données).

## Sécurité

- **Clé des sessions** : générée aléatoirement au premier démarrage dans `server/data/jwt-secret.key`
  (ou fournie par la variable `JWT_SECRET`, 32 caractères minimum). Ne jamais partager ce fichier.
- **Production** (`npm start`) : aucune donnée de démo. Au premier accès, l'écran « Première installation »
  fait créer le compte administrateur. Les comptes de démo ne sont jamais affichés sur la page de connexion.
- **Mots de passe de démo** : s'il en reste, un bandeau rouge prévient l'administrateur et
  Paramètres › Sécurité permet de les réinitialiser en un clic.
- **Connexion** : après 5 essais ratés sur un compte (ou 20 depuis une même adresse), blocage de 15 minutes.
  Mots de passe de 8 caractères minimum.
- **Paiements** : un encaissement ne se supprime plus ; il s'**annule** avec un motif obligatoire,
  et la trace (reçu, montant, qui, quand, pourquoi) reste visible dans Paiements › Historique › Annulés.
  Même règle pour les **versements aux enseignants** (fiche enseignant › Versements annulés).
- **Historique financier protégé** : supprimer un élève, un groupe ou un enseignant qui a déjà des
  paiements ou des versements l'**archive** (désactivé) au lieu de l'effacer, et la base elle-même refuse
  d'effacer un paiement par ricochet (`ON DELETE RESTRICT`). Les bases plus anciennes sont migrées au
  démarrage, après une copie dans `server/data/backups/`.
- **Navigateur** : en-têtes de sécurité (CSP, anti-intégration dans une autre page, nosniff).
- **À faire à l'hébergement** : servir le site en **HTTPS** (ex. Caddy ou nginx + Let's Encrypt) ;
  derrière un tel proxy, définir `TRUST_PROXY=1`. Sauvegarder régulièrement `server/data/`.

## Fonctionnalités

**Administration**
- Élèves : fiche complète (niveau 1AP→3AS, filière, établissement, parent/tuteur), identifiants générés automatiquement
- Enseignants : spécialité, part (%) reversée sur les mensualités
- Groupes : matière, niveau, enseignant, salle, capacité, mensualité en DA, créneaux horaires
  (détection des conflits de salle et d'enseignant)
- Emploi du temps hebdomadaire (semaine algérienne : samedi → vendredi), filtrable par enseignant/salle
- Paiements : état des mensualités par mois (payé / partiel / impayé), remises, encaissement
  (espèces, CCP, BaridiMob, virement), **reçu imprimable**, historique, rémunération des enseignants
- Annonces à toute l'école ou à un groupe ; matières et salles configurables

**Enseignant**
- Mes groupes, feuille d'appel (présent / absent / retard / excusé), historique des séances
- Évaluations et notes (barème libre, trimestres, moyennes /20)
- Dépôt de cours (PDF, Word, images, audio, vidéo… ou lien YouTube/Drive)
- Remarques aux élèves (encouragement / avertissement / information), messagerie, annonces de groupe

**Élève**
- Tableau de bord : semaine, dernières remarques, derniers cours, solde du mois
- Cours à télécharger, notes avec moyenne du groupe, présences, remarques, paiements et reçus
- Messagerie avec ses enseignants et l'administration

## Structure

```
server/   API Express + SQLite (node:sqlite)
  src/schema.sql      schéma de la base
  src/seed.js         données de démo
  src/routes/*.js     un fichier par module
  data/               base school.db + fichiers déposés (non versionné)
client/   React + Vite
  src/lib/i18n.jsx    traductions FR / AR
  src/lib/constants.js niveaux, filières, jours (système algérien)
  src/pages/*.jsx     une page par écran
```

## Production

```powershell
npm run build
npm start
```

Le serveur sert alors l'interface compilée et l'API sur le même port (`PORT`, 4000 par défaut).
Sauvegardez régulièrement le dossier `server/data/`.

## Section crèche / préscolaire (optionnelle)

Activable dans **Paramètres › Fonctionnalités › Section crèche / préscolaire** (désactivée par défaut).

- Nouveaux niveaux : Bébés (CRB), Moyens (CRM), Grands (CRG), Préscolaire (PRE). Un « enfant » est un élève
  qui a l'un de ces niveaux : pas de compte de connexion, date de naissance et téléphone du parent obligatoires,
  champs **Santé / allergies** (affichés en rouge sur la fiche, la liste du groupe et la feuille d'appel)
  et **Personnes autorisées à récupérer l'enfant**.
- Tout le reste est réutilisé : une section = un groupe, une option (cantine, transport…) = un groupe avec sa
  mensualité, la présence = l'appel du groupe.
- Base de données : 3 colonnes ajoutées automatiquement au démarrage (`users.can_login`, `students.health_notes`,
  `students.pickup_persons`). Rien n'est supprimé : l'ancienne version du code fonctionne avec la base migrée.


### Crèche au quotidien (page « Crèche »)

- **Installation en un clic** : Paramètres › Section crèche › « Installer les sections » crée la matière Crèche,
  les sections choisies (tarif, capacité) et l'option cantine. Les sections existantes ne sont jamais modifiées.
- **Page Crèche** (admin, et éducatrice ayant une section) : arrivée / départ à l'heure exacte, personne qui
  récupère l'enfant (choisie parmi les personnes autorisées, avertissement sinon), cahier de liaison
  (repas, sieste, humeur, petit mot). L'arrivée compte comme présence dans l'appel de la section.
- **Recherche et filtre** par statut (pas arrivé / présent / parti), **compteur de changes** pour les
  sections Bébés et Moyens, bouton **appeler le parent** et **résumé WhatsApp** de la journée (message
  pré-rempli, envoyé par l'utilisateur depuis son téléphone).
- **Bilan du mois** (onglet) : jours de présence, heures moyennes d'arrivée et de départ, total d'heures et
  grille jour par jour (vendredi grisé), imprimable.
- **Fiche de l'enfant** : historique du cahier de liaison.
- Base : une table ajoutée (`daycare_days`). Retour arrière : étiquette git `avant-creche-v2` et sauvegarde
  de la base dans `server/data/backups/`.

**Revenir en arrière** : désactiver l'option dans Paramètres suffit à tout masquer. Pour revenir au code
d'avant : `git checkout avant-creche` (étiquette posée avant ces changements). Une copie de la base d'avant
la migration est dans `server/data/backups/`.

## Architecture et tests

```
server/src/
  app.js            construction de l'application Express (utilisée par index.js et par les tests)
  index.js          démarrage : données de démo éventuelles, puis écoute du port
  services/         règles métier, en un seul endroit
    payments.js     encaissement, n° de reçu, paiement de plusieurs mois, annulations tracées
    enrollments.js  inscription, capacité des groupes, remise, désinscription
  routes/           API HTTP : lecture de la requête → appel du service → réponse
  months.js         dates et calcul des mois de l'année scolaire
server/test/        tests automatisés (node:test), chacun sur sa propre base temporaire
```

Lancer les tests (34 tests : paiements, inscriptions, droits d'accès, crèche, calcul des mois) :

```powershell
npm --prefix server test
```

À lancer avant chaque mise en ligne : si un test échoue, ne pas déployer.
