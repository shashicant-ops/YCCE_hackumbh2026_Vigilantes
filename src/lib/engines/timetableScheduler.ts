import { DatabaseSync } from "node:sqlite";
import { logAudit, withTransaction } from "@/lib/db";

const DAYS = ["MON", "TUE", "WED", "THU", "FRI"] as const;
const SLOTS = [1, 2, 3, 4, 5, 6] as const;

export interface ConstraintViolation {
  type: "ROOM_OVERLAP" | "FACULTY_OVERLAP" | "GROUP_OVERLAP" | "INVALID_ROOM" | "UNAVAILABLE_RESOURCE";
  slotId: string;
  detail: string;
}

export interface TimetableValidationResult {
  valid: boolean;
  totalActiveSlots: number;
  unscheduledCount: number;
  violations: ConstraintViolation[];
}

export interface DisruptionRepairResult {
  outageId: string;
  affectedSlotsCount: number;
  repairedSlotsCount: number;
  unscheduledSlots: Array<{ slotId: string; subjectCode: string; groupName: string; reason: string }>;
  validation: TimetableValidationResult;
}

function isOutageMatch(
  outages: Array<{ outage_type: string; target_id: string; day_of_week: string; slot_index: number | null }>,
  type: "room" | "faculty",
  targetId: string,
  day: string,
  slotIdx: number
): boolean {
  return outages.some(
    (o) =>
      o.outage_type === type &&
      o.target_id === targetId &&
      o.day_of_week === day &&
      (o.slot_index === null || o.slot_index === slotIdx)
  );
}

export function validateTimetable(db: DatabaseSync): TimetableValidationResult {
  const slots = db
    .prepare(
      `SELECT ts.id, ts.department_id, ts.student_group_id, ts.subject_id, ts.faculty_id, ts.room_id,
              ts.day_of_week, ts.slot_index, ts.status,
              r.capacity as room_capacity, r.room_type, r.is_available as room_available,
              f.is_available as faculty_available,
              sg.size as group_size,
              sub.requires_lab
       FROM timetable_slots ts
       JOIN rooms r ON r.id = ts.room_id
       JOIN faculty f ON f.faculty_id = ts.faculty_id
       JOIN student_groups sg ON sg.id = ts.student_group_id
       JOIN subjects sub ON sub.id = ts.subject_id`
    )
    .all() as Array<{
    id: string;
    department_id: string;
    student_group_id: string;
    subject_id: string;
    faculty_id: string;
    room_id: string;
    day_of_week: string;
    slot_index: number;
    status: string;
    room_capacity: number;
    room_type: string;
    room_available: number;
    faculty_available: number;
    group_size: number;
    requires_lab: number;
  }>;

  const activeOutages = db
    .prepare("SELECT outage_type, target_id, day_of_week, slot_index FROM outages WHERE resolved = 0")
    .all() as Array<{ outage_type: string; target_id: string; day_of_week: string; slot_index: number | null }>;

  const violations: ConstraintViolation[] = [];
  const roomUsed = new Map<string, string>();
  const facUsed = new Map<string, string>();
  const grpUsed = new Map<string, string>();

  let activeCount = 0;
  let unscheduledCount = 0;

  for (const s of slots) {
    if (s.status === "unscheduled") {
      unscheduledCount++;
      continue;
    }
    activeCount++;

    const rKey = `${s.day_of_week}:${s.slot_index}:${s.room_id}`;
    if (roomUsed.has(rKey)) {
      violations.push({ type: "ROOM_OVERLAP", slotId: s.id, detail: `Room ${s.room_id} double-booked at ${s.day_of_week} slot ${s.slot_index}` });
    } else {
      roomUsed.set(rKey, s.id);
    }

    const fKey = `${s.day_of_week}:${s.slot_index}:${s.faculty_id}`;
    if (facUsed.has(fKey)) {
      violations.push({ type: "FACULTY_OVERLAP", slotId: s.id, detail: `Faculty ${s.faculty_id} double-booked at ${s.day_of_week} slot ${s.slot_index}` });
    } else {
      facUsed.set(fKey, s.id);
    }

    const gKey = `${s.day_of_week}:${s.slot_index}:${s.student_group_id}`;
    if (grpUsed.has(gKey)) {
      violations.push({ type: "GROUP_OVERLAP", slotId: s.id, detail: `Group ${s.student_group_id} double-booked at ${s.day_of_week} slot ${s.slot_index}` });
    } else {
      grpUsed.set(gKey, s.id);
    }

    if (s.room_capacity < s.group_size || (s.requires_lab === 1 && s.room_type !== "lab")) {
      violations.push({ type: "INVALID_ROOM", slotId: s.id, detail: `Room ${s.room_id} invalid for group ${s.student_group_id} / lab=${s.requires_lab}` });
    }

    if (
      s.room_available === 0 ||
      s.faculty_available === 0 ||
      isOutageMatch(activeOutages, "room", s.room_id, s.day_of_week, s.slot_index) ||
      isOutageMatch(activeOutages, "faculty", s.faculty_id, s.day_of_week, s.slot_index)
    ) {
      violations.push({ type: "UNAVAILABLE_RESOURCE", slotId: s.id, detail: `Unavailable room or faculty at ${s.day_of_week} slot ${s.slot_index}` });
    }
  }

  return {
    valid: violations.length === 0,
    totalActiveSlots: activeCount,
    unscheduledCount,
    violations,
  };
}

