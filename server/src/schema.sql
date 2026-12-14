-- Schéma de la plateforme de gestion d'école privée (modèle algérien)

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  role          TEXT NOT NULL CHECK (role IN ('admin', 'teacher', 'student')),
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  first_name    TEXT NOT NULL,
  last_name     TEXT NOT NULL,
  first_name_ar TEXT,
  last_name_ar  TEXT,
  phone         TEXT,
  email         TEXT,
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Élèves : niveau du système éducatif algérien (1AP..5AP, 1AM..4AM, 1AS..3AS) + filière
CREATE TABLE IF NOT EXISTS students (
  user_id      INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  level        TEXT NOT NULL,
  stream       TEXT,
  school       TEXT,
  birth_date   TEXT,
  parent_name  TEXT,
  parent_phone TEXT,
  notes        TEXT
);

-- Enseignants : part (%) des mensualités encaissées reversée au professeur
CREATE TABLE IF NOT EXISTS teachers (
  user_id       INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  specialty     TEXT,
  share_percent REAL NOT NULL DEFAULT 50
);

CREATE TABLE IF NOT EXISTS subjects (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  name_fr TEXT NOT NULL,
  name_ar TEXT,
  color   TEXT NOT NULL DEFAULT '#2563eb'
);

CREATE TABLE IF NOT EXISTS rooms (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  name     TEXT NOT NULL,
  capacity INTEGER
);

CREATE TABLE IF NOT EXISTS class_groups (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  subject_id  INTEGER NOT NULL REFERENCES subjects(id),
  teacher_id  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  level       TEXT,
  stream      TEXT,
  monthly_fee INTEGER NOT NULL DEFAULT 0,
  capacity    INTEGER,
  room_id     INTEGER REFERENCES rooms(id) ON DELETE SET NULL,
  active      INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS enrollments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id    INTEGER NOT NULL REFERENCES class_groups(id) ON DELETE CASCADE,
  student_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  discount    INTEGER NOT NULL DEFAULT 0,
  active      INTEGER NOT NULL DEFAULT 1,
  enrolled_at TEXT NOT NULL DEFAULT (date('now')),
  UNIQUE (group_id, student_id)
);

