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
  averageMatchScore: number;
  seniorPeerPairsCount: number;
}

interface StudentRow {
  student_id: string;
  user_id: string;
  department_id: string;
  cgpa: number;
  active_backlogs: number;
  interests_json: string;
  full_name: string;
  is_at_risk: number;
}

interface MentorRow {
  mentor_id: string;
  department_id: string;
  max_load: number;
  is_eligible: number;
  faculty_name: string;
  expertise_json: string;
}

interface WeakSubjectInfo {
  subjectCode: string;
  subjectName: string;
  totalPct: number;
  isBacklog: number;
}

function parseList(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    const arr = JSON.parse(json);
    return Array.isArray(arr) ? arr.map((x) => String(x)) : [];
  } catch {
    return [];
  }
}

function tokenize(items: string[]): string[] {
  return items
    .flatMap((s) => s.toLowerCase().split(/[\s/,&-]+/))
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}

const SUBJECT_TO_DOMAIN_KEYWORDS: Record<string, string[]> = {
  CS301: ["algorithms", "data", "structures", "competitive"],
  CS302: ["ai", "ml", "machine", "learning", "python", "cloud"],
  CS303: ["operating", "systems", "distributed", "cybersecurity", "linux"],
  CS304: ["database", "dbms", "sql", "cloud", "backend"],
  IT301: ["web", "engineering", "full-stack", "devops", "cloud"],
  IT302: ["networks", "security", "cybersecurity", "iot"],
  EC301: ["vlsi", "embedded", "signal"],
  EC302: ["embedded", "systems", "iot", "robotics"],
};

function computeWeightedMatch(
  weak: WeakSubjectInfo | null,
  interests: string[],
  expertise: string[],
  currentLoad: number,
  maxCap: number
): { score: number; reason: string } {
  const expTokens = tokenize(expertise);
  const intTokens = tokenize(interests);

  // 1. 50% Subject Weakness -> Professor Expertise
  let weaknessPts = 18; // base department fit
  let matchedSubjectDomain = expertise[0] ?? "Core Dept";
  if (weak) {
    const subjKeywords = [
      ...tokenize([weak.subjectCode, weak.subjectName]),
      ...(SUBJECT_TO_DOMAIN_KEYWORDS[weak.subjectCode] ?? []),
    ];
    const overlap = subjKeywords.filter((k) => expTokens.some((e) => e.includes(k) || k.includes(e)));
    if (overlap.length >= 2) {
      weaknessPts = 50;
      matchedSubjectDomain = expertise.find((e) => tokenize([e]).some((t) => subjKeywords.includes(t))) ?? expertise[0] ?? weak.subjectCode;
    } else if (overlap.length === 1) {
      weaknessPts = 36;
      matchedSubjectDomain = expertise.find((e) => tokenize([e]).some((t) => subjKeywords.includes(t))) ?? expertise[0] ?? weak.subjectCode;
    }
  }

  // 2. 35% Student Interest -> Professor Specialization/Domain
  const matchedInterests = interests.filter((intr) => {
    const itoks = tokenize([intr]);
    return itoks.some((t) => expTokens.some((e) => e.includes(t) || t.includes(e)));
  });
  let interestPts = 12;
  if (matchedInterests.length >= 2) {
    interestPts = 35;
  } else if (matchedInterests.length === 1) {
    interestPts = 26;
  }

  // 3. 15% Load-Balance Factor (1 - current_load / 20)
  const loadRatio = Math.max(0, 1 - currentLoad / Math.max(1, maxCap));
  const loadPts = Math.round(15 * loadRatio);

  const totalScore = Math.min(100, Math.round(weaknessPts + interestPts + loadPts));
  const weakLabel = weak
    ? `Weak in ${weak.subjectCode} (${Number(weak.totalPct).toFixed(1)}%${weak.isBacklog ? ", Backlog" : ""})`
    : "Balanced Academics";
  const intLabel = matchedInterests.length > 0 ? matchedInterests.join(", ") : interests[0] ?? "General";
  const reason = `${weakLabel} -> Expertise [${matchedSubjectDomain}] (+${weaknessPts}) | Interest [${intLabel}] (+${interestPts}) | Load ${currentLoad}/${maxCap} (+${loadPts})`;

  return { score: totalScore, reason };
}

