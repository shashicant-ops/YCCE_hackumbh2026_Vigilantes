import { NextRequest, NextResponse } from "next/server";
import { ensureInitialized, getRequestActor } from "@/lib/apiAuth";
import { textToBrailleUnicode } from "@/lib/braille";
import { logAudit } from "@/lib/db";

type UdaanAction =
  | "NONE"
  | "NAVIGATE"
  | "CHECK_ACADEMICS"
  | "READ_NOTES"
  | "RENEW_LIBRARY"
  | "FILE_GRIEVANCE"
  | "APPLY_LEAVE"
  | "EMERGENCY_CARETAKER";

type UdaanCommand =
  | { type: "NAVIGATE"; tab: string }
  | { type: "READ_CONTENT"; title: string; content: string; braille: string }
  | { type: "EMERGENCY_CARETAKER"; phone: string; message: string }
  | { type: "BRAILLE_CONVERT"; braille: string }
  | { type: "ACTION_COMPLETED"; refresh: boolean; tab?: string }
  | { type: "NONE" };

interface SarvamPlan {
  reply: string;
  action: UdaanAction;
  tab?: string;
  params?: {
    category?: string;
    requestType?: string;
    reason?: string;
  };
  suggestions?: string[];
}

interface UdaanResponse {
  replyText: string;
  command: UdaanCommand;
  suggestions: string[];
  provider: "sarvam-ai" | "udaan-fallback";
}

const DEFAULT_SUGGESTIONS = [
  "Check my attendance & marks",
  "Open my timetable",
  "Read my notes in Braille",
  "Renew my library book",
  "File a Wi-Fi complaint",
  "Apply for bonafide",
];

