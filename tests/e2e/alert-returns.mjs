// Exercise the shipped worker and client. Substitute window management because
// a synthetic notification click lacks OS user activation. No analytics sent.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.BASE || "http://127.0.0.1:4599";
const browser = await chromium.launch();
try {
  for (const [width, href, to] of [
    [320, "/de/zug/ice-1033/?on=Berlin+Hbf&off=K%C3%B6ln+Hbf"],
    [390, "/change/?t=ICE+787&at=Hannover+Hbf&n=ICE+545", "Berlin Hbf"],
    [1280, "/train/ice-1541/"],
  ]) {
    const ctx = await browser.newContext({ viewport: {width, height: 844}, isMobile: width < 700 });
    ctx.setDefaultTimeout(15000);
    await ctx.route("**/_vercel/insights/**", r => r.fulfill({ contentType:"text/javascript", body:"" }));
    await ctx.route("**/api/live/**", r => r.fulfill({ json:{ ok:true, run:null } }));
    await ctx.addInitScript(() => {
      window.counts = [];
      window.va = (event, data) => {
        if (event === "beforeSend") window.scrub = data;
        if (event === "pageview" && data.path?.startsWith("/out/alerts/")) window.counts.push(data);
      };
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(base + "/train-alerts/");
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.register("/connection-alerts/sw.js");
      if (!registration.active) await new Promise(resolve => {
        const worker = registration.installing || registration.waiting;
        worker.addEventListener("statechange", () => { if (worker.state === "activated") resolve(); });
      });
    });
    const worker = ctx.serviceWorkers()[0];
    const click = (data, existing) => worker.evaluate(async ({data, existing}) => {
      let opened, focused = false, task;
      const windows = await self.clients.matchAll({ type:"window", includeUncontrolled:true });
      const client = windows[0];
      const fake = {
        url: client.url, focus: async () => { focused = true; },
        postMessage: value => client.postMessage(value),
      };
      self.clients.matchAll = async () => existing ? [fake] : [];
      self.clients.openWindow = async value => { opened = value; };
      try {
        const event = new Event("notificationclick");
        event.notification = { data, close() {} };
        event.waitUntil = value => { task = value; };
        self.dispatchEvent(event);
        await task;
        return {opened, focused};
      } finally {
        delete self.clients.matchAll;
        delete self.clients.openWindow;
      }
    }, {data, existing});
    assert.equal((await click({href:"https://example.org/train/ice-1541/"}, false)).opened, undefined);
    const {opened} = await click({href,to}, false);
    await page.goto(opened);
    await page.waitForFunction(() => window.counts.length && window.scrub);
    const actual = base + href + (to ? "#stop=Berlin+Hbf" : "");
    assert.equal(page.url(), actual);
    assert.equal(await page.evaluate(() => window.scrub({ url:location.href }).url), actual.split("?")[0]);
    assert.deepEqual(await page.evaluate(() => window.counts), [{ path:"/out/alerts/push-open", route:"/out/alerts/push-open" }]);
    await page.reload();
    await page.waitForFunction(() => window.scrub !== undefined);
    await page.waitForTimeout(1100);
    assert.deepEqual(await page.evaluate(() => window.counts), []);
    const again = await click({href,to}, true);
    assert.equal(again.focused, true);
    assert.equal(again.opened, undefined);
    await page.waitForFunction(() => window.counts.length);
    assert.deepEqual(await page.evaluate(() => window.counts), [{ path:"/out/alerts/push-focus", route:"/out/alerts/push-focus" }]);
    assert.deepEqual(errors, []);
    await ctx.close();
    console.log("Notification opens, focus, privacy and reload deduplication passed at", width);
  }
} finally { await browser.close(); }
