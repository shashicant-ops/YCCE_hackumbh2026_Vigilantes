import { DatabaseSync } from "node:sqlite";
import { logAudit } from "@/lib/db";

export type RoleName = "student" | "faculty" | "hod" | "admin";

export interface ActorContext {
  userId: string;
  role: RoleName;
  departmentId: string | null;
  studentId?: string | null;
  facultyId?: string | null;
  mentorId?: string | null;
}

export interface AuthDecision {
  allowed: boolean;
  reason: string;
}

export function resolveActorByEmail(db: DatabaseSync, email: string): ActorContext | null {
  const user = db
    .prepare(
      `SELECT u.id, u.department_id, r.name as role_name
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE u.email = ? AND u.is_active = 1`
    )
    .get(email) as { id: string; department_id: string | null; role_name: RoleName } | undefined;

  if (!user) return null;

  const stu = db.prepare("SELECT student_id FROM students WHERE user_id = ?").get(user.id) as
    | { student_id: string }
    | undefined;
  const fac = db.prepare("SELECT faculty_id FROM faculty WHERE user_id = ?").get(user.id) as
    | { faculty_id: string }
    | undefined;
  const men = fac
    ? (db.prepare("SELECT mentor_id FROM mentors WHERE faculty_id = ?").get(fac.faculty_id) as
        | { mentor_id: string }
        | undefined)
    : undefined;

  return {
    userId: user.id,
    role: user.role_name,
    departmentId: user.department_id,
    studentId: stu?.student_id ?? null,
    facultyId: fac?.faculty_id ?? null,
    mentorId: men?.mentor_id ?? null,
  };
}

export function authorize(
  db: DatabaseSync,
  actor: ActorContext,
  resource:
    | "student_record"
    | "document"
    | "department_analytics"
    | "institution_analytics"
    | "timetable_repair"
    | "mentor_allocation"
    | "grievance_manage",
  target: {
    studentId?: string;
    ownerUserId?: string;
    departmentId?: string;
  } = {}
): AuthDecision {
  let decision: AuthDecision = { allowed: false, reason: "Denied by default" };

  if (actor.role === "admin") {
    decision = { allowed: true, reason: "Admin/T&P has institution-wide permission" };
  } else if (actor.role === "hod") {
    if (resource === "institution_analytics" || resource === "timetable_repair" || resource === "mentor_allocation") {
      decision = { allowed: false, reason: "HOD cannot perform institution-wide admin operations" };
    } else if (target.departmentId && target.departmentId !== actor.departmentId) {
      decision = { allowed: false, reason: "HOD cannot access another department's records" };
    } else if (target.studentId) {
      const stu = db.prepare("SELECT department_id FROM students WHERE student_id = ?").get(target.studentId) as
        | { department_id: string }
        | undefined;
      if (stu && stu.department_id === actor.departmentId) {
        decision = { allowed: true, reason: "HOD authorized for own department student" };
      } else {
        decision = { allowed: false, reason: "Student belongs to a different department" };
      }
    } else {
      decision = { allowed: true, reason: "HOD authorized for own department" };
    }
  } else if (actor.role === "faculty") {
    if (resource === "student_record" && target.studentId && actor.mentorId) {
      const assigned = db
        .prepare("SELECT 1 FROM mentor_allocations WHERE mentor_id = ? AND student_id = ? AND is_active = 1")
        .get(actor.mentorId, target.studentId);
      if (assigned) {
        decision = { allowed: true, reason: "Faculty mentor authorized for assigned mentee" };
      } else {
        decision = { allowed: false, reason: "Faculty cannot access unassigned student's private records" };
      }
    } else {
      decision = { allowed: false, reason: "Faculty role lacks permission for this resource" };
    }
  } else if (actor.role === "student") {
    if (resource === "student_record" && target.studentId && target.studentId === actor.studentId) {
      decision = { allowed: true, reason: "Student authorized for own record" };
    } else if (resource === "document" && target.ownerUserId && target.ownerUserId === actor.userId) {
      decision = { allowed: true, reason: "Student authorized for own private DG Vault document" };
    } else {
      decision = { allowed: false, reason: "Student cannot access another user's private records or admin/HOD resources" };
    }
  }

  logAudit(db, {
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: `RBAC_CHECK:${resource}`,
    resourceType: resource,
    resourceId: target.studentId ?? target.ownerUserId ?? target.departmentId ?? null,
    details: { reason: decision.reason },
    status: decision.allowed ? "SUCCESS" : "DENIED",
  });

  return decision;
}
