import { NextRequest, NextResponse } from "next/server";
import { ensureInitialized, getRequestActor } from "@/lib/apiAuth";
import { textToBrailleUnicode } from "@/lib/braille";
import { logAudit } from "@/lib/db";
import type { UdaanActionId, UdaanStructuredResponse } from "@/lib/udaanActionExecutor";

const DEFAULT_SUGGESTIONS = [
  "Check my attendance & marks",
  "Open my timetable",
  "Apply for bonafide certificate",
  "Read my notes in Braille",
  "Renew my library book",
  "File a Wi-Fi complaint",
];

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function normalizeSpeechText(text: string): string {
  return text
    .toLowerCase()
    .replace(/\btime\s+table\b/g, "timetable")
    .replace(/\bcampus\s+care\b/g, "campuscare")
    .replace(/\bcampus\s+map\b/g, "campusmap")
    .replace(/\bdigi\s+locker\b/g, "digilocker")
    .replace(/\bdigi\s+vault\b/g, "digivault")
    .replace(/\bdg\s+vault\b/g, "dgvault")
    .trim();
}

function hasFuzzyToken(text: string, targets: string[], maxDist = 2): boolean {
  const words = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);

  for (const t of targets) {
    if (text.toLowerCase().includes(t)) return true;
    for (const w of words) {
      if (w.length >= 4 && t.length >= 4 && levenshtein(w, t) <= maxDist) {
        return true;
      }
    }
  }
  return false;
}

interface SarvamRawPlan {
  intent?: UdaanActionId;
  route?: string;
  payload?: Record<string, unknown>;
  spokenReply?: string;
  suggestions?: string[];
  needsClarification?: boolean;
}

async function extractIntentWithSarvam(
  transcript: string,
  language: string,
  studentContext: string
): Promise<SarvamRawPlan | null> {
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
            content: `You are Udaan, YCCE Campus OS's intelligent multilingual voice agent (English, Hindi, Marathi, Hinglish).
Speech-to-text transcripts may contain typos, phonetic spellings (e.g. "bonafied", "waifi", "timetble", "attendence"), or filler words ("um", "please", "mujhe chahiye"). Infer the user's true intent generously!

Preferred language: ${language}. Write "spokenReply" in the same language the user used (or preferred language), concise (1-2 natural spoken sentences).
User Context: ${studentContext}

Valid intents & routes:
1. "APPLY_BONAFIDE" (route: "campuscare") — user wants bonafide certificate, NOC, medical leave, or leave application. Put requestType ("bonafide"|"noc"|"medical"|"leave") and reason (ONLY if user explicitly stated a reason, else omit) in payload.
2. "CHECK_ATTENDANCE_MARKS" (route: "overview") — user asks about attendance, marks, CGPA, backlogs, risk, or academic performance.
3. "OPEN_TIMETABLE" (route: "timetable") — user asks about "timetable", "time table", class schedule, lectures, or rooms. NEVER route timetable to vault/library.
4. "READ_NOTES_BRAILLE" (route: "learning") — user wants to read/listen to notes, assignments, or convert notes to Braille.
5. "RENEW_LIBRARY_BOOK" (route: "vault") — user asks about library books, due date, fine, or renewing a book.
6. "FILE_WIFI_COMPLAINT" (route: "campuscare") — user wants to report Wi-Fi, hostel, water, or maintenance issue. Put category ("wifi"|"water"|"hostel"|"maintenance"), and location/title ONLY if explicitly stated.
7. "EMERGENCY_CARETAKER" — user needs emergency help or caretaker call.
8. "NAVIGATE" — user wants to open a page:
   - "campus care" / "campuscare" -> route: "campuscare" (NEVER "map")
   - "campus map" / "map" -> route: "map"
   - "digilocker" / "digivault" / "library" -> route: "vault"
   - other routes: "overview", "timetable", "learning", "growth"
9. "GENERAL_QUERY" — general campus question or ambiguous request. Never trigger a route on generic verbs alone ("open", "show", "go to").

Respond ONLY with strict JSON:
{"intent":"...","route":"...","payload":{},"spokenReply":"...","suggestions":["...","...","..."],"needsClarification":false}`,
          },
          { role: "user", content: transcript },
        ],
        max_tokens: 340,
      }),
    });

    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const raw = data.choices?.[0]?.message?.content?.trim();
    if (!raw) return null;

    const cleaned = raw.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    return JSON.parse(cleaned) as SarvamRawPlan;
  } catch {
    return null;
  }
}

