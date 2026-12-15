import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
import { compareArrivals } from "../../lib/arriveBy.ts";

const base = process.env.BASE ?? "http://127.0.0.1:4599";
const history = JSON.parse(fs.readFileSync(new URL("../../data/arrivals.json", import.meta.url))).routes;
const start = "hamburg-hbf-berlin-hbf", reverse = "berlin-hbf-hamburg-hbf";
const browser = await chromium.launch({ args: ["--font-render-hinting=none"] });
const shot = async (p, label) => {
  if (process.env.SHOTS) await p.screenshot({path: process.env.SHOTS + "/" + label + ".png"});
};
const check = async p => {
  await p.evaluate(() => document.fonts.ready);
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= visualViewport.width + 0.5), p.url());
  assert.doesNotMatch(await p.innerText("main"), /undefined|NaN|\{\w+\}/);
};
try {
  for (const width of [390, 320, 1280]) {
    const p = await browser.newPage({ viewport: { width, height: 844 }, isMobile: width < 600,
      hasTouch: width < 600, timezoneId: "America/New_York", locale: "de-DE" });
    p.setDefaultTimeout(12000);
    const errors = [];
    p.on("pageerror", e => errors.push(e.message));
    p.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
    await p.addInitScript(() => Object.defineProperty(navigator, "share", {
      value: async ({ url }) => { window.shared = url; },
    }));
    for (const [lang, path] of [["de", "/de/ankunftszeit/"], ["en", "/arrive-by/"]]) {
      await p.goto(base + path);
      await p.waitForSelector('html[data-guard="on"]');
      const time = p.locator("#by-time");
      const rows = p.locator("main ol li");
      const compare = async (slug, m, d, byRate = false) => {
        const expected = compareArrivals(history[slug], m, d, byRate);
        await p.waitForFunction(n => document.querySelectorAll("main ol li").length === n, expected.length);
        const shown = await rows.allInnerTexts();
        expected.forEach(({ train, hit, total }, i) => {
          assert(shown[i].includes(train), shown[i]);
          assert(shown[i].includes(hit + (lang === "de" ? " von " : " of ") + total), shown[i]);
        });
        await check(p);
      };
      await compare(start, 540, "all");
      await shot(p, lang + width);
      await time.focus();
      await time.fill("04:00");
      const alternative = p.locator("main .seg button").filter({hasText: /^\d\d:\d\d$/}).last();
      const offered = (await alternative.innerText()).trim();
      await alternative.click();
      assert.equal(await time.inputValue(), offered);
      await p.waitForSelector("main ol li");
      await time.fill("08:47");
      await compare(start, 527, "all");
      for (const [i, d] of ["week", "weekend", "all"].entries()) {
        await p.locator("#by-days + div button").nth((i + 1) % 3).click();
        await compare(start, 527, d);
      }
      await p.locator("main select[aria-label]").selectOption("rate");
      await compare(start, 527, "all", true);
      await p.locator("main .btn").click();
      const shared = await p.evaluate(() => window.shared);
      assert(shared.endsWith(path + "#" + start + "&by=08:47&day=all&sort=rate"));
      await p.locator('main button:has(svg)').first().click();
      await p.waitForSelector('main h2:text("Hamburg")');
      await compare(reverse, 527, "all", true);
      await time.fill("00:05");
      await p.locator("#by-time").locator("..").locator("button").first().click();
      assert.equal(await time.inputValue(), "23:50");
      await p.locator("#by-time").locator("..").locator("button").last().click();
      assert.equal(await time.inputValue(), "00:05");
      await p.locator("main details summary").click();
      await check(p);
      await p.goto(base + path + "#aschaffenburg-hbf-muenchen-hbf&by=00:25");
      await p.waitForSelector('main h2:text("München")');
      await compare("aschaffenburg-hbf-muenchen-hbf", 25, "all");
      assert.match(await rows.first().innerText(), /Vortag|day before/);
      if (width === 390) {
        await p.locator("main h2").scrollIntoViewIfNeeded();
        await shot(p, lang + "-overnight");
      }
      await p.goto(base + path + "#missing&by=27:99");
      await p.waitForSelector("main [role=status] p");
      assert.equal(await rows.count(), 0);
      assert.equal(await time.inputValue(), "09:00");
      await p.goto(shared.replace("https://zugmonitor.de", base));
      await p.waitForSelector("main ol li");
      await compare(start, 527, "all", true);
      assert.equal(await time.inputValue(), "08:47");
      assert.equal(await p.locator("main select[aria-label]").inputValue(), "rate");
      if (!process.env.BASE && width === 320) {
        // Even a valid-looking JSON response for another route cannot be reused.
        await p.route("**/arrival-data/*-hannover-hbf-berlin-hbf.json",
          r => r.fulfill({ json: { slug: "wrong-route", rows: [] } }), { times: 1 });
        const stations = p.locator("main label select");
        await stations.first().selectOption({ label: "Hannover Hbf" });
        await p.waitForSelector("main [role=status] button");
        assert.equal(await rows.count(), 0);
        await check(p);
        await p.locator("main [role=status] button").click();
        await p.waitForSelector('main h2:text("Berlin Hbf")');
        await compare("hannover-hbf-berlin-hbf", 527, "all", true);
        await stations.last().selectOption({ label: "Berlin-Spandau" });
        await p.waitForSelector('main h2:text("Berlin-Spandau")');
        await check(p);
      }
      if (width === 390) {
        const prefix = lang === "de" ? "/de/strecke/" : "/route/";
        await p.goto(base + prefix + reverse + "/");
        await p.locator(`main a[href="${path}#${reverse}"]`).click();
        await p.waitForSelector('main h2:text("Hamburg")');
        await compare(reverse, 540, "all");
        const train = p.locator("main ol a").first();
        const href = await train.getAttribute("href");
        await train.click();
        await p.waitForURL(base + href);
      }
    }
    assert.deepEqual(errors, []);
    await p.close();
    console.log("Arrive by passed in both languages at", width);
  }
} finally {
  await browser.close();
}
