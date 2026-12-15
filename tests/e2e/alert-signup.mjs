// Run against an enabled build. Intercept the external POST so tests never join the live list.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.BASE || "http://127.0.0.1:4599";
const username = process.env.ALERTS_TEST_USERNAME || "zugmonitor-test";
const action = `https://buttondown.com/api/emails/embed-subscribe/${username}`;
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});

try {
  for (const [path, lang, expectedMeta, privacy, hasBell] of [
    ["/train/ice-1541/", "en", { metadata__train: "ice-1541" }, "/privacy/", true],
    ["/de/zug/flx-1234/", "de", { metadata__train: "flx-1234" }, "/de/datenschutz/", true],
    ["/route/frankfurt-hbf-berlin-hbf/", "en", { metadata__route: "frankfurt-hbf-berlin-hbf" }, "/privacy/", false],
    ["/de/strecke/frankfurt-hbf-berlin-hbf/", "de", { metadata__route: "frankfurt-hbf-berlin-hbf" }, "/de/datenschutz/", false],
    ["/route/frankfurt-hbf-amsterdam-centraal/", "en", { metadata__route: "frankfurt-hbf-amsterdam-centraal" }, "/privacy/", false],
    ["/", "en", { metadata__page: "home" }, "/privacy/", false],
    ["/de/", "de", { metadata__page: "home" }, "/de/datenschutz/", false],
    ["/compensation/", "en", { metadata__page: "compensation" }, "/privacy/", false],
    ["/de/entschaedigung/fahrgastrechte-formular/", "de", { metadata__page: "claim-form" }, "/de/datenschutz/", false],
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
      if (hasBell) {
        const bell = page.getByTestId("alert-jump");
        assert.equal(await bell.count(), 1, `${path} @ ${width}: bell jump link present`);
        assert.equal(await bell.getAttribute("href"), "#train-alert");
      }
      const form = page.getByTestId("alert-signup");
      assert.equal(await form.locator("form").isVisible(), false);
      await form.locator("summary").click();
      assert.equal(await form.locator("form").isVisible(), true);
      const email = form.locator('input[name="email"]');
      const button = form.getByRole("button");
      assert.equal(await form.locator("form").getAttribute("action"), action);
      assert.equal(await form.getByRole("link").getAttribute("href"), privacy);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - visualViewport.width <= 0.5), true, `${path} @ ${width}: no overflow`);

      if (width === 390) {
        await button.click();
        assert.equal(await email.evaluate((input) => input.validity.valueMissing), true);
        assert.equal(request, undefined);
        await email.fill("rider@example.com");
        await Promise.all([page.waitForURL(action), button.click()]);
        assert.equal(request.method(), "POST");
        assert.deepEqual(Object.fromEntries(new URLSearchParams(request.postData())), {
          email: "rider@example.com",
          embed: "1",
          ...expectedMeta,
          metadata__language: lang,
        });
      }
      assert.deepEqual(errors, []);
      await page.close();
    }
  }
  for (const privacy of ["/privacy/", "/de/datenschutz/"]) {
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
