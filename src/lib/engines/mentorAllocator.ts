import { DatabaseSync } from "node:sqlite";
import { logAudit, withTransaction } from "@/lib/db";

export interface MentorAllocationSummary {
  totalStudents: number;
  assignedCount: number;
  unassignedStudents: string[];
  mentorLoads: Array<{
    mentorId: string;
    facultyName: string;
    departmentId: string;
    activeCount: number;
    maxLoad: number;
  }>;
  maxLoadViolations: number;
}

export function allocateMentorsDeterministically(
  db: DatabaseSync,
  actorUserId: string | null = "usr_admin_1",
  actorRole = "admin"
): MentorAllocationSummary {
  return withTransaction(db, () => {
    const students = db
      .prepare("SELECT student_id, department_id FROM students ORDER BY department_id, student_id")
      .all() as Array<{ student_id: string; department_id: string }>;

    const mentors = db
      .prepare(
        `SELECT m.mentor_id, m.department_id, m.max_load, m.is_eligible, u.full_name as faculty_name
         FROM mentors m
         JOIN faculty f ON f.faculty_id = m.faculty_id
         JOIN users u ON u.id = f.user_id
         WHERE m.is_eligible = 1 AND f.is_available = 1
         ORDER BY m.department_id, m.mentor_id`
      )
      .all() as Array<{
      mentor_id: string;
      department_id: string;
      max_load: number;
      is_eligible: number;
      faculty_name: string;
    }>;

    // Track current load per mentor
    const loadMap = new Map<string, number>();
    for (const m of mentors) {
      loadMap.set(m.mentor_id, 0);
    }

    // Archive existing active allocations historically instead of overwriting
    db.prepare(
      "UPDATE mentor_allocations SET is_active = 0, ended_at = datetime('now') WHERE is_active = 1"
    ).run();

    const insertAlloc = db.prepare(
      `INSERT INTO mentor_allocations (student_id, mentor_id, is_active, allocation_reason)
       VALUES (?, ?, 1, 'DETERMINISTIC_BALANCED_LOAD_CAP_20')`
    );

    const unassignedStudents: string[] = [];
    let assignedCount = 0;

    for (const stu of students) {
      const deptMentors = mentors
        .filter((m) => m.department_id === stu.department_id)
        .filter((m) => {
          const cap = Math.min(m.max_load, 20);
          return (loadMap.get(m.mentor_id) ?? 0) < cap;
        })
        .sort((a, b) => {
          const diff = (loadMap.get(a.mentor_id) ?? 0) - (loadMap.get(b.mentor_id) ?? 0);
          return diff !== 0 ? diff : a.mentor_id.localeCompare(b.mentor_id);
        });

      if (deptMentors.length === 0) {
        unassignedStudents.push(stu.student_id);
        continue;
      }

      const chosen = deptMentors[0];
      insertAlloc.run(stu.student_id, chosen.mentor_id);
      loadMap.set(chosen.mentor_id, (loadMap.get(chosen.mentor_id) ?? 0) + 1);
      assignedCount++;
    }

    const mentorLoads = mentors.map((m) => ({
      mentorId: m.mentor_id,
      facultyName: m.faculty_name,
      departmentId: m.department_id,
      activeCount: loadMap.get(m.mentor_id) ?? 0,
      maxLoad: Math.min(m.max_load, 20),
    }));

    const maxLoadViolations = mentorLoads.filter((ml) => ml.activeCount > 20 || ml.activeCount > ml.maxLoad).length;

    logAudit(db, {
      actorUserId,
      actorRole,
      action: "RUN_MENTOR_ALLOCATOR",
      resourceType: "mentor_allocations",
      details: { assignedCount, unassignedCount: unassignedStudents.length, maxLoadViolations },
      status: unassignedStudents.length === 0 && maxLoadViolations === 0 ? "SUCCESS" : "FAILED",
    });

    return {
      totalStudents: students.length,
      assignedCount,
      unassignedStudents,
      mentorLoads,
      maxLoadViolations,
    };
  });
}
