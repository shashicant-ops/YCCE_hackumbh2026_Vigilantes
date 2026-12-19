import { NextRequest, NextResponse } from "next/server";
import { ensureInitialized, getRequestActor } from "@/lib/apiAuth";
import { allocateMentorsDeterministically, reassignStudentMentor } from "@/lib/engines/mentorAllocator";
import { authorize, resolveActorByEmail } from "@/lib/engines/rbac";
import { evaluateEarlyWarningRisk } from "@/lib/engines/riskEngine";
import { generateConflictFreeTimetable, repairTimetableDisruption } from "@/lib/engines/timetableScheduler";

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

  return NextResponse.json({ error: "Unknown engine action" }, { status: 400 });
}