async function understandWithSarvamAI(
  transcript: string,
  language: string,
  contextSummary: string
): Promise<SarvamPlan | null> {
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
            content: `You are Udaan, YCCE's intelligent multilingual voice agent (English, Hindi, Marathi, Hinglish).
Understand the user's natural spoken intent and map it to one of the ERP actions below.
Preferred language: ${language}. Reply in the same language the user spoke (or preferred language), concisely (1-2 natural spoken sentences), and suggest next helpful actions.

User Context: ${contextSummary}

Available Actions:
- "NAVIGATE": open a website tab. Set "tab" to one of: "overview", "timetable", "learning", "growth", "vault", "library", "campuscare", "connect", "map".
- "CHECK_ACADEMICS": user asks about attendance, marks, CGPA, backlogs, or risk status.
- "READ_NOTES": user wants to read/listen to study notes or convert notes to Braille.
- "RENEW_LIBRARY": user wants to renew a borrowed library book to avoid fines.
- "FILE_GRIEVANCE": user wants to report a hostel/wifi/water/maintenance issue. Set params.category ("wifi"|"water"|"hostel"|"maintenance") and params.reason.
- "APPLY_LEAVE": user wants to apply for leave, medical leave, bonafide, or NOC. Set params.requestType ("leave"|"medical"|"bonafide"|"noc") and params.reason.
- "EMERGENCY_CARETAKER": user needs emergency help or wants to call caretaker.
- "NONE": general conversation or greeting.

Respond ONLY with valid JSON:
{"reply":"...","action":"...","tab":"optional","params":{},"suggestions":["short suggestion 1","short suggestion 2","short suggestion 3"]}`,
          },
          { role: "user", content: transcript },
        ],
        max_tokens: 320,
      }),
    });

    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const raw = data.choices?.[0]?.message?.content?.trim();
    if (!raw) return null;

    const cleaned = raw.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(cleaned) as SarvamPlan;
    if (!parsed.reply) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const db = ensureInitialized();
  const actor = await getRequestActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json()) as {
    transcript?: string;
    textToConvert?: string;
    language?: string;
  };
  const transcript = (body.transcript ?? "").trim();
  const language = body.language ?? "en-IN";

  if (body.textToConvert) {
    const braille = textToBrailleUnicode(body.textToConvert);
    return NextResponse.json({
      replyText: "Converted your notes to Grade-1 Braille Unicode.",
      command: { type: "BRAILLE_CONVERT", braille },
      suggestions: DEFAULT_SUGGESTIONS,
      provider: "udaan-fallback",
    } satisfies UdaanResponse);
  }

  const prefs = db
    .prepare("SELECT caretaker_phone FROM user_accessibility_preferences WHERE user_id = ?")
    .get(actor.userId) as { caretaker_phone: string } | undefined;
  const caretakerPhone = prefs?.caretaker_phone ?? "+91-98230-99112";

  const stu = actor.studentId
    ? (db
        .prepare("SELECT attendance_pct, cgpa, active_backlogs FROM students WHERE student_id = ?")
        .get(actor.studentId) as { attendance_pct: number; cgpa: number; active_backlogs: number } | undefined)
    : undefined;

  const ctx = stu
    ? `Role: ${actor.role}, Attendance: ${stu.attendance_pct}%, CGPA: ${stu.cgpa}, Active Backlogs: ${stu.active_backlogs}`
    : `Role: ${actor.role}`;

  // Primary Intelligence: Sarvam AI (sarvam-105b)
  const plan = await understandWithSarvamAI(transcript, language, ctx);

  if (plan) {
    const suggestions = plan.suggestions?.length ? plan.suggestions : DEFAULT_SUGGESTIONS;

    if (plan.action === "EMERGENCY_CARETAKER") {
      logAudit(db, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: "UDAAN_EMERGENCY_CARETAKER",
        resourceType: "accessibility",
        details: { caretakerPhone, transcript },
      });
      return NextResponse.json({
        replyText: `${plan.reply} Caretaker number: ${caretakerPhone}.`,
        command: { type: "EMERGENCY_CARETAKER", phone: caretakerPhone, message: plan.reply },
        suggestions,
        provider: "sarvam-ai",
      } satisfies UdaanResponse);
    }

    if (plan.action === "CHECK_ACADEMICS" && stu) {
      return NextResponse.json({
        replyText: plan.reply,
        command: { type: "NAVIGATE", tab: "overview" },
        suggestions,
        provider: "sarvam-ai",
      } satisfies UdaanResponse);
    }

    if (plan.action === "READ_NOTES") {
      const mat = db.prepare("SELECT title, content_text FROM study_materials LIMIT 1").get() as
        | { title: string; content_text: string }
        | undefined;
      if (mat) {
        const braille = textToBrailleUnicode(mat.content_text);
        return NextResponse.json({
          replyText: `${plan.reply} ${mat.title}: ${mat.content_text}`,
          command: { type: "READ_CONTENT", title: mat.title, content: mat.content_text, braille },
          suggestions,
          provider: "sarvam-ai",
        } satisfies UdaanResponse);
      }
    }

    if (plan.action === "RENEW_LIBRARY" && actor.studentId) {
      const brw = db
        .prepare(
          `SELECT lb.id, b.title FROM library_borrowings lb JOIN library_books b ON b.id = lb.book_id
           WHERE lb.student_id = ? AND lb.returned_at IS NULL LIMIT 1`
        )
        .get(actor.studentId) as { id: string; title: string } | undefined;
      if (brw) {
        db.prepare("UPDATE library_borrowings SET due_date = date(due_date, '+7 days'), fine_amount = 0 WHERE id = ?").run(brw.id);
        return NextResponse.json({
          replyText: plan.reply,
          command: { type: "ACTION_COMPLETED", refresh: true, tab: "vault" },
          suggestions,
          provider: "sarvam-ai",
        } satisfies UdaanResponse);
      }
    }

    if (plan.action === "FILE_GRIEVANCE") {
      const category = plan.params?.category || "maintenance";
      const id = `grv_${Date.now()}`;
      db.prepare(
        `INSERT INTO grievances (id, reporter_user_id, category, title, description, location, priority, sla_hours, status)
         VALUES (?, ?, ?, ?, ?, 'Reported via Udaan Voice AI', 'high', 24, 'open')`
      ).run(id, actor.userId, category, `Voice Ticket (${category.toUpperCase()}): ${plan.params?.reason ?? transcript}`, transcript);

      return NextResponse.json({
        replyText: plan.reply,
        command: { type: "ACTION_COMPLETED", refresh: true, tab: "campuscare" },
        suggestions,
        provider: "sarvam-ai",
      } satisfies UdaanResponse);
    }

    if (plan.action === "APPLY_LEAVE" && actor.studentId) {
      const reqType = plan.params?.requestType || "bonafide";
      const id = `lr_${Date.now()}`;
      db.prepare(
        `INSERT INTO leave_requests (id, student_id, request_type, reason, from_date, to_date, status)
         VALUES (?, ?, ?, ?, date('now'), date('now', '+2 days'), 'pending')`
      ).run(id, actor.studentId, reqType, plan.params?.reason ?? transcript);

      return NextResponse.json({
        replyText: plan.reply,
        command: { type: "ACTION_COMPLETED", refresh: true, tab: "campuscare" },
        suggestions,
        provider: "sarvam-ai",
      } satisfies UdaanResponse);
    }

    if (plan.action === "NAVIGATE" && plan.tab) {
      return NextResponse.json({
        replyText: plan.reply,
        command: { type: "NAVIGATE", tab: plan.tab },
        suggestions,
        provider: "sarvam-ai",
      } satisfies UdaanResponse);
    }

    return NextResponse.json({
      replyText: plan.reply,
      command: { type: "NONE" },
      suggestions,
      provider: "sarvam-ai",
    } satisfies UdaanResponse);
  }

  // Graceful fallback only if Sarvam AI is unreachable
  return NextResponse.json({
    replyText: `Udaan heard "${transcript}". ${ctx}. Please try again or tap one of the suggested actions.`,
    command: { type: "NONE" },
    suggestions: DEFAULT_SUGGESTIONS,
    provider: "udaan-fallback",
  } satisfies UdaanResponse);
}
