// Données de démonstration (fictives) pour découvrir la plateforme.
import { q, tx } from './db.js';
import { hashPassword } from './users.js';
import { addMonths, currentMonth, schoolYearOf } from './months.js';

const iso = (d) => d.toLocaleString('sv-SE').slice(0, 10);
const addDays = (d, n) => new Date(d.getTime() + n * 86400000);

export function seed() {
  tx(() => {
    const now = new Date();
    const schoolStart = `${schoolYearOf(currentMonth())}-09`; // début de l'année scolaire en cours
    const pwd = { admin: hashPassword('admin123'), teacher: hashPassword('prof123'), student: hashPassword('eleve123') };
    const user = (role, username, first, last, firstAr, lastAr, phone) =>
      Number(
        q.run(
          `INSERT INTO users (role, username, password_hash, first_name, last_name, first_name_ar, last_name_ar, phone)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          role, username, pwd[role], first, last, firstAr, lastAr, phone,
        ).lastInsertRowid,
      );

    const admin = user('admin', 'admin', 'Direction', 'École', 'الإدارة', 'المدرسة', '0550000000');

    // Matières
    const subj = {};
    for (const [key, fr, ar, color] of [
      ['math', 'Mathématiques', 'الرياضيات', '#2563eb'],
      ['phys', 'Physique', 'الفيزياء', '#7c3aed'],
      ['svt', 'Sciences naturelles', 'العلوم الطبيعية', '#16a34a'],
      ['fr', 'Français', 'اللغة الفرنسية', '#db2777'],
      ['en', 'Anglais', 'اللغة الإنجليزية', '#ea580c'],
      ['ar', 'Arabe', 'اللغة العربية', '#0d9488'],
      ['philo', 'Philosophie', 'الفلسفة', '#92400e'],
      ['creche', 'Crèche', 'الحضانة', '#0891b2'],
    ])
      subj[key] = Number(q.run('INSERT INTO subjects (name_fr, name_ar, color) VALUES (?, ?, ?)', fr, ar, color).lastInsertRowid);

    // Salles
    const room = [1, 2, 3, 4].map((n) => Number(q.run('INSERT INTO rooms (name, capacity) VALUES (?, ?)', `Salle ${n}`, n === 4 ? 30 : 20).lastInsertRowid));
    room.push(Number(q.run('INSERT INTO rooms (name, capacity) VALUES (?, ?)', 'Espace crèche', 15).lastInsertRowid));

    // Enseignants
    const teacher = (username, first, last, firstAr, lastAr, specialty, share) => {
      const id = user('teacher', username, first, last, firstAr, lastAr, '0661' + String(Math.floor(Math.random() * 1e6)).padStart(6, '0'));
      q.run('INSERT INTO teachers (user_id, specialty, share_percent) VALUES (?, ?, ?)', id, specialty, share);
      return id;
    };
    const tMath = teacher('k.benali', 'Karim', 'Benali', 'كريم', 'بن علي', 'Mathématiques', 60);
    const tPhys = teacher('s.haddad', 'Samira', 'Haddad', 'سميرة', 'حداد', 'Physique', 60);
    const tFr = teacher('n.meziane', 'Nadia', 'Meziane', 'نادية', 'مزيان', 'Français', 50);
    const tEn = teacher('y.boudiaf', 'Yacine', 'Boudiaf', 'ياسين', 'بوضياف', 'Anglais', 50);
    const tCreche = teacher('f.amrani', 'Fatima', 'Amrani', 'فاطمة', 'عمراني', 'Éducatrice petite enfance', 40);

    // Groupes : [clé, nom, matière, prof, niveau, filière, tarif, capacité, salle, créneaux [jour, début, fin]]
    // Jours : 0 = dimanche ... 5 = vendredi, 6 = samedi
    const groups = {};
    for (const [key, name, s, t, level, stream, fee, cap, r, slots] of [
      ['math3as', 'Maths BAC — Sciences exp.', subj.math, tMath, '3AS', 'se', 3000, 20, room[0], [[6, '09:00', '11:00'], [2, '17:00', '19:00']]],
      ['math4am', 'Maths BEM', subj.math, tMath, '4AM', null, 2000, 20, room[0], [[6, '14:00', '16:00'], [3, '17:00', '18:30']]],
      ['phys3as', 'Physique BAC', subj.phys, tPhys, '3AS', 'se', 3000, 20, room[1], [[5, '09:00', '11:00'], [1, '17:00', '19:00']]],
      ['fr4am', 'Français BEM', subj.fr, tFr, '4AM', null, 1500, 20, room[2], [[6, '11:00', '12:30']]],
      ['en3as', 'Anglais BAC', subj.en, tEn, '3AS', null, 2000, 25, room[3], [[5, '14:00', '15:30']]],
      ['enAdult', 'Anglais conversation (adultes)', subj.en, tEn, 'ADULT', null, 2500, 15, room[3], [[0, '18:00', '19:30'], [2, '18:00', '19:30']]],
      // Section crèche : journée du dimanche au jeudi ; la cantine est une option facturée comme un groupe
      ['crecheG', 'Crèche — Section des Grands (3-4 ans)', subj.creche, tCreche, 'CRG', null, 8000, 15, room[4], [0, 1, 2, 3, 4].map((d) => [d, '08:00', '16:30'])],
      ['cantine', 'Cantine (option crèche)', subj.creche, null, null, null, 2500, null, null, []],
    ]) {
      const id = Number(
        q.run(
          `INSERT INTO class_groups (name, subject_id, teacher_id, level, stream, monthly_fee, capacity, room_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          name, s, t, level, stream, fee, cap, r,
        ).lastInsertRowid,
      );
      for (const [day, start, end] of slots)
        q.run('INSERT INTO schedule_slots (group_id, day, start_time, end_time) VALUES (?, ?, ?, ?)', id, day, start, end);
      groups[key] = { id, fee };
    }

    // Élèves : [identifiant, prénom, nom, prénom ar, nom ar, niveau, filière, lycée/CEM, groupes]
    const students = [
      ['amine.saidi', 'Amine', 'Saidi', 'أمين', 'سعيدي', '3AS', 'se', 'Lycée Emir Abdelkader', ['math3as', 'phys3as', 'en3as']],
      ['lina.kaci', 'Lina', 'Kaci', 'لينا', 'قاسي', '3AS', 'se', 'Lycée Emir Abdelkader', ['math3as', 'phys3as']],
      ['yanis.belkacem', 'Yanis', 'Belkacem', 'يانيس', 'بلقاسم', '3AS', 'm', 'Lycée Ibn Khaldoun', ['math3as', 'en3as']],
      ['sara.mansouri', 'Sara', 'Mansouri', 'سارة', 'منصوري', '3AS', 'se', 'Lycée Ibn Khaldoun', ['phys3as', 'en3as']],
      ['rayan.hamidi', 'Rayan', 'Hamidi', 'ريان', 'حميدي', '4AM', null, 'CEM Larbi Tebessi', ['math4am', 'fr4am']],
      ['ines.cherif', 'Inès', 'Cherif', 'إيناس', 'شريف', '4AM', null, 'CEM Larbi Tebessi', ['math4am', 'fr4am']],
      ['adam.zerrouki', 'Adam', 'Zerrouki', 'آدم', 'زروقي', '4AM', null, 'CEM 1er Novembre', ['math4am']],
      ['meriem.bouzid', 'Meriem', 'Bouzid', 'مريم', 'بوزيد', 'ADULT', null, null, ['enAdult']],
    ];
    const studentIds = {};
    for (const [username, first, last, firstAr, lastAr, level, stream, school, groupKeys] of students) {
      const id = user('student', username, first, last, firstAr, lastAr, '0770' + String(Math.floor(Math.random() * 1e6)).padStart(6, '0'));
      q.run(
        'INSERT INTO students (user_id, level, stream, school, parent_name, parent_phone) VALUES (?, ?, ?, ?, ?, ?)',
        id, level, stream, school, level === 'ADULT' ? null : `M. ${last}`, level === 'ADULT' ? null : '0555' + String(id).padStart(6, '0'),
      );
      // Inscription en début d'année scolaire (Meriem, adulte, s'inscrit un mois plus tard)
      const enrolled = username === 'meriem.bouzid' ? addMonths(schoolStart, 1) : schoolStart;
      for (const k of groupKeys)
        q.run(
          'INSERT INTO enrollments (group_id, student_id, discount, enrolled_at) VALUES (?, ?, ?, ?)',
          groups[k].id, id, username === 'lina.kaci' && k === 'phys3as' ? 500 : 0, `${enrolled}-05`,
        );
      studentIds[username] = { id, groups: groupKeys, enrolled };
    }

    // Enfants de la section crèche : pas de compte de connexion, date de naissance, santé, personnes autorisées
    const ago = (years, months) => iso(new Date(now.getFullYear() - years, now.getMonth() - months, 12));
    for (const [username, first, last, firstAr, lastAr, birth, parent, phone, health, pickup, groupKeys] of [
      ['nour.benmoussa', 'Nour', 'Benmoussa', 'نور', 'بن موسى', ago(3, 4), 'Amina Benmoussa (mère)', '0550123456', null,
        'Mère (Amina) · Père (Karim) · Grand-mère (Fatiha Benmoussa, 0550 98 76 54)', ['crecheG', 'cantine']],
      ['ilyes.djebbar', 'Ilyes', 'Djebbar', 'إلياس', 'جبار', ago(3, 9), 'Sofiane Djebbar (père)', '0661445566',
        'Allergie aux arachides : aucune cacahuète ni pâte à tartiner aux noisettes.', 'Père (Sofiane) · Mère (Lamia)', ['crecheG', 'cantine']],
      ['maria.aitali', 'Maria', 'Ait Ali', 'ماريا', 'آيت علي', ago(4, 1), 'Nadia Ait Ali (mère)', '0770889900',
        'Asthme léger : Ventoline dans le sac (autorisation signée des parents).', 'Mère (Nadia) · Tante (Samia Ait Ali, 0770 11 22 33)', ['crecheG']],
    ]) {
      const id = user('student', username, first, last, firstAr, lastAr, null);
      q.run('UPDATE users SET can_login = 0 WHERE id = ?', id);
      q.run(
        'INSERT INTO students (user_id, level, birth_date, parent_name, parent_phone, health_notes, pickup_persons) VALUES (?, ?, ?, ?, ?, ?, ?)',
        id, 'CRG', birth, parent, phone, health, pickup,
      );
      for (const k of groupKeys)
        q.run('INSERT INTO enrollments (group_id, student_id, enrolled_at) VALUES (?, ?, ?)', groups[k].id, id, `${schoolStart}-05`);
      studentIds[username] = { id, groups: groupKeys, enrolled: schoolStart };
    }
    q.run("INSERT INTO settings (key, value) VALUES ('creche_enabled', '1')");

    // Cahier de liaison : 2 semaines de journées (dimanche → jeudi) + aujourd'hui en cours
    {
      const kids = ['nour.benmoussa', 'ilyes.djebbar', 'maria.aitali'].map((u) => studentIds[u].id);
      const pickups = [['Mère (Amina)', 'Père (Karim)', 'Grand-mère (Fatiha)'], ['Père (Sofiane)', 'Mère (Lamia)'], ['Mère (Nadia)', 'Tante (Samia)']];
      const meals = ['all', 'all', 'half', 'all', 'little'];
      const moods = ['happy', 'calm', 'happy', 'tired', 'happy'];
      const notes = [null, 'A beaucoup aimé la peinture aujourd’hui.', null, 'Un peu fatigué(e) après la sieste.', null, 'A chanté la comptine de la semaine 🎵'];
      const pad = (n) => String(n).padStart(2, '0');
      const day = (child, date, v) =>
        q.run(
          `INSERT INTO daycare_days (child_id, date, arrived_at, left_at, picked_up_by, meal, nap_from, nap_to, mood, note, updated_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          child, date, v.arrived_at, v.left_at ?? null, v.picked_up_by ?? null, v.meal ?? null, v.nap_from ?? null, v.nap_to ?? null, v.mood ?? null, v.note ?? null, tCreche,
        );
      let k = 0;
      for (let back = 14; back >= 1; back--) {
        const d = addDays(now, -back);
        if (d.getDay() > 4) continue; // vendredi, samedi : crèche fermée
        kids.forEach((child, i) => {
          k++;
          if ((back + i) % 11 === 0) return; // une absence de temps en temps
          day(child, iso(d), {
            arrived_at: `08:${pad(5 + ((k * 7) % 40))}`,
            left_at: `16:${pad((k * 11) % 45)}`,
            picked_up_by: pickups[i][k % pickups[i].length],
            meal: meals[k % meals.length],
            nap_from: '12:45',
            nap_to: `14:${pad(5 + ((k * 13) % 40))}`,
            mood: moods[k % moods.length],
            note: notes[k % notes.length],
          });
        });
      }
      // Aujourd'hui : Nour est arrivée et a déjeuné, Ilyes est arrivé, Maria pas encore
      day(kids[0], iso(now), { arrived_at: '08:05', meal: 'all', mood: 'happy', note: 'Très contente de retrouver ses amis.' });
      day(kids[1], iso(now), { arrived_at: '08:20' });
    }


    // Paiements : tous les mois passés réglés (sauf quelques oublis réalistes), ce mois-ci une partie seulement.
    const thisMonth = iso(now).slice(0, 7);
    let n = 0;
    const pay = (sid, gkey, month, amount, method) => {
      const id = Number(
        q.run(
          'INSERT INTO payments (student_id, group_id, month, amount, method, recorded_by, paid_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          sid, groups[gkey].id, month, amount, method, admin, `${month}-0${1 + (n++ % 8)} 10:00:00`,
        ).lastInsertRowid,
      );
      q.run('UPDATE payments SET receipt_no = ? WHERE id = ?', `R${month.replace('-', '')}-${String(id).padStart(5, '0')}`, id);
    };
    for (const [username, s] of Object.entries(studentIds))
      for (const k of s.groups) {
        const fee = groups[k].fee - (username === 'lina.kaci' && k === 'phys3as' ? 500 : 0);
        for (let m = s.enrolled; m < thisMonth; m = addMonths(m, 1)) {
          // Oublis : Adam n'a pas payé le 2e mois, Yanis non plus pour l'anglais
          const second = addMonths(schoolStart, 1);
          if (m === second && (username === 'adam.zerrouki' || (username === 'yanis.belkacem' && k === 'en3as'))) continue;
          pay(s.id, k, m, fee, n % 3 === 0 ? 'baridimob' : 'cash');
        }
        if (['amine.saidi', 'rayan.hamidi', 'meriem.bouzid', 'nour.benmoussa'].includes(username)) pay(s.id, k, thisMonth, fee, 'cash');
        if (username === 'sara.mansouri' && k === 'phys3as') pay(s.id, k, thisMonth, 1500, 'ccp');
      }

    // Séances passées avec appel, sur les 3 dernières semaines
    for (const [key, g] of Object.entries(groups)) {
      const slots = q.all('SELECT day FROM schedule_slots WHERE group_id = ?', g.id).map((s) => s.day);
      const members = Object.values(studentIds).filter((s) => s.groups.includes(key));
      for (let back = 21; back >= 1; back--) {
        const d = addDays(now, -back);
        if (!slots.includes(d.getDay())) continue;
        const sessionId = Number(q.run('INSERT INTO sessions (group_id, date, topic) VALUES (?, ?, ?)', g.id, iso(d), null).lastInsertRowid);
        members.forEach((m, i) => {
          const status = (back + i) % 9 === 0 ? 'absent' : (back + i) % 7 === 0 ? 'late' : 'present';
          q.run('INSERT INTO attendance (session_id, student_id, status) VALUES (?, ?, ?)', sessionId, m.id, status);
        });
      }
    }

    // Évaluations et notes
    const assess = (gkey, title, daysAgo, scores) => {
      const aid = Number(
        q.run('INSERT INTO assessments (group_id, title, date, max_score, trimester) VALUES (?, ?, ?, 20, 1)', groups[gkey].id, title, iso(addDays(now, -daysAgo))).lastInsertRowid,
      );
      for (const [username, score, comment] of scores)
        q.run('INSERT INTO grades (assessment_id, student_id, score, comment) VALUES (?, ?, ?, ?)', aid, studentIds[username].id, score, comment);
    };
    assess('math3as', 'Test — Suites numériques', 14, [['amine.saidi', 15.5, 'Bon travail'], ['lina.kaci', 12, null], ['yanis.belkacem', 17, 'Excellent']]);
    assess('math3as', 'Devoir — Fonctions exponentielles', 4, [['amine.saidi', 13, null], ['lina.kaci', 9.5, 'Revoir les limites'], ['yanis.belkacem', 16, null]]);
    assess('phys3as', 'Test — Évolution temporelle', 10, [['amine.saidi', 14, null], ['lina.kaci', 11, null], ['sara.mansouri', 16.5, 'Très bien']]);
    assess('math4am', 'Examen blanc BEM', 7, [['rayan.hamidi', 14, null], ['ines.cherif', 17.5, 'Bravo'], ['adam.zerrouki', 8, 'Doit travailler davantage']]);

    // Supports de cours (liens)
    const material = (gkey, author, title, description, link, daysAgo) =>
      q.run(
        "INSERT INTO materials (group_id, author_id, title, description, link, created_at) VALUES (?, ?, ?, ?, ?, datetime('now', ?))",
        groups[gkey].id, author, title, description, link, `-${daysAgo} days`,
      );
    material('math3as', tMath, 'Série d’exercices — Suites', 'À préparer pour la prochaine séance (exercices 1 à 6).', 'https://www.example.com/serie-suites', 9);
    material('math3as', tMath, 'Résumé — Fonction logarithme', 'Fiche de synthèse pour le BAC.', 'https://www.example.com/resume-ln', 2);
    material('phys3as', tPhys, 'Vidéo — Dipôle RC', 'Explication de la charge d’un condensateur.', 'https://www.example.com/video-rc', 5);
    material('math4am', tMath, 'Sujets BEM des années précédentes', null, 'https://www.example.com/sujets-bem', 3);

    // Remarques des professeurs
    const remark = (author, username, gkey, kind, content, daysAgo, read) =>
      q.run(
        `INSERT INTO remarks (author_id, student_id, group_id, kind, content, created_at, read_at)
         VALUES (?, ?, ?, ?, ?, datetime('now', ?), ?)`,
        author, studentIds[username].id, groups[gkey].id, kind, content, `-${daysAgo} days`, read ? iso(now) : null,
      );
    remark(tMath, 'amine.saidi', 'math3as', 'positive', 'Très bonne participation en classe, continue ainsi !', 6, true);
    remark(tPhys, 'amine.saidi', 'phys3as', 'warning', 'Deux exercices non rendus cette semaine. Attention au rythme avant le BAC.', 2, false);
    remark(tMath, 'lina.kaci', 'math3as', 'info', 'Je conseille de refaire la série sur les limites avant le prochain devoir.', 3, false);
    remark(tMath, 'adam.zerrouki', 'math4am', 'warning', 'Résultats en baisse, merci de venir me voir après la séance.', 1, false);

    // Messages
    const msg = (from, to, content, minutesAgo, read) =>
      q.run(
        "INSERT INTO messages (sender_id, receiver_id, content, created_at, read_at) VALUES (?, ?, ?, datetime('now', ?), ?)",
        from, to, content, `-${minutesAgo} minutes`, read ? iso(now) : null,
      );
    const amine = studentIds['amine.saidi'].id;
    msg(amine, tMath, 'Bonjour Monsieur, je n’ai pas compris l’exercice 4 de la série sur les suites.', 300, true);
    msg(tMath, amine, 'Bonjour Amine, il faut d’abord montrer que la suite est géométrique. On le reverra samedi.', 280, false);
    msg(studentIds['lina.kaci'].id, tPhys, 'Madame, est-ce que le test portera aussi sur le dipôle RL ?', 90, false);

    // Annonces
    q.run(
      "INSERT INTO announcements (author_id, group_id, title, content, created_at) VALUES (?, NULL, ?, ?, datetime('now', '-3 days'))",
      admin, 'Examens blancs BAC & BEM', 'Les examens blancs auront lieu pendant les vacances d’hiver. Le planning sera affiché à l’accueil.',
    );
    q.run(
      "INSERT INTO announcements (author_id, group_id, title, content, created_at) VALUES (?, ?, ?, ?, datetime('now', '-1 days'))",
      tMath, groups.math3as.id, 'Séance de rattrapage', 'Une séance supplémentaire est prévue vendredi à 16h en Salle 1.',
    );
  });
}
