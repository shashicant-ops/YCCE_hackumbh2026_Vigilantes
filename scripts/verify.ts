import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getDb, resetDbConnection } from "../src/lib/db";
import { seedDatabase } from "../src/lib/seed";
import { allocateMentorsDeterministically } from "../src/lib/engines/mentorAllocator";
import { evaluateEarlyWarningRisk } from "../src/lib/engines/riskEngine";
import {
  generateConflictFreeTimetable,
  repairTimetableDisruption,
  validateTimetable,
} from "../src/lib/engines/timetableScheduler";
import { authorize, resolveActorByEmail } from "../src/lib/engines/rbac";

const tempDbPath = path.join(os.tmpdir(), `ycce_erp_verify_${Date.now()}.db`);
process.env.ERP_DB_PATH = tempDbPath;

function cleanup() {
  resetDbConnection();
  for (const suffix of ["", "-wal", "-shm"]) {
    if (fs.existsSync(tempDbPath + suffix)) {
      fs.unlinkSync(tempDbPath + suffix);
    }
  }
}

try {
  console.log("==========================================================");
  console.log("  YCCE Campus OS — Deterministic System Verifier");
  console.log("==========================================================");

  const db = getDb();
  const seed = seedDatabase(db, true);
  assert.equal(seed.studentCount, 45, "Expected 45 seeded multi-department students");
  console.log("[PASS] 1. Seeded 45 multi-department students (CSE, IT, ECE)");

  // Engine 1: Mentor Allocator
  const alloc1 = allocateMentorsDeterministically(db);
  assert.equal(alloc1.unassignedStudents.length, 0, "No student should be silently left unassigned");
  assert.equal(alloc1.assignedCount, 45, "All 45 students must be assigned");
  assert.equal(alloc1.maxLoadViolations, 0, "No mentor may exceed max load of 20");
  for (const m of alloc1.mentorLoads) {
    assert.ok(m.activeCount <= 20, `Mentor ${m.mentorId} load ${m.activeCount} exceeds 20`);
  }
  // Verify historical preservation on re-allocation
  const alloc2 = allocateMentorsDeterministically(db);
  assert.equal(alloc2.assignedCount, 45);
  const historicalCount = (db.prepare("SELECT COUNT(*) as c FROM mentor_allocations WHERE is_active = 0").get() as { c: number }).c;
  assert.equal(historicalCount, 45, "Historical allocations must be preserved, not overwritten");
  console.log("[PASS] 2. Mentor Allocator: 45/45 assigned, max load <= 20, historical records preserved");

  // Engine 2: Early Warning Risk Engine
  const risk = evaluateEarlyWarningRisk(db);
  assert.ok(risk.f1 >= 0.85, `Expected F1 >= 0.85 against ground truth, got ${risk.f1}`);
  console.log(
    `[PASS] 3. Early Warning Risk Engine: Precision=${risk.precision}, Recall=${risk.recall}, F1=${risk.f1}, Accuracy=${risk.accuracy}`
  );

  // Fresh unseen at-risk student cohort test
  db.prepare(
    "INSERT INTO users (id, email, password_hash, full_name, role_id, department_id) VALUES ('usr_unseen_1', 'unseen@ycce.edu', 'x', 'Unseen At-Risk Student', 'role_student', 'dept_cse')"
  ).run();
  db.prepare(
    `INSERT INTO students (student_id, user_id, department_id, student_group_id, semester_num, roll_number, cgpa, previous_cgpa, credits_earned, active_backlogs, attendance_pct)
     VALUES ('YCCE2026UNSEEN1', 'usr_unseen_1', 'dept_cse', 'grp_cse_a', 6, '26CSE999', 5.4, 6.8, 96, 2, 58.0)`
  ).run();
  evaluateEarlyWarningRisk(db);
  const unseenFlag = db.prepare("SELECT is_at_risk, risk_level FROM risk_flags WHERE student_id = 'YCCE2026UNSEEN1'").get() as {
    is_at_risk: number;
    risk_level: string;
  };
  assert.equal(unseenFlag.is_at_risk, 1, "Unseen at-risk student must be flagged");
  console.log(`[PASS] 4. Unseen Cohort Injection: Flagged YCCE2026UNSEEN1 as ${unseenFlag.risk_level}`);

  // Engine 3: Deterministic Timetable Scheduler + Live Disruption Repair
  const tt = generateConflictFreeTimetable(db);
  assert.equal(tt.valid, true, "Initial timetable must have 0 hard constraint violations");
  assert.equal(tt.violations.length, 0);
  assert.ok(tt.totalActiveSlots >= 16, "Expected full multi-department timetable");
  console.log(`[PASS] 5. Timetable Scheduler: ${tt.totalActiveSlots} active slots, 0 hard constraint violations`);

  // Inject Live Room Outage & Faculty Outage
  const repair1 = repairTimetableDisruption(db, {
    outageType: "room",
    targetId: "rm_a101",
    dayOfWeek: "MON",
    slotIndex: 1,
    reason: "Projector & AC maintenance emergency",
  });
  assert.equal(repair1.validation.valid, true, "Post-room-outage timetable must have 0 hard constraint violations");
  assert.equal(repair1.validation.violations.length, 0);

  const repair2 = repairTimetableDisruption(db, {
    outageType: "faculty",
    targetId: "FAC_CSE_01",
    dayOfWeek: "TUE",
    slotIndex: null,
    reason: "Faculty medical leave",
  });
  assert.equal(repair2.validation.valid, true, "Post-faculty-outage timetable must have 0 hard constraint violations");
  const finalCheck = validateTimetable(db);
  assert.equal(finalCheck.violations.length, 0);
  console.log(
    `[PASS] 6. Live Disruption Repair: Room & Faculty outages repaired transactionally with 0 hard violations`
  );

  // Engine 4: RBAC Verifier (Positive & Negative Tests across all 4 roles)
  const studentAarav = resolveActorByEmail(db, "aarav.sharma@ycce.edu")!;
  const facultyPriya = resolveActorByEmail(db, "priya.deshmukh@ycce.edu")!;
  const hodCse = resolveActorByEmail(db, "dr.kulkarni@ycce.edu")!;
  const admin = resolveActorByEmail(db, "tnp.admin@ycce.edu")!;

  // Student positive & negative
  assert.equal(authorize(db, studentAarav, "student_record", { studentId: "YCCE2024CSE001" }).allowed, true);
  assert.equal(authorize(db, studentAarav, "student_record", { studentId: "YCCE2024CSE002" }).allowed, false);
  assert.equal(authorize(db, studentAarav, "document", { ownerUserId: "usr_stu_001" }).allowed, true);
  assert.equal(authorize(db, studentAarav, "document", { ownerUserId: "usr_stu_002" }).allowed, false);
  assert.equal(authorize(db, studentAarav, "timetable_repair").allowed, false);

  // Faculty positive & negative (assigned vs unassigned mentee)
  const priyaMentee = db
    .prepare("SELECT student_id FROM mentor_allocations WHERE mentor_id = 'MENTOR_CSE_01' AND is_active = 1 LIMIT 1")
    .get() as { student_id: string };
  const unassignedItStudent = "YCCE2024IT023";
  assert.equal(authorize(db, facultyPriya, "student_record", { studentId: priyaMentee.student_id }).allowed, true);
  assert.equal(authorize(db, facultyPriya, "student_record", { studentId: unassignedItStudent }).allowed, false);

  // HOD positive & negative (own dept vs other dept vs admin action)
  assert.equal(authorize(db, hodCse, "department_analytics", { departmentId: "dept_cse" }).allowed, true);
  assert.equal(authorize(db, hodCse, "department_analytics", { departmentId: "dept_it" }).allowed, false);
  assert.equal(authorize(db, hodCse, "timetable_repair").allowed, false);

  // Admin positive
  assert.equal(authorize(db, admin, "institution_analytics").allowed, true);
  assert.equal(authorize(db, admin, "timetable_repair").allowed, true);
  assert.equal(authorize(db, admin, "mentor_allocation").allowed, true);

  const auditCount = (db.prepare("SELECT COUNT(*) as c FROM audit_logs").get() as { c: number }).c;
  assert.ok(auditCount >= 10, "Audit logs must record engine & RBAC decisions");
  console.log(`[PASS] 7. RBAC Verifier: Positive & negative checks passed across all 4 roles (${auditCount} audit logs)`);

  console.log("==========================================================");
  console.log("  ALL DETERMINISTIC VERIFICATION CHECKS PASSED (7/7)");
  console.log("==========================================================");
} finally {
  cleanup();
}
