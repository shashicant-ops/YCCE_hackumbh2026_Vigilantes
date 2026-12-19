import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { ensureInitialized, getRequestActor } from "@/lib/apiAuth";
import { logAudit, withTransaction } from "@/lib/db";
import { allocateMentorsDeterministically, reassignStudentMentor } from "@/lib/engines/mentorAllocator";
import { authorize, resolveActorByEmail } from "@/lib/engines/rbac";
import { evaluateEarlyWarningRisk } from "@/lib/engines/riskEngine";
import { generateConflictFreeTimetable, repairTimetableDisruption, validateTimetable } from "@/lib/engines/timetableScheduler";
import { getSupabaseClient } from "@/lib/supabase";

interface RawCohortRow {
  roll_no?: string;
  roll_number?: string;
  name?: string;
  full_name?: string;
  department?: string;
  semester?: number | string;
  attendance?: number | string;
  attendance_pct?: number | string;
  cgpa?: number | string;
  previous_cgpa?: number | string;
  internal_marks?: number | string;
  active_backlogs?: number | string;
  weak_subjects?: string[] | string;
  interests?: string[] | string;
}

function parseCohortInput(students?: RawCohortRow[], rawText?: string): RawCohortRow[] {
  if (Array.isArray(students) && students.length > 0) return students;
  const text = (rawText ?? "").trim();
  if (!text) return [];

  if (text.startsWith("[") || text.startsWith("{")) {
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? parsed : [parsed];
  }

  // CSV parser (supports quoted fields)
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const splitCsvLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === "," && !inQuotes) {
        out.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  return lines.slice(1).map((line) => {
    const vals = splitCsvLine(line);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = vals[idx] ?? "";
    });
    return row as unknown as RawCohortRow;
  });
}

