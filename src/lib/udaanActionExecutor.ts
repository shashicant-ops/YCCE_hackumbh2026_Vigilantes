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

export interface PendingFormField {
  key: string;
  elementId: string;
  label: string;
  question: string;
  value: string;
}

export interface PendingFormFill {
  formType: "bonafide" | "grievance";
  fields: PendingFormField[];
  currentIndex: number;
}

export interface UdaanDirective {
  id: number;
  type: "PREFILL_BONAFIDE" | "PREFILL_GRIEVANCE" | "FILL_FORM_FIELD" | "SHOW_BRAILLE" | "HIGHLIGHT_LIBRARY";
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
 * Dispatches React-compatible native input/change events onto a DOM input element.
 */
export function dispatchReactInputValue(elementId: string, value: string): boolean {
  if (typeof window === "undefined") return false;
  const el = document.getElementById(elementId) as HTMLInputElement | HTMLSelectElement | null;
  if (!el) return false;

  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setter) {
    setter.call(el, value);
  } else {
    el.value = value;
  }
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

/**
 * Centralized Website Action Dispatcher for Udaan Voice AI.
 * Connects structured Sarvam AI / fuzzy intents to tabs, forms, modals, and live state.
 */
export function udaanActionExecutor(
  response: UdaanStructuredResponse,
  ctx: UdaanDispatchContext
): { pendingFormFill?: PendingFormFill } {
  const { intent, route, payload } = response;
  const nonce = Date.now();

  console.log(`[IntentMatch] Dispatching intent=${intent} route=${route ?? "-"}`, payload);

  switch (intent) {
    case "APPLY_BONAFIDE": {
      ctx.onNavigate(route || "campuscare");
      const reqType = String(payload.requestType || "bonafide");
      const reason = String(payload.reason || "").trim();

      ctx.onDirective({
        id: nonce,
        type: "PREFILL_BONAFIDE",
        data: {
          requestType: reqType,
          reason,
          studentName: payload.studentName,
          rollNumber: payload.rollNumber,
          department: payload.department,
        },
      });
      scrollToSection("campuscare-leave-form");

      if (!reason) {
        const pendingFormFill: PendingFormFill = {
          formType: "bonafide",
          fields: [
            {
              key: "reason",
              elementId: "bonafide-reason",
              label: "Purpose / Reason",
              question: `What is the purpose for your ${reqType} certificate?`,
              value: "",
            },
          ],
          currentIndex: 0,
        };
        console.log("[FormAutoFill] Started pendingFormFill for bonafide:", pendingFormFill);
        return { pendingFormFill };
      }
      return {};
    }

    case "CHECK_ATTENDANCE_MARKS": {
      ctx.onNavigate(route || "overview");
      scrollToSection("student-academics-overview");
      return {};
    }

    case "OPEN_TIMETABLE": {
      ctx.onNavigate(route || "timetable");
      return {};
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
      return {};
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
      return {};
    }

    case "FILE_WIFI_COMPLAINT": {
      ctx.onNavigate(route || "campuscare");
      const category = String(payload.category || "wifi");
      const location = String(payload.location || "").trim();
      const title = String(payload.title || "").trim();

      ctx.onDirective({
        id: nonce,
        type: "PREFILL_GRIEVANCE",
        data: {
          category,
          location,
          title,
          description: String(payload.description || ""),
        },
      });
      scrollToSection("campuscare-grievance-form");

      const emptyFields: PendingFormField[] = [];
      if (!location) {
        emptyFields.push({
          key: "location",
          elementId: "grievance-location",
          label: "Location",
          question: "Which location or hostel room is this issue in?",
          value: "",
        });
      }
      if (!title) {
        emptyFields.push({
          key: "title",
          elementId: "grievance-title",
          label: "Issue Title",
          question: `What is the ${category} issue title you'd like to report?`,
          value: "",
        });
      }
      if (emptyFields.length > 0) {
        const pendingFormFill: PendingFormFill = {
          formType: "grievance",
          fields: emptyFields,
          currentIndex: 0,
        };
        console.log("[FormAutoFill] Started pendingFormFill for grievance:", pendingFormFill);
        return { pendingFormFill };
      }
      return {};
    }

    case "EMERGENCY_CARETAKER": {
      if (payload.phone) {
        ctx.onShowEmergency(String(payload.phone));
      }
      return {};
    }

    case "NAVIGATE": {
      if (route) {
        ctx.onNavigate(route);
      }
      return {};
    }

    case "GENERAL_QUERY":
    default: {
      if (route) {
        ctx.onNavigate(route);
      }
      return {};
    }
  }
}