export function allocateMentorsDeterministically(
  db: DatabaseSync,
  actorUserId: string | null = "usr_admin_1",
  actorRole = "admin"
): MentorAllocationSummary {
  return withTransaction(db, () => {
    const students = db
      .prepare(
        `SELECT s.student_id, s.user_id, s.department_id, s.cgpa, s.active_backlogs, s.interests_json,
                u.full_name, COALESCE(rf.is_at_risk, 0) as is_at_risk
         FROM students s
         JOIN users u ON u.id = s.user_id
         LEFT JOIN risk_flags rf ON rf.student_id = s.student_id
         ORDER BY COALESCE(rf.is_at_risk, 0) DESC, s.department_id, s.student_id`
      )
      .all() as unknown as StudentRow[];

    const mentors = db
      .prepare(
        `SELECT m.mentor_id, m.department_id, m.max_load, m.is_eligible,
                u.full_name as faculty_name, f.expertise_json
         FROM mentors m
         JOIN faculty f ON f.faculty_id = m.faculty_id
         JOIN users u ON u.id = f.user_id
         WHERE m.is_eligible = 1 AND f.is_available = 1
         ORDER BY m.department_id, m.mentor_id`
      )
      .all() as unknown as MentorRow[];

    // Preload weakest subject per student
    const marksRows = db
      .prepare(
        `SELECT mk.student_id, sub.code as subject_code, sub.name as subject_name, mk.total_pct, mk.is_backlog
         FROM marks mk
         JOIN subjects sub ON sub.id = mk.subject_id
         ORDER BY mk.is_backlog DESC, mk.total_pct ASC`
      )
      .all() as Array<{
      student_id: string;
      subject_code: string;
      subject_name: string;
      total_pct: number;
      is_backlog: number;
    }>;

    const weakestByStudent = new Map<string, WeakSubjectInfo>();
    for (const r of marksRows) {
      if (!weakestByStudent.has(r.student_id)) {
        weakestByStudent.set(r.student_id, {
          subjectCode: r.subject_code,
          subjectName: r.subject_name,
          totalPct: r.total_pct,
          isBacklog: r.is_backlog,
        });
      }
    }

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
      `INSERT INTO mentor_allocations (student_id, mentor_id, is_active, allocation_reason, match_score, match_reason)
       VALUES (?, ?, 1, 'DETERMINISTIC_WEIGHTED_MATCH_CAP_20', ?, ?)`
    );

    const unassignedStudents: string[] = [];
    let assignedCount = 0;
    let totalMatchScore = 0;

    for (const stu of students) {
      const interests = parseList(stu.interests_json);
      const weak = weakestByStudent.get(stu.student_id) ?? null;

      const candidates = mentors
        .filter((m) => m.department_id === stu.department_id)
        .filter((m) => {
          const cap = Math.min(m.max_load, 20);
          return (loadMap.get(m.mentor_id) ?? 0) < cap;
        })
        .map((m) => {
          const cap = Math.min(m.max_load, 20);
          const load = loadMap.get(m.mentor_id) ?? 0;
          const expertise = parseList(m.expertise_json);
          const { score, reason } = computeWeightedMatch(weak, interests, expertise, load, cap);
          return { mentor: m, load, score, reason };
        })
        .sort((a, b) => {
          if (b.score !== a.score) return b.score - a.score;
          if (a.load !== b.load) return a.load - b.load;
          return a.mentor.mentor_id.localeCompare(b.mentor.mentor_id);
        });

      if (candidates.length === 0) {
        unassignedStudents.push(stu.student_id);
        continue;
      }

      const best = candidates[0];
      insertAlloc.run(stu.student_id, best.mentor.mentor_id, best.score, best.reason);
      loadMap.set(best.mentor.mentor_id, best.load + 1);
      assignedCount++;
      totalMatchScore += best.score;
    }

    // Secondary Deterministic Senior Peer Buddy Pairing (stored separately in peer_mentorship)
    // Eligible seniors: CGPA >= 8.0, 0 backlogs, max 3 mentees per senior
    db.prepare("DELETE FROM peer_mentorship WHERE status = 'senior_buddy'").run();

    const seniorCandidates = students.filter((s) => s.cgpa >= 8.0 && s.active_backlogs === 0 && s.is_at_risk === 0);
    const seniorLoad = new Map<string, number>();
    for (const sc of seniorCandidates) {
      seniorLoad.set(sc.student_id, 0);
    }

    const insertBuddy = db.prepare(
      `INSERT INTO peer_mentorship (id, junior_student_id, senior_or_faculty_user_id, shared_interest, match_score, status)
       VALUES (?, ?, ?, ?, ?, 'senior_buddy')`
    );

    let seniorPeerPairsCount = 0;
    const buddyTargets = students.filter((s) => s.is_at_risk === 1 || s.active_backlogs > 0 || s.cgpa < 8.5);
    for (const stu of buddyTargets) {
      const stuInts = tokenize(parseList(stu.interests_json));
      const eligible = seniorCandidates
        .filter((sc) => sc.department_id === stu.department_id && sc.student_id !== stu.student_id)
        .filter((sc) => (seniorLoad.get(sc.student_id) ?? 0) < 3)
        .map((sc) => {
          const scInts = parseList(sc.interests_json);
          const scToks = tokenize(scInts);
          const overlap = stuInts.filter((t) => scToks.includes(t));
          const load = seniorLoad.get(sc.student_id) ?? 0;
          const buddyScore = Math.min(99, 70 + overlap.length * 10 - load * 4 + (sc.cgpa >= 9.0 ? 5 : 0));
          return { senior: sc, shared: overlap[0] ?? scInts[0] ?? "Peer Study", buddyScore, load };
        })
        .sort((a, b) => (b.buddyScore !== a.buddyScore ? b.buddyScore - a.buddyScore : a.load - b.load));

      if (eligible.length > 0) {
        const chosen = eligible[0];
        insertBuddy.run(
          `sb_${stu.student_id}`,
          stu.student_id,
          chosen.senior.user_id,
          chosen.shared,
          chosen.buddyScore
        );
        seniorLoad.set(chosen.senior.student_id, chosen.load + 1);
        seniorPeerPairsCount++;
      }
    }

    const mentorLoads = mentors.map((m) => ({
      mentorId: m.mentor_id,
      facultyName: m.faculty_name,
      departmentId: m.department_id,
      activeCount: loadMap.get(m.mentor_id) ?? 0,
      maxLoad: Math.min(m.max_load, 20),
    }));

    const maxLoadViolations = mentorLoads.filter((ml) => ml.activeCount > 20 || ml.activeCount > ml.maxLoad).length;
    const averageMatchScore = assignedCount > 0 ? Math.round((totalMatchScore / assignedCount) * 10) / 10 : 0;

    logAudit(db, {
      actorUserId,
      actorRole,
      action: "RUN_MENTOR_ALLOCATOR",
      resourceType: "mentor_allocations",
      details: {
        assignedCount,
        unassignedCount: unassignedStudents.length,
        maxLoadViolations,
        averageMatchScore,
        seniorPeerPairsCount,
      },
      status: unassignedStudents.length === 0 && maxLoadViolations === 0 ? "SUCCESS" : "FAILED",
    });

    return {
      totalStudents: students.length,
      assignedCount,
      unassignedStudents,
      mentorLoads,
      maxLoadViolations,
      averageMatchScore,
      seniorPeerPairsCount,
    };
  });
}