function fuzzyResolveIntent(transcript: string, language: string): SarvamRawPlan {
  const lower = normalizeSpeechText(transcript);

  if (hasFuzzyToken(lower, ["emergency", "caretaker", "madad", "bachao", "मदद", "सहायता"], 1)) {
    return {
      intent: "EMERGENCY_CARETAKER",
      spokenReply:
        language === "hi-IN"
          ? "आपातकालीन केयरटेकर सहायता सक्रिय कर दी गई है। आप नीचे दिए बटन से तुरंत कॉल कर सकते हैं।"
          : "Emergency caretaker alert is ready. You can call your caretaker immediately from the SOS card.",
      suggestions: ["Open Campus Map", "Check my attendance"],
    };
  }

  // Specific multi-word / compound phrases FIRST:
  // 1. Timetable ("timetable" / "time table" / "schedule") BEFORE vault/library
  if (hasFuzzyToken(lower, ["timetable", "timetble", "schedule", "lecture", "टाइमटेबल", "वेळापत्रक"], 2)) {
    return {
      intent: "OPEN_TIMETABLE",
      route: "timetable",
      spokenReply:
        language === "hi-IN"
          ? "आपका साप्ताहिक टाइमटेबल खोल दिया गया है।"
          : "Opening your conflict-free weekly timetable now.",
      suggestions: ["Check my attendance & marks", "Read my notes in Braille", "Open Campus Map"],
    };
  }

  // 2. Bonafide / NOC / Leave BEFORE generic campuscare
  if (hasFuzzyToken(lower, ["bonafide", "bonafied", "certificate", "noc", "leave", "chutti", "बोनाफाइड", "छुट्टी"], 2)) {
    const requestType = lower.includes("noc")
      ? "noc"
      : lower.includes("medical")
        ? "medical"
        : lower.includes("leave") || lower.includes("chutti")
          ? "leave"
          : "bonafide";
    return {
      intent: "APPLY_BONAFIDE",
      route: "campuscare",
      payload: { requestType },
      spokenReply:
        language === "hi-IN"
          ? "मैंने आपका बोनाफाइड फॉर्म खोल दिया है। इसके लिए आपका उद्देश्य क्या है?"
          : `I've opened the ${requestType} form for you. What is the purpose for your ${requestType} certificate?`,
      suggestions: ["Scholarship verification", "Passport / Visa", "Bank account opening"],
    };
  }

  // 3. CampusCare / Grievances BEFORE Campus Map (never route "campus care" to map!)
  if (lower.includes("campuscare") || hasFuzzyToken(lower, ["wifi", "wi-fi", "waifi", "internet", "complaint", "grievance", "hostel", "water", "शिकायत", "तक्रार"], 2)) {
    const isExplicitComplaint = hasFuzzyToken(lower, ["wifi", "wi-fi", "waifi", "internet", "complaint", "grievance", "hostel", "water", "शिकायत", "तक्रार"], 2);
    if (isExplicitComplaint) {
      const category = lower.includes("water") || lower.includes("pani")
        ? "water"
        : lower.includes("hostel")
          ? "hostel"
          : lower.includes("maint")
            ? "maintenance"
            : "wifi";
      return {
        intent: "FILE_WIFI_COMPLAINT",
        route: "campuscare",
        payload: { category },
        spokenReply:
          language === "hi-IN"
            ? `मैंने ${category} शिकायत फॉर्म खोल दिया है। यह समस्या किस स्थान या हॉस्टल रूम में है?`
            : `I've opened the CampusCare ${category} complaint form. Which location or hostel room is this issue in?`,
        suggestions: ["Hostel Block B - 304", "Academic Block A", "Central Library"],
      };
    }
    return {
      intent: "NAVIGATE",
      route: "campuscare",
      spokenReply:
        language === "hi-IN"
          ? "कैंपस केयर खोल दिया गया है।"
          : "Opening CampusCare for grievances, leave, and bonafide workflows.",
      suggestions: ["File a Wi-Fi complaint", "Apply for bonafide certificate"],
    };
  }

  // 4. Campus Map (only explicit "campusmap" or "map", NEVER bare "campus")
  if (lower.includes("campusmap") || hasFuzzyToken(lower, ["map", "navigate", "नक्शा"], 1)) {
    return {
      intent: "NAVIGATE",
      route: "map",
      spokenReply: "Opening the interactive YCCE Campus Map.",
      suggestions: ["Open my timetable", "Open CampusCare"],
    };
  }

  if (hasFuzzyToken(lower, ["attendance", "attendence", "marks", "cgpa", "backlog", "result", "हाजिरी", "अंक", "उपस्थिती"], 2)) {
    return {
      intent: "CHECK_ATTENDANCE_MARKS",
      route: "overview",
      spokenReply: "Here is your academic overview with attendance, CGPA, and backlog details.",
      suggestions: ["Open my timetable", "Read my notes in Braille", "Renew my library book"],
    };
  }

  if (hasFuzzyToken(lower, ["braille", "brayl", "notes", "read", "padho", "sunao", "assignment", "नोट्स", "पढ़ो"], 2)) {
    return {
      intent: "READ_NOTES_BRAILLE",
      route: "learning",
      spokenReply: "Opening your study notes in Udaan Braille & Audio reader.",
      suggestions: ["Open my timetable", "Renew my library book", "Check my attendance & marks"],
    };
  }

  if (hasFuzzyToken(lower, ["library", "librery", "book", "renew", "fine", "किताब", "रिन्यू"], 2)) {
    return {
      intent: "RENEW_LIBRARY_BOOK",
      route: "vault",
      spokenReply: "Opening your Zero-Fine Library tracker.",
      suggestions: ["Check my attendance & marks", "Open my timetable", "Apply for bonafide certificate"],
    };
  }

  if (hasFuzzyToken(lower, ["digilocker", "digivault", "dgvault", "vault", "passport", "document"], 2)) {
    return {
      intent: "NAVIGATE",
      route: "vault",
      spokenReply: "Opening your private DG Vault & Digital Campus Pass.",
      suggestions: ["Apply for bonafide certificate", "Renew my library book"],
    };
  }

  if (hasFuzzyToken(lower, ["placement", "internship", "career", "hackathon", "growth", "mentor"], 2)) {
    return {
      intent: "NAVIGATE",
      route: "growth",
      spokenReply: "Opening your Growth Plan, Internships, and Hackathon Calendar.",
      suggestions: ["Check my attendance & marks", "Open my timetable"],
    };
  }

  return {
    intent: "GENERAL_QUERY",
    needsClarification: true,
    spokenReply:
      language === "hi-IN"
        ? "मैं आपकी मदद करने के लिए तैयार हूँ! क्या आप अपनी हाजिरी देखना चाहते हैं, टाइमटेबल खोलना चाहते हैं, या बोनाफाइड के लिए आवेदन करना चाहते हैं?"
        : "I'd love to help! Would you like me to check your attendance, open your timetable, apply for a bonafide certificate, or open CampusCare?",
    suggestions: DEFAULT_SUGGESTIONS.slice(0, 4),
  };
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
      intent: "READ_NOTES_BRAILLE",
      route: "learning",
      payload: { braille },
      spokenReply: "Converted your notes to Grade-1 Braille Unicode.",
      suggestions: DEFAULT_SUGGESTIONS,
      provider: "udaan-fuzzy",
    } satisfies UdaanStructuredResponse);
  }

  const user = db.prepare("SELECT full_name, email FROM users WHERE id = ?").get(actor.userId) as
    | { full_name: string; email: string }
    | undefined;

  const stu = actor.studentId
    ? (db
        .prepare(
          `SELECT s.student_id, s.roll_number, s.attendance_pct, s.cgpa, s.active_backlogs, d.code as dept_code
           FROM students s JOIN departments d ON d.id = s.department_id
           WHERE s.student_id = ?`
        )
        .get(actor.studentId) as
        | {
            student_id: string;
            roll_number: string;
            attendance_pct: number;
            cgpa: number;
            active_backlogs: number;
            dept_code: string;
          }
        | undefined)
    : undefined;

  const prefs = db
    .prepare("SELECT caretaker_phone FROM user_accessibility_preferences WHERE user_id = ?")
    .get(actor.userId) as { caretaker_phone: string } | undefined;
  const caretakerPhone = prefs?.caretaker_phone ?? "+91-98230-99112";

  const studentContext = stu
    ? `Name: ${user?.full_name ?? "Student"}, Roll: ${stu.roll_number}, Dept: ${stu.dept_code}, Attendance: ${stu.attendance_pct}%, CGPA: ${stu.cgpa}, Active Backlogs: ${stu.active_backlogs}`
    : `Name: ${user?.full_name ?? "YCCE User"}, Role: ${actor.role}`;

  // 1. Primary LLM Intent Extraction via Sarvam AI (sarvam-105b)
  const normalizedTranscript = normalizeSpeechText(transcript);
  const sarvamPlan = await extractIntentWithSarvam(transcript, language, studentContext);
  // 2. Local Fuzzy Fallback if Sarvam AI unavailable or returned GENERAL_QUERY on a known phrase
  const fuzzyPlan = fuzzyResolveIntent(transcript, language);

  // Enforce deterministic priority for explicit multi-word routes ("timetable", "campuscare") if LLM misroutes
  const isExplicitTimetable = normalizedTranscript.includes("timetable");
  const isExplicitCampusCare = normalizedTranscript.includes("campuscare");

  const chosenPlan: SarvamRawPlan =
    isExplicitTimetable || isExplicitCampusCare
      ? fuzzyPlan
      : sarvamPlan && sarvamPlan.intent && !(sarvamPlan.intent === "GENERAL_QUERY" && fuzzyPlan.intent !== "GENERAL_QUERY")
        ? sarvamPlan
        : fuzzyPlan;

  const provider: "sarvam-ai" | "udaan-fuzzy" =
    chosenPlan === sarvamPlan && sarvamPlan ? "sarvam-ai" : "udaan-fuzzy";
  const intent: UdaanActionId = chosenPlan.intent ?? "GENERAL_QUERY";
  const payload: Record<string, unknown> = { ...(chosenPlan.payload ?? {}) };
  let route = chosenPlan.route;
  let spokenReply = chosenPlan.spokenReply || fuzzyPlan.spokenReply || "How can I assist you next?";
  const suggestions = chosenPlan.suggestions?.length ? chosenPlan.suggestions : DEFAULT_SUGGESTIONS.slice(0, 4);

  console.log(
    `[IntentMatch] raw="${transcript}" normalized="${normalizedTranscript}" sarvam=${sarvamPlan?.intent ?? "none"}(${sarvamPlan?.route ?? "-"}) fuzzy=${fuzzyPlan.intent}(${fuzzyPlan.route ?? "-"}) -> final=${intent}(${route ?? "-"})`
  );

  // Enrich payload & execute safe server-side data operations per intent
  if (intent === "APPLY_BONAFIDE") {
    route = route || "campuscare";
    payload.studentName = user?.full_name ?? "YCCE Student";
    payload.rollNumber = stu?.roll_number ?? "";
    payload.department = stu?.dept_code ?? "CSE";
    payload.requestType = payload.requestType || "bonafide";
    // Leave payload.reason empty unless user explicitly provided it so conversational auto-fill asks for it!
  } else if (intent === "FILE_WIFI_COMPLAINT") {
    route = route || "campuscare";
    payload.studentName = user?.full_name ?? "YCCE Student";
    payload.rollNumber = stu?.roll_number ?? "";
    payload.category = payload.category || "wifi";
    // Leave location/title empty unless user explicitly provided them so conversational auto-fill asks for them!
  } else if (intent === "CHECK_ATTENDANCE_MARKS") {
    route = route || "overview";
    if (stu) {
      payload.attendancePct = stu.attendance_pct;
      payload.cgpa = stu.cgpa;
      payload.activeBacklogs = stu.active_backlogs;
      if (provider === "udaan-fuzzy") {
        spokenReply =
          language === "hi-IN"
            ? `आपकी उपस्थिति ${stu.attendance_pct}% है, CGPA ${stu.cgpa} है, और सक्रिय बैकलॉग ${stu.active_backlogs} हैं।`
            : `Your attendance is ${stu.attendance_pct}%, CGPA is ${stu.cgpa}, and you have ${stu.active_backlogs} active backlogs.`;
      }
    }
  } else if (intent === "READ_NOTES_BRAILLE") {
    route = route || "learning";
    const mat = db.prepare("SELECT title, content_text FROM study_materials LIMIT 1").get() as
      | { title: string; content_text: string }
      | undefined;
    if (mat) {
      const braille = textToBrailleUnicode(mat.content_text);
      payload.title = mat.title;
      payload.content = mat.content_text;
      payload.braille = braille;
      spokenReply = `Reading ${mat.title} in Braille mode: ${mat.content_text}`;
    }
  } else if (intent === "RENEW_LIBRARY_BOOK") {
    route = route || "vault";
    if (actor.studentId) {
      const brw = db
        .prepare(
          `SELECT lb.id, b.title FROM library_borrowings lb JOIN library_books b ON b.id = lb.book_id
           WHERE lb.student_id = ? AND lb.returned_at IS NULL LIMIT 1`
        )
        .get(actor.studentId) as { id: string; title: string } | undefined;
      if (brw) {
        db.prepare("UPDATE library_borrowings SET due_date = date(due_date, '+7 days'), fine_amount = 0 WHERE id = ?").run(
          brw.id
        );
        payload.renewed = true;
        payload.bookTitle = brw.title;
        if (provider === "udaan-fuzzy") {
          spokenReply = `Renewed "${brw.title}" for 7 more days with zero fine and opened your Library tracker.`;
        }
      }
    }
  } else if (intent === "EMERGENCY_CARETAKER") {
    payload.phone = caretakerPhone;
    logAudit(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "UDAAN_EMERGENCY_CARETAKER",
      resourceType: "accessibility",
      details: { caretakerPhone, transcript },
    });
  }

  return NextResponse.json({
    intent,
    route,
    payload,
    spokenReply,
    suggestions,
    provider,
    needsClarification: Boolean(chosenPlan.needsClarification),
  } satisfies UdaanStructuredResponse);
}
