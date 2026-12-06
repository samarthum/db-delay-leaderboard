// Run against an enabled build. Intercept the external POST so tests never join the live list.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.BASE || "http://127.0.0.1:4599";
const username = process.env.ALERTS_TEST_USERNAME || "zugmonitor-test";
const action = `https://buttondown.com/api/emails/embed-subscribe/${username}`;
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});

try {
  for (const [path, lang, train, privacy] of [
    ["/train/ice-1541/", "en", "ice-1541", "/privacy/"],
    ["/de/zug/flx-1234/", "de", "flx-1234", "/de/datenschutz/"],
  ]) {
    for (const width of [320, 390, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, isMobile: width < 700 });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      let request;
      await page.route(action, async (route) => {
        request = route.request();
        await route.fulfill({ contentType: "text/plain", body: "Test signup received" });
      });

      await page.goto(base + path);
      const form = page.getByTestId("alert-signup");
      const email = form.locator('input[name="email"]');
      const button = form.getByRole("button");
      assert.equal(await form.locator("form").getAttribute("action"), action);
      assert.equal(await form.getByRole("link").getAttribute("href"), privacy);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - visualViewport.width <= 0.5), true);

      await button.click();
      assert.equal(await email.evaluate((input) => input.validity.valueMissing), true);
      assert.equal(request, undefined);
      await email.fill("rider@example.com");
      await Promise.all([page.waitForURL(action), button.click()]);
      assert.equal(request.method(), "POST");
      assert.deepEqual(Object.fromEntries(new URLSearchParams(request.postData())), {
        email: "rider@example.com",
        embed: "1",
        metadata__train: train,
        metadata__language: lang,
      });
      assert.deepEqual(errors, []);
      await page.close();
    }

    const notice = await fetch(base + privacy);
    assert.equal(notice.status, 200);
    const html = await notice.text();
    assert.match(html, /mailto:/);
    assert.match(html, /Buttondown.{0,50}LLC/);
  }
  assert.equal((await fetch(base + "/api/alerts/", { method: "POST" })).status, 503);
} finally {
  await browser.close();
}
console.log("alert-signup: browser submission and privacy checks passed");
