"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Accessibility, AlertTriangle, Eye, Globe, Mic, PhoneCall, Send, Sparkles, Volume2, X } from "lucide-react";

interface UdaanAssistantProps {
  onNavigate: (tab: string) => void;
  onRefresh: () => void;
  highContrast: boolean;
  onToggleHighContrast: () => void;
}

const LANGUAGES = [
  {
    code: "en-IN",
    label: "English (IN)",
    greeting:
      "Namaste! I am Udaan. Which feature would you like to access today? You can ask to check attendance, open your timetable, read notes in Braille, renew a library book, or file a complaint.",
  },
  {
    code: "hi-IN",
    label: "हिंदी (Hindi)",
    greeting:
      "नमस्ते! मैं उड़ान हूँ। आज आप कौन सी सुविधा इस्तेमाल करना चाहेंगे? आप मेरी हाजिरी, टाइमटेबल, नोट्स, लाइब्रेरी या शिकायत के बारे में पूछ सकते हैं।",
  },
  {
    code: "mr-IN",
    label: "मराठी (Marathi)",
    greeting:
      "नमस्कार! मी उडान आहे. आज तुम्हाला कोणती सुविधा वापरायची आहे? तुम्ही उपस्थिती, वेळापत्रक, नोट्स किंवा तक्रारीबद्दल विचारू शकता.",
  },
];

