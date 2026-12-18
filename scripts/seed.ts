import { getDb } from "../src/lib/db";
import { seedDatabase } from "../src/lib/seed";
import { allocateMentorsDeterministically } from "../src/lib/engines/mentorAllocator";
import { evaluateEarlyWarningRisk } from "../src/lib/engines/riskEngine";
import { generateConflictFreeTimetable } from "../src/lib/engines/timetableScheduler";

const db = getDb();
const seedRes = seedDatabase(db, true);
const mentorRes = allocateMentorsDeterministically(db);
const riskRes = evaluateEarlyWarningRisk(db);
const ttRes = generateConflictFreeTimetable(db);

console.log("=== YCCE Campus OS Seed Complete ===");
console.log("Students seeded:", seedRes.studentCount);
console.log("Mentors assigned:", `${mentorRes.assignedCount}/${mentorRes.totalStudents}`, "Max load violations:", mentorRes.maxLoadViolations);
console.log("Risk engine F1:", riskRes.f1, "Precision:", riskRes.precision, "Recall:", riskRes.recall);
console.log("Timetable slots:", ttRes.totalActiveSlots, "Hard constraint violations:", ttRes.violations.length);