export async function POST(req: NextRequest) {
  const db = ensureInitialized();
  const actor = await getRequestActor(req);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json()) as {
    action: string;
    studentId?: string;
    newMentorId?: string;
    students?: RawCohortRow[];
    rawText?: string;
    outageType?: "room" | "faculty";
    targetId?: string;
    dayOfWeek?: string;
    slotIndex?: number | null;
    reason?: string;
  };

  if (body.action === "allocate_mentors") {
    const auth = authorize(db, actor, "mentor_allocation");
    if (!auth.allowed) return NextResponse.json({ error: auth.reason }, { status: 403 });
    const result = allocateMentorsDeterministically(db, actor.userId, actor.role);
    return NextResponse.json({ ok: true, result });
  }

  if (body.action === "reassign_mentor") {
    const auth = authorize(db, actor, "mentor_allocation");
    if (!auth.allowed) return NextResponse.json({ error: auth.reason }, { status: 403 });
    if (!body.studentId || !body.newMentorId) {
      return NextResponse.json({ error: "studentId and newMentorId are required" }, { status: 400 });
    }
    const result = reassignStudentMentor(db, body.studentId, body.newMentorId, actor.userId, actor.role);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    return NextResponse.json({ ok: true, result });
  }

  if (body.action === "evaluate_risk") {
    const auth = authorize(db, actor, "institution_analytics");
    if (!auth.allowed) return NextResponse.json({ error: auth.reason }, { status: 403 });
    const result = evaluateEarlyWarningRisk(db, actor.userId, actor.role);
    return NextResponse.json({ ok: true, result });
  }

  if (body.action === "generate_timetable") {
    const auth = authorize(db, actor, "timetable_repair");
    if (!auth.allowed) return NextResponse.json({ error: auth.reason }, { status: 403 });
    const result = generateConflictFreeTimetable(db, actor.userId, actor.role);
    return NextResponse.json({ ok: true, result });
  }

  if (body.action === "repair_disruption") {
    const auth = authorize(db, actor, "timetable_repair");
    if (!auth.allowed) return NextResponse.json({ error: auth.reason }, { status: 403 });
    const result = repairTimetableDisruption(
      db,
      {
        outageType: body.outageType ?? "room",
        targetId: body.targetId ?? "rm_a101",
        dayOfWeek: body.dayOfWeek ?? "MON",
        slotIndex: body.slotIndex ?? null,
        reason: body.reason ?? "Live emergency outage",
      },
      actor.userId,
      actor.role
    );
    return NextResponse.json({ ok: true, result });
  }

  if (body.action === "verify_rbac") {
    const auth = authorize(db, actor, "institution_analytics");
    if (!auth.allowed) return NextResponse.json({ error: auth.reason }, { status: 403 });

    const stu = resolveActorByEmail(db, "aarav.sharma@ycce.edu")!;
    const fac = resolveActorByEmail(db, "priya.deshmukh@ycce.edu")!;
    const hod = resolveActorByEmail(db, "dr.kulkarni@ycce.edu")!;
    const adm = resolveActorByEmail(db, "tnp.admin@ycce.edu")!;

    const checks = [
      {
        label: "Student reads own record",
        expected: true,
        actual: authorize(db, stu, "student_record", { studentId: "YCCE2024CSE001" }).allowed,
      },
      {
        label: "Student blocked from another student's record",
        expected: false,
        actual: authorize(db, stu, "student_record", { studentId: "YCCE2024CSE002" }).allowed,
      },
      {
        label: "Faculty blocked from unassigned IT student",
        expected: false,
        actual: authorize(db, fac, "student_record", { studentId: "YCCE2024IT023" }).allowed,
      },
      {
        label: "HOD accesses own department (CSE)",
        expected: true,
        actual: authorize(db, hod, "department_analytics", { departmentId: "dept_cse" }).allowed,
      },
      {
        label: "HOD blocked from IT department",
        expected: false,
        actual: authorize(db, hod, "department_analytics", { departmentId: "dept_it" }).allowed,
      },
      {
        label: "Admin accesses institution-wide timetable repair",
        expected: true,
        actual: authorize(db, adm, "timetable_repair").allowed,
      },
    ];

    return NextResponse.json({
      ok: true,
      allPassed: checks.every((c) => c.expected === c.actual),
      checks,
    });
  }

  if (body.action === "inject_cohort") {
    const auth = authorize(db, actor, "institution_analytics");
    if (!auth.allowed) return NextResponse.json({ error: auth.reason }, { status: 403 });

    let rows: RawCohortRow[] = [];
    try {
      rows = parseCohortInput(body.students, body.rawText);
    } catch {
      return NextResponse.json({ error: "Invalid JSON or CSV cohort format" }, { status: 400 });
    }
    if (rows.length === 0) {
      return NextResponse.json({ error: "No student records found to inject" }, { status: 400 });
    }

    const deptMap: Record<string, { deptId: string; groupId: string; defaultSubId: string }> = {
      CSE: { deptId: "dept_cse", groupId: "grp_cse_a", defaultSubId: "sub_cs302" },
      IT: { deptId: "dept_it", groupId: "grp_it_a", defaultSubId: "sub_it301" },
      ECE: { deptId: "dept_ece", groupId: "grp_ece_a", defaultSubId: "sub_ec301" },
    };

    const pwHash = crypto.createHash("sha256").update("ycce2026").digest("hex");
    const injectedIds: string[] = [];
    const supabasePayloads: Array<{
      studentId: string;
      userId: string;
      email: string;
      fullName: string;
      deptId: string;
      rollNo: string;
      cgpa: number;
      attendance: number;
      backlogs: number;
    }> = [];

    withTransaction(db, () => {
      for (let idx = 0; idx < rows.length; idx++) {
        const r = rows[idx];
        const rollNo = String(r.roll_no ?? r.roll_number ?? `26UNSEEN${Date.now()}${idx}`).trim();
        const fullName = String(r.name ?? r.full_name ?? `Unseen Student ${idx + 1}`).trim();
        const deptCode = String(r.department ?? "CSE").trim().toUpperCase();
        const deptInfo = deptMap[deptCode] ?? deptMap.CSE;
        const semester = Number(r.semester ?? 6) || 6;
        const attendance = Math.min(100, Math.max(0, Number(r.attendance ?? r.attendance_pct ?? 80)));
        const cgpa = Math.min(10, Math.max(0, Number(r.cgpa ?? 7.5)));
        const backlogs = Math.max(0, Number(r.active_backlogs ?? 0));
        const internalMarks = r.internal_marks !== undefined ? Number(r.internal_marks) : null;
        const prevCgpa =
          r.previous_cgpa !== undefined
            ? Number(r.previous_cgpa)
            : backlogs > 0 || attendance < 75
              ? Number(Math.min(10, cgpa + 0.7).toFixed(2))
              : cgpa;

        const weakList = Array.isArray(r.weak_subjects)
          ? r.weak_subjects
          : String(r.weak_subjects ?? "")
              .split(/[;|,]/)
              .map((s) => s.trim())
              .filter(Boolean);
        const interestsList = Array.isArray(r.interests)
          ? r.interests
          : String(r.interests ?? "AI/ML")
              .split(/[;|,]/)
              .map((s) => s.trim())
              .filter(Boolean);

        const existingStu = db
          .prepare("SELECT student_id, user_id FROM students WHERE roll_number = ?")
          .get(rollNo) as { student_id: string; user_id: string } | undefined;

        const studentId = existingStu?.student_id ?? `YCCE_UNSEEN_${rollNo.replace(/[^A-Z0-9]/gi, "")}`;
        const userId = existingStu?.user_id ?? `usr_${rollNo.replace(/[^A-Z0-9]/gi, "").toLowerCase()}`;
        const email = `${rollNo.replace(/[^a-z0-9]/gi, "").toLowerCase()}@ycce.edu`;

        if (existingStu) {
          db.prepare("UPDATE users SET full_name = ?, department_id = ? WHERE id = ?").run(
            fullName,
            deptInfo.deptId,
            userId
          );
          db.prepare(
            `UPDATE students
             SET department_id = ?, student_group_id = ?, semester_num = ?, cgpa = ?, previous_cgpa = ?,
                 active_backlogs = ?, attendance_pct = ?, interests_json = ?
             WHERE student_id = ?`
          ).run(
            deptInfo.deptId,
            deptInfo.groupId,
            semester,
            cgpa,
            prevCgpa,
            backlogs,
            attendance,
            JSON.stringify(interestsList),
            studentId
          );
        } else {
          db.prepare(
            "INSERT OR IGNORE INTO users (id, email, password_hash, full_name, role_id, department_id) VALUES (?, ?, ?, ?, 'role_student', ?)"
          ).run(userId, email, pwHash, fullName, deptInfo.deptId);

          db.prepare(
            `INSERT INTO students (
              student_id, user_id, department_id, student_group_id, semester_num, roll_number,
              cgpa, previous_cgpa, credits_earned, credits_required, active_backlogs, attendance_pct, interests_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 104, 160, ?, ?, ?)`
          ).run(
            studentId,
            userId,
            deptInfo.deptId,
            deptInfo.groupId,
            semester,
            rollNo,
            cgpa,
            prevCgpa,
            backlogs,
            attendance,
            JSON.stringify(interestsList)
          );
        }

        // Upsert subject attendance & weak-subject marks for Risk + Mentor Matchmaking
        const targetSubRow = weakList[0]
          ? (db.prepare("SELECT id FROM subjects WHERE UPPER(code) = ? LIMIT 1").get(weakList[0].toUpperCase()) as
              | { id: string }
              | undefined)
          : undefined;
        const subjectId = targetSubRow?.id ?? deptInfo.defaultSubId;
        const mse1 = internalMarks !== null ? Math.min(30, internalMarks + 6) : backlogs > 0 || attendance < 75 ? 18 : 24;
        const mse2 = internalMarks !== null ? Math.max(0, internalMarks - 2) : backlogs > 0 || attendance < 75 ? 10 : 25;
        const totalPct = internalMarks !== null ? Math.min(100, Math.round((internalMarks / 30) * 100)) : backlogs > 0 ? 44 : 82;

        db.prepare(
          `INSERT INTO attendance (student_id, subject_id, total_classes, attended_classes, percentage)
           VALUES (?, ?, 40, ?, ?)
           ON CONFLICT(student_id, subject_id) DO UPDATE SET attended_classes = excluded.attended_classes, percentage = excluded.percentage`
        ).run(studentId, subjectId, Math.round((attendance / 100) * 40), attendance);

        db.prepare(
          `INSERT INTO marks (student_id, subject_id, semester_id, mse1, mse2, internal_ta, ese, total_pct, is_backlog)
           VALUES (?, ?, 'sem_2026_even', ?, ?, ?, ?, ?, ?)
           ON CONFLICT(student_id, subject_id, semester_id) DO UPDATE
           SET mse1 = excluded.mse1, mse2 = excluded.mse2, total_pct = excluded.total_pct, is_backlog = excluded.is_backlog`
        ).run(studentId, subjectId, mse1, mse2, backlogs > 0 ? 9 : 17, backlogs > 0 ? 32 : 74, totalPct, backlogs > 0 ? 1 : 0);

        injectedIds.push(studentId);
        supabasePayloads.push({
          studentId,
          userId,
          email,
          fullName,
          deptId: deptInfo.deptId,
          rollNo,
          cgpa,
          attendance,
          backlogs,
        });
      }
    });

    // Run deterministic engines immediately
    const riskResult = evaluateEarlyWarningRisk(db, actor.userId, actor.role);
    const allocResult = allocateMentorsDeterministically(db, actor.userId, actor.role);
    const ttCheck = validateTimetable(db);

    const placeholders = injectedIds.map(() => "?").join(",");
    const cohortFlags = db
      .prepare(
        `SELECT rf.student_id, u.full_name, rf.risk_level, rf.risk_score, rf.is_at_risk, rf.triggering_signals_json
         FROM risk_flags rf
         JOIN students s ON s.student_id = rf.student_id
         JOIN users u ON u.id = s.user_id
         WHERE rf.student_id IN (${placeholders})`
      )
      .all(...injectedIds) as Array<{
      student_id: string;
      full_name: string;
      risk_level: string;
      risk_score: number;
      is_at_risk: number;
      triggering_signals_json: string;
    }>;

    const flaggedAtRiskCount = cohortFlags.filter((f) => f.is_at_risk === 1).length;
    const verifierPassed = allocResult.maxLoadViolations === 0 && ttCheck.violations.length === 0;

    // Best-effort live sync to Supabase ycce_* tables
    let supabaseSynced = false;
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        await supabase.from("ycce_users").upsert(
          supabasePayloads.map((p) => ({
            id: p.userId,
            email: p.email,
            full_name: p.fullName,
            role_id: "role_student",
            department_id: p.deptId,
          })),
          { onConflict: "id" }
        );
        await supabase.from("ycce_students").upsert(
          supabasePayloads.map((p) => ({
            student_id: p.studentId,
            user_id: p.userId,
            department_id: p.deptId,
            roll_number: p.rollNo,
            cgpa: p.cgpa,
            attendance_pct: p.attendance,
            active_backlogs: p.backlogs,
          })),
          { onConflict: "student_id" }
        );
        supabaseSynced = true;
      } catch {
        supabaseSynced = false;
      }
    }

    logAudit(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "INJECT_UNSEEN_COHORT",
      resourceType: "students",
      details: {
        injectedCount: injectedIds.length,
        flaggedAtRiskCount,
        allocatedCount: allocResult.assignedCount,
        maxLoadViolations: allocResult.maxLoadViolations,
        timetableViolations: ttCheck.violations.length,
        verifierPassed,
        supabaseSynced,
      },
      status: verifierPassed ? "SUCCESS" : "FAILED",
    });

    return NextResponse.json({
      ok: true,
      result: {
        injectedCount: injectedIds.length,
        flaggedAtRiskCount,
        allocatedTotal: allocResult.assignedCount,
        maxLoadViolations: allocResult.maxLoadViolations,
        timetableViolations: ttCheck.violations.length,
        verifierPassed,
        supabaseSynced,
        riskSummary: riskResult,
        cohortFlags,
      },
    });
  }

  return NextResponse.json({ error: "Unknown engine action" }, { status: 400 });
}