-- day : 0 = dimanche ... 6 = samedi (convention JavaScript)
CREATE TABLE IF NOT EXISTS schedule_slots (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id   INTEGER NOT NULL REFERENCES class_groups(id) ON DELETE CASCADE,
  day        INTEGER NOT NULL CHECK (day BETWEEN 0 AND 6),
  start_time TEXT NOT NULL,
  end_time   TEXT NOT NULL,
  room_id    INTEGER REFERENCES rooms(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id INTEGER NOT NULL REFERENCES class_groups(id) ON DELETE CASCADE,
  date     TEXT NOT NULL,
  topic    TEXT,
  UNIQUE (group_id, date)
);

CREATE TABLE IF NOT EXISTS attendance (
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status     TEXT NOT NULL CHECK (status IN ('present', 'absent', 'late', 'excused')),
  PRIMARY KEY (session_id, student_id)
);

CREATE TABLE IF NOT EXISTS assessments (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id  INTEGER NOT NULL REFERENCES class_groups(id) ON DELETE CASCADE,
  title     TEXT NOT NULL,
  date      TEXT NOT NULL,
  max_score REAL NOT NULL DEFAULT 20,
  trimester INTEGER CHECK (trimester IN (1, 2, 3))
);

CREATE TABLE IF NOT EXISTS grades (
  assessment_id INTEGER NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
  student_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  score         REAL,
  comment       TEXT,
  PRIMARY KEY (assessment_id, student_id)
);

-- Mensualités : month au format YYYY-MM, montants en dinars algériens (DA)
-- RESTRICT : un élève ou un groupe qui a des paiements ne peut pas être supprimé (il est archivé).
CREATE TABLE IF NOT EXISTS payments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  group_id    INTEGER NOT NULL REFERENCES class_groups(id) ON DELETE RESTRICT,
  month       TEXT NOT NULL,
  amount      INTEGER NOT NULL CHECK (amount > 0),
  method      TEXT NOT NULL DEFAULT 'cash',
  receipt_no  TEXT UNIQUE,
  note        TEXT,
  recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  paid_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Supports de cours : fichier déposé et/ou lien (YouTube, Drive...)
CREATE TABLE IF NOT EXISTS materials (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id    INTEGER NOT NULL REFERENCES class_groups(id) ON DELETE CASCADE,
  author_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  title       TEXT NOT NULL,
  description TEXT,
  file_name   TEXT,
  file_path   TEXT,
  file_size   INTEGER,
  link        TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS remarks (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  author_id  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  group_id   INTEGER REFERENCES class_groups(id) ON DELETE SET NULL,
  kind       TEXT NOT NULL DEFAULT 'info' CHECK (kind IN ('positive', 'warning', 'info')),
  content    TEXT NOT NULL,
  read_at    TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS messages (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  receiver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content     TEXT NOT NULL,
  read_at     TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- group_id NULL = annonce pour toute l'école
CREATE TABLE IF NOT EXISTS announcements (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  author_id  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  group_id   INTEGER REFERENCES class_groups(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  content    TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_enroll_student ON enrollments(student_id);
CREATE INDEX IF NOT EXISTS idx_slots_group ON schedule_slots(group_id);
CREATE INDEX IF NOT EXISTS idx_payments_month ON payments(month, group_id);
CREATE INDEX IF NOT EXISTS idx_messages_pair ON messages(sender_id, receiver_id);
CREATE INDEX IF NOT EXISTS idx_remarks_student ON remarks(student_id);

-- Paramètres de l'école (clé / valeur), ex. grades_enabled = '1' | '0'
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Versements faits aux enseignants (leur part des mensualités encaissées), par mois de référence
CREATE TABLE IF NOT EXISTS teacher_payouts (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT, -- enseignant payé : archivé, jamais supprimé
  month       TEXT NOT NULL,
  amount      INTEGER NOT NULL CHECK (amount > 0),
  method      TEXT NOT NULL DEFAULT 'cash',
  note        TEXT,
  recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  paid_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_payouts_teacher ON teacher_payouts(teacher_id, month);

-- Paiements annulés : on ne supprime jamais un encaissement sans trace.
-- Copie du paiement d'origine (même id, même n° de reçu) + qui l'a annulé, quand et pourquoi.
-- Noms copiés au moment de l'annulation pour que la trace survive à la suppression d'un élève ou d'un groupe.
CREATE TABLE IF NOT EXISTS cancelled_payments (
  id           INTEGER PRIMARY KEY,
  student_id   INTEGER,
  group_id     INTEGER,
  student_name TEXT,
  group_name   TEXT,
  month        TEXT NOT NULL,
  amount       INTEGER NOT NULL,
  method       TEXT,
  receipt_no   TEXT,
  note         TEXT,
  recorded_by  INTEGER,
  paid_at      TEXT,
  cancelled_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  cancelled_at TEXT NOT NULL DEFAULT (datetime('now')),
  reason       TEXT NOT NULL
);

-- Versements aux enseignants annulés : copie du versement + qui l'a annulé, quand et pourquoi.
CREATE TABLE IF NOT EXISTS cancelled_payouts (
  id           INTEGER PRIMARY KEY,
  teacher_id   INTEGER,
  teacher_name TEXT,
  month        TEXT NOT NULL,
  amount       INTEGER NOT NULL,
  method       TEXT,
  note         TEXT,
  recorded_by  INTEGER,
  paid_at      TEXT,
  cancelled_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  cancelled_at TEXT NOT NULL DEFAULT (datetime('now')),
  reason       TEXT NOT NULL
);

-- Crèche : journée de chaque enfant (pointage + cahier de liaison)
CREATE TABLE IF NOT EXISTS daycare_days (
  child_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date         TEXT NOT NULL,
  arrived_at   TEXT,                -- 'HH:MM'
  left_at      TEXT,
  picked_up_by TEXT,                -- qui est venu chercher l'enfant
  meal         TEXT CHECK (meal IN ('all', 'half', 'little', 'none')),
  nap_from     TEXT,
  nap_to       TEXT,
  mood         TEXT CHECK (mood IN ('happy', 'calm', 'tired', 'upset')),
  note         TEXT,
  updated_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at   TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (child_id, date)
);
