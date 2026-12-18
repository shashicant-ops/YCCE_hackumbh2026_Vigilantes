import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { seedDatabase } from "@/lib/seed";
import { allocateMentorsDeterministically } from "@/lib/engines/mentorAllocator";
import { evaluateEarlyWarningRisk } from "@/lib/engines/riskEngine";
import { generateConflictFreeTimetable } from "@/lib/engines/timetableScheduler";
import { ActorContext, resolveActorByEmail } from "@/lib/engines/rbac";

let initialized = false;

export function ensureInitialized() {
  const db = getDb();
  if (!initialized) {
    const res = seedDatabase(db, false);
    if (res.seeded) {
      allocateMentorsDeterministically(db);
      evaluateEarlyWarningRisk(db);
      generateConflictFreeTimetable(db);
    } else {
      // Ensure timetable & allocations exist if DB was partially initialized
      const ttCount = (db.prepare("SELECT COUNT(*) as c FROM timetable_slots").get() as { c: number }).c;
      if (ttCount === 0) {
        allocateMentorsDeterministically(db);
        evaluateEarlyWarningRisk(db);
        generateConflictFreeTimetable(db);
      }
    }
    initialized = true;
  }
  return db;
}

export async function getRequestActor(req?: NextRequest): Promise<ActorContext | null> {
  const db = ensureInitialized();
  const headerEmail = req?.headers.get("x-ycce-actor-email");
  if (headerEmail) {
    return resolveActorByEmail(db, headerEmail);
  }
  const cookieStore = await cookies();
  const sessionEmail = cookieStore.get("ycce_actor_email")?.value;
  if (!sessionEmail) {
    return resolveActorByEmail(db, "aarav.sharma@ycce.edu");
  }
  return resolveActorByEmail(db, sessionEmail);
}