export function generateConflictFreeTimetable(
  db: DatabaseSync,
  actorUserId: string | null = "usr_admin_1",
  actorRole = "admin"
): TimetableValidationResult {
  return withTransaction(db, () => {
    db.prepare("DELETE FROM timetable_slots").run();

    const groups = db.prepare("SELECT * FROM student_groups ORDER BY id").all() as Array<{
      id: string;
      department_id: string;
      name: string;
      size: number;
    }>;

    const subjects = db.prepare("SELECT * FROM subjects ORDER BY id").all() as Array<{
      id: string;
      code: string;
      department_id: string;
      requires_lab: number;
    }>;

    const facultyList = db.prepare("SELECT * FROM faculty WHERE is_available = 1 ORDER BY faculty_id").all() as Array<{
      faculty_id: string;
      department_id: string;
    }>;

    const rooms = db.prepare("SELECT * FROM rooms WHERE is_available = 1 ORDER BY id").all() as Array<{
      id: string;
      capacity: number;
      room_type: string;
    }>;

    const activeOutages = db
      .prepare("SELECT outage_type, target_id, day_of_week, slot_index FROM outages WHERE resolved = 0")
      .all() as Array<{ outage_type: string; target_id: string; day_of_week: string; slot_index: number | null }>;

    const roomOccupied = new Set<string>();
    const facOccupied = new Set<string>();
    const grpOccupied = new Set<string>();

    const insertSlot = db.prepare(
      `INSERT INTO timetable_slots (id, department_id, student_group_id, subject_id, faculty_id, room_id, day_of_week, slot_index, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    let counter = 1;

    for (const grp of groups) {
      const deptSubjects = subjects.filter((s) => s.department_id === grp.department_id);
      const deptFaculty = facultyList.filter((f) => f.department_id === grp.department_id);

      for (let sIdx = 0; sIdx < deptSubjects.length; sIdx++) {
        const sub = deptSubjects[sIdx];
        const primaryFaculty = deptFaculty[sIdx % deptFaculty.length];

        // 2 sessions per subject per week
        for (let session = 0; session < 2; session++) {
          let placed = false;

          for (const day of DAYS) {
            if (placed) break;
            for (const slotIdx of SLOTS) {
              if (grpOccupied.has(`${day}:${slotIdx}:${grp.id}`)) continue;

              // Pick available faculty in department
              const candidateFac = [primaryFaculty, ...deptFaculty.filter((f) => f.faculty_id !== primaryFaculty.faculty_id)].find(
                (f) =>
                  !facOccupied.has(`${day}:${slotIdx}:${f.faculty_id}`) &&
                  !isOutageMatch(activeOutages, "faculty", f.faculty_id, day, slotIdx)
              );
              if (!candidateFac) continue;

              // Pick valid room
              const candidateRoom = rooms.find(
                (r) =>
                  r.capacity >= grp.size &&
                  (sub.requires_lab === 0 || r.room_type === "lab") &&
                  !roomOccupied.has(`${day}:${slotIdx}:${r.id}`) &&
                  !isOutageMatch(activeOutages, "room", r.id, day, slotIdx)
              );
              if (!candidateRoom) continue;

              const slotId = `tt_${String(counter++).padStart(3, "0")}`;
              insertSlot.run(
                slotId,
                grp.department_id,
                grp.id,
                sub.id,
                candidateFac.faculty_id,
                candidateRoom.id,
                day,
                slotIdx,
                "active"
              );

              roomOccupied.add(`${day}:${slotIdx}:${candidateRoom.id}`);
              facOccupied.add(`${day}:${slotIdx}:${candidateFac.faculty_id}`);
              grpOccupied.add(`${day}:${slotIdx}:${grp.id}`);
              placed = true;
              break;
            }
          }
        }
      }
    }

    const validation = validateTimetable(db);
    logAudit(db, {
      actorUserId,
      actorRole,
      action: "GENERATE_TIMETABLE",
      resourceType: "timetable_slots",
      details: { totalActiveSlots: validation.totalActiveSlots, violations: validation.violations.length },
      status: validation.valid ? "SUCCESS" : "FAILED",
    });

    return validation;
  });
}

export function repairTimetableDisruption(
  db: DatabaseSync,
  params: {
    outageType: "room" | "faculty";
    targetId: string;
    dayOfWeek: string;
    slotIndex?: number | null;
    reason: string;
  },
  actorUserId: string | null = "usr_admin_1",
  actorRole = "admin"
): DisruptionRepairResult {
  return withTransaction(db, () => {
    const outageId = `out_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    db.prepare(
      "INSERT INTO outages (id, outage_type, target_id, day_of_week, slot_index, reason, resolved) VALUES (?, ?, ?, ?, ?, ?, 0)"
    ).run(outageId, params.outageType, params.targetId, params.dayOfWeek, params.slotIndex ?? null, params.reason);

    const allSlots = db
      .prepare(
        `SELECT ts.*, sg.size as group_size, sg.name as group_name, sub.requires_lab, sub.code as subject_code
         FROM timetable_slots ts
         JOIN student_groups sg ON sg.id = ts.student_group_id
         JOIN subjects sub ON sub.id = ts.subject_id`
      )
      .all() as Array<{
      id: string;
      department_id: string;
      student_group_id: string;
      subject_id: string;
      faculty_id: string;
      room_id: string;
      day_of_week: string;
      slot_index: number;
      status: string;
      group_size: number;
      group_name: string;
      requires_lab: number;
      subject_code: string;
    }>;

    const activeOutages = db
      .prepare("SELECT outage_type, target_id, day_of_week, slot_index FROM outages WHERE resolved = 0")
      .all() as Array<{ outage_type: string; target_id: string; day_of_week: string; slot_index: number | null }>;

    const affected = allSlots.filter((s) => {
      if (s.status === "unscheduled") return false;
      if (s.day_of_week !== params.dayOfWeek) return false;
      if (params.slotIndex != null && s.slot_index !== params.slotIndex) return false;
      return params.outageType === "room" ? s.room_id === params.targetId : s.faculty_id === params.targetId;
    });

    const affectedIds = new Set(affected.map((a) => a.id));

    const roomOccupied = new Set<string>();
    const facOccupied = new Set<string>();
    const grpOccupied = new Set<string>();

    for (const s of allSlots) {
      if (affectedIds.has(s.id) || s.status === "unscheduled") continue;
      roomOccupied.add(`${s.day_of_week}:${s.slot_index}:${s.room_id}`);
      facOccupied.add(`${s.day_of_week}:${s.slot_index}:${s.faculty_id}`);
      grpOccupied.add(`${s.day_of_week}:${s.slot_index}:${s.student_group_id}`);
    }

    const rooms = db.prepare("SELECT * FROM rooms WHERE is_available = 1 ORDER BY id").all() as Array<{
      id: string;
      capacity: number;
      room_type: string;
    }>;
    const facultyList = db.prepare("SELECT * FROM faculty WHERE is_available = 1 ORDER BY faculty_id").all() as Array<{
      faculty_id: string;
      department_id: string;
    }>;

    let repairedSlotsCount = 0;
    const unscheduledSlots: Array<{ slotId: string; subjectCode: string; groupName: string; reason: string }> = [];

    for (const slot of affected) {
      let repaired = false;
      const deptFaculty = facultyList.filter((f) => f.department_id === slot.department_id);

      for (const day of DAYS) {
        if (repaired) break;
        for (const slotIdx of SLOTS) {
          if (grpOccupied.has(`${day}:${slotIdx}:${slot.student_group_id}`)) continue;

          // Prefer keeping original faculty if available, otherwise another dept faculty
          const orderedFaculty = [
            ...deptFaculty.filter((f) => f.faculty_id === slot.faculty_id),
            ...deptFaculty.filter((f) => f.faculty_id !== slot.faculty_id),
          ];
          const candFac = orderedFaculty.find(
            (f) =>
              !facOccupied.has(`${day}:${slotIdx}:${f.faculty_id}`) &&
              !isOutageMatch(activeOutages, "faculty", f.faculty_id, day, slotIdx)
          );
          if (!candFac) continue;

          const orderedRooms = [
            ...rooms.filter((r) => r.id === slot.room_id),
            ...rooms.filter((r) => r.id !== slot.room_id),
          ];
          const candRoom = orderedRooms.find(
            (r) =>
              r.capacity >= slot.group_size &&
              (slot.requires_lab === 0 || r.room_type === "lab") &&
              !roomOccupied.has(`${day}:${slotIdx}:${r.id}`) &&
              !isOutageMatch(activeOutages, "room", r.id, day, slotIdx)
          );
          if (!candRoom) continue;

          db.prepare(
            `UPDATE timetable_slots
             SET day_of_week = ?, slot_index = ?, room_id = ?, faculty_id = ?, status = 'repaired', updated_at = datetime('now')
             WHERE id = ?`
          ).run(day, slotIdx, candRoom.id, candFac.faculty_id, slot.id);

          roomOccupied.add(`${day}:${slotIdx}:${candRoom.id}`);
          facOccupied.add(`${day}:${slotIdx}:${candFac.faculty_id}`);
          grpOccupied.add(`${day}:${slotIdx}:${slot.student_group_id}`);
          repairedSlotsCount++;
          repaired = true;
          break;
        }
      }

      if (!repaired) {
        db.prepare("UPDATE timetable_slots SET status = 'unscheduled', updated_at = datetime('now') WHERE id = ?").run(slot.id);
        unscheduledSlots.push({
          slotId: slot.id,
          subjectCode: slot.subject_code,
          groupName: slot.group_name,
          reason: "No conflict-free alternative room/faculty/group slot available",
        });
      }
    }

    const validation = validateTimetable(db);

    // Immediate student & campus notification on timetable change
    if (affected.length > 0) {
      db.prepare(
        `INSERT INTO announcements (id, title, body, category, target_role, posted_by)
         VALUES (?, ?, ?, 'timetable_alert', 'all', ?)`
      ).run(
        `ann_tt_${Date.now()}`,
        `Live Timetable Repair: ${params.outageType.toUpperCase()} ${params.targetId} (${params.dayOfWeek})`,
        `${repairedSlotsCount}/${affected.length} affected slots repaired with ${validation.violations.length} hard constraint violations. Reason: ${params.reason}`,
        actorUserId ?? "usr_admin_1"
      );

      const affectedGroupIds = [...new Set(affected.map((a) => a.student_group_id))];
      for (const gid of affectedGroupIds) {
        const groupUsers = db
          .prepare("SELECT user_id FROM students WHERE student_group_id = ?")
          .all(gid) as Array<{ user_id: string }>;
        const insertNotif = db.prepare(
          "INSERT INTO notifications (id, user_id, title, message, notif_type) VALUES (?, ?, ?, ?, 'timetable_repair')"
        );
        for (const gu of groupUsers) {
          insertNotif.run(
            `notif_tt_${Date.now()}_${gu.user_id}`,
            gu.user_id,
            "Immediate Timetable Update",
            `Your class schedule for ${params.dayOfWeek} was automatically updated due to ${params.reason}.`
          );
        }
      }
    }

    logAudit(db, {
      actorUserId,
      actorRole,
      action: "REPAIR_TIMETABLE_DISRUPTION",
      resourceType: "timetable_slots",
      resourceId: outageId,
      details: {
        outageType: params.outageType,
        targetId: params.targetId,
        affectedCount: affected.length,
        repairedSlotsCount,
        unscheduledCount: unscheduledSlots.length,
        violations: validation.violations.length,
      },
      status: validation.valid ? "SUCCESS" : "FAILED",
    });

    return {
      outageId,
      affectedSlotsCount: affected.length,
      repairedSlotsCount,
      unscheduledSlots,
      validation,
    };
  });
}
