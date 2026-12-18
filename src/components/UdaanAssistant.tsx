"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Accessibility, AlertTriangle, Eye, Globe, Mic, MicOff, PhoneCall, Send, Sparkles, Volume2, X } from "lucide-react";

interface UdaanAssistantProps {
  onNavigate: (tab: string) => void;
  onRefresh: () => void;
  highContrast: boolean;
  onToggleHighContrast: () => void;
}

const LANGUAGES = [
  { code: "en-IN", label: "English (IN)", greeting: "Namaste! Which feature would you like to access today? You can say: check my attendance, open my timetable, read my notes, renew my library book, or file a Wi-Fi complaint." },
  { code: "hi-IN", label: "हिंदी (Hindi)", greeting: "नमस्ते! आज आप कौन सी सुविधा इस्तेमाल करना चाहेंगे? आप बोल सकते हैं: मेरी हाजिरी बताओ, टाइमटेबल खोलो, नोट्स पढ़ो, या शिकायत दर्ज करो।" },
  { code: "mr-IN", label: "मराठी (Marathi)", greeting: "नमस्कार! आज तुम्हाला कोणती सुविधा वापरायची आहे? तुम्ही म्हणू शकता: माझी उपस्थिती तपासा, वेळापत्रक उघडा, किंवा तक्रार नोंदवा." },
];

export function UdaanAssistant({ onNavigate, onRefresh, highContrast, onToggleHighContrast }: UdaanAssistantProps) {
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState("en-IN");
  const [wakeWordActive, setWakeWordActive] = useState(false);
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

  const startCommandRecognition = useCallback(() => {
    if (typeof window === "undefined") return;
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
      // ignore already-started errors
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
        if (handsFree && open) {
          startCommandRecognition();
        }
      });
    } finally {
      setLoading(false);
      setInput("");
    }
  };

  // Proactive conversation starter when opened
  const openAndGreet = useCallback(() => {
    setOpen(true);
    const activeLang = LANGUAGES.find((l) => l.code === lang) ?? LANGUAGES[0];
    setReply(activeLang.greeting);
    speak(activeLang.greeting, () => {
      if (handsFree) startCommandRecognition();
    });
  }, [handsFree, lang, speak, startCommandRecognition]);

  // "Hey Udaan" Continuous Wake-Word Listener
  useEffect(() => {
    if (!wakeWordActive || typeof window === "undefined") {
      wakeRecRef.current?.stop();
      wakeRecRef.current = null;
      return;
    }

    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) return;

    const rec = new SpeechRec() as {
      lang: string;
      continuous: boolean;
      interimResults: boolean;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onend: () => void;
      start: () => void;
      stop: () => void;
    };
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (event) => {
      const last = event.results[event.results.length - 1][0].transcript.toLowerCase();
      if (last.includes("hey udaan") || last.includes("hey udan") || last.includes("हे उड़ान") || last.includes("udaan")) {
        rec.stop();
        setWakeWordActive(false);
        openAndGreet();
      }
    };
    try {
      rec.start();
      wakeRecRef.current = rec;
    } catch {
      // ignore permission/state errors
    }

    return () => {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    };
  }, [wakeWordActive, lang, openAndGreet]);

  return (
    <>
      <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2">
        <button
          onClick={() => setWakeWordActive((w) => !w)}
          title='Enable "Hey Udaan" Wake Word Listener'
          className={`flex items-center gap-1.5 rounded-full px-3.5 py-3 text-xs font-semibold shadow-lg transition ${
            wakeWordActive ? "animate-pulse bg-emerald-600 text-white" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
          }`}
        >
          {wakeWordActive ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
          <span>{wakeWordActive ? 'Listening "Hey Udaan"...' : '"Hey Udaan" Off'}</span>
        </button>

        <button
          onClick={() => (open ? setOpen(false) : openAndGreet())}
          aria-label="Open Udaan Voice AI Assistant"
          className="flex items-center gap-2 rounded-full bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-xl transition hover:bg-indigo-700 focus:outline-none focus:ring-4 focus:ring-indigo-300"
        >
          <Accessibility className="h-5 w-5" />
          <span>Udaan Voice AI</span>
        </button>
      </div>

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
                <p className="text-[11px] text-slate-500">Sarvam AI • Hands-Free Voice • Braille</p>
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

          {/* Language Selector */}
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
