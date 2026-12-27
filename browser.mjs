import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { base } from "./harness.mjs";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1300, height: 850 },
  });
  page.on("pageerror", (e) => console.error(e.message));
  await page.goto(base);
  assert.match(await page.title(), /Twiggy/);
  console.log(await page.title());
  await page.screenshot({ path: "desktop.png" });
  await page.getByText("Spicy under ₹300").click();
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
