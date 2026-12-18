import { NextRequest, NextResponse } from "next/server";
import { SarvamAIClient } from "sarvamai";

export async function POST(req: NextRequest) {
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "SARVAM_API_KEY not configured" }, { status: 500 });
  }

  try {
    const formData = await req.formData();
    const audioFile = formData.get("audio");
    const languageCode = String(formData.get("language_code") ?? "en-IN");

    if (!audioFile || !(audioFile instanceof Blob)) {
      return NextResponse.json({ error: "Audio file is required" }, { status: 400 });
    }

    const buffer = Buffer.from(await audioFile.arrayBuffer());
    const mimeType = audioFile.type || "audio/wav";
    const ext = mimeType.includes("wav") ? "wav" : mimeType.includes("mp4") ? "mp4" : "webm";
    const fileName = `audio.${ext}`;

    console.log(`[Udaan STT API] Received ${fileName} (${mimeType}), size=${buffer.byteLength} bytes, lang=${languageCode}`);

    if (buffer.byteLength < 256) {
      return NextResponse.json(
        { error: "Recorded audio was too short or empty", transcript: "" },
        { status: 400 }
      );
    }

    const client = new SarvamAIClient({
      apiSubscriptionKey: apiKey,
    });

    const fileForSarvam = new File([buffer], fileName, { type: mimeType });

    const response = await client.speechToText.transcribe({
      file: fileForSarvam,
      model: "saaras:v4" as unknown as "saaras:v3",
      language_code: languageCode as "en-IN" | "hi-IN" | "mr-IN",
      mode: "transcribe",
    });

    const transcript = (response.transcript ?? "").trim();
    console.log(`[Udaan STT API] saaras:v4 transcript="${transcript}"`);

    return NextResponse.json({
      transcript,
      language_code: response.language_code ?? languageCode,
      model: "saaras:v4",
    });
  } catch (err) {
    console.error("[Udaan STT API] Sarvam saaras:v4 STT error:", err);
    return NextResponse.json(
      { error: "Speech-to-text transcription failed", transcript: "" },
      { status: 502 }
    );
  }
}
