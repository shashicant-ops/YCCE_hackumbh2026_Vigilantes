export type UdaanActionId =
  | "APPLY_BONAFIDE"
  | "CHECK_ATTENDANCE_MARKS"
  | "OPEN_TIMETABLE"
  | "READ_NOTES_BRAILLE"
  | "RENEW_LIBRARY_BOOK"
  | "FILE_WIFI_COMPLAINT"
  | "NAVIGATE"
  | "EMERGENCY_CARETAKER"
  | "GENERAL_QUERY";

export interface UdaanStructuredResponse {
  intent: UdaanActionId;
  route?: string;
  payload: Record<string, unknown>;
  spokenReply: string;
  suggestions: string[];
  provider: "sarvam-ai" | "udaan-fuzzy";
  needsClarification?: boolean;
}

export interface UdaanDirective {
  id: number;
  type: "PREFILL_BONAFIDE" | "PREFILL_GRIEVANCE" | "SHOW_BRAILLE" | "HIGHLIGHT_LIBRARY";
  data: Record<string, unknown>;
}

export interface UdaanDispatchContext {
  onNavigate: (tab: string) => void;
  onRefresh: () => void;
  onDirective: (directive: UdaanDirective) => void;
  onShowBrailleInAssistant: (braille: string) => void;
  onShowEmergency: (phone: string) => void;
}

function scrollToSection(elementId: string) {
  if (typeof window === "undefined") return;
  setTimeout(() => {
    const el = document.getElementById(elementId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, 180);
}

/**
 * Centralized Website Action Dispatcher for Udaan Voice AI.
 * Connects structured Sarvam AI / fuzzy intents to tabs, forms, modals, and live state.
 */
export function udaanActionExecutor(
  response: UdaanStructuredResponse,
  ctx: UdaanDispatchContext
): void {
  const { intent, route, payload } = response;
  const nonce = Date.now();

  switch (intent) {
    case "APPLY_BONAFIDE": {
      ctx.onNavigate(route || "campuscare");
      ctx.onDirective({
        id: nonce,
        type: "PREFILL_BONAFIDE",
        data: {
          requestType: String(payload.requestType || "bonafide"),
          reason: String(
            payload.reason ||
              `Bonafide Certificate request for ${String(payload.studentName || "Student")} (${String(payload.rollNumber || "")}, ${String(payload.department || "YCCE")})`
          ),
        },
      });
      scrollToSection("campuscare-leave-form");
      break;
    }

    case "CHECK_ATTENDANCE_MARKS": {
      ctx.onNavigate(route || "overview");
      scrollToSection("student-academics-overview");
      break;
    }

    case "OPEN_TIMETABLE": {
      ctx.onNavigate(route || "timetable");
      break;
    }

    case "READ_NOTES_BRAILLE": {
      ctx.onNavigate(route || "learning");
      if (payload.braille) {
        ctx.onShowBrailleInAssistant(String(payload.braille));
        ctx.onDirective({
          id: nonce,
          type: "SHOW_BRAILLE",
          data: {
            title: String(payload.title || "Accessible Study Notes"),
            braille: String(payload.braille),
          },
        });
      }
      scrollToSection("braille-output-panel");
      break;
    }

    case "RENEW_LIBRARY_BOOK": {
      ctx.onNavigate(route || "vault");
      ctx.onDirective({
        id: nonce,
        type: "HIGHLIGHT_LIBRARY",
        data: payload,
      });
      if (payload.renewed) {
        ctx.onRefresh();
      }
      scrollToSection("library-tracker-card");
      break;
    }

    case "FILE_WIFI_COMPLAINT": {
      ctx.onNavigate(route || "campuscare");
      ctx.onDirective({
        id: nonce,
        type: "PREFILL_GRIEVANCE",
        data: {
          category: String(payload.category || "wifi"),
          location: String(payload.location || "Hostel / Campus"),
          title: String(
            payload.title ||
              `Wi-Fi / IT Issue reported by ${String(payload.studentName || "Student")} (${String(payload.rollNumber || "")})`
          ),
          description: String(payload.description || ""),
        },
      });
      scrollToSection("campuscare-grievance-form");
      break;
    }

    case "EMERGENCY_CARETAKER": {
      if (payload.phone) {
        ctx.onShowEmergency(String(payload.phone));
      }
      break;
    }

    case "NAVIGATE": {
      if (route) {
        ctx.onNavigate(route);
      }
      break;
    }

    case "GENERAL_QUERY":
    default: {
      if (route) {
        ctx.onNavigate(route);
      }
      break;
    }
  }
}
