import { reserveSpeech } from "./storage.mjs";

// The client sends raw little-endian mono PCM. Build the header here so a
// client-supplied sample rate or duration cannot defeat the time cap.
export function wav(pcm) {
  const header = Buffer.alloc(44);
  header.write("RIFF");
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(16000, 24);
  header.writeUInt32LE(32000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return new Blob([header, pcm], { type: "audio/wav" });
}
export async function transcribe(req, res) {
  const key = process.env.SARVAM_API_KEY;
  const pcm = req.body;
  if (!key) return res.sendStatus(503);
  if (
    !Buffer.isBuffer(pcm) ||
    pcm.length < 3200 ||
    pcm.length > 960000 ||
    pcm.length % 2
  )
    return res.sendStatus(400);
  try {
    if (
      !(await reserveSpeech(
        res.locals.s.accountId,
        Math.ceil(pcm.length / 32000),
      ))
    )
      return res.sendStatus(429);
    const body = new FormData();
    body.append("file", wav(pcm), "order.wav");
    body.append("model", "saaras:v4");
    const mode = req.query.mode;
    body.append(
      "language_code",
      ["hinglish", "roman"].includes(mode)
        ? "hi-IN"
        : mode === "english"
          ? "en-IN"
          : "unknown",
    );
    body.append(
      "mode",
      mode === "hinglish"
        ? "translate"
        : mode === "english"
          ? "transcribe"
          : "translit",
    );
    const response = await fetch("https://api.sarvam.ai/speech-to-text", {
      method: "POST",
      headers: { "api-subscription-key": key },
      body,
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return res.sendStatus(503);
    const { transcript } = await response.json();
    if (typeof transcript !== "string" || !transcript.trim())
      return res.sendStatus(422);
    res.json({ transcript: transcript.trim() });
  } catch {
    return res.sendStatus(503);
  }
}
