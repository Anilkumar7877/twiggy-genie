import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { base } from "./harness.mjs";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1300, height: 850 },
  });
  page.on("pageerror", (e) => console.error(e.message));
  await page.addInitScript(() => {
    window.SpeechRecognition = class {
      start() {
        window.testMic = this;
        this.onstart();
      }
      abort() {
        this.onend();
      }
      emit(...parts) {
        this.onresult({ results: parts.map((transcript) => [{ transcript }]) });
      }
    };
  });
  // Keep browser-only regression tests independent of paid configuration.
  await page.route("**/api/voice", (route) =>
    route.fulfill({ json: { enabled: false } }),
  );
  await page.goto(base);
  assert.match(await page.title(), /Twiggy/);
  console.log(await page.title());
  await page.screenshot({ path: "desktop.png" });
  await page.setViewportSize({ width: 350, height: 780 });
  assert(
    await page.evaluate(() => document.documentElement.scrollWidth <= 350),
  );
  await page.click("#account");
  await page.hover("#submitSettings");
  assert.equal(
    await page.$eval("#submitSettings", (el) => getComputedStyle(el).color),
    "rgb(255, 255, 255)",
  );
  assert.equal(await page.innerText("#formTitle"), "Sign in");
  assert(await page.isHidden("#details"));
  assert(await page.isHidden("#logout"));
  await page.click("#close");
  await page.click("#signup");
  assert.equal(await page.innerText("#formTitle"), "Sign up");
  assert(await page.isVisible("#details"));
  assert(await page.isVisible("#credentials"));
  if (!process.env.BASE_URL) {
    const email = crypto.randomUUID() + "@example.invalid",
      password = crypto.randomUUID();
    for (const path of ["signup", "login"]) {
      if (path === "login") await page.click("#account");
      await page.fill("[name=email]", email);
      await page.fill("[name=password]", password);
      await page.click("#submitSettings");
      await page.getByRole("button", { name: "Profile", exact: true }).click();
      if (path === "signup") {
        await page.click("#close");
        await page.click("#locationBtn");
        await page
          .getByRole("button", { name: "Hyderabad", exact: true })
          .click();
        await page.click("#saveCity");
        await page
          .locator("#locationBtn")
          .filter({ hasText: "Hyderabad" })
          .waitFor();
        await page.click("#account");
      }
      assert.equal(await page.inputValue("select[name=city]"), "Hyderabad");
      assert(await page.isHidden("#signup"));
      assert(await page.isHidden("#credentials"));
      await page.click("#logout");
      await page.waitForSelector("#signup");
    }
  } else await page.click("#close");
  await page.click("#locationBtn");
  assert(await page.isHidden("#settings"));
  assert.equal(await page.locator("#cityOptions button").count(), 6);
  await page.click("#cancelCity");
  await page.locator("#catalog .browseCard").first().waitFor();
  await page.selectOption("#filterForm select[name=cuisine]", "South Indian");
  await page.click("#filterForm button.primary");
  await page.locator("#catalog .browseCard").first().waitFor();
  await page.locator("#catalog .browseAction").first().click();
  await page.getByRole("button", { name: "Add", exact: true }).first().click();
  await page.locator("#count").filter({ hasText: "1" }).waitFor();
  await page.click("#resetFilters");
  console.log("PASS button hover, city picker and visible home browse filters");
  await page.setViewportSize({ width: 1300, height: 850 });
  console.log("PASS separate authentication screens");
  await page.fill("#prompt", "Spicy");
  await page.click("#voice");
  assert(await page.isVisible("#voiceBar.listening"));
  assert.equal(await page.locator("#speechMode, #stopVoice").count(), 0);
  await page.evaluate(() => {
    window.testMic.emit("under");
    window.testMic.emit("under", "200");
    window.testMic.emit("under", "300");
  });
  assert.equal(await page.inputValue("#prompt"), "Spicy under 300");
  // Natural speech pause fires onend and automatically resumes live transcription.
  await page.evaluate(() => window.testMic.onend());
  await page.evaluate(() => window.testMic.emit("please"));
  assert.equal(await page.inputValue("#prompt"), "Spicy under 300 please");
  await page.click("#voice");
  await page.evaluate(() => window.testMic.emit("late result"));
  assert.equal(await page.inputValue("#prompt"), "Spicy under 300 please");
  assert.equal(await page.locator(".me").count(), 0);
  await page.fill("#prompt", "Spicy under ₹300");
  await page.click("#send");
  console.log("PASS live continuous dictation, auto-resume, mic toggle and manual send");
  await page.getByText(/Reply yes/).waitFor();
  await page.waitForFunction(() => !document.querySelector("#send").disabled);
  await page.fill("#prompt", "yesd");
  await page.click("#send");
  await page.getByText(/haven.t placed/).waitFor();
  await page.fill("#prompt", "cuisine");
  await page.click("#send");
  await page.locator(".choices button").first().click();
  await page.locator(".choices").getByText("Yes", { exact: true }).click();
  await page
    .locator("#orders")
    .getByText(/PLACED/)
    .waitFor({ timeout: 12000 });
  await page.setViewportSize({ width: 375, height: 770 });
  assert(
    await page.evaluate(() => document.documentElement.scrollWidth <= 375),
  );
  console.log("PASS live browser preview, checkout, tracking and mobile width");
} finally {
  await browser.close();
}
