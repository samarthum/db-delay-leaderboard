// Exercise the full comparison using the release's source counts, including the static export.
import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "playwright";

const base = process.env.BASE || "http://127.0.0.1:4599";
const data = JSON.parse(fs.readFileSync(new URL("../../data/connections.json", import.meta.url)));
const gaps = [5, 8, 10, 15, 20];
const expected = new Map();
for (const { name, gaps: rows } of data.stations) {
  for (const [gap, n, cancelled, , fast, , slow] of rows) {
    if (gaps.includes(gap) && n >= 500) expected.set(name + ":" + gap, [n, cancelled, fast, slow]);
  }
}
const csv = await fetch(base + "/transfer-times.csv");
assert.equal(csv.status, 200);
const lines = (await csv.text()).trim().split(/\r?\n/).slice(1);
assert.deepEqual(lines, [...expected].map(([key, counts]) => {
  const [name, gap] = key.split(":");
  return [data.window.firstMonth, data.window.lastMonth, '"' + name + '"', gap, ...counts].join(",");
}));
const browser = await chromium.launch({ args: ["--font-render-hinting=none"] });
try {
  for (const width of [390, 320, 1280]) {
    const p = await browser.newPage({ viewport: { width, height: 844 }, isMobile: width < 600, hasTouch: width < 600 });
    p.setDefaultTimeout(10000);
    const errors = [];
    p.on("pageerror", e => errors.push(e.message));
    p.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
    const check = async () => {
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= visualViewport.width + 0.5), p.url());
    };
    await p.addInitScript(() => {
      localStorage.setItem("gp-conn-part", "night");
      localStorage.setItem("gp-conn-gap", "3");
      Object.defineProperty(navigator, "canShare", { value: () => true });
      Object.defineProperty(navigator, "share", { value: async ({ files, url }) => {
        window.shared = [files[0].name, files[0].size, url];
      } });
    });
    for (const [lang, path, change] of [["de", "/de/umstiegszeit/", "/de/umsteigen/"], ["en", "/transfer-times/", "/change/"]]) {
      await p.goto(base + path);
      await p.waitForSelector('html[data-guard="on"]');
      await p.evaluate(() => document.fonts.ready);
      assert.match(await p.innerText("h1"), /10/);
      assert.equal(await p.getAttribute("main a[download]", "href"), "/transfer-times.csv");
      assert.equal(await p.getAttribute("main a.more", "href"), change);
      if (process.env.SHOTS) await p.screenshot({path: process.env.SHOTS + "/" + lang + width + ".png"});
      const buttons = p.locator('main [aria-labelledby="transfer-gap"] button');
      for (const gap of gaps) {
        const button = buttons.getByText(String(gap), { exact: true });
        await button.focus();
        await button.click();
        await p.waitForSelector('h1:text("' + gap + ' ")');
        await check();
        const results = await p.locator("main tbody tr").evaluateAll(rows => rows.map(row => [
          new URL(row.querySelector("a").href).searchParams.get("s"),
          ...[...row.querySelectorAll("td")].map(cell => parseInt(cell.innerText)),
        ]));
        assert.equal(results.length, [...expected.keys()].filter(k => k.endsWith(":" + gap)).length);
        for (const [name, a, b] of results) {
          const [n, , fast, slow] = expected.get(name + ":" + gap);
          assert.deepEqual([a, b], [fast, slow].map(x => Math.round(100 * x / n)));
        }
      }
      for (const i of [1, 2, 0]) {
        const th = p.locator("main thead th").nth(i);
        for (const dir of i === 0 ? ["ascending", "descending"] : ["descending", "ascending"]) {
          await th.locator("button").click();
          assert.equal(await th.getAttribute("aria-sort"), dir);
          if (i) {
            const rates = (await p.locator("main tbody td:nth-child(" + (i + 1) + ")").allInnerTexts()).map(v => parseInt(v));
            assert.deepEqual(rates, [...rates].sort((a, b) => dir === "ascending" ? a - b : b - a));
          }
        }
      }
      await p.locator("main details summary").click();
      await check();
      await p.locator("main button.btn").click();
      await p.waitForFunction(() => window.shared);
      const [file, size, url] = await p.evaluate(() => window.shared);
      assert.ok(file.endsWith(".png") && size > 20000 && url.endsWith(path));
      await buttons.nth(2).click();
      await p.locator('main tbody a[href*="Hannover"]').click();
      await p.waitForSelector('#typical[open] .seg[aria-labelledby$="-q2"] [aria-pressed=true]');
      assert.match(await p.innerText('#typical .seg[aria-labelledby$="-q2"] [aria-pressed=true]'), /^10/);
      const result = p.locator('#typical [aria-live="polite"]').last();
      await p.waitForFunction(() => {
        const answer = document.querySelector('#typical [aria-live="polite"]')?.getBoundingClientRect();
        return answer && answer.top >= 0 && answer.bottom < innerHeight;
      });
      assert.match(await result.innerText(), /Hannover/);
      if (process.env.SHOTS) await p.screenshot({path: process.env.SHOTS + "/" + lang + width + "-guide.png"});
      assert.equal(await p.evaluate(() => localStorage.getItem("gp-conn-part")), "night");
      assert.equal(await p.evaluate(() => localStorage.getItem("gp-conn-gap")), "3");
      await check();
    }
    assert.deepEqual(errors, []);
    await p.close();
    console.log("Transfer times, English and German OK at " + width);
  }
} finally {
  await browser.close();
}
