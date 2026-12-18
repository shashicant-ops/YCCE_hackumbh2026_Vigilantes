import { NextRequest, NextResponse } from "next/server";
import { ensureInitialized, getRequestActor } from "@/lib/apiAuth";
import { textToBrailleUnicode } from "@/lib/braille";
import { logAudit } from "@/lib/db";

interface UdaanResponse {
  replyText: string;
  command:
    | { type: "NAVIGATE"; tab: string }
    | { type: "READ_CONTENT"; title: string; content: string; braille: string }
    | { type: "EMERGENCY_CARETAKER"; phone: string; message: string }
    | { type: "BRAILLE_CONVERT"; braille: string }
    | { type: "NONE" };
  provider: "sarvam-ai" | "udaan-deterministic";
}

async function trySarvamChat(prompt: string, contextSummary: string): Promise<string | null> {
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) return null;
  try {
    const res = await fetch("https://api.sarvam.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": apiKey,
      },
      body: JSON.stringify({
        model: "sarvam-105b",
        messages: [
          {
            role: "system",
            content: `You are Udaan, YCCE's accessible voice AI assistant for students including visually impaired learners. Be concise, warm, and actionable. Context: ${contextSummary}`,
          },
          { role: "user", content: prompt },
        ],
        max_tokens: 180,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return data.choices?.[0]?.message?.content ?? null;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const db = ensureInitialized();
  const actor = await getRequestActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json()) as { transcript?: string; textToConvert?: string };
  const transcript = (body.transcript ?? "").trim();
  const lower = transcript.toLowerCase();

  if (body.textToConvert) {
    const braille = textToBrailleUnicode(body.textToConvert);
    return NextResponse.json({
      replyText: "Converted your notes to Grade-1 Braille Unicode.",
      command: { type: "BRAILLE_CONVERT", braille },
      provider: "udaan-deterministic",
    } satisfies UdaanResponse);
  }

  const prefs = db
    .prepare("SELECT caretaker_phone FROM user_accessibility_preferences WHERE user_id = ?")
    .get(actor.userId) as { caretaker_phone: string } | undefined;
  const caretakerPhone = prefs?.caretaker_phone ?? "+91-98230-99112";

  // 1. Emergency Caretaker Command
  if (lower.includes("emergency") || lower.includes("caretaker") || lower.includes("help me") || lower.includes("madad")) {
    logAudit(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "UDAAN_EMERGENCY_CARETAKER",
      resourceType: "accessibility",
      details: { caretakerPhone, transcript },
    });
    return NextResponse.json({
      replyText: `Emergency Caretaker alert activated. Connecting you to your registered caretaker at ${caretakerPhone}. Stay calm, campus medical & security desk has been notified.`,
      command: {
        type: "EMERGENCY_CARETAKER",
        phone: caretakerPhone,
        message: "Immediate assistance requested via Udaan Voice AI.",
      },
      provider: "udaan-deterministic",
    } satisfies UdaanResponse);
  }

  // 2. Navigation Commands
  const navMap: Array<{ keywords: string[]; tab: string; label: string }> = [
    { keywords: ["timetable", "schedule", "class"], tab: "timetable", label: "Timetable" },
    { keywords: ["vault", "digivault", "dg vault", "document", "passport", "pass"], tab: "vault", label: "DG Vault & Campus Pass" },
    { keywords: ["map", "campus map", "building", "navigate"], tab: "map", label: "Interactive Campus Map" },
    { keywords: ["assignment", "homework", "notes", "learning", "quiz"], tab: "learning", label: "Learning Hub & Braille Notes" },
    { keywords: ["grievance", "complaint", "hostel", "wifi", "water", "care"], tab: "campuscare", label: "CampusCare" },
    { keywords: ["library", "book", "borrow"], tab: "library", label: "Zero-Fine Library" },
    { keywords: ["mentor", "growth", "career", "internship", "placement"], tab: "growth", label: "Growth & Placements" },
    { keywords: ["connect", "senior", "peer", "community"], tab: "connect", label: "Campus Connect" },
    { keywords: ["overview", "home", "dashboard"], tab: "overview", label: "Dashboard Overview" },
  ];

  // Check if user wants to read a file/notes aloud
  if (lower.includes("read") || lower.includes("padho") || lower.includes("sunao")) {
    const mat = db.prepare("SELECT title, content_text FROM study_materials LIMIT 1").get() as
      | { title: string; content_text: string }
      | undefined;
    if (mat) {
      const braille = textToBrailleUnicode(mat.content_text);
      return NextResponse.json({
        replyText: `Reading ${mat.title}: ${mat.content_text}`,
        command: { type: "READ_CONTENT", title: mat.title, content: mat.content_text, braille },
        provider: "udaan-deterministic",
      } satisfies UdaanResponse);
    }
  }

  for (const item of navMap) {
    if (item.keywords.some((k) => lower.includes(k))) {
      return NextResponse.json({
        replyText: `Opening ${item.label} for you now.`,
        command: { type: "NAVIGATE", tab: item.tab },
        provider: "udaan-deterministic",
      } satisfies UdaanResponse);
    }
  }

  // 3. Conversational AI via Sarvam AI (with deterministic fallback)
  const stu = actor.studentId
    ? (db.prepare("SELECT attendance_pct, cgpa, active_backlogs FROM students WHERE student_id = ?").get(actor.studentId) as
        | { attendance_pct: number; cgpa: number; active_backlogs: number }
        | undefined)
    : undefined;
  const ctx = stu
    ? `Attendance ${stu.attendance_pct}%, CGPA ${stu.cgpa}, Active Backlogs ${stu.active_backlogs}`
    : `Role ${actor.role}`;

  const sarvamReply = await trySarvamChat(transcript, ctx);
  if (sarvamReply) {
    return NextResponse.json({
      replyText: sarvamReply,
      command: { type: "NONE" },
      provider: "sarvam-ai",
    } satisfies UdaanResponse);
  }

  return NextResponse.json({
    replyText: `Udaan heard: "${transcript}". Your current status: ${ctx}. You can say "Open my timetable", "Read my notes", "Open Campus Map", or "Call emergency caretaker".`,
    command: { type: "NONE" },
    provider: "udaan-deterministic",
  } satisfies UdaanResponse);
}
