import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";

function hashPassword(pw: string): string {
  return crypto.createHash("sha256").update(pw).digest("hex");
}

export function seedDatabase(db: DatabaseSync, force = false): { seeded: boolean; studentCount: number } {
  const existing = db.prepare("SELECT COUNT(*) as c FROM roles").get() as { c: number };
  if (existing.c > 0 && !force) {
    const sc = db.prepare("SELECT COUNT(*) as c FROM students").get() as { c: number };
    return { seeded: false, studentCount: sc.c };
  }

  if (force) {
    db.exec(`
      PRAGMA foreign_keys = OFF;
      DELETE FROM audit_logs;
      DELETE FROM lab_bookings;
      DELETE FROM lab_announcements;
      DELETE FROM equipment;
      DELETE FROM teaching_feedback;
      DELETE FROM teaching_feedback_identities;
      DELETE FROM peer_mentorship;
      DELETE FROM memberships;
      DELETE FROM communities;
      DELETE FROM library_borrowings;
      DELETE FROM library_books;
      DELETE FROM verification_tokens;
      DELETE FROM document_permissions;
      DELETE FROM documents;
      DELETE FROM accessible_resources;
      DELETE FROM user_accessibility_preferences;
      DELETE FROM notifications;
      DELETE FROM messages;
      DELETE FROM announcements;
      DELETE FROM suggestions;
      DELETE FROM leave_requests;
      DELETE FROM grievance_updates;
      DELETE FROM grievances;
      DELETE FROM quizzes;
      DELETE FROM submissions;
      DELETE FROM assignments;
      DELETE FROM study_materials;
      DELETE FROM courses;
      DELETE FROM applications;
      DELETE FROM competitions;
      DELETE FROM placements;
      DELETE FROM internships;
      DELETE FROM growth_plans;
      DELETE FROM club_credits;
      DELETE FROM clubs;
      DELETE FROM projects;
      DELETE FROM certifications;
      DELETE FROM skills;
      DELETE FROM outages;
      DELETE FROM timetable_slots;
      DELETE FROM rooms;
      DELETE FROM ground_truth_labels;
      DELETE FROM risk_flags;
      DELETE FROM risk_rules;
      DELETE FROM escalations;
      DELETE FROM action_plans;
      DELETE FROM meetings;
      DELETE FROM mentor_allocations;
      DELETE FROM mentors;
      DELETE FROM faculty;
      DELETE FROM academic_calendar;
      DELETE FROM marks;
      DELETE FROM attendance;
      DELETE FROM subjects;
      DELETE FROM students;
      DELETE FROM student_groups;
      DELETE FROM semesters;
      DELETE FROM departments;
      DELETE FROM users;
      DELETE FROM permissions;
      DELETE FROM roles;
      PRAGMA foreign_keys = ON;
    `);
  }

  const pwHash = hashPassword("ycce2026");

  // 1. Roles & Permissions
  const insertRole = db.prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)");
  insertRole.run("role_student", "student", "Student with access to own academic, vault, growth, and campus care records");
  insertRole.run("role_faculty", "faculty", "Faculty Mentor with access to assigned mentees and course materials");
  insertRole.run("role_hod", "hod", "Head of Department with department-wide analytics, escalations, and grievances");
  insertRole.run("role_admin", "admin", "Admin & Training/Placement Officer with institution-wide governance");

  const insertPerm = db.prepare("INSERT INTO permissions (id, role_id, resource, action, scope) VALUES (?, ?, ?, ?, ?)");
  const perms: Array<[string, string, string, string, string]> = [
    ["p1", "role_student", "student_record", "read", "own"],
    ["p2", "role_student", "documents", "read", "own"],
    ["p3", "role_student", "assignments", "write", "own"],
    ["p4", "role_faculty", "mentees", "read", "assigned"],
    ["p5", "role_faculty", "mentees", "write", "assigned"],
    ["p6", "role_faculty", "courses", "write", "assigned"],
    ["p7", "role_hod", "department_analytics", "read", "department"],
    ["p8", "role_hod", "escalations", "approve", "department"],
    ["p9", "role_hod", "grievances", "write", "department"],
    ["p10", "role_admin", "institution_analytics", "read", "institution"],
    ["p11", "role_admin", "timetable", "admin", "institution"],
    ["p12", "role_admin", "mentor_allocation", "admin", "institution"],
    ["p13", "role_admin", "placements", "admin", "institution"],
  ];
  for (const p of perms) insertPerm.run(...p);

  // 2. Departments & Semesters
  const insertDept = db.prepare("INSERT INTO departments (id, code, name, building) VALUES (?, ?, ?, ?)");
  insertDept.run("dept_cse", "CSE", "Computer Science & Engineering", "Main Academic Block A");
  insertDept.run("dept_it", "IT", "Information Technology", "IT & Innovation Wing B");
  insertDept.run("dept_ece", "ECE", "Electronics & Communication", "Electronics Block C");

  db.prepare("INSERT INTO semesters (id, name, academic_year, is_current, start_date, end_date) VALUES (?, ?, ?, ?, ?, ?)").run(
    "sem_2026_even",
    "Even Semester 2026",
    "2025-26",
    1,
    "2026-01-05",
    "2026-05-25"
  );

  // 3. Student Groups
  const insertGroup = db.prepare("INSERT INTO student_groups (id, department_id, semester_id, name, size) VALUES (?, ?, ?, ?, ?)");
  insertGroup.run("grp_cse_a", "dept_cse", "sem_2026_even", "CSE-A", 60);
  insertGroup.run("grp_cse_b", "dept_cse", "sem_2026_even", "CSE-B", 60);
  insertGroup.run("grp_it_a", "dept_it", "sem_2026_even", "IT-A", 60);
  insertGroup.run("grp_ece_a", "dept_ece", "sem_2026_even", "ECE-A", 60);

  // 4. Users (Admin, HODs, Faculty, Students)
  const insertUser = db.prepare(
    "INSERT INTO users (id, email, password_hash, full_name, role_id, department_id, phone) VALUES (?, ?, ?, ?, ?, ?, ?)"
  );

  // Admin / T&P
  insertUser.run("usr_admin_1", "tnp.admin@ycce.edu", pwHash, "Dr. Rajeshwari Deshpande (T&P / Admin)", "role_admin", null, "+91-98230-00001");

  // HODs
  insertUser.run("usr_hod_cse", "dr.kulkarni@ycce.edu", pwHash, "Dr. Arvind Kulkarni (HOD CSE)", "role_hod", "dept_cse", "+91-98230-00010");
  insertUser.run("usr_hod_it", "hod.it@ycce.edu", pwHash, "Dr. Meera Joshi (HOD IT)", "role_hod", "dept_it", "+91-98230-00011");
  insertUser.run("usr_hod_ece", "hod.ece@ycce.edu", pwHash, "Dr. Suresh Patil (HOD ECE)", "role_hod", "dept_ece", "+91-98230-00012");

  db.prepare("UPDATE departments SET hod_user_id = ? WHERE id = ?").run("usr_hod_cse", "dept_cse");
  db.prepare("UPDATE departments SET hod_user_id = ? WHERE id = ?").run("usr_hod_it", "dept_it");
  db.prepare("UPDATE departments SET hod_user_id = ? WHERE id = ?").run("usr_hod_ece", "dept_ece");

  // Faculty & Mentors
  const facultySeed = [
    { uid: "usr_fac_1", fid: "FAC_CSE_01", mid: "MENTOR_CSE_01", email: "priya.deshmukh@ycce.edu", name: "Prof. Priya Deshmukh", dept: "dept_cse", desig: "Associate Professor", exp: ["AI/ML", "Data Structures", "Cloud Computing"] },
    { uid: "usr_fac_2", fid: "FAC_CSE_02", mid: "MENTOR_CSE_02", email: "vikram.joshi@ycce.edu", name: "Prof. Vikram Joshi", dept: "dept_cse", desig: "Assistant Professor", exp: ["Operating Systems", "Distributed Systems", "Cybersecurity"] },
    { uid: "usr_fac_3", fid: "FAC_CSE_03", mid: null, email: "neha.kale@ycce.edu", name: "Prof. Neha Kale", dept: "dept_cse", desig: "Assistant Professor", exp: ["Database Systems", "Compiler Design"] },
    { uid: "usr_fac_4", fid: "FAC_IT_01", mid: "MENTOR_IT_01", email: "anita.rao@ycce.edu", name: "Prof. Anita Rao", dept: "dept_it", desig: "Associate Professor", exp: ["Web Engineering", "Full-Stack", "DevOps"] },
    { uid: "usr_fac_5", fid: "FAC_IT_02", mid: "MENTOR_IT_02", email: "sandeep.more@ycce.edu", name: "Prof. Sandeep More", dept: "dept_it", desig: "Assistant Professor", exp: ["Computer Networks", "IoT"] },
    { uid: "usr_fac_6", fid: "FAC_ECE_01", mid: "MENTOR_ECE_01", email: "kavita.nair@ycce.edu", name: "Prof. Kavita Nair", dept: "dept_ece", desig: "Associate Professor", exp: ["VLSI", "Embedded Systems", "Signal Processing"] },
  ];

  const insertFaculty = db.prepare(
    "INSERT INTO faculty (faculty_id, user_id, department_id, designation, expertise_json, is_available) VALUES (?, ?, ?, ?, ?, 1)"
  );
  const insertMentor = db.prepare(
    "INSERT INTO mentors (mentor_id, faculty_id, department_id, max_load, is_eligible) VALUES (?, ?, ?, 20, 1)"
  );

  for (const f of facultySeed) {
    insertUser.run(f.uid, f.email, pwHash, f.name, "role_faculty", f.dept, "+91-98230-10000");
    insertFaculty.run(f.fid, f.uid, f.dept, f.desig, JSON.stringify(f.exp));
    if (f.mid) {
      insertMentor.run(f.mid, f.fid, f.dept);
    }
  }

  // 5. Subjects
  const subjectsSeed = [
    { id: "sub_cs301", code: "CS301", name: "Design & Analysis of Algorithms", dept: "dept_cse", sem: 6, credits: 4, lab: 0 },
    { id: "sub_cs302", code: "CS302", name: "Machine Learning & AI", dept: "dept_cse", sem: 6, credits: 4, lab: 1 },
    { id: "sub_cs303", code: "CS303", name: "Operating Systems", dept: "dept_cse", sem: 6, credits: 4, lab: 1 },
    { id: "sub_cs304", code: "CS304", name: "Database Management Systems", dept: "dept_cse", sem: 6, credits: 3, lab: 0 },
    { id: "sub_it301", code: "IT301", name: "Full-Stack Web Engineering", dept: "dept_it", sem: 6, credits: 4, lab: 1 },
    { id: "sub_it302", code: "IT302", name: "Computer Networks & Security", dept: "dept_it", sem: 6, credits: 4, lab: 0 },
    { id: "sub_ec301", code: "EC301", name: "VLSI Design", dept: "dept_ece", sem: 6, credits: 4, lab: 1 },
    { id: "sub_ec302", code: "EC302", name: "Embedded Systems & IoT", dept: "dept_ece", sem: 6, credits: 4, lab: 0 },
  ];
  const insertSub = db.prepare(
    "INSERT INTO subjects (id, code, name, department_id, semester_num, credits, requires_lab) VALUES (?, ?, ?, ?, ?, ?, ?)"
  );
  for (const s of subjectsSeed) {
    insertSub.run(s.id, s.code, s.name, s.dept, s.sem, s.credits, s.lab);
  }

  // 6. Seed 45 Students across CSE (22), IT (12), ECE (11)
  const firstNames = [
    "Aarav", "Rohan", "Ananya", "Ishita", "Kabir", "Diya", "Vihaan", "Sanya", "Arjun", "Meera",
    "Aditya", "Nisha", "Pranav", "Tanvi", "Siddharth", "Riya", "Karan", "Pooja", "Harsh", "Sneha",
    "Omkar", "Shruti", "Yash", "Aditi", "Manav", "Kritika", "Dev", "Swati", "Nikhil", "Sakshi",
    "Tejas", "Gauri", "Varun", "Pallavi", "Kunal", "Bhavna", "Akash", "Mrunal", "Saurabh", "Aishwarya",
    "Vivek", "Komal", "Rajat", "Prachi", "Chinmay"
  ];
  const lastNames = [
    "Sharma", "Verma", "Desai", "Kulkarni", "Patil", "Joshi", "Rao", "Nair", "Gokhale", "Bhat",
    "Choudhary", "Kamble", "Pawar", "Shinde", "Sawant"
  ];

  const insertStudent = db.prepare(
    `INSERT INTO students (
      student_id, user_id, department_id, student_group_id, semester_num, roll_number,
      cgpa, previous_cgpa, credits_earned, credits_required, active_backlogs, attendance_pct, interests_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 160, ?, ?, ?)`
  );
  const insertAttendance = db.prepare(
    "INSERT INTO attendance (student_id, subject_id, total_classes, attended_classes, percentage) VALUES (?, ?, ?, ?, ?)"
  );
  const insertMarks = db.prepare(
    `INSERT INTO marks (student_id, subject_id, semester_id, mse1, mse2, internal_ta, ese, total_pct, is_backlog)
     VALUES (?, ?, 'sem_2026_even', ?, ?, ?, ?, ?, ?)`
  );
  const insertGT = db.prepare(
    "INSERT INTO ground_truth_labels (student_id, true_at_risk, cohort_tag, rationale) VALUES (?, ?, 'SEEDED_COHORT_V1', ?)"
  );

  const interestPools = [
    ["AI/ML", "Hackathons", "Python"],
    ["Web Engineering", "Cloud Computing", "Open Source"],
    ["Cybersecurity", "Linux", "CTF"],
    ["Embedded Systems", "IoT", "Robotics"],
    ["Data Science", "Competitive Programming", "Backend"],
  ];

  for (let i = 0; i < 45; i++) {
    const num = String(i + 1).padStart(3, "0");
    let dept = "dept_cse";
    let deptCode = "CSE";
    let grp = i < 11 ? "grp_cse_a" : "grp_cse_b";
    if (i >= 22 && i < 34) {
      dept = "dept_it";
      deptCode = "IT";
      grp = "grp_it_a";
    } else if (i >= 34) {
      dept = "dept_ece";
      deptCode = "ECE";
      grp = "grp_ece_a";
    }

    const uid = `usr_stu_${num}`;
    const sid = `YCCE2024${deptCode}${num}`;
    const fname = firstNames[i % firstNames.length];
    const lname = lastNames[i % lastNames.length];
    const fullName = `${fname} ${lname}`;
    const email = i === 0 ? "aarav.sharma@ycce.edu" : i === 1 ? "rohan.verma@ycce.edu" : `${fname.toLowerCase()}.${lname.toLowerCase()}${num}@ycce.edu`;

    insertUser.run(uid, email, pwHash, fullName, "role_student", dept, `+91-98231-${String(10000 + i)}`);

    // Design realistic cohort: ~12 at-risk students with varied patterns, ~33 healthy students
    // Ground truth is determined by holistic academic advisor label (not identical to a single threshold)
    const isAtRiskPattern = i === 1 || i === 4 || i === 9 || i === 14 || i === 19 || i === 23 || i === 27 || i === 31 || i === 35 || i === 39 || i === 42 || i === 44;
    const isBorderlineHealthy = i === 7 || i === 25; // e.g., 74% attendance but strong CGPA 8.4 & 0 backlogs -> advisor marked NOT at-risk

    let attPct = 86 + (i % 12);
    let cgpa = 8.1 + ((i % 15) * 0.1);
    let prevCgpa = cgpa - 0.1;
    let backlogs = 0;
    let mse1 = 23 + (i % 6);
    let mse2 = 24 + (i % 5);
    let groundTruth = 0;
    let rationale = "Consistent attendance and academic progression";

    if (isAtRiskPattern) {
      attPct = 56 + (i % 16); // 56% - 71%
      prevCgpa = 7.2 + (i % 3) * 0.2;
      cgpa = Number((prevCgpa - 0.85 - (i % 2) * 0.3).toFixed(2));
      backlogs = (i % 3) + 1;
      mse1 = 18;
      mse2 = 10 + (i % 4); // significant internal decline
      groundTruth = 1;
      rationale = "Advisor flagged: compounding attendance deficit, internal decline, and active backlogs";
    } else if (isBorderlineHealthy) {
      attPct = 74.0;
      cgpa = 8.45;
      prevCgpa = 8.40;
      backlogs = 0;
      mse1 = 25;
      mse2 = 26;
      groundTruth = 0;
      rationale = "Advisor cleared: minor medical leave dipped attendance to 74%, strong academic scores";
    }

    cgpa = Number(Math.min(9.9, Math.max(4.5, cgpa)).toFixed(2));
    prevCgpa = Number(Math.min(9.9, Math.max(4.5, prevCgpa)).toFixed(2));

    insertStudent.run(
      sid,
      uid,
      dept,
      grp,
      6,
      `24${deptCode}${num}`,
      cgpa,
      prevCgpa,
      112 - backlogs * 4,
      backlogs,
      attPct,
      JSON.stringify(interestPools[i % interestPools.length])
    );

    insertGT.run(sid, groundTruth, rationale);

    // Subject-level attendance & marks
    const deptSubs = subjectsSeed.filter((s) => s.dept === dept);
    for (const sub of deptSubs) {
      const totalCls = 40;
      const attended = Math.round((attPct / 100) * totalCls);
      insertAttendance.run(sid, sub.id, totalCls, attended, attPct);

      const ta = isAtRiskPattern ? 10 : 17;
      const ese = isAtRiskPattern ? 34 : 74;
      const totalPct = Number((((mse1 + mse2) / 2 + ta + ese) / 150 * 100).toFixed(1));
      insertMarks.run(sid, sub.id, mse1, mse2, ta, ese, totalPct, isAtRiskPattern && sub === deptSubs[0] ? 1 : 0);
    }

    // Placement readiness record
    db.prepare(
      "INSERT INTO placements (id, student_id, readiness_score, mock_interview_score, aptitude_score, resume_verified) VALUES (?, ?, ?, ?, ?, ?)"
    ).run(
      `plc_${num}`,
      sid,
      isAtRiskPattern ? 48 : 82 + (i % 15),
      isAtRiskPattern ? 45 : 78 + (i % 18),
      isAtRiskPattern ? 52 : 84 + (i % 14),
      isAtRiskPattern ? 0 : 1
    );
  }

  // 7. Rooms
  const roomsSeed = [
    { id: "rm_a101", code: "A-101", building: "Block A", cap: 70, type: "lecture" },
    { id: "rm_a102", code: "A-102", building: "Block A", cap: 70, type: "lecture" },
    { id: "rm_a201", code: "A-201-LAB", building: "Block A", cap: 65, type: "lab" },
    { id: "rm_b101", code: "B-101", building: "Block B", cap: 70, type: "lecture" },
    { id: "rm_b201", code: "B-201-LAB", building: "Block B", cap: 65, type: "lab" },
    { id: "rm_c101", code: "C-101", building: "Block C", cap: 70, type: "lecture" },
    { id: "rm_c201", code: "C-201-LAB", building: "Block C", cap: 65, type: "lab" },
    { id: "rm_aud1", code: "AUD-MAIN", building: "Central Block", cap: 120, type: "lecture" },
  ];
  const insertRoom = db.prepare("INSERT INTO rooms (id, code, building, capacity, room_type, is_available) VALUES (?, ?, ?, ?, ?, 1)");
  for (const r of roomsSeed) insertRoom.run(r.id, r.code, r.building, r.cap, r.type);

  // 8. Risk Rules
  const insertRule = db.prepare("INSERT INTO risk_rules (id, name, signal_key, threshold, weight, is_active, version) VALUES (?, ?, ?, ?, ?, 1, 'v1.0.0')");
  insertRule.run("rule_att", "Attendance Deficit (<75%)", "attendance_pct", 75.0, 0.35);
  insertRule.run("rule_int", "Internal Marks Decline (MSE2 < MSE1 - 4)", "internal_decline", 4.0, 0.25);
  insertRule.run("rule_cgpa", "CGPA Downward Trend (Drop >= 0.4)", "cgpa_trend", 0.4, 0.20);
  insertRule.run("rule_back", "Active Backlogs (>= 1)", "active_backlogs", 1.0, 0.20);

  // 9. Courses, Study Materials (with Braille-ready), Assignments, Quizzes
  db.prepare("INSERT INTO courses (id, subject_id, faculty_id, syllabus_summary) VALUES (?, ?, ?, ?)").run(
    "crs_cs302",
    "sub_cs302",
    "FAC_CSE_01",
    "Supervised & Unsupervised Learning, Neural Networks, Model Evaluation, Fairness & Explainability."
  );
  db.prepare("INSERT INTO courses (id, subject_id, faculty_id, syllabus_summary) VALUES (?, ?, ?, ?)").run(
    "crs_cs303",
    "sub_cs303",
    "FAC_CSE_02",
    "Process Scheduling, Deadlocks, Virtual Memory, File Systems & Distributed Consensus."
  );

  db.prepare(
    "INSERT INTO study_materials (id, course_id, title, material_type, content_text, braille_ready, uploaded_by) VALUES (?, ?, ?, ?, ?, 1, ?)"
  ).run(
    "mat_1",
    "crs_cs302",
    "Unit 3: Gradient Descent & Backpropagation Notes",
    "braille_ready",
    "Gradient descent minimizes the loss function by iteratively moving in the direction of steepest descent defined by the negative gradient.",
    "usr_fac_1"
  );
  db.prepare(
    "INSERT INTO study_materials (id, course_id, title, material_type, content_text, braille_ready, uploaded_by) VALUES (?, ?, ?, ?, ?, 1, ?)"
  ).run(
    "mat_2",
    "crs_cs303",
    "Unit 2: Deadlock Prevention & Banker's Algorithm",
    "notes",
    "Banker's algorithm tests for safety by simulating the allocation of predetermined maximum possible amounts of all resources.",
    "usr_fac_2"
  );

  db.prepare(
    "INSERT INTO assignments (id, course_id, title, description, due_date, max_marks, created_by) VALUES (?, ?, ?, ?, ?, 20, ?)"
  ).run(
    "asg_1",
    "crs_cs302",
    "Implement Logistic Regression from Scratch",
    "Build binary classification using NumPy without sklearn and submit accuracy report.",
    "2026-12-26",
    "usr_fac_1"
  );
  db.prepare(
    "INSERT INTO assignments (id, course_id, title, description, due_date, max_marks, created_by) VALUES (?, ?, ?, ?, ?, 20, ?)"
  ).run(
    "asg_2",
    "crs_cs303",
    "CPU Scheduler Simulation (FCFS & Round Robin)",
    "Simulate turnaround and waiting times for 10 processes.",
    "2026-12-29",
    "usr_fac_2"
  );

  db.prepare(
    "INSERT INTO quizzes (id, course_id, title, questions_json, total_marks) VALUES (?, ?, ?, ?, 10)"
  ).run(
    "quiz_1",
    "crs_cs302",
    "ML Foundations Quick Check",
    JSON.stringify([
      { q: "Which metric balances precision and recall?", options: ["Accuracy", "F1 Score", "MAE", "MSE"], answer: 1 },
      { q: "What prevents overfitting in linear models?", options: ["L2 Regularization", "Higher learning rate", "Removing bias", "Zero epochs"], answer: 0 },
    ])
  );

  // 10. Holistic Growth for Demo Student Aarav (YCCE2024CSE001)
  db.prepare("INSERT INTO skills (id, student_id, name, proficiency, verified) VALUES (?, ?, ?, ?, 1)").run("sk_1", "YCCE2024CSE001", "TypeScript & Next.js", "Advanced");
  db.prepare("INSERT INTO skills (id, student_id, name, proficiency, verified) VALUES (?, ?, ?, ?, 1)").run("sk_2", "YCCE2024CSE001", "Python & PyTorch", "Intermediate");
  db.prepare("INSERT INTO certifications (id, student_id, title, issuer, issued_date, credential_url) VALUES (?, ?, ?, ?, ?, ?)").run(
    "cert_1", "YCCE2024CSE001", "AWS Cloud Practitioner", "Amazon Web Services", "2026-08-14", "https://aws.amazon.com/verification"
  );
  db.prepare("INSERT INTO projects (id, student_id, title, tech_stack, description, repo_url) VALUES (?, ?, ?, ?, ?, ?)").run(
    "proj_1", "YCCE2024CSE001", "Udaan Voice Campus Navigator", "Next.js, Sarvam AI, Braille Unicode", "Accessible voice-first ERP assistant for visually impaired students.", "https://github.com/shashicant-ops/YCCE_hackumbh2026_Vigilantes"
  );
  db.prepare("INSERT INTO clubs (id, name, category, lead_student_id) VALUES (?, ?, ?, ?)").run("club_1", "YCCE AI & Robotics Guild", "Technical", "YCCE2024CSE001");
  db.prepare("INSERT INTO club_credits (id, student_id, club_id, credits, semester_id) VALUES (?, ?, ?, 2, 'sem_2026_even')").run("cc_1", "YCCE2024CSE001", "club_1");
  db.prepare("INSERT INTO growth_plans (id, student_id, semester_id, goals_json, mentor_approved) VALUES (?, ?, 'sem_2026_even', ?, 1)").run(
    "gp_1",
    "YCCE2024CSE001",
    JSON.stringify([
      { goal: "Maintain >= 90% attendance across all core subjects", progress: 92 },
      { goal: "Complete 2 open-source AI accessibility PRs", progress: 75 },
      { goal: "Clear Google Summer Internship mock interview", progress: 80 },
    ])
  );

  // 11. Internships & Competitions
  db.prepare("INSERT INTO internships (id, company, role, stipend, min_cgpa, deadline, skills_required) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
    "int_1", "Persistent Systems", "Software Engineering Intern", "₹30,000/mo", 7.5, "2027-01-10", "TypeScript, React, SQL"
  );
  db.prepare("INSERT INTO internships (id, company, role, stipend, min_cgpa, deadline, skills_required) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
    "int_2", "Sarvam AI", "Applied AI / Speech Intern", "₹45,000/mo", 8.0, "2027-01-18", "Python, Speech-to-Text, LLMs"
  );
  db.prepare("INSERT INTO competitions (id, title, category, organizer, event_date, location, prize_pool) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
    "comp_1", "YCCE Hackumbh 2026", "hackathon", "YCCE CSE Dept", "2026-12-19", "YCCE Auditorium", "₹1,50,000"
  );
  db.prepare("INSERT INTO competitions (id, title, category, organizer, event_date, location, prize_pool) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
    "comp_2", "Smart India Hackathon Internal Qualifier", "hackathon", "MoE Innovation Cell", "2027-01-25", "Innovation Wing B", "National Finals"
  );
  db.prepare("INSERT INTO competitions (id, title, category, organizer, event_date, location, prize_pool) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
    "comp_3", "National Robotics & IoT Expo", "expo", "YCCE ECE & Robotics Club", "2027-02-08", "Central Lawn", "₹50,000"
  );

  // 12. Academic Calendar, Announcements, Grievances, Suggestions/Bug Bounty
  db.prepare("INSERT INTO academic_calendar (id, title, event_type, event_date, description, is_modified) VALUES (?, ?, ?, ?, ?, 0)").run(
    "cal_1", "Mid-Semester Exam 2 (MSE-2)", "exam", "2026-12-28", "MSE-2 examinations for all 6th semester branches."
  );
  db.prepare("INSERT INTO academic_calendar (id, title, event_type, event_date, description, is_modified) VALUES (?, ?, ?, ?, ?, 0)").run(
    "cal_2", "Project Synopsis Submission Deadline", "deadline", "2027-01-05", "Final year & 3rd year mini-project synopsis upload."
  );

  db.prepare("INSERT INTO announcements (id, title, body, category, target_role, posted_by) VALUES (?, ?, ?, ?, 'all', ?)").run(
    "ann_1",
    "Hackumbh 2026 Live Demo & Jury Evaluation",
    "All participating teams report to Main Auditorium by 09:00 AM with verified Campus Pass.",
    "event",
    "usr_admin_1"
  );
  db.prepare("INSERT INTO announcements (id, title, body, category, target_role, department_id, posted_by) VALUES (?, ?, ?, ?, 'student', 'dept_cse', ?)").run(
    "ann_2",
    "CS302 Braille-Ready Notes & Audio Summaries Published",
    "Unit 3 Machine Learning notes are now available in Udaan Braille Unicode & Voice format.",
    "academic",
    "usr_fac_1"
  );

  db.prepare("INSERT INTO grievances (id, reporter_user_id, category, title, description, location, priority, sla_hours, status) VALUES (?, ?, ?, ?, ?, ?, ?, 24, 'in_progress')").run(
    "grv_1", "usr_stu_001", "wifi", "Hostel Block-B 3rd Floor Wi-Fi Packet Loss", "Frequent disconnects during evening coding sessions.", "Boys Hostel Block B - 304", "high"
  );
  db.prepare("INSERT INTO grievances (id, reporter_user_id, category, title, description, location, priority, sla_hours, status) VALUES (?, ?, ?, ?, ?, ?, ?, 12, 'open')").run(
    "grv_2", "usr_stu_002", "water", "Water Cooler Filter Replacement Needed", "2nd floor Academic Block A water cooler needs servicing.", "Block A - 2nd Floor", "medium"
  );

  db.prepare("INSERT INTO suggestions (id, user_id, category, title, description, reward_points, votes, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(
    "sug_1", "usr_stu_001", "bug_bounty", "Prevent duplicate library fine notification on weekend", "Found edge case where due-date reminder fires twice on Sunday.", 250, 14, "rewarded"
  );

  // 13. Library Books & Borrowings (Zero-Fine Proactive Tracker)
  db.prepare("INSERT INTO library_books (id, isbn, title, author, category, is_new_arrival, total_copies, available_copies) VALUES (?, ?, ?, ?, ?, 1, 5, 4)").run(
    "bk_1", "978-0134685991", "Designing Data-Intensive Applications", "Martin Kleppmann", "Distributed Systems"
  );
  db.prepare("INSERT INTO library_books (id, isbn, title, author, category, is_new_arrival, total_copies, available_copies) VALUES (?, ?, ?, ?, ?, 1, 4, 4)").run(
    "bk_2", "978-1098125974", "AI Engineering: Building Applications with Foundation Models", "Chip Huyen", "Artificial Intelligence"
  );
  db.prepare("INSERT INTO library_books (id, isbn, title, author, category, is_new_arrival, total_copies, available_copies) VALUES (?, ?, ?, ?, ?, 0, 3, 2)").run(
    "bk_3", "978-0262033848", "Introduction to Algorithms (CLRS)", "Cormen et al.", "Algorithms"
  );

  db.prepare(
    "INSERT INTO library_borrowings (id, book_id, student_id, borrowed_at, due_date, fine_amount, reminder_sent) VALUES (?, ?, ?, ?, ?, 0, 1)"
  ).run("brw_1", "bk_1", "YCCE2024CSE001", "2026-12-08", "2026-12-20");

  // 14. DG Vault (Private by default) & Campus Pass
  db.prepare(
    "INSERT INTO documents (id, owner_user_id, title, doc_type, file_hash, is_private, verified) VALUES (?, ?, ?, ?, ?, 1, 1)"
  ).run("doc_1", "usr_stu_001", "YCCE Digital Campus Pass 2026", "campus_pass", "sha256:9f8e7d6c5b4a3210",);
  db.prepare(
    "INSERT INTO documents (id, owner_user_id, title, doc_type, file_hash, is_private, verified) VALUES (?, ?, ?, ?, ?, 1, 1)"
  ).run("doc_2", "usr_stu_001", "Semester 5 Official Marksheet", "marksheet", "sha256:1a2b3c4d5e6f7890");
  db.prepare(
    "INSERT INTO documents (id, owner_user_id, title, doc_type, file_hash, is_private, verified) VALUES (?, ?, ?, ?, ?, 1, 1)"
  ).run("doc_3", "usr_stu_002", "Semester 5 Official Marksheet", "marksheet", "sha256:7777888899990000");

  // 15. Udaan Accessibility Preferences
  db.prepare(
    "INSERT INTO user_accessibility_preferences (user_id, voice_enabled, high_contrast, braille_mode, font_scale, preferred_language, caretaker_phone) VALUES (?, 1, 0, 0, 1.0, 'en-IN', '+91-98230-99112')"
  ).run("usr_stu_001");

  // 16. Lab Equipment & Announcements
  db.prepare("INSERT INTO equipment (id, name, lab_name, department_id, status, specs) VALUES (?, ?, ?, ?, 'available', ?)").run(
    "eq_1", "NVIDIA DGX A100 Workstation", "AI & Deep Learning Lab (A-201)", "dept_cse", "8x A100 80GB GPUs, 1TB RAM"
  );
  db.prepare("INSERT INTO equipment (id, name, lab_name, department_id, status, specs) VALUES (?, ?, ?, ?, 'available', ?)").run(
    "eq_2", "Keysight 4-Channel Digital Oscilloscope", "VLSI & Embedded Lab (C-201)", "dept_ece", "1 GHz bandwidth, 5 GSa/s"
  );
  db.prepare("INSERT INTO lab_announcements (id, title, equipment_name, department_id, details) VALUES (?, ?, ?, ?, ?)").run(
    "la_1", "New NVIDIA DGX Node Open for Student Research", "NVIDIA DGX A100 Workstation", "dept_cse", "Book 2-hour compute slots for final year AI projects."
  );

  // 17. Communities & Peer Mentorship Matchmaking
  db.prepare("INSERT INTO communities (id, name, topic, description) VALUES (?, ?, ?, ?)").run(
    "comm_1", "YCCE AI & Voice Tech Collective", "AI/ML", "Seniors, juniors, and faculty collaborating on Speech AI and LLMs."
  );
  db.prepare("INSERT INTO communities (id, name, topic, description) VALUES (?, ?, ?, ?)").run(
    "comm_2", "Cloud & DevOps Guild", "Cloud Computing", "Kubernetes, Vercel, Supabase, and CI/CD study group."
  );
  db.prepare("INSERT INTO peer_mentorship (id, junior_student_id, senior_or_faculty_user_id, shared_interest, match_score, status) VALUES (?, ?, ?, ?, 96, 'matched')").run(
    "pm_1", "YCCE2024CSE001", "usr_fac_1", "AI/ML & Accessibility",
  );

  // 18. Confidential Teaching Feedback (separated from identity)
  db.prepare("INSERT INTO teaching_feedback (id, subject_id, faculty_id, rating, clarity_score, comment) VALUES (?, ?, ?, 5, 5, ?)").run(
    "tf_1", "sub_cs302", "FAC_CSE_01", "Excellent hands-on explanation of backpropagation and real-world ML pipelines."
  );
  db.prepare("INSERT INTO teaching_feedback (id, subject_id, faculty_id, rating, clarity_score, comment) VALUES (?, ?, ?, 4, 5, ?)").run(
    "tf_2", "sub_cs303", "FAC_CSE_02", "Clear OS scheduling diagrams; would love one more lab session on deadlocks."
  );

  // 19. Notifications for Aarav & Rohan
  db.prepare("INSERT INTO notifications (id, user_id, title, message, notif_type) VALUES (?, ?, ?, ?, ?)").run(
    "notif_1", "usr_stu_001", "Library Book Due Soon (Zero-Fine Alert)", "Designing Data-Intensive Applications is due on 2026-12-20. Renew or return to avoid any fine.", "library_due"
  );

  return { seeded: true, studentCount: 45 };
}
