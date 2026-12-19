import { NextRequest, NextResponse } from "next/server";
import { ensureInitialized, getRequestActor } from "@/lib/apiAuth";
import { authorize } from "@/lib/engines/rbac";
import { validateTimetable } from "@/lib/engines/timetableScheduler";

export async function GET(req: NextRequest) {
  const db = ensureInitialized();
  const actor = await getRequestActor(req);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Optional RBAC probe endpoint for testing unauthorized access
  const probeStudentId = req.nextUrl.searchParams.get("probeStudentId");
  if (probeStudentId) {
    const decision = authorize(db, actor, "student_record", { studentId: probeStudentId });
    if (!decision.allowed) {
      return NextResponse.json({ error: decision.reason, rbac: "DENIED" }, { status: 403 });
    }
  }

  const user = db
    .prepare("SELECT id, email, full_name, department_id, phone FROM users WHERE id = ?")
    .get(actor.userId) as Record<string, unknown>;

  const announcements = db
    .prepare("SELECT * FROM announcements ORDER BY created_at DESC LIMIT 12")
    .all();

  const notifications = db
    .prepare("SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 15")
    .all(actor.userId);

  const calendar = db
    .prepare("SELECT * FROM academic_calendar ORDER BY event_date ASC")
    .all();

  const equipment = db
    .prepare(
      `SELECT e.*, d.code as dept_code FROM equipment e JOIN departments d ON d.id = e.department_id`
    )
    .all();

  const labAnnouncements = db
    .prepare("SELECT * FROM lab_announcements ORDER BY posted_at DESC LIMIT 8")
    .all();

  const competitions = db.prepare("SELECT * FROM competitions ORDER BY event_date ASC").all();
  const internships = db.prepare("SELECT * FROM internships ORDER BY deadline ASC").all();
  const suggestions = db
    .prepare(
      `SELECT s.*, u.full_name as author_name FROM suggestions s JOIN users u ON u.id = s.user_id ORDER BY s.votes DESC`
    )
    .all();

  const communities = db.prepare("SELECT * FROM communities").all();

  // STUDENT VIEW
  if (actor.role === "student" && actor.studentId) {
    const student = db
      .prepare(
        `SELECT s.*, d.code as dept_code, d.name as dept_name, sg.name as group_name
         FROM students s
         JOIN departments d ON d.id = s.department_id
         JOIN student_groups sg ON sg.id = s.student_group_id
         WHERE s.student_id = ?`
      )
      .get(actor.studentId) as Record<string, unknown>;

    const attendance = db
      .prepare(
        `SELECT a.*, sub.code as subject_code, sub.name as subject_name, sub.credits
         FROM attendance a JOIN subjects sub ON sub.id = a.subject_id
         WHERE a.student_id = ?`
      )
      .all(actor.studentId);

    const marks = db
      .prepare(
        `SELECT m.*, sub.code as subject_code, sub.name as subject_name
         FROM marks m JOIN subjects sub ON sub.id = m.subject_id
         WHERE m.student_id = ?`
      )
      .all(actor.studentId);

    const timetable = db
      .prepare(
        `SELECT ts.*, sub.code as subject_code, sub.name as subject_name,
                r.code as room_code, u.full_name as faculty_name
         FROM timetable_slots ts
         JOIN subjects sub ON sub.id = ts.subject_id
         JOIN rooms r ON r.id = ts.room_id
         JOIN faculty f ON f.faculty_id = ts.faculty_id
         JOIN users u ON u.id = f.user_id
         WHERE ts.student_group_id = ?
         ORDER BY CASE ts.day_of_week WHEN 'MON' THEN 1 WHEN 'TUE' THEN 2 WHEN 'WED' THEN 3 WHEN 'THU' THEN 4 ELSE 5 END, ts.slot_index`
      )
      .all(student.student_group_id as string);

    const mentor = db
      .prepare(
        `SELECT ma.allocated_at, m.mentor_id, u.full_name as mentor_name, u.email as mentor_email, u.phone as mentor_phone, f.designation, f.expertise_json
         FROM mentor_allocations ma
         JOIN mentors m ON m.mentor_id = ma.mentor_id
         JOIN faculty f ON f.faculty_id = m.faculty_id
         JOIN users u ON u.id = f.user_id
         WHERE ma.student_id = ? AND ma.is_active = 1`
      )
      .get(actor.studentId);

    const riskFlag = db
      .prepare("SELECT * FROM risk_flags WHERE student_id = ? ORDER BY computed_at DESC LIMIT 1")
      .get(actor.studentId);

    const meetings = db
      .prepare("SELECT * FROM meetings WHERE student_id = ? ORDER BY scheduled_at DESC")
      .all(actor.studentId);

    const actionPlans = db
      .prepare("SELECT * FROM action_plans WHERE student_id = ? ORDER BY due_date ASC")
      .all(actor.studentId);

    const growthPlan = db
      .prepare("SELECT * FROM growth_plans WHERE student_id = ? LIMIT 1")
      .get(actor.studentId);

    const skills = db.prepare("SELECT * FROM skills WHERE student_id = ?").all(actor.studentId);
    const certifications = db.prepare("SELECT * FROM certifications WHERE student_id = ?").all(actor.studentId);
    const projects = db.prepare("SELECT * FROM projects WHERE student_id = ?").all(actor.studentId);
    const clubCredits = db
      .prepare(
        `SELECT cc.*, c.name as club_name, c.category FROM club_credits cc JOIN clubs c ON c.id = cc.club_id WHERE cc.student_id = ?`
      )
      .all(actor.studentId);

    const studyMaterials = db
      .prepare(
        `SELECT sm.*, sub.code as subject_code, sub.name as subject_name
         FROM study_materials sm
         JOIN courses c ON c.id = sm.course_id
         JOIN subjects sub ON sub.id = c.subject_id`
      )
      .all();

    const assignments = db
      .prepare(
        `SELECT a.*, sub.code as subject_code,
                (SELECT s.submission_text FROM submissions s WHERE s.assignment_id = a.id AND s.student_id = ?) as my_submission,
                (SELECT s.marks_awarded FROM submissions s WHERE s.assignment_id = a.id AND s.student_id = ?) as my_marks
         FROM assignments a
         JOIN courses c ON c.id = a.course_id
         JOIN subjects sub ON sub.id = c.subject_id`
      )
      .all(actor.studentId, actor.studentId);

    const quizzes = db
      .prepare(
        `SELECT q.*, sub.code as subject_code FROM quizzes q JOIN courses c ON c.id = q.course_id JOIN subjects sub ON sub.id = c.subject_id`
      )
      .all();

    const libraryBooks = db.prepare("SELECT * FROM library_books").all();
    const borrowings = db
      .prepare(
        `SELECT lb.*, b.title, b.author FROM library_borrowings lb JOIN library_books b ON b.id = lb.book_id WHERE lb.student_id = ?`
      )
      .all(actor.studentId);

    const documents = db
      .prepare("SELECT * FROM documents WHERE owner_user_id = ?")
      .all(actor.userId);

    const grievances = db
      .prepare("SELECT * FROM grievances WHERE reporter_user_id = ? ORDER BY created_at DESC")
      .all(actor.userId);

    const leaveRequests = db
      .prepare("SELECT * FROM leave_requests WHERE student_id = ? ORDER BY created_at DESC")
      .all(actor.studentId);

    const peerMatches = db
      .prepare(
        `SELECT pm.*, u.full_name as match_name, u.email as match_email, r.name as match_role
         FROM peer_mentorship pm
         JOIN users u ON u.id = pm.senior_or_faculty_user_id
         JOIN roles r ON r.id = u.role_id
         WHERE pm.junior_student_id = ?`
      )
      .all(actor.studentId);

    const accessibility = db
      .prepare("SELECT * FROM user_accessibility_preferences WHERE user_id = ?")
      .get(actor.userId);

    const subjects = db
      .prepare("SELECT id, code, name FROM subjects WHERE department_id = ?")
      .all(student.department_id as string);

    const placement = db
      .prepare("SELECT * FROM placements WHERE student_id = ?")
      .get(actor.studentId);

    return NextResponse.json({
      role: "student",
      user,
      student,
      attendance,
      marks,
      timetable,
      mentor,
      riskFlag,
      meetings,
      actionPlans,
      growthPlan,
      skills,
      certifications,
      projects,
      clubCredits,
      studyMaterials,
      assignments,
      quizzes,
      libraryBooks,
      borrowings,
      documents,
      grievances,
      leaveRequests,
      peerMatches,
      accessibility,
      subjects,
      placement,
      competitions,
      internships,
      suggestions,
      communities,
      announcements,
      notifications,
      calendar,
      equipment,
      labAnnouncements,
    });
  }

  // FACULTY MENTOR VIEW
  if (actor.role === "faculty" && actor.facultyId) {
    const mentees = actor.mentorId
      ? db
          .prepare(
            `SELECT s.*, u.full_name, u.email, sg.name as group_name,
                    rf.risk_level, rf.risk_score, rf.is_at_risk, rf.triggering_signals_json
             FROM mentor_allocations ma
             JOIN students s ON s.student_id = ma.student_id
             JOIN users u ON u.id = s.user_id
             JOIN student_groups sg ON sg.id = s.student_group_id
             LEFT JOIN risk_flags rf ON rf.student_id = s.student_id
             WHERE ma.mentor_id = ? AND ma.is_active = 1
             ORDER BY COALESCE(rf.risk_score, 0) DESC`
          )
          .all(actor.mentorId)
      : [];

    const meetings = actor.mentorId
      ? db
          .prepare(
            `SELECT m.*, u.full_name as student_name
             FROM meetings m
             JOIN students s ON s.student_id = m.student_id
             JOIN users u ON u.id = s.user_id
             WHERE m.mentor_id = ? ORDER BY m.scheduled_at DESC`
          )
          .all(actor.mentorId)
      : [];

    const actionPlans = actor.mentorId
      ? db
          .prepare(
            `SELECT ap.*, u.full_name as student_name
             FROM action_plans ap
             JOIN students s ON s.student_id = ap.student_id
             JOIN users u ON u.id = s.user_id
             WHERE ap.mentor_id = ? ORDER BY ap.due_date ASC`
          )
          .all(actor.mentorId)
      : [];

    const timetable = db
      .prepare(
        `SELECT ts.*, sub.code as subject_code, sub.name as subject_name, r.code as room_code, sg.name as group_name
         FROM timetable_slots ts
         JOIN subjects sub ON sub.id = ts.subject_id
         JOIN rooms r ON r.id = ts.room_id
         JOIN student_groups sg ON sg.id = ts.student_group_id
         WHERE ts.faculty_id = ?
         ORDER BY CASE ts.day_of_week WHEN 'MON' THEN 1 WHEN 'TUE' THEN 2 WHEN 'WED' THEN 3 WHEN 'THU' THEN 4 ELSE 5 END, ts.slot_index`
      )
      .all(actor.facultyId);

    const courses = db
      .prepare(
        `SELECT c.*, sub.code as subject_code, sub.name as subject_name
         FROM courses c JOIN subjects sub ON sub.id = c.subject_id
         WHERE c.faculty_id = ?`
      )
      .all(actor.facultyId);

    const materials = db
      .prepare(
        `SELECT sm.*, sub.code as subject_code
         FROM study_materials sm
         JOIN courses c ON c.id = sm.course_id
         JOIN subjects sub ON sub.id = c.subject_id
         WHERE c.faculty_id = ?`
      )
      .all(actor.facultyId);

    const assignments = db
      .prepare(
        `SELECT a.*, sub.code as subject_code,
                (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = a.id) as submission_count
         FROM assignments a
         JOIN courses c ON c.id = a.course_id
         JOIN subjects sub ON sub.id = c.subject_id
         WHERE c.faculty_id = ?`
      )
      .all(actor.facultyId);

    const feedback = db
      .prepare(
        `SELECT tf.id, tf.rating, tf.clarity_score, tf.comment, tf.submitted_at, sub.code as subject_code
         FROM teaching_feedback tf
         JOIN subjects sub ON sub.id = tf.subject_id
         WHERE tf.faculty_id = ?`
      )
      .all(actor.facultyId);

    return NextResponse.json({
      role: "faculty",
      user,
      mentorId: actor.mentorId,
      mentees,
      meetings,
      actionPlans,
      timetable,
      courses,
      materials,
      assignments,
      feedback,
      announcements,
      notifications,
      calendar,
      equipment,
    });
  }

  // HOD VIEW
  if (actor.role === "hod" && actor.departmentId) {
    const dept = db.prepare("SELECT * FROM departments WHERE id = ?").get(actor.departmentId);

    const mentorLoads = db
      .prepare(
        `SELECT m.mentor_id, m.max_load, u.full_name as mentor_name,
                COUNT(ma.id) as active_mentees
         FROM mentors m
         JOIN faculty f ON f.faculty_id = m.faculty_id
         JOIN users u ON u.id = f.user_id
         LEFT JOIN mentor_allocations ma ON ma.mentor_id = m.mentor_id AND ma.is_active = 1
         WHERE m.department_id = ?
         GROUP BY m.mentor_id`
      )
      .all(actor.departmentId);

    const riskStudents = db
      .prepare(
        `SELECT s.student_id, u.full_name, s.attendance_pct, s.cgpa, s.active_backlogs,
                rf.risk_level, rf.risk_score, rf.triggering_signals_json
         FROM students s
         JOIN users u ON u.id = s.user_id
         JOIN risk_flags rf ON rf.student_id = s.student_id
         WHERE s.department_id = ? AND rf.is_at_risk = 1
         ORDER BY rf.risk_score DESC`
      )
      .all(actor.departmentId);

    const escalations = db
      .prepare(
        `SELECT e.*, u.full_name as student_name, mu.full_name as mentor_name
         FROM escalations e
         JOIN students s ON s.student_id = e.student_id
         JOIN users u ON u.id = s.user_id
         JOIN mentors m ON m.mentor_id = e.mentor_id
         JOIN faculty f ON f.faculty_id = m.faculty_id
         JOIN users mu ON mu.id = f.user_id
         WHERE s.department_id = ?
         ORDER BY e.created_at DESC`
      )
      .all(actor.departmentId);

    const grievances = db
      .prepare(
        `SELECT g.*, u.full_name as reporter_name FROM grievances g JOIN users u ON u.id = g.reporter_user_id ORDER BY g.created_at DESC`
      )
      .all();

    const leaveRequests = db
      .prepare(
        `SELECT lr.*, u.full_name as student_name
         FROM leave_requests lr
         JOIN students s ON s.student_id = lr.student_id
         JOIN users u ON u.id = s.user_id
         WHERE s.department_id = ?
         ORDER BY lr.created_at DESC`
      )
      .all(actor.departmentId);

    const timetable = db
      .prepare(
        `SELECT ts.*, sub.code as subject_code, r.code as room_code, sg.name as group_name, u.full_name as faculty_name
         FROM timetable_slots ts
         JOIN subjects sub ON sub.id = ts.subject_id
         JOIN rooms r ON r.id = ts.room_id
         JOIN student_groups sg ON sg.id = ts.student_group_id
         JOIN faculty f ON f.faculty_id = ts.faculty_id
         JOIN users u ON u.id = f.user_id
         WHERE ts.department_id = ?
         ORDER BY CASE ts.day_of_week WHEN 'MON' THEN 1 WHEN 'TUE' THEN 2 WHEN 'WED' THEN 3 WHEN 'THU' THEN 4 ELSE 5 END, ts.slot_index`
      )
      .all(actor.departmentId);

    const feedbackSummaries = db
      .prepare(
        `SELECT sub.code as subject_code, u.full_name as faculty_name,
                ROUND(AVG(tf.rating), 2) as avg_rating,
                ROUND(AVG(tf.clarity_score), 2) as avg_clarity,
                COUNT(tf.id) as response_count
         FROM teaching_feedback tf
         JOIN subjects sub ON sub.id = tf.subject_id
         JOIN faculty f ON f.faculty_id = tf.faculty_id
         JOIN users u ON u.id = f.user_id
         WHERE sub.department_id = ?
         GROUP BY tf.subject_id, tf.faculty_id`
      )
      .all(actor.departmentId);

    const deptStats = db
      .prepare(
        `SELECT COUNT(*) as total_students, ROUND(AVG(attendance_pct), 1) as avg_attendance, ROUND(AVG(cgpa), 2) as avg_cgpa
         FROM students WHERE department_id = ?`
      )
      .get(actor.departmentId);

    const deptAllocations = db
      .prepare(
        `SELECT ma.student_id, ma.mentor_id, ma.match_score, ma.match_reason,
                u.full_name as student_name, s.attendance_pct, s.cgpa, s.active_backlogs, s.interests_json,
                COALESCE(rf.is_at_risk, 0) as is_at_risk, COALESCE(rf.risk_level, 'LOW') as risk_level,
                bu.full_name as senior_buddy_name, pm.shared_interest as senior_buddy_interest
         FROM mentor_allocations ma
         JOIN students s ON s.student_id = ma.student_id
         JOIN users u ON u.id = s.user_id
         LEFT JOIN risk_flags rf ON rf.student_id = s.student_id
         LEFT JOIN peer_mentorship pm ON pm.junior_student_id = s.student_id AND pm.status = 'senior_buddy'
         LEFT JOIN users bu ON bu.id = pm.senior_or_faculty_user_id
         WHERE ma.is_active = 1 AND s.department_id = ?
         ORDER BY COALESCE(rf.is_at_risk, 0) DESC, ma.match_score DESC`
      )
      .all(actor.departmentId);

    return NextResponse.json({
      role: "hod",
      user,
      department: dept,
      deptStats,
      mentorLoads,
      deptAllocations,
      riskStudents,
      escalations,
      grievances,
      leaveRequests,
      timetable,
      feedbackSummaries,
      announcements,
      notifications,
      calendar,
    });
  }

  // ADMIN / T&P VIEW
  const departments = db
    .prepare(
      `SELECT d.id, d.code, d.name,
              COUNT(s.student_id) as student_count,
              ROUND(AVG(s.attendance_pct), 1) as avg_attendance,
              ROUND(AVG(s.cgpa), 2) as avg_cgpa,
              SUM(CASE WHEN rf.is_at_risk = 1 THEN 1 ELSE 0 END) as at_risk_count
       FROM departments d
       LEFT JOIN students s ON s.department_id = d.id
       LEFT JOIN risk_flags rf ON rf.student_id = s.student_id
       GROUP BY d.id`
    )
    .all();

  const mentorLoads = db
    .prepare(
      `SELECT m.mentor_id, m.max_load, m.department_id, d.code as dept_code, u.full_name as mentor_name,
              COUNT(ma.id) as active_mentees
       FROM mentors m
       JOIN departments d ON d.id = m.department_id
       JOIN faculty f ON f.faculty_id = m.faculty_id
       JOIN users u ON u.id = f.user_id
       LEFT JOIN mentor_allocations ma ON ma.mentor_id = m.mentor_id AND ma.is_active = 1
       GROUP BY m.mentor_id`
    )
    .all();

  const allocationDetails = db
    .prepare(
      `SELECT ma.student_id, ma.mentor_id, ma.match_score, ma.match_reason,
              u.full_name as student_name, s.department_id, d.code as dept_code,
              s.cgpa, s.attendance_pct, s.active_backlogs, s.interests_json,
              COALESCE(rf.is_at_risk, 0) as is_at_risk, COALESCE(rf.risk_level, 'LOW') as risk_level,
              mu.full_name as mentor_name,
              bu.full_name as senior_buddy_name, pm.shared_interest as senior_buddy_interest,
              (SELECT sub.code || ' (' || printf('%.1f', mk.total_pct) || '%)'
               FROM marks mk JOIN subjects sub ON sub.id = mk.subject_id
               WHERE mk.student_id = s.student_id
               ORDER BY mk.is_backlog DESC, mk.total_pct ASC LIMIT 1) as weak_subject
       FROM mentor_allocations ma
       JOIN students s ON s.student_id = ma.student_id
       JOIN users u ON u.id = s.user_id
       JOIN departments d ON d.id = s.department_id
       JOIN mentors m ON m.mentor_id = ma.mentor_id
       JOIN faculty f ON f.faculty_id = m.faculty_id
       JOIN users mu ON mu.id = f.user_id
       LEFT JOIN risk_flags rf ON rf.student_id = s.student_id
       LEFT JOIN peer_mentorship pm ON pm.junior_student_id = s.student_id AND pm.status = 'senior_buddy'
       LEFT JOIN users bu ON bu.id = pm.senior_or_faculty_user_id
       WHERE ma.is_active = 1
       ORDER BY COALESCE(rf.is_at_risk, 0) DESC, ma.match_score DESC`
    )
    .all();

  const timetable = db
    .prepare(
      `SELECT ts.*, sub.code as subject_code, r.code as room_code, sg.name as group_name, u.full_name as faculty_name, d.code as dept_code
       FROM timetable_slots ts
       JOIN subjects sub ON sub.id = ts.subject_id
       JOIN rooms r ON r.id = ts.room_id
       JOIN student_groups sg ON sg.id = ts.student_group_id
       JOIN faculty f ON f.faculty_id = ts.faculty_id
       JOIN users u ON u.id = f.user_id
       JOIN departments d ON d.id = ts.department_id
       ORDER BY CASE ts.day_of_week WHEN 'MON' THEN 1 WHEN 'TUE' THEN 2 WHEN 'WED' THEN 3 WHEN 'THU' THEN 4 ELSE 5 END, ts.slot_index`
    )
    .all();

  const timetableValidation = validateTimetable(db);
  const outages = db.prepare("SELECT * FROM outages ORDER BY created_at DESC LIMIT 10").all();
  const rooms = db.prepare("SELECT id, code, room_type, capacity FROM rooms").all();
  const facultyList = db
    .prepare("SELECT f.faculty_id, u.full_name, d.code as dept_code FROM faculty f JOIN users u ON u.id = f.user_id JOIN departments d ON d.id = f.department_id")
    .all();

  const placementReadiness = db
    .prepare(
      `SELECT p.*, s.cgpa, s.active_backlogs, u.full_name, d.code as dept_code
       FROM placements p
       JOIN students s ON s.student_id = p.student_id
       JOIN users u ON u.id = s.user_id
       JOIN departments d ON d.id = s.department_id
       ORDER BY p.readiness_score DESC LIMIT 15`
    )
    .all();

  const auditLogs = db
    .prepare("SELECT * FROM audit_logs ORDER BY id DESC LIMIT 25")
    .all();

  return NextResponse.json({
    role: "admin",
    user,
    departments,
    mentorLoads,
    allocationDetails,
    timetable,
    timetableValidation,
    outages,
    rooms,
    facultyList,
    placementReadiness,
    internships,
    competitions,
    auditLogs,
    announcements,
    notifications,
    calendar,
    suggestions,
  });
}