export function UdaanAssistant({ onNavigate, onRefresh, highContrast, onToggleHighContrast }: UdaanAssistantProps) {
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState("en-IN");
  const [wakeListening, setWakeListening] = useState(false);
  const [handsFree, setHandsFree] = useState(true);
  const [input, setInput] = useState("");
  const [listening, setListening] = useState(false);
  const [reply, setReply] = useState(LANGUAGES[0].greeting);
  const [suggestions, setSuggestions] = useState<string[]>([
    "Check my attendance & marks",
    "Open my timetable",
    "Read my notes in Braille",
    "Renew my library book",
    "File a Wi-Fi complaint",
    "Apply for bonafide",
  ]);
  const [brailleOut, setBrailleOut] = useState("");
  const [emergencyPhone, setEmergencyPhone] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const wakeRecRef = useRef<{ stop: () => void } | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const speak = useCallback(
    (text: string, onDone?: () => void) => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = lang;
        utter.rate = 0.98;
        if (onDone) utter.onend = onDone;
        window.speechSynthesis.speak(utter);
      } else if (onDone) {
        onDone();
      }
    },
    [lang]
  );

  const startCommandRecognition = useCallback(async () => {
    if (typeof window === "undefined") return;

    // If already recording via Saaras:v4, stop early and transcribe
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      mediaRecorderRef.current.stop();
      if (recordTimerRef.current) clearTimeout(recordTimerRef.current);
      return;
    }

    if (navigator.mediaDevices && typeof MediaRecorder !== "undefined") {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const recorder = new MediaRecorder(stream);
        const chunks: BlobPart[] = [];

        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunks.push(e.data);
        };

        recorder.onstop = async () => {
          setListening(false);
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
          if (blob.size < 500) return;

          setLoading(true);
          try {
            const fd = new FormData();
            fd.append("audio", blob, "audio.webm");
            fd.append("language_code", lang);
            const sttRes = await fetch("/api/udaan/stt", { method: "POST", body: fd });
            const sttJson = (await sttRes.json()) as { transcript?: string };
            if (sttJson.transcript?.trim()) {
              setInput(sttJson.transcript);
              await sendCommand(sttJson.transcript);
            }
          } finally {
            setLoading(false);
          }
        };

        mediaRecorderRef.current = recorder;
        setListening(true);
        recorder.start();
        recordTimerRef.current = setTimeout(() => {
          if (recorder.state === "recording") recorder.stop();
        }, 5500);
        return;
      } catch {
        // Fall through to browser SpeechRecognition if mic stream unavailable
      }
    }

    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) return;

    const recognition = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onstart: () => void;
      onend: () => void;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      start: () => void;
    };
    recognition.lang = lang;
    recognition.interimResults = false;
    recognition.onstart = () => setListening(true);
    recognition.onend = () => setListening(false);
    recognition.onresult = (event) => {
      const text = event.results[0][0].transcript;
      setInput(text);
      void sendCommand(text);
    };
    try {
      recognition.start();
    } catch {
      // ignore if already active
    }
  }, [lang]);

  const sendCommand = async (transcript: string) => {
    if (!transcript.trim()) return;
    setLoading(true);
    try {
      const res = await fetch("/api/udaan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript, language: lang }),
      });
      const data = await res.json();
      setReply(data.replyText);
      if (Array.isArray(data.suggestions)) {
        setSuggestions(data.suggestions);
      }

      if (data.command?.type === "NAVIGATE") {
        onNavigate(data.command.tab);
      } else if (data.command?.type === "ACTION_COMPLETED") {
        if (data.command.tab) onNavigate(data.command.tab);
        if (data.command.refresh) onRefresh();
      } else if (data.command?.type === "READ_CONTENT") {
        setBrailleOut(data.command.braille);
      } else if (data.command?.type === "EMERGENCY_CARETAKER") {
        setEmergencyPhone(data.command.phone);
      }

      speak(data.replyText, () => {
        if (handsFree) {
          startCommandRecognition();
        }
      });
    } finally {
      setLoading(false);
      setInput("");
    }
  };

  const openAndGreet = useCallback(() => {
    setOpen(true);
    const activeLang = LANGUAGES.find((l) => l.code === lang) ?? LANGUAGES[0];
    setReply(activeLang.greeting);
    speak(activeLang.greeting, () => {
      if (handsFree) startCommandRecognition();
    });
  }, [handsFree, lang, speak, startCommandRecognition]);

  // Unified always-on "Hey Udaan" wake-word listener whenever website is open and dialog is closed
  useEffect(() => {
    if (open || typeof window === "undefined") {
      try {
        wakeRecRef.current?.stop();
      } catch {
        // ignore
      }
      wakeRecRef.current = null;
      setWakeListening(false);
      return;
    }

    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) return;

    let cancelled = false;
    const startWakeListener = () => {
      if (cancelled) return;
      const rec = new SpeechRec() as {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        onstart: () => void;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onend: () => void;
        onerror: () => void;
        start: () => void;
        stop: () => void;
      };
      rec.lang = lang;
      rec.continuous = true;
      rec.interimResults = true;
      rec.onstart = () => setWakeListening(true);
      rec.onresult = (event) => {
        const last = event.results[event.results.length - 1][0].transcript.toLowerCase();
        if (last.includes("hey udaan") || last.includes("hey udan") || last.includes("हे उड़ान") || last.includes("udaan")) {
          cancelled = true;
          rec.stop();
          openAndGreet();
        }
      };
      rec.onend = () => {
        setWakeListening(false);
        if (!cancelled) {
          setTimeout(startWakeListener, 500);
        }
      };
      rec.onerror = () => {
        setWakeListening(false);
      };

      try {
        rec.start();
        wakeRecRef.current = rec;
      } catch {
        // Browser may require one user gesture before mic starts; first click anywhere will enable it
      }
    };

    startWakeListener();

    const unlockOnGesture = () => {
      if (!wakeRecRef.current && !cancelled) startWakeListener();
    };
    window.addEventListener("pointerdown", unlockOnGesture, { once: true });

    return () => {
      cancelled = true;
      window.removeEventListener("pointerdown", unlockOnGesture);
      try {
        wakeRecRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, [open, lang, openAndGreet]);

  return (
    <>
      {/* Single Unified Udaan Voice Agent Button */}
      <button
        onClick={() => (open ? setOpen(false) : openAndGreet())}
        aria-label='Activate Udaan Voice AI (or say "Hey Udaan")'
        className="fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-full bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-xl transition hover:bg-indigo-700 focus:outline-none focus:ring-4 focus:ring-indigo-300"
      >
        <Accessibility className="h-5 w-5" />
        <span>{wakeListening ? 'Say "Hey Udaan"' : "Udaan Voice AI"}</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Udaan Accessibility and Sarvam Voice Assistant"
          className="fixed bottom-20 right-6 z-50 w-[26rem] max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl"
        >
          <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-100 text-indigo-600">
                <Volume2 className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Udaan Multilingual AI</h3>
                <p className="text-[11px] text-slate-500">Sarvam saaras:v4 + sarvam-105b • Braille</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setHandsFree((h) => !h)}
                title="Toggle Hands-Free Continuous Mic"
                className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                  handsFree ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"
                }`}
              >
                {handsFree ? "Hands-Free ON" : "Manual"}
              </button>
              <button
                onClick={onToggleHighContrast}
                title="Toggle High Contrast Mode"
                className={`rounded-lg p-1.5 text-xs ${
                  highContrast ? "bg-amber-400 text-black" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                <Eye className="h-4 w-4" />
              </button>
              <button onClick={() => setOpen(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mb-2.5 flex items-center justify-between rounded-xl bg-slate-50 px-3 py-1.5 text-xs">
            <span className="flex items-center gap-1.5 font-medium text-slate-600">
              <Globe className="h-3.5 w-3.5 text-indigo-600" /> Language
            </span>
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              className="bg-transparent font-semibold text-slate-800 focus:outline-none"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>

          <div className="mb-3 rounded-xl bg-indigo-50/60 p-3 text-xs leading-relaxed text-slate-800">
            {reply}
          </div>

          {emergencyPhone && (
            <div className="mb-3 flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-rose-600" />
                <span>
                  Caretaker SOS: <strong>{emergencyPhone}</strong>
                </span>
              </div>
              <a
                href={`tel:${emergencyPhone}`}
                className="flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 font-semibold text-white hover:bg-rose-700"
              >
                <PhoneCall className="h-3 w-3" /> Call
              </a>
            </div>
          )}

          {brailleOut && (
            <div className="mb-3 rounded-xl border border-indigo-100 bg-indigo-50/70 p-2.5">
              <div className="mb-1 text-[11px] font-semibold text-indigo-700">Braille Unicode Preview</div>
              <p className="max-h-20 overflow-y-auto break-all font-mono text-xs text-indigo-950">{brailleOut}</p>
            </div>
          )}

          <div className="mb-3">
            <div className="mb-1.5 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <Sparkles className="h-3 w-3 text-indigo-500" /> Suggested Frequent Actions (Say or Tap)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {suggestions.map((cmd) => (
                <button
                  key={cmd}
                  onClick={() => void sendCommand(cmd)}
                  className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-indigo-300 hover:bg-indigo-50"
                >
                  {cmd}
                </button>
              ))}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendCommand(input);
            }}
            className="flex items-center gap-2"
          >
            <button
              type="button"
              onClick={startCommandRecognition}
              className={`rounded-xl p-2.5 transition ${
                listening ? "animate-pulse bg-rose-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
              title="Speak Command"
            >
              <Mic className="h-4 w-4" />
            </button>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Speak or type in English / Hindi / Marathi..."
              className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading}
              className="rounded-xl bg-indigo-600 p-2.5 text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
