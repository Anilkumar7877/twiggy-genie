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
  await page.setViewportSize({ width: 350, height: 780 });
  assert(
    await page.evaluate(() => document.documentElement.scrollWidth <= 350),
  );
  await page.click("#account");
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
      assert(await page.isHidden("#signup"));
      assert(await page.isHidden("#credentials"));
      await page.click("#logout");
      await page.waitForSelector("#signup");
    }
  } else await page.click("#close");
  await page.setViewportSize({ width: 1300, height: 850 });
  console.log("PASS separate authentication screens");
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
