"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Accessibility, AlertTriangle, Eye, Globe, Mic, MicOff, PhoneCall, Send, Sparkles, Volume2, X } from "lucide-react";
import { convertBlobToWav16k } from "@/lib/audioWav";
import {
  udaanActionExecutor,
  type UdaanDirective,
  type UdaanStructuredResponse,
} from "@/lib/udaanActionExecutor";

interface UdaanAssistantProps {
  onNavigate: (tab: string) => void;
  onRefresh: () => void;
  onDirective: (directive: UdaanDirective) => void;
  highContrast: boolean;
  onToggleHighContrast: () => void;
}

type MicStatus = "idle" | "listening" | "processing" | "speaking" | "blocked";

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

export function UdaanAssistant({
  onNavigate,
  onRefresh,
  onDirective,
  highContrast,
  onToggleHighContrast,
}: UdaanAssistantProps) {
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState("en-IN");
  const [wakeListening, setWakeListening] = useState(false);
  const [handsFree, setHandsFree] = useState(true);
  const [input, setInput] = useState("");
  const [micStatus, setMicStatus] = useState<MicStatus>("idle");
  const [micError, setMicError] = useState<string | null>(null);
  const [reply, setReply] = useState(LANGUAGES[0].greeting);
  const [suggestions, setSuggestions] = useState<string[]>([
    "Check my attendance & marks",
    "Open my timetable",
    "Apply for bonafide certificate",
    "Read my notes in Braille",
    "Renew my library book",
    "File a Wi-Fi complaint",
  ]);
  const [brailleOut, setBrailleOut] = useState("");
  const [emergencyPhone, setEmergencyPhone] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const openRef = useRef(open);
  const handsFreeRef = useRef(handsFree);
  const isSpeakingRef = useRef(false);
  const wakeRecRef = useRef<{ stop: () => void } | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const vadIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const maxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const postTtsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vadAudioCtxRef = useRef<AudioContext | null>(null);
  const startRecRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    handsFreeRef.current = handsFree;
  }, [handsFree]);

  const cleanupRecording = useCallback(() => {
    if (vadIntervalRef.current) {
      clearInterval(vadIntervalRef.current);
      vadIntervalRef.current = null;
    }
    if (maxTimerRef.current) {
      clearTimeout(maxTimerRef.current);
      maxTimerRef.current = null;
    }
    if (vadAudioCtxRef.current) {
      void vadAudioCtxRef.current.close().catch(() => undefined);
      vadAudioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const speak = useCallback(
    (text: string, onDone?: () => void) => {
      if (postTtsTimerRef.current) {
        clearTimeout(postTtsTimerRef.current);
        postTtsTimerRef.current = null;
      }

      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        isSpeakingRef.current = true;
        setMicStatus("speaking");

        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = lang;
        utter.rate = 0.98;

        const finish = () => {
          isSpeakingRef.current = false;
          setMicStatus((prev) => (prev === "speaking" ? "idle" : prev));
          if (onDone) {
            // 400ms cooldown prevents mic from picking up speaker reverb
            postTtsTimerRef.current = setTimeout(() => {
              if (openRef.current) onDone();
            }, 400);
          }
        };

        utter.onend = finish;
        utter.onerror = finish;
        window.speechSynthesis.speak(utter);
      } else if (onDone) {
        onDone();
      }
    },
    [lang]
  );

  const sendCommand = useCallback(
    async (transcript: string) => {
      if (!transcript.trim()) return;
      setLoading(true);
      setMicStatus("processing");
      setMicError(null);

      try {
        const res = await fetch("/api/udaan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ transcript, language: lang }),
        });
        const data = (await res.json()) as UdaanStructuredResponse;
        setReply(data.spokenReply);
        if (Array.isArray(data.suggestions)) {
          setSuggestions(data.suggestions);
        }

        udaanActionExecutor(data, {
          onNavigate,
          onRefresh,
          onDirective,
          onShowBrailleInAssistant: (braille) => setBrailleOut(braille),
          onShowEmergency: (phone) => setEmergencyPhone(phone),
        });

        speak(data.spokenReply, () => {
          if (handsFreeRef.current && openRef.current) {
            void startRecRef.current();
          }
        });
      } catch (err) {
        console.error("[Udaan Command] Request failed:", err);
        setMicError("Network error while processing your command — please try again.");
        setMicStatus("idle");
      } finally {
        setLoading(false);
        setInput("");
      }
    },
    [lang, onDirective, onNavigate, onRefresh, speak]
  );

  const startCommandRecognition = useCallback(async () => {
    if (typeof window === "undefined") return;

    // Push-to-talk toggle: if currently recording, stop immediately and transcribe
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      mediaRecorderRef.current.stop();
      return;
    }

    // Do not open mic while TTS is actively speaking
    if (isSpeakingRef.current) {
      window.speechSynthesis?.cancel();
      isSpeakingRef.current = false;
    }

    setMicError(null);

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setMicStatus("blocked");
      setMicError("Mic blocked/unavailable in this browser. Type your command below.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const preferredMime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : MediaRecorder.isTypeSupported("audio/mp4")
            ? "audio/mp4"
            : "";

      const recorder = preferredMime ? new MediaRecorder(stream, { mimeType: preferredMime }) : new MediaRecorder(stream);
      const chunks: BlobPart[] = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = async () => {
        cleanupRecording();
        mediaRecorderRef.current = null;

        const rawBlob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        console.log(`[Udaan STT] Raw recorded blob: size=${rawBlob.size} bytes, type=${rawBlob.type}`);

        if (rawBlob.size < 400) {
          console.warn("[Udaan STT] Recorded blob too small, prompting user to retry.");
          setMicStatus("idle");
          setMicError("Didn't catch that — please speak again.");
          return;
        }

        setMicStatus("processing");
        setLoading(true);
        try {
          const wavBlob = await convertBlobToWav16k(rawBlob);
          console.log(`[Udaan STT] Encoded upload blob: size=${wavBlob.size} bytes, type=${wavBlob.type}`);

          const fd = new FormData();
          fd.append("audio", wavBlob, wavBlob.type.includes("wav") ? "audio.wav" : "audio.webm");
          fd.append("language_code", lang);

          const sttRes = await fetch("/api/udaan/stt", { method: "POST", body: fd });
          const sttJson = (await sttRes.json()) as { transcript?: string; error?: string };
          console.log(`[Udaan STT] Response status=${sttRes.status}, transcript="${sttJson.transcript ?? ""}"`, sttJson);

          if (!sttRes.ok || !sttJson.transcript?.trim()) {
            const msg = "Didn't catch that — please speak again.";
            setMicError(sttJson.error ? `${msg} (${sttJson.error})` : msg);
            setMicStatus("idle");
            if (handsFreeRef.current && openRef.current) {
              speak(msg, () => {
                if (handsFreeRef.current && openRef.current) {
                  void startRecRef.current();
                }
              });
            }
            return;
          }

          setInput(sttJson.transcript);
          await sendCommand(sttJson.transcript);
        } catch (err) {
          console.error("[Udaan STT] Transcription request failed:", err);
          setMicError("Didn't catch that — please speak again.");
          setMicStatus("idle");
        } finally {
          setLoading(false);
        }
      };

      mediaRecorderRef.current = recorder;
      setMicStatus("listening");
      recorder.start(250);

      // Voice Activity Detection (VAD) for natural phrase end without cutting off short phrases
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        vadAudioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);
        const buf = new Uint8Array(analyser.fftSize);

        const startedAt = Date.now();
        let speechDetected = false;
        let lastSpeechAt = Date.now();

        vadIntervalRef.current = setInterval(() => {
          if (recorder.state !== "recording") return;
          analyser.getByteTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) {
            const norm = (buf[i] - 128) / 128;
            sum += norm * norm;
          }
          const rms = Math.sqrt(sum / buf.length);
          const now = Date.now();

          if (rms > 0.025) {
            speechDetected = true;
            lastSpeechAt = now;
          } else if (speechDetected && now - startedAt > 1400 && now - lastSpeechAt > 1250) {
            recorder.stop();
          }
        }, 80);
      }

      // Safety cap at 10s
      maxTimerRef.current = setTimeout(() => {
        if (recorder.state === "recording") {
          recorder.stop();
        }
      }, 10000);
    } catch (err) {
      console.error("[Udaan Mic] getUserMedia permission/device error:", err);
      cleanupRecording();
      setMicStatus("blocked");
      setMicError("Mic blocked/unavailable. Allow microphone permission in your browser or type below.");
    }
  }, [cleanupRecording, lang, sendCommand, speak]);

  useEffect(() => {
    startRecRef.current = startCommandRecognition;
  }, [startCommandRecognition]);

  const closeAssistant = useCallback(() => {
    setOpen(false);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      mediaRecorderRef.current.stop();
    }
    cleanupRecording();
    if (postTtsTimerRef.current) {
      clearTimeout(postTtsTimerRef.current);
      postTtsTimerRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    isSpeakingRef.current = false;
    setMicStatus("idle");
  }, [cleanupRecording]);

  const openAndGreet = useCallback(() => {
    setOpen(true);
    setMicError(null);
    const activeLang = LANGUAGES.find((l) => l.code === lang) ?? LANGUAGES[0];
    setReply(activeLang.greeting);
    speak(activeLang.greeting, () => {
      if (handsFreeRef.current && openRef.current) {
        void startRecRef.current();
      }
    });
  }, [lang, speak]);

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
        // Browser requires one user gesture before mic starts; first click unlocks it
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

  const statusLabel =
    micStatus === "listening"
      ? "Listening..."
      : micStatus === "processing"
        ? "Processing..."
        : micStatus === "speaking"
          ? "Speaking..."
          : micStatus === "blocked"
            ? "Mic blocked/unavailable"
            : "Ready";

  const statusBadgeClass =
    micStatus === "listening"
      ? "bg-rose-100 text-rose-700 animate-pulse"
      : micStatus === "processing"
        ? "bg-amber-100 text-amber-800"
        : micStatus === "speaking"
          ? "bg-indigo-100 text-indigo-700"
          : micStatus === "blocked"
            ? "bg-slate-200 text-slate-700"
            : "bg-emerald-100 text-emerald-700";

  return (
    <>
      <button
        onClick={() => (open ? closeAssistant() : openAndGreet())}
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
              <button onClick={closeAssistant} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mb-2.5 flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-1.5 text-xs">
            <div className="flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5 text-indigo-600" />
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
            <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${statusBadgeClass}`}>
              {statusLabel}
            </span>
          </div>

          {micError && (
            <div className="mb-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
              {micError}
            </div>
          )}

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
              onClick={() => void startCommandRecognition()}
              className={`rounded-xl p-2.5 transition ${
                micStatus === "listening"
                  ? "animate-pulse bg-rose-600 text-white"
                  : micStatus === "blocked"
                    ? "bg-slate-200 text-slate-500"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
              title={micStatus === "listening" ? "Tap to stop & transcribe now" : "Tap to speak"}
            >
              {micStatus === "blocked" ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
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
