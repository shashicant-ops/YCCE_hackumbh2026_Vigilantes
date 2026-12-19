-- YCCE Campus OS — Complete Relational Database Schema (SQLite / Node built-in)
-- Covers all 14 domain groups with strict referential integrity & auditability

PRAGMA foreign_keys = ON;

-- ============================================================================
-- 1. IDENTITY & RBAC
-- ============================================================================
CREATE TABLE IF NOT EXISTS roles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE, -- 'student', 'faculty', 'hod', 'admin'
  description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS permissions (
  id TEXT PRIMARY KEY,
  role_id TEXT NOT NULL REFERENCES roles(id),
  resource TEXT NOT NULL,
  action TEXT NOT NULL, -- 'read', 'write', 'approve', 'admin'
  scope TEXT NOT NULL DEFAULT 'own', -- 'own', 'assigned', 'department', 'institution'
  UNIQUE(role_id, resource, action)
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role_id TEXT NOT NULL REFERENCES roles(id),
  department_id TEXT,
  avatar_url TEXT,
  phone TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_user_id TEXT REFERENCES users(id),
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  details_json TEXT,
  status TEXT NOT NULL DEFAULT 'SUCCESS', -- 'SUCCESS', 'DENIED', 'FAILED'
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================================
-- 2. ACADEMIC CORE
-- ============================================================================
CREATE TABLE IF NOT EXISTS departments (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  hod_user_id TEXT REFERENCES users(id),
  building TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS semesters (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  academic_year TEXT NOT NULL,
  is_current INTEGER NOT NULL DEFAULT 0,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS student_groups (
  id TEXT PRIMARY KEY,
  department_id TEXT NOT NULL REFERENCES departments(id),
  semester_id TEXT NOT NULL REFERENCES semesters(id),
  name TEXT NOT NULL, -- e.g. 'CSE-A', 'CSE-B', 'IT-A', 'ECE-A'
  size INTEGER NOT NULL DEFAULT 60
);

CREATE TABLE IF NOT EXISTS students (
  student_id TEXT PRIMARY KEY, -- Permanent immutable student ID (e.g. 'YCCE2024CSE001')
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id),
  department_id TEXT NOT NULL REFERENCES departments(id),
  student_group_id TEXT NOT NULL REFERENCES student_groups(id),
  semester_num INTEGER NOT NULL,
  roll_number TEXT NOT NULL UNIQUE,
  cgpa REAL NOT NULL DEFAULT 0.0,
  previous_cgpa REAL NOT NULL DEFAULT 0.0,
  credits_earned INTEGER NOT NULL DEFAULT 0,
  credits_required INTEGER NOT NULL DEFAULT 160,
  active_backlogs INTEGER NOT NULL DEFAULT 0,
  attendance_pct REAL NOT NULL DEFAULT 100.0,
  interests_json TEXT NOT NULL DEFAULT '[]',
  emergency_contact TEXT NOT NULL DEFAULT '+91-98230-11223',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS subjects (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  department_id TEXT NOT NULL REFERENCES departments(id),
  semester_num INTEGER NOT NULL,
  credits INTEGER NOT NULL DEFAULT 4,
  requires_lab INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS attendance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id TEXT NOT NULL REFERENCES students(student_id),
  subject_id TEXT NOT NULL REFERENCES subjects(id),
  total_classes INTEGER NOT NULL DEFAULT 0,
  attended_classes INTEGER NOT NULL DEFAULT 0,
  percentage REAL NOT NULL DEFAULT 0.0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(student_id, subject_id)
);

CREATE TABLE IF NOT EXISTS marks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id TEXT NOT NULL REFERENCES students(student_id),
  subject_id TEXT NOT NULL REFERENCES subjects(id),
  semester_id TEXT NOT NULL REFERENCES semesters(id),
  mse1 REAL NOT NULL DEFAULT 0, -- out of 30
  mse2 REAL NOT NULL DEFAULT 0, -- out of 30
  internal_ta REAL NOT NULL DEFAULT 0, -- out of 20
  ese REAL NOT NULL DEFAULT 0, -- out of 100
  total_pct REAL NOT NULL DEFAULT 0,
  is_backlog INTEGER NOT NULL DEFAULT 0,
  UNIQUE(student_id, subject_id, semester_id)
);

CREATE TABLE IF NOT EXISTS academic_calendar (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  event_type TEXT NOT NULL, -- 'exam', 'holiday', 'deadline', 'academic', 'disruption'
  event_date TEXT NOT NULL,
  description TEXT NOT NULL,
  is_modified INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================================
-- 3. MENTOR ENGINE (Max load <= 20, Historical allocations)
-- ============================================================================
CREATE TABLE IF NOT EXISTS faculty (
  faculty_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id),
  department_id TEXT NOT NULL REFERENCES departments(id),
  designation TEXT NOT NULL,
  expertise_json TEXT NOT NULL DEFAULT '[]',
  is_available INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS mentors (
  mentor_id TEXT PRIMARY KEY,
  faculty_id TEXT NOT NULL UNIQUE REFERENCES faculty(faculty_id),
  department_id TEXT NOT NULL REFERENCES departments(id),
  max_load INTEGER NOT NULL DEFAULT 20 CHECK (max_load <= 20 AND max_load > 0),
  is_eligible INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS mentor_allocations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id TEXT NOT NULL REFERENCES students(student_id),
  mentor_id TEXT NOT NULL REFERENCES mentors(mentor_id),
  allocated_at TEXT NOT NULL DEFAULT (datetime('now')),
  ended_at TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  allocation_reason TEXT NOT NULL DEFAULT 'DETERMINISTIC_BALANCED',
  match_score REAL NOT NULL DEFAULT 0,
  match_reason TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS meetings (
  id TEXT PRIMARY KEY,
  mentor_id TEXT NOT NULL REFERENCES mentors(mentor_id),
  student_id TEXT NOT NULL REFERENCES students(student_id),
  scheduled_at TEXT NOT NULL,
  agenda TEXT NOT NULL,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'scheduled', -- 'scheduled', 'completed', 'cancelled'
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS action_plans (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(student_id),
  mentor_id TEXT NOT NULL REFERENCES mentors(mentor_id),
  title TEXT NOT NULL,
  target_metric TEXT NOT NULL,
  due_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'in_progress', -- 'pending', 'in_progress', 'completed'
  progress_pct INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS escalations (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(student_id),
  mentor_id TEXT NOT NULL REFERENCES mentors(mentor_id),
  escalated_to TEXT NOT NULL, -- 'HOD', 'PARENT', 'BOTH'
  reason TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'high', -- 'medium', 'high', 'critical'
  status TEXT NOT NULL DEFAULT 'open', -- 'open', 'acknowledged', 'resolved'
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================================
-- 4. EARLY WARNING RISK ENGINE
-- ============================================================================
CREATE TABLE IF NOT EXISTS risk_rules (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  signal_key TEXT NOT NULL, -- 'attendance_pct', 'internal_decline', 'cgpa_trend', 'active_backlogs'
  threshold REAL NOT NULL,
  weight REAL NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  version TEXT NOT NULL DEFAULT 'v1.0.0'
);

CREATE TABLE IF NOT EXISTS risk_flags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id TEXT NOT NULL REFERENCES students(student_id),
  risk_level TEXT NOT NULL, -- 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'
  risk_score REAL NOT NULL,
  is_at_risk INTEGER NOT NULL DEFAULT 0,
  triggering_signals_json TEXT NOT NULL, -- exact signals & values that triggered
  calculation_version TEXT NOT NULL,
  computed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ground_truth_labels (
  student_id TEXT PRIMARY KEY REFERENCES students(student_id),
  true_at_risk INTEGER NOT NULL, -- 0 or 1 from independent academic advisor assessment
  cohort_tag TEXT NOT NULL DEFAULT 'SEEDED_COHORT_V1',
  rationale TEXT NOT NULL
);

-- ============================================================================
-- 5. TIMETABLE SCHEDULING & LIVE DISRUPTION REPAIR
-- ============================================================================
CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  building TEXT NOT NULL,
  capacity INTEGER NOT NULL,
  room_type TEXT NOT NULL DEFAULT 'lecture', -- 'lecture', 'lab', 'auditorium'
  is_available INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS timetable_slots (
  id TEXT PRIMARY KEY,
  department_id TEXT NOT NULL REFERENCES departments(id),
  student_group_id TEXT NOT NULL REFERENCES student_groups(id),
  subject_id TEXT NOT NULL REFERENCES subjects(id),
  faculty_id TEXT NOT NULL REFERENCES faculty(faculty_id),
  room_id TEXT NOT NULL REFERENCES rooms(id),
  day_of_week TEXT NOT NULL, -- 'MON', 'TUE', 'WED', 'THU', 'FRI'
  slot_index INTEGER NOT NULL, -- 1..6 (09:00 to 16:00)
  status TEXT NOT NULL DEFAULT 'active', -- 'active', 'repaired', 'unscheduled'
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS outages (
  id TEXT PRIMARY KEY,
  outage_type TEXT NOT NULL, -- 'room', 'faculty'
  target_id TEXT NOT NULL,
  day_of_week TEXT NOT NULL,
  slot_index INTEGER, -- NULL means entire day
  reason TEXT NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================================
-- 6. HOLISTIC GROWTH & CO-CURRICULAR
-- ============================================================================
CREATE TABLE IF NOT EXISTS skills (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(student_id),
  name TEXT NOT NULL,
  proficiency TEXT NOT NULL, -- 'Beginner', 'Intermediate', 'Advanced'
  verified INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS certifications (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(student_id),
  title TEXT NOT NULL,
  issuer TEXT NOT NULL,
  issued_date TEXT NOT NULL,
  credential_url TEXT
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(student_id),
  title TEXT NOT NULL,
  tech_stack TEXT NOT NULL,
  description TEXT NOT NULL,
  repo_url TEXT
);

CREATE TABLE IF NOT EXISTS clubs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  lead_student_id TEXT REFERENCES students(student_id)
);

CREATE TABLE IF NOT EXISTS club_credits (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(student_id),
  club_id TEXT NOT NULL REFERENCES clubs(id),
  credits INTEGER NOT NULL DEFAULT 1,
  semester_id TEXT NOT NULL REFERENCES semesters(id)
);

CREATE TABLE IF NOT EXISTS growth_plans (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(student_id),
  semester_id TEXT NOT NULL REFERENCES semesters(id),
  goals_json TEXT NOT NULL,
  mentor_approved INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================================
-- 7. TRAINING, PLACEMENT & COMPETITIONS
-- ============================================================================
CREATE TABLE IF NOT EXISTS internships (
  id TEXT PRIMARY KEY,
  company TEXT NOT NULL,
  role TEXT NOT NULL,
  stipend TEXT NOT NULL,
  min_cgpa REAL NOT NULL DEFAULT 6.5,
  deadline TEXT NOT NULL,
  skills_required TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS placements (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(student_id),
  readiness_score INTEGER NOT NULL,
  mock_interview_score INTEGER NOT NULL,
  aptitude_score INTEGER NOT NULL,
  resume_verified INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS competitions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL, -- 'hackathon', 'expo', 'workshop', 'competition'
  organizer TEXT NOT NULL,
  event_date TEXT NOT NULL,
  location TEXT NOT NULL,
  prize_pool TEXT
);

CREATE TABLE IF NOT EXISTS applications (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(student_id),
  target_type TEXT NOT NULL, -- 'internship', 'competition'
  target_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'applied', -- 'applied', 'shortlisted', 'selected'
  applied_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================================
-- 8. LEARNING HUB
-- ============================================================================
CREATE TABLE IF NOT EXISTS courses (
  id TEXT PRIMARY KEY,
  subject_id TEXT NOT NULL REFERENCES subjects(id),
  faculty_id TEXT NOT NULL REFERENCES faculty(faculty_id),
  syllabus_summary TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS study_materials (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id),
  title TEXT NOT NULL,
  material_type TEXT NOT NULL, -- 'notes', 'slides', 'braille_ready', 'audio'
  content_text TEXT NOT NULL,
  braille_ready INTEGER NOT NULL DEFAULT 1,
  uploaded_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS assignments (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  due_date TEXT NOT NULL,
  max_marks INTEGER NOT NULL DEFAULT 20,
  created_by TEXT NOT NULL REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS submissions (
  id TEXT PRIMARY KEY,
  assignment_id TEXT NOT NULL REFERENCES assignments(id),
  student_id TEXT NOT NULL REFERENCES students(student_id),
  submission_text TEXT NOT NULL,
  marks_awarded INTEGER,
  submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(assignment_id, student_id)
);

CREATE TABLE IF NOT EXISTS quizzes (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id),
  title TEXT NOT NULL,
  questions_json TEXT NOT NULL,
  total_marks INTEGER NOT NULL DEFAULT 10
);

-- ============================================================================
-- 9. CAMPUS CARE, GOVERNANCE & BUG BOUNTY
-- ============================================================================
CREATE TABLE IF NOT EXISTS grievances (
  id TEXT PRIMARY KEY,
  reporter_user_id TEXT NOT NULL REFERENCES users(id),
  category TEXT NOT NULL, -- 'hostel', 'water', 'wifi', 'maintenance', 'academic'
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  location TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'medium',
  sla_hours INTEGER NOT NULL DEFAULT 24,
  status TEXT NOT NULL DEFAULT 'open', -- 'open', 'in_progress', 'resolved'
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS grievance_updates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  grievance_id TEXT NOT NULL REFERENCES grievances(id),
  updated_by TEXT NOT NULL REFERENCES users(id),
  note TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS leave_requests (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(student_id),
  request_type TEXT NOT NULL, -- 'leave', 'medical', 'bonafide', 'noc'
  reason TEXT NOT NULL,
  from_date TEXT,
  to_date TEXT,
  status TEXT NOT NULL DEFAULT 'pending', -- 'pending', 'approved', 'rejected'
  reviewed_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS suggestions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  category TEXT NOT NULL, -- 'suggestion', 'bug_bounty', 'poll'
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  reward_points INTEGER NOT NULL DEFAULT 0,
  votes INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'submitted',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================================
-- 10. COMMUNICATION & UNIFIED INBOX
-- ============================================================================
CREATE TABLE IF NOT EXISTS announcements (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  category TEXT NOT NULL, -- 'academic', 'timetable_alert', 'placement', 'event', 'emergency'
  target_role TEXT NOT NULL DEFAULT 'all',
  department_id TEXT,
  posted_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  sender_id TEXT NOT NULL REFERENCES users(id),
  recipient_id TEXT NOT NULL REFERENCES users(id),
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  notif_type TEXT NOT NULL, -- 'risk_alert', 'timetable_repair', 'library_due', 'assignment', 'general'
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================================
-- 11. UDAAN ACCESSIBILITY
-- ============================================================================
CREATE TABLE IF NOT EXISTS user_accessibility_preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  voice_enabled INTEGER NOT NULL DEFAULT 0,
  high_contrast INTEGER NOT NULL DEFAULT 0,
  braille_mode INTEGER NOT NULL DEFAULT 0,
  font_scale REAL NOT NULL DEFAULT 1.0,
  preferred_language TEXT NOT NULL DEFAULT 'en-IN',
  caretaker_phone TEXT NOT NULL DEFAULT '+91-98230-99112'
);

CREATE TABLE IF NOT EXISTS accessible_resources (
  id TEXT PRIMARY KEY,
  material_id TEXT REFERENCES study_materials(id),
  title TEXT NOT NULL,
  braille_unicode TEXT NOT NULL,
  audio_summary TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================================
-- 12. DG VAULT, CAMPUS PASS & LIBRARY
-- ============================================================================
CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  doc_type TEXT NOT NULL, -- 'marksheet', 'id_card', 'bonafide', 'certificate', 'campus_pass'
  file_hash TEXT NOT NULL,
  is_private INTEGER NOT NULL DEFAULT 1, -- Private by default!
  verified INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS document_permissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id TEXT NOT NULL REFERENCES documents(id),
  grantee_user_id TEXT NOT NULL REFERENCES users(id),
  permission TEXT NOT NULL DEFAULT 'read',
  granted_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS verification_tokens (
  token TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents(id),
  issued_by TEXT NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL,
  is_revoked INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS library_books (
  id TEXT PRIMARY KEY,
  isbn TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  author TEXT NOT NULL,
  category TEXT NOT NULL,
  is_new_arrival INTEGER NOT NULL DEFAULT 0,
  total_copies INTEGER NOT NULL DEFAULT 3,
  available_copies INTEGER NOT NULL DEFAULT 3
);

CREATE TABLE IF NOT EXISTS library_borrowings (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES library_books(id),
  student_id TEXT NOT NULL REFERENCES students(student_id),
  borrowed_at TEXT NOT NULL,
  due_date TEXT NOT NULL,
  returned_at TEXT,
  fine_amount REAL NOT NULL DEFAULT 0.0,
  reminder_sent INTEGER NOT NULL DEFAULT 0
);

-- ============================================================================
-- 13. CAMPUS CONNECT & CONFIDENTIAL FEEDBACK
-- ============================================================================
CREATE TABLE IF NOT EXISTS communities (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  topic TEXT NOT NULL,
  description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS memberships (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  community_id TEXT NOT NULL REFERENCES communities(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  role TEXT NOT NULL DEFAULT 'member',
  UNIQUE(community_id, user_id)
);

CREATE TABLE IF NOT EXISTS peer_mentorship (
  id TEXT PRIMARY KEY,
  junior_student_id TEXT NOT NULL REFERENCES students(student_id),
  senior_or_faculty_user_id TEXT NOT NULL REFERENCES users(id),
  shared_interest TEXT NOT NULL,
  match_score INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'matched'
);

-- Separated identity & content for Confidential Teaching Feedback
CREATE TABLE IF NOT EXISTS teaching_feedback_identities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id TEXT NOT NULL REFERENCES students(student_id),
  subject_id TEXT NOT NULL REFERENCES subjects(id),
  semester_id TEXT NOT NULL REFERENCES semesters(id),
  submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(student_id, subject_id, semester_id)
);

CREATE TABLE IF NOT EXISTS teaching_feedback (
  id TEXT PRIMARY KEY,
  subject_id TEXT NOT NULL REFERENCES subjects(id),
  faculty_id TEXT NOT NULL REFERENCES faculty(faculty_id),
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  clarity_score INTEGER NOT NULL CHECK (clarity_score BETWEEN 1 AND 5),
  comment TEXT NOT NULL,
  submitted_at TEXT NOT NULL DEFAULT (datetime('now'))
  -- Intentionally NO student_id or identity foreign key!
);

-- ============================================================================
-- 14. LAB EQUIPMENT & UPDATES
-- ============================================================================
CREATE TABLE IF NOT EXISTS equipment (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  lab_name TEXT NOT NULL,
  department_id TEXT NOT NULL REFERENCES departments(id),
  status TEXT NOT NULL DEFAULT 'available', -- 'available', 'booked', 'maintenance'
  specs TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lab_bookings (
  id TEXT PRIMARY KEY,
  equipment_id TEXT NOT NULL REFERENCES equipment(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  slot_date TEXT NOT NULL,
  purpose TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'confirmed'
);

CREATE TABLE IF NOT EXISTS lab_announcements (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  equipment_name TEXT NOT NULL,
  department_id TEXT NOT NULL REFERENCES departments(id),
  details TEXT NOT NULL,
  posted_at TEXT NOT NULL DEFAULT (datetime('now'))
);
