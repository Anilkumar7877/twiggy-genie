import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { base, mint, post } from "./harness.mjs";
if (process.env.BASE_URL) throw Error("Speech simulation is local only");
const profile = { diet: "veg", city: "Bengaluru", budget: 500, allergens: [] };
const token = await mint(profile);
const example =
  "Bhai mujhe kuch spicy chahiye teen sau ke andar, paneer nahi hona chahiye aur delivery jaldi chahiye";
const r = await post("chat", { text: example }, token);
assert.equal(r.kind, "preview");
assert(
  r.cart.total <= 300 &&
    r.cart.items.every((d) => d.spice_level >= 4 && !/paneer/i.test(d.name)),
);
const original = globalThis.fetch;
let requests = 0;
globalThis.fetch = async (url, options) => {
  if (url !== "https://api.sarvam.ai/speech-to-text")
    return original(url, options);
  requests++;
  assert.equal(options.headers["api-subscription-key"], "mock-only");
  const audio = options.body.get("file");
  assert.equal(audio.type, "audio/wav");
  assert.equal(
    Buffer.from(await audio.arrayBuffer()).toString("ascii", 0, 4),
    "RIFF",
  );
  assert.equal(options.body.get("mode"), "translit");
  assert.equal(options.body.get("language_code"), "unknown");
  return requests <= 2
    ? Response.json({ transcript: "mujhe paneer khana hai" })
    : new Response(null, { status: 402 });
};
process.env.SARVAM_API_KEY = "mock-only";
process.env.SARVAM_DAILY_SECONDS = "999999";
const upload = (auth, bytes) =>
  fetch(base + "/api/transcribe", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + auth,
      "Content-Type": "application/octet-stream",
    },
    body: Buffer.alloc(bytes),
  });
assert.equal((await upload("bad", 32000)).status, 401);
assert.equal((await upload(token, 960002)).status, 400);
const browser = await chromium.launch({
  channel: "chrome",
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  await page.addInitScript(() => {
    window.SpeechRecognition = class {
      start() {
        this.onresult({ results: [[{ transcript: "browser draft" }]] });
      }
      abort() {}
    };
  });
  await page.goto(base);
  await page.waitForSelector("#voiceNotice");
  assert.equal(await page.locator("#dictationLanguage, #speechMode, #stopVoice").count(), 0);
  for (const expected of ["mujhe paneer khana hai", "browser draft"]) {
    await page.fill("#prompt", "");
    await page.click("#voice");
    await page.waitForSelector("#voiceBar.listening");
    if (expected === "mujhe paneer khana hai") {
      await page.waitForFunction(
        () => document.querySelector("#prompt").value === "mujhe paneer khana hai",
      );
      assert(await page.isVisible("#voiceBar.listening"));
      console.log("PASS Sarvam live preview while mic is on");
    } else await page.waitForTimeout(900);
    await page.click("#voice");
    await page.waitForFunction(
      () =>
        document.querySelector("#voice").getAttribute("aria-pressed") ===
        "false",
    );
    assert.equal(await page.inputValue("#prompt"), expected);
    assert.equal(await page.locator(".me").count(), 0);
  }
  assert.equal(requests, 3);
  process.env.SARVAM_DAILY_SECONDS = "0";
  assert.equal((await upload(token, 32000)).status, 429);
  assert.equal(requests, 3);
  console.log(
    "PASS Hinglish constraints, simulated Chrome capture, WAV, provider success, 402 fallback, manual send, quota and auth",
  );
} finally {
  await browser.close();
}

