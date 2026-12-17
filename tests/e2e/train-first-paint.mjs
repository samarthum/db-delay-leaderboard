// Prove that the first reading doesn't wait for React and that hydration reuses it.
// Local export has the real weekly history. The live feed never leaves this test.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { TRAIN } from "../fixtures/live.mjs";

const base = process.env.BASE ?? "http://127.0.0.1:4599";
const browser = await chromium.launch({ args: ["--font-render-hinting=none"] });
const index = JSON.parse(readFileSync("out/last7/index.json"));
const pagePath = "/de/zug/ice-1541/";
const html = readFileSync("out"+pagePath+"index.html","utf8").split("</main>")[0];
assert.ok(html.includes('class="wk-sum"') && html.includes('class="wk-asof"'));
assert.ok(!html.includes("calls-15.json"));
try {
  for (const width of [320,390,1280]) {
    const page = await browser.newPage({ viewport:{ width,height:844 }, isMobile:width < 700, locale:"de-DE" });
    page.setDefaultTimeout(12000);
    const errors = [], calls = [], shards = [];
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", m => { if (m.type()==="error") errors.push(m.text()); });
    await page.route("**/_vercel/**", r=>r.fulfill({contentType:"text/javascript",body:""}));
    await page.route("**/_next/**/*.js", async r => { await gate; await r.continue(); });
    await page.route("**/api/live/**", r => {
      const q = new URL(r.request().url()).searchParams;
      calls.push(q.toString());
      return r.fulfill({json: TRAIN.late("ICE 1541")});
    });
    page.on("request", r => {
      if (/\/last7\/(calls-)?15\.json/.test(r.url())) shards.push(r.url());
    });
    try {
      await page.goto(base+pagePath,{waitUntil:"commit"});
      await page.locator(".wk-sum").waitFor();
      await page.locator(".train-loading").filter({hasText:"12 Min. zu spät"}).waitFor();
      assert.equal(await page.locator(".livenow").count(),0);
      assert.equal(calls.length,1);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= visualViewport.width+.5));
      release();
      await page.locator(".livenow").waitFor();
      await page.waitForLoadState("networkidle");
      assert.equal(calls.length,1);
      assert.deepEqual(shards,[]);
      assert.equal(await page.locator(".train-loading").count(),0);
      assert.equal(await page.locator(".wk-sum").count(),1);
      assert.equal(await page.locator(".livenow + #train-alert").count(),1);
      assert.match(await page.locator("#train-alert summary").innerText(),/Zugalarm einrichten/);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= visualViewport.width+.5));
      assert.deepEqual(errors,[]);
      if (process.env.SHOTS) await page.screenshot({path:process.env.SHOTS+"/active-"+width+".png"});
      console.log(width,"px, weekly HTML as of",index.asOf,"and single live request before JS passed");
    } finally { release(); await page.close(); }
  }
} finally { await browser.close(); }
