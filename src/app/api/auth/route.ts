import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { ensureInitialized, getRequestActor } from "@/lib/apiAuth";
import { logAudit } from "@/lib/db";
import { resolveActorByEmail } from "@/lib/engines/rbac";

const DEMO_ACCOUNTS = [
  { email: "aarav.sharma@ycce.edu", role: "student", label: "Aarav Sharma (Student - CSE)", department: "CSE" },
  { email: "rohan.verma@ycce.edu", role: "student", label: "Rohan Verma (At-Risk Student - CSE)", department: "CSE" },
  { email: "priya.deshmukh@ycce.edu", role: "faculty", label: "Prof. Priya Deshmukh (Faculty Mentor)", department: "CSE" },
  { email: "dr.kulkarni@ycce.edu", role: "hod", label: "Dr. Arvind Kulkarni (HOD CSE)", department: "CSE" },
  { email: "tnp.admin@ycce.edu", role: "admin", label: "Dr. Rajeshwari Deshpande (Admin / T&P)", department: "Institution" },
];

export async function GET(req: NextRequest) {
  const db = ensureInitialized();
  const actor = await getRequestActor(req);
  const user = actor
    ? db
        .prepare("SELECT id, email, full_name, department_id FROM users WHERE id = ?")
        .get(actor.userId)
    : null;

  return NextResponse.json({
    actor,
    user,
    demoAccounts: DEMO_ACCOUNTS,
  });
}

export async function POST(req: NextRequest) {
  const db = ensureInitialized();
  const body = (await req.json()) as { email?: string; password?: string };
  if (!body.email) {
    return NextResponse.json({ error: "Email is required" }, { status: 400 });
  }

  if (body.password !== undefined) {
    const pwHash = crypto.createHash("sha256").update(body.password).digest("hex");
    const row = db
      .prepare("SELECT password_hash FROM users WHERE email = ? AND is_active = 1")
      .get(body.email) as { password_hash: string } | undefined;
    if (!row || row.password_hash !== pwHash) {
      return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
    }
  }

  const actor = resolveActorByEmail(db, body.email);
  if (!actor) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }

  const cookieStore = await cookies();
  cookieStore.set("ycce_actor_email", body.email, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });

  logAudit(db, {
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: "USER_LOGIN",
    resourceType: "session",
    details: { email: body.email },
  });

  return NextResponse.json({ ok: true, actor });
}