export function reassignStudentMentor(
  db: DatabaseSync,
  studentId: string,
  newMentorId: string,
  actorUserId: string | null = "usr_admin_1",
  actorRole = "admin"
): { ok: boolean; error?: string; matchScore?: number; matchReason?: string } {
  return withTransaction(db, () => {
    const stu = db
      .prepare("SELECT student_id, department_id, interests_json FROM students WHERE student_id = ?")
      .get(studentId) as { student_id: string; department_id: string; interests_json: string } | undefined;
    if (!stu) return { ok: false, error: "Student not found" };

    const mentor = db
      .prepare(
        `SELECT m.mentor_id, m.department_id, m.max_load, f.expertise_json, u.full_name as faculty_name
         FROM mentors m
         JOIN faculty f ON f.faculty_id = m.faculty_id
         JOIN users u ON u.id = f.user_id
         WHERE m.mentor_id = ? AND m.is_eligible = 1`
      )
      .get(newMentorId) as
      | { mentor_id: string; department_id: string; max_load: number; expertise_json: string; faculty_name: string }
      | undefined;

    if (!mentor) return { ok: false, error: "Target mentor not found or ineligible" };
    if (mentor.department_id !== stu.department_id) {
      return { ok: false, error: "Department mismatch: mentor must belong to student's department" };
    }

    const activeLoadRow = db
      .prepare("SELECT COUNT(*) as c FROM mentor_allocations WHERE mentor_id = ? AND is_active = 1 AND student_id != ?")
      .get(newMentorId, studentId) as { c: number };
    const cap = Math.min(mentor.max_load, 20);
    if (activeLoadRow.c >= cap) {
      return { ok: false, error: `Hard cap reached: ${mentor.faculty_name} already has ${activeLoadRow.c}/${cap} mentees` };
    }

    const weakRow = db
      .prepare(
        `SELECT sub.code as subject_code, sub.name as subject_name, mk.total_pct, mk.is_backlog
         FROM marks mk JOIN subjects sub ON sub.id = mk.subject_id
         WHERE mk.student_id = ? ORDER BY mk.is_backlog DESC, mk.total_pct ASC LIMIT 1`
      )
      .get(studentId) as
      | { subject_code: string; subject_name: string; total_pct: number; is_backlog: number }
      | undefined;

    const weak: WeakSubjectInfo | null = weakRow
      ? {
          subjectCode: weakRow.subject_code,
          subjectName: weakRow.subject_name,
          totalPct: weakRow.total_pct,
          isBacklog: weakRow.is_backlog,
        }
      : null;

    const { score, reason } = computeWeightedMatch(
      weak,
      parseList(stu.interests_json),
      parseList(mentor.expertise_json),
      activeLoadRow.c,
      cap
    );

    db.prepare(
      "UPDATE mentor_allocations SET is_active = 0, ended_at = datetime('now') WHERE student_id = ? AND is_active = 1"
    ).run(studentId);

    db.prepare(
      `INSERT INTO mentor_allocations (student_id, mentor_id, is_active, allocation_reason, match_score, match_reason)
       VALUES (?, ?, 1, 'MANUAL_REASSIGN_CAP_20', ?, ?)`
    ).run(studentId, newMentorId, score, `Reassigned | ${reason}`);

    logAudit(db, {
      actorUserId,
      actorRole,
      action: "REASSIGN_MENTOR",
      resourceType: "mentor_allocations",
      resourceId: studentId,
      details: { newMentorId, matchScore: score, loadAfter: activeLoadRow.c + 1 },
      status: "SUCCESS",
    });

    return { ok: true, matchScore: score, matchReason: `Reassigned | ${reason}` };
  });
}
