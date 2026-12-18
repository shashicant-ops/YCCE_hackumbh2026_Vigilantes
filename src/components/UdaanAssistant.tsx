"use client";

import React, { useState } from "react";
import { Accessibility, AlertTriangle, Eye, Mic, PhoneCall, Send, Volume2, X } from "lucide-react";

interface UdaanAssistantProps {
  onNavigate: (tab: string) => void;
  highContrast: boolean;
  onToggleHighContrast: () => void;
}

export function UdaanAssistant({ onNavigate, highContrast, onToggleHighContrast }: UdaanAssistantProps) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [listening, setListening] = useState(false);
  const [reply, setReply] = useState(
    'Namaste! I am Udaan (powered by Sarvam AI). Try saying "Open my timetable", "Read my notes", "Open Campus Map", or "Emergency caretaker".'
  );
  const [brailleOut, setBrailleOut] = useState("");
  const [emergencyPhone, setEmergencyPhone] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const speak = (text: string) => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = "en-IN";
      utter.rate = 0.98;
      window.speechSynthesis.speak(utter);
    }
  };

  const sendCommand = async (transcript: string) => {
    if (!transcript.trim()) return;
    setLoading(true);
    try {
      const res = await fetch("/api/udaan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript }),
      });
      const data = await res.json();
      setReply(data.replyText);
      speak(data.replyText);

      if (data.command?.type === "NAVIGATE") {
        onNavigate(data.command.tab);
      } else if (data.command?.type === "READ_CONTENT") {
        setBrailleOut(data.command.braille);
      } else if (data.command?.type === "EMERGENCY_CARETAKER") {
        setEmergencyPhone(data.command.phone);
      }
    } finally {
      setLoading(false);
      setInput("");
    }
  };

  const startVoiceRecognition = () => {
    if (typeof window === "undefined") return;
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setReply("Browser microphone SpeechRecognition unavailable here; type your command below or click a quick action.");
      return;
    }

    const recognition = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onstart: () => void;
      onend: () => void;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      start: () => void;
    };
    recognition.lang = "en-IN";
    recognition.interimResults = false;
    recognition.onstart = () => setListening(true);
    recognition.onend = () => setListening(false);
    recognition.onresult = (event) => {
      const text = event.results[0][0].transcript;
      setInput(text);
      void sendCommand(text);
    };
    recognition.start();
  };

  return (
    <>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Open Udaan Voice AI Assistant"
        className="fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-full bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-xl transition hover:bg-indigo-700 focus:outline-none focus:ring-4 focus:ring-indigo-300"
      >
        <Accessibility className="h-5 w-5" />
        <span>Udaan Voice AI</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Udaan Accessibility and Sarvam Voice Assistant"
          className="fixed bottom-20 right-6 z-50 w-96 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl"
        >
          <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-100 text-indigo-600">
                <Volume2 className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Udaan AI Assistant</h3>
                <p className="text-[11px] text-slate-500">Sarvam AI • Voice Navigation • Braille</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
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

          <div className="mb-3 rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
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

          <div className="mb-3 flex flex-wrap gap-1.5">
            {["Open my timetable", "Read my notes", "Open Campus Map", "Emergency caretaker"].map((cmd) => (
              <button
                key={cmd}
                onClick={() => void sendCommand(cmd)}
                className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-indigo-300 hover:bg-indigo-50"
              >
                {cmd}
              </button>
            ))}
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
              onClick={startVoiceRecognition}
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
              placeholder="Speak or type a command..."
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
