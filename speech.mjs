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
  return Buffer.concat([header, pcm]);
}
export async function transcribe(req, res) {
  const key = process.env.SMALLEST_API_KEY;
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
    const lang = req.query.lang === "en" ? "en" : "hi";
    const response = await fetch(
      `https://api.smallest.ai/waves/v1/stt/?model=pulse&language=${lang}`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${key}`,
          "content-type": "application/octet-stream",
        },
        body: wav(pcm),
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!response.ok) {
      console.error("Smallest AI STT error:", response.status);
      return res.sendStatus(503);
    }
    const data = await response.json();
    const transcript = data.transcription ?? data.transcript;
    if (typeof transcript !== "string" || !transcript.trim())
      return res.sendStatus(422);
    res.json({ transcript: transcript.trim() });
  } catch {
    return res.sendStatus(503);
  }
}
