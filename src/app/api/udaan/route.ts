import { NextRequest, NextResponse } from "next/server";
import { ensureInitialized, getRequestActor } from "@/lib/apiAuth";
import { textToBrailleUnicode } from "@/lib/braille";
import { logAudit } from "@/lib/db";

type UdaanCommand =
  | { type: "NAVIGATE"; tab: string }
  | { type: "READ_CONTENT"; title: string; content: string; braille: string }
  | { type: "EMERGENCY_CARETAKER"; phone: string; message: string }
  | { type: "BRAILLE_CONVERT"; braille: string }
  | { type: "ACTION_COMPLETED"; refresh: boolean; tab?: string }
  | { type: "NONE" };

interface UdaanResponse {
  replyText: string;
  command: UdaanCommand;
  suggestions: string[];
  provider: "sarvam-ai" | "udaan-deterministic";
  detectedLang?: string;
}

const DEFAULT_SUGGESTIONS = [
  "Check my attendance & marks",
  "Open my timetable",
  "Read my notes in Braille",
  "Renew my library book",
  "File a Wi-Fi complaint",
  "Apply for bonafide",
];

async function askSarvamMultilingual(
  prompt: string,
  language: string,
  contextSummary: string
): Promise<{ reply: string; intent?: string; tab?: string; payload?: string } | null> {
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
            content: `You are Udaan, YCCE's multilingual hands-free voice AI assistant (supports English, Hindi, Marathi, Hinglish).
Preferred language: ${language}. Reply in the same language as the user (or preferred language). Keep responses concise (1-2 sentences) so they sound natural when spoken aloud, and always offer what they can do next.
Student/User Context: ${contextSummary}
Available tabs: overview, timetable, learning, growth, vault, library, campuscare, connect, map.
Respond in JSON ONLY: {"reply": "...", "tab": "optional_tab_id_if_navigating"}`,
          },
          { role: "user", content: prompt },
        ],
        max_tokens: 260,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const raw = data.choices?.[0]?.message?.content?.trim();
    if (!raw) return null;
    try {
      const cleaned = raw.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
      const parsed = JSON.parse(cleaned) as { reply?: string; tab?: string };
      return { reply: parsed.reply ?? raw, tab: parsed.tab };
    } catch {
      return { reply: raw };
    }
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
  const lower = transcript.toLowerCase();
  const language = body.language ?? "en-IN";

  if (body.textToConvert) {
    const braille = textToBrailleUnicode(body.textToConvert);
    return NextResponse.json({
      replyText: "Converted your notes to Grade-1 Braille Unicode.",
      command: { type: "BRAILLE_CONVERT", braille },
      suggestions: DEFAULT_SUGGESTIONS,
      provider: "udaan-deterministic",
    } satisfies UdaanResponse);
  }

  const prefs = db
    .prepare("SELECT caretaker_phone FROM user_accessibility_preferences WHERE user_id = ?")
    .get(actor.userId) as { caretaker_phone: string } | undefined;
  const caretakerPhone = prefs?.caretaker_phone ?? "+91-98230-99112";

  // 1. Emergency Caretaker Command (English / Hindi / Marathi)
  if (
    lower.includes("emergency") ||
    lower.includes("caretaker") ||
    lower.includes("help me") ||
    lower.includes("madad") ||
    lower.includes("bachao") ||
    lower.includes("मदद")
  ) {
    logAudit(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "UDAAN_EMERGENCY_CARETAKER",
      resourceType: "accessibility",
      details: { caretakerPhone, transcript },
    });
    return NextResponse.json({
      replyText:
        language === "hi-IN"
          ? `आपातकालीन केयरटेकर अलर्ट सक्रिय हो गया है। ${caretakerPhone} पर संपर्क किया जा रहा है।`
          : `Emergency Caretaker alert activated. Connecting to ${caretakerPhone}. Campus security has been notified.`,
      command: {
        type: "EMERGENCY_CARETAKER",
        phone: caretakerPhone,
        message: "Immediate assistance requested via Udaan Voice AI.",
      },
      suggestions: ["Open Campus Map", "Check my attendance"],
      provider: "udaan-deterministic",
    } satisfies UdaanResponse);
  }

  // 2. Voice Action: Check Attendance & Marks
  if (
    (lower.includes("attendance") || lower.includes("marks") || lower.includes("cgpa") || lower.includes("हाजिरी") || lower.includes("अंक")) &&
    actor.studentId
  ) {
    const stu = db
      .prepare("SELECT attendance_pct, cgpa, active_backlogs FROM students WHERE student_id = ?")
      .get(actor.studentId) as { attendance_pct: number; cgpa: number; active_backlogs: number } | undefined;
    if (stu) {
      const msg =
        language === "hi-IN"
          ? `आपकी उपस्थिति ${stu.attendance_pct}% है, CGPA ${stu.cgpa} है, और सक्रिय बैकलॉग ${stu.active_backlogs} हैं। अब आप क्या देखना चाहेंगे — टाइमटेबल, असाइनमेंट या नोट्स?`
          : `Your attendance is ${stu.attendance_pct}%, CGPA is ${stu.cgpa}, and active backlogs are ${stu.active_backlogs}. Would you like to check your timetable or assignments next?`;
      return NextResponse.json({
        replyText: msg,
        command: { type: "NAVIGATE", tab: "overview" },
        suggestions: ["Open my timetable", "Read my notes", "Check library books"],
        provider: "udaan-deterministic",
      } satisfies UdaanResponse);
    }
  }

  // 3. Voice Action: Renew Library Book
  if ((lower.includes("renew") || lower.includes("रिन्यू")) && actor.studentId) {
    const brw = db
      .prepare(
        `SELECT lb.id, b.title FROM library_borrowings lb JOIN library_books b ON b.id = lb.book_id
         WHERE lb.student_id = ? AND lb.returned_at IS NULL LIMIT 1`
      )
      .get(actor.studentId) as { id: string; title: string } | undefined;

    if (brw) {
      db.prepare("UPDATE library_borrowings SET due_date = date(due_date, '+7 days'), fine_amount = 0 WHERE id = ?").run(brw.id);
      return NextResponse.json({
        replyText: `Done! Renewed "${brw.title}" for 7 more days with zero fine. Anything else you want to do?`,
        command: { type: "ACTION_COMPLETED", refresh: true, tab: "vault" },
        suggestions: ["Open DG Vault", "Open my timetable", "File a grievance"],
        provider: "udaan-deterministic",
      } satisfies UdaanResponse);
    }
  }

  // 4. Voice Action: File CampusCare Grievance
  if (lower.includes("file") || lower.includes("complaint") || lower.includes("grievance") || lower.includes("शिकायत")) {
    const category = lower.includes("wifi") || lower.includes("wi-fi") ? "wifi" : lower.includes("water") ? "water" : lower.includes("hostel") ? "hostel" : "maintenance";
    const id = `grv_${Date.now()}`;
    db.prepare(
      `INSERT INTO grievances (id, reporter_user_id, category, title, description, location, priority, sla_hours, status)
       VALUES (?, ?, ?, ?, ?, 'Reported via Udaan Voice AI', 'high', 24, 'open')`
    ).run(id, actor.userId, category, `Voice Ticket (${category.toUpperCase()}): ${transcript}`, transcript);

    return NextResponse.json({
      replyText: `Your ${category} complaint has been logged with a 24-hour SLA. Opening CampusCare so you can track it. What next?`,
      command: { type: "ACTION_COMPLETED", refresh: true, tab: "campuscare" },
      suggestions: ["Apply for bonafide", "Open Campus Map", "Check my attendance"],
      provider: "udaan-deterministic",
    } satisfies UdaanResponse);
  }

  // 5. Voice Action: Apply for Leave / Bonafide / NOC
  if ((lower.includes("apply") || lower.includes("bonafide") || lower.includes("noc") || lower.includes("leave")) && actor.studentId) {
    const reqType = lower.includes("bonafide") ? "bonafide" : lower.includes("noc") ? "noc" : lower.includes("medical") ? "medical" : "leave";
    const id = `lr_${Date.now()}`;
    db.prepare(
      `INSERT INTO leave_requests (id, student_id, request_type, reason, from_date, to_date, status)
       VALUES (?, ?, ?, ?, date('now'), date('now', '+2 days'), 'pending')`
    ).run(id, actor.studentId, reqType, transcript);

    return NextResponse.json({
      replyText: `Submitted your ${reqType} request to the HOD for approval. Opening CampusCare workflows. Need anything else?`,
      command: { type: "ACTION_COMPLETED", refresh: true, tab: "campuscare" },
      suggestions: ["Open DG Vault", "Open my timetable", "Read my notes"],
      provider: "udaan-deterministic",
    } satisfies UdaanResponse);
  }

  // 6. Read Notes / Braille
  if (lower.includes("read") || lower.includes("braille") || lower.includes("padho") || lower.includes("sunao") || lower.includes("पढ़ो")) {
    const mat = db.prepare("SELECT title, content_text FROM study_materials LIMIT 1").get() as
      | { title: string; content_text: string }
      | undefined;
    if (mat) {
      const braille = textToBrailleUnicode(mat.content_text);
      return NextResponse.json({
        replyText: `Reading ${mat.title}: ${mat.content_text}`,
        command: { type: "READ_CONTENT", title: mat.title, content: mat.content_text, braille },
        suggestions: ["Open Learning & Braille", "Open my timetable", "Check my attendance"],
        provider: "udaan-deterministic",
      } satisfies UdaanResponse);
    }
  }

  // 7. Navigation Commands across all tabs
  const navMap: Array<{ keywords: string[]; tab: string; label: string }> = [
    { keywords: ["timetable", "schedule", "class", "टाइमटेबल"], tab: "timetable", label: "Timetable" },
    { keywords: ["vault", "digivault", "dg vault", "document", "passport", "pass"], tab: "vault", label: "DG Vault & Campus Pass" },
    { keywords: ["map", "campus map", "building", "navigate", "नक्शा"], tab: "map", label: "Interactive Campus Map" },
    { keywords: ["assignment", "homework", "notes", "learning", "quiz", "असाइनमेंट"], tab: "learning", label: "Learning Hub & Braille Notes" },
    { keywords: ["grievance", "hostel", "wifi", "water", "care"], tab: "campuscare", label: "CampusCare" },
    { keywords: ["library", "book", "borrow", "किताब"], tab: "library", label: "Zero-Fine Library" },
    { keywords: ["mentor", "growth", "career", "internship", "placement", "hackathon"], tab: "growth", label: "Growth & Placements" },
    { keywords: ["connect", "senior", "peer", "community"], tab: "connect", label: "Campus Connect" },
    { keywords: ["overview", "home", "dashboard"], tab: "overview", label: "Dashboard Overview" },
  ];

  for (const item of navMap) {
    if (item.keywords.some((k) => lower.includes(k))) {
      return NextResponse.json({
        replyText: `Opening ${item.label}. What would you like to do here?`,
        command: { type: "NAVIGATE", tab: item.tab },
        suggestions: DEFAULT_SUGGESTIONS,
        provider: "udaan-deterministic",
      } satisfies UdaanResponse);
    }
  }

  // 8. Sarvam AI Multilingual Conversational Intelligence
  const stu = actor.studentId
    ? (db.prepare("SELECT attendance_pct, cgpa, active_backlogs FROM students WHERE student_id = ?").get(actor.studentId) as
        | { attendance_pct: number; cgpa: number; active_backlogs: number }
        | undefined)
    : undefined;
  const ctx = stu
    ? `Attendance ${stu.attendance_pct}%, CGPA ${stu.cgpa}, Active Backlogs ${stu.active_backlogs}`
    : `Role ${actor.role}`;

  const sarvam = await askSarvamMultilingual(transcript, language, ctx);
  if (sarvam) {
    return NextResponse.json({
      replyText: sarvam.reply,
      command: sarvam.tab ? { type: "NAVIGATE", tab: sarvam.tab } : { type: "NONE" },
      suggestions: DEFAULT_SUGGESTIONS,
      provider: "sarvam-ai",
    } satisfies UdaanResponse);
  }

  return NextResponse.json({
    replyText: `I heard "${transcript}". You can ask me to check attendance, open your timetable, read notes in Braille, renew a library book, or file a CampusCare complaint.`,
    command: { type: "NONE" },
    suggestions: DEFAULT_SUGGESTIONS,
    provider: "udaan-deterministic",
  } satisfies UdaanResponse);
}
