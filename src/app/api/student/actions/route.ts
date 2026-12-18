import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { ensureInitialized, getRequestActor } from "@/lib/apiAuth";
import { textToBrailleUnicode } from "@/lib/braille";
import { logAudit } from "@/lib/db";

export async function POST(req: NextRequest) {
  const db = ensureInitialized();
  const actor = await getRequestActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json()) as Record<string, unknown>;
  const action = String(body.action ?? "");

  if (action === "submit_assignment" && actor.studentId) {
    const id = `sub_${Date.now()}`;
    db.prepare(
      `INSERT INTO submissions (id, assignment_id, student_id, submission_text)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(assignment_id, student_id) DO UPDATE SET submission_text = excluded.submission_text, submitted_at = datetime('now')`
    ).run(id, String(body.assignmentId), actor.studentId, String(body.submissionText ?? ""));
    return NextResponse.json({ ok: true, message: "Assignment submitted successfully" });
  }

  if (action === "create_grievance") {
    const id = `grv_${Date.now()}`;
    db.prepare(
      `INSERT INTO grievances (id, reporter_user_id, category, title, description, location, priority, sla_hours, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 24, 'open')`
    ).run(
      id,
      actor.userId,
      String(body.category ?? "maintenance"),
      String(body.title ?? "Campus Issue"),
      String(body.description ?? ""),
      String(body.location ?? "YCCE Campus"),
      String(body.priority ?? "medium")
    );
    logAudit(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "CREATE_GRIEVANCE",
      resourceType: "grievances",
      resourceId: id,
    });
    return NextResponse.json({ ok: true, id });
  }

  if (action === "update_grievance" && (actor.role === "hod" || actor.role === "admin")) {
    db.prepare("UPDATE grievances SET status = ? WHERE id = ?").run(String(body.status), String(body.grievanceId));
    db.prepare("INSERT INTO grievance_updates (grievance_id, updated_by, note, status) VALUES (?, ?, ?, ?)").run(
      String(body.grievanceId),
      actor.userId,
      String(body.note ?? "Status updated"),
      String(body.status)
    );
    return NextResponse.json({ ok: true });
  }

  if (action === "create_leave_request" && actor.studentId) {
    const id = `lr_${Date.now()}`;
    db.prepare(
      `INSERT INTO leave_requests (id, student_id, request_type, reason, from_date, to_date, status)
       VALUES (?, ?, ?, ?, ?, ?, 'pending')`
    ).run(
      id,
      actor.studentId,
      String(body.requestType ?? "bonafide"),
      String(body.reason ?? ""),
      String(body.fromDate ?? "2026-12-20"),
      String(body.toDate ?? "2026-12-22")
    );
    return NextResponse.json({ ok: true, id });
  }

  if (action === "review_leave_request" && (actor.role === "hod" || actor.role === "admin")) {
    db.prepare("UPDATE leave_requests SET status = ?, reviewed_by = ? WHERE id = ?").run(
      String(body.status),
      actor.userId,
      String(body.requestId)
    );
    return NextResponse.json({ ok: true });
  }

  if (action === "submit_feedback" && actor.studentId) {
    // Confidentiality invariant: identity & content stored in separated tables with NO link
    const subjectId = String(body.subjectId);
    const course = db.prepare("SELECT faculty_id FROM courses WHERE subject_id = ? LIMIT 1").get(subjectId) as
      | { faculty_id: string }
      | undefined;
    const facultyId = course?.faculty_id ?? "FAC_CSE_01";

    try {
      db.prepare(
        "INSERT INTO teaching_feedback_identities (student_id, subject_id, semester_id) VALUES (?, ?, 'sem_2026_even')"
      ).run(actor.studentId, subjectId);
    } catch {
      return NextResponse.json({ error: "You have already submitted confidential feedback for this subject." }, { status: 400 });
    }

    db.prepare(
      "INSERT INTO teaching_feedback (id, subject_id, faculty_id, rating, clarity_score, comment) VALUES (?, ?, ?, ?, ?, ?)"
    ).run(
      `tf_${Date.now()}`,
      subjectId,
      facultyId,
      Number(body.rating ?? 5),
      Number(body.clarityScore ?? 5),
      String(body.comment ?? "")
    );
    return NextResponse.json({ ok: true, message: "Confidential feedback recorded anonymously." });
  }

  if (action === "create_suggestion") {
    const id = `sug_${Date.now()}`;
    const cat = String(body.category ?? "suggestion");
    db.prepare(
      "INSERT INTO suggestions (id, user_id, category, title, description, reward_points, votes, status) VALUES (?, ?, ?, ?, ?, ?, 1, 'submitted')"
    ).run(id, actor.userId, cat, String(body.title ?? ""), String(body.description ?? ""), cat === "bug_bounty" ? 100 : 25);
    return NextResponse.json({ ok: true, id });
  }

  if (action === "book_lab") {
    const id = `lb_${Date.now()}`;
    db.prepare(
      "INSERT INTO lab_bookings (id, equipment_id, user_id, slot_date, purpose, status) VALUES (?, ?, ?, ?, ?, 'confirmed')"
    ).run(id, String(body.equipmentId), actor.userId, String(body.slotDate ?? "2026-12-21"), String(body.purpose ?? "Research project"));
    return NextResponse.json({ ok: true, id });
  }

  if (action === "borrow_book" && actor.studentId) {
    const bookId = String(body.bookId);
    const book = db.prepare("SELECT available_copies, title FROM library_books WHERE id = ?").get(bookId) as
      | { available_copies: number; title: string }
      | undefined;
    if (!book || book.available_copies < 1) {
      return NextResponse.json({ error: "No copies currently available" }, { status: 400 });
    }
    const id = `brw_${Date.now()}`;
    db.prepare("UPDATE library_books SET available_copies = available_copies - 1 WHERE id = ?").run(bookId);
    db.prepare(
      "INSERT INTO library_borrowings (id, book_id, student_id, borrowed_at, due_date, fine_amount, reminder_sent) VALUES (?, ?, ?, date('now'), date('now', '+14 days'), 0, 1)"
    ).run(id, bookId, actor.studentId);
    db.prepare(
      "INSERT INTO notifications (id, user_id, title, message, notif_type) VALUES (?, ?, ?, ?, 'library_due')"
    ).run(`notif_lib_${Date.now()}`, actor.userId, "Library Book Borrowed (Zero-Fine Tracker Active)", `Borrowed "${book.title}". We will notify you 48h before the due date to prevent any late fine.`);
    return NextResponse.json({ ok: true, id });
  }

  if (action === "renew_book" && actor.studentId) {
    db.prepare("UPDATE library_borrowings SET due_date = date(due_date, '+7 days'), fine_amount = 0 WHERE id = ? AND student_id = ?").run(
      String(body.borrowingId),
      actor.studentId
    );
    return NextResponse.json({ ok: true, message: "Book renewed for 7 more days. Fine remains ₹0." });
  }

  if (action === "create_vault_token") {
    const docId = String(body.documentId);
    const doc = db.prepare("SELECT owner_user_id, title FROM documents WHERE id = ?").get(docId) as
      | { owner_user_id: string; title: string }
      | undefined;
    if (!doc || doc.owner_user_id !== actor.userId) {
      return NextResponse.json({ error: "Forbidden: Private document" }, { status: 403 });
    }
    const token = `YCCE-VER-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    db.prepare(
      "INSERT INTO verification_tokens (token, document_id, issued_by, expires_at) VALUES (?, ?, ?, datetime('now', '+7 days'))"
    ).run(token, docId, actor.userId);
    return NextResponse.json({ ok: true, token, title: doc.title });
  }

  if (action === "log_meeting" && actor.mentorId) {
    const id = `mtg_${Date.now()}`;
    db.prepare(
      "INSERT INTO meetings (id, mentor_id, student_id, scheduled_at, agenda, notes, status) VALUES (?, ?, ?, ?, ?, ?, 'completed')"
    ).run(id, actor.mentorId, String(body.studentId), String(body.scheduledAt ?? "2026-12-19 11:00"), String(body.agenda ?? "Academic Check-in"), String(body.notes ?? ""));
    return NextResponse.json({ ok: true, id });
  }

  if (action === "create_action_plan" && actor.mentorId) {
    const id = `ap_${Date.now()}`;
    db.prepare(
      "INSERT INTO action_plans (id, student_id, mentor_id, title, target_metric, due_date, status, progress_pct) VALUES (?, ?, ?, ?, ?, ?, 'in_progress', 20)"
    ).run(id, String(body.studentId), actor.mentorId, String(body.title ?? "Attendance Recovery Plan"), String(body.targetMetric ?? ">= 75% Attendance"), String(body.dueDate ?? "2027-01-15"));
    return NextResponse.json({ ok: true, id });
  }

  if (action === "create_escalation" && actor.mentorId) {
    const id = `esc_${Date.now()}`;
    db.prepare(
      "INSERT INTO escalations (id, student_id, mentor_id, escalated_to, reason, severity, status) VALUES (?, ?, ?, ?, ?, ?, 'open')"
    ).run(id, String(body.studentId), actor.mentorId, String(body.escalatedTo ?? "BOTH"), String(body.reason ?? "Critical attendance & backlog risk"), String(body.severity ?? "high"));
    return NextResponse.json({ ok: true, id });
  }

  if (action === "upload_material" && actor.role === "faculty") {
    const id = `mat_${Date.now()}`;
    const contentText = String(body.contentText ?? "");
    const braille = textToBrailleUnicode(contentText);
    db.prepare(
      "INSERT INTO study_materials (id, course_id, title, material_type, content_text, braille_ready, uploaded_by) VALUES (?, ?, ?, 'braille_ready', ?, 1, ?)"
    ).run(id, String(body.courseId), String(body.title ?? "Lecture Notes"), contentText, actor.userId);
    db.prepare(
      "INSERT INTO accessible_resources (id, material_id, title, braille_unicode, audio_summary) VALUES (?, ?, ?, ?, ?)"
    ).run(`acc_${Date.now()}`, id, String(body.title ?? "Lecture Notes"), braille, contentText);
    return NextResponse.json({ ok: true, id, braillePreview: braille.slice(0, 120) });
  }

  if (action === "update_calendar" && (actor.role === "admin" || actor.role === "hod")) {
    const id = `cal_${Date.now()}`;
    db.prepare(
      "INSERT INTO academic_calendar (id, title, event_type, event_date, description, is_modified) VALUES (?, ?, ?, ?, ?, 1)"
    ).run(id, String(body.title), String(body.eventType ?? "academic"), String(body.eventDate), String(body.description ?? ""));

    // Notify all students immediately of academic calendar change
    const students = db.prepare("SELECT user_id FROM students").all() as Array<{ user_id: string }>;
    const ins = db.prepare("INSERT INTO notifications (id, user_id, title, message, notif_type) VALUES (?, ?, ?, ?, 'general')");
    for (const s of students) {
      ins.run(`notif_cal_${Date.now()}_${s.user_id}`, s.user_id, `Academic Calendar Update: ${String(body.title)}`, `Scheduled for ${String(body.eventDate)}. ${String(body.description ?? "")}`);
    }
    return NextResponse.json({ ok: true, id });
  }

  return NextResponse.json({ error: "Invalid or unauthorized action" }, { status: 400 });
}
