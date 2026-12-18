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

    const client = new SarvamAIClient({
      apiSubscriptionKey: apiKey,
    });

    const buffer = Buffer.from(await audioFile.arrayBuffer());
    const fileForSarvam = new File([buffer], "audio.webm", {
      type: audioFile.type || "audio/webm",
    });

    const response = await client.speechToText.transcribe({
      file: fileForSarvam,
      model: "saaras:v4" as unknown as "saaras:v3",
      language_code: languageCode as "en-IN" | "hi-IN" | "mr-IN",
      mode: "transcribe",
    });

    return NextResponse.json({
      transcript: response.transcript ?? "",
      language_code: response.language_code ?? languageCode,
      model: "saaras:v4",
    });
  } catch (err) {
    console.error("Sarvam saaras:v4 STT error:", err);
    return NextResponse.json({ error: "Speech-to-text transcription failed" }, { status: 500 });
  }
}
