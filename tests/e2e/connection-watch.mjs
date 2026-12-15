// Fixed Berlin time. Intercept DB and OS delivery even when checking deployed assets.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.BASE || "http://127.0.0.1:4599";
const pair = "?t=ICE+787&at=Hannover+Hbf&n=ICE+545";
const a = { pt:"2612121123", ct:"2612121125", late:2, canc:false, plat:"3" };
const b = { pt:"2612121131", ct:null, late:0, canc:false, plat:"9", stops:["Berlin-Spandau","Berlin Hbf"] };
const plan = { a, b, spare:6, asOf:"2612121112" };
const tight = { ...plan, a:{...a, ct:"2612121129", late:6}, spare:2 };
const browser = await chromium.launch(process.env.CHROMIUM ? {executablePath:process.env.CHROMIUM} : {});
try {
  for (const width of [320,390,1280]) {
    const de = width !== 390, path = de ? "/de/umsteigen/" : "/change/";
    const page = await browser.newPage({viewport:{width,height:844},timezoneId:"America/New_York",
      isMobile:width < 700, hasTouch:width < 700});
    page.setDefaultTimeout(12000);
    await page.clock.setFixedTime(new Date("2026-12-12T10:12:00Z"));
    await page.addInitScript(permission => {
      localStorage.setItem("gp-conn-station", "Hannover Hbf");
      Object.defineProperty(Notification, "permission", { get:() => permission });
      Notification.requestPermission = async () => {
        sessionStorage.asked = String(Number(sessionStorage.asked || 0) + 1);
        return permission;
      };
      ServiceWorkerRegistration.prototype.showNotification = async (title, opts) => {
        sessionStorage.alerts = JSON.stringify([...JSON.parse(sessionStorage.alerts || "[]"), {title,...opts}]);
      };
      ServiceWorkerRegistration.prototype.getNotifications = async () => [];
    }, width === 320 ? "denied" : "granted");
    let run = plan;
    const queries = [], errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
    await page.route("**/api/push/**", r => r.fulfill({json:{key:null}}));
    await page.route("**/api/live/**", r => {
      const q = new URL(r.request().url()).searchParams;
      queries.push(q);
      const json = q.has("alternatives") ? {ok:true,asOf:plan.asOf, alternatives:[
        {train:"ICE 111",pt:"2612121134",ct:null,plat:"5"},
        {train:"ICE 547",pt:"2612121135",ct:null,plat:"12"},
      ]} : q.has("at") && run ? {ok:true,run} : {ok:false,error:"upstream"};
      return r.fulfill({json});
    });
    const check = async () => assert.ok(await page.evaluate(() =>
      document.documentElement.scrollWidth <= visualViewport.width + 0.5));
    const refresh = async value => {
      run = value;
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    };
    const notifications = () => page.evaluate(() => JSON.parse(sessionStorage.alerts || "[]"));
    const controls = page.locator(".watch-controls");
    const banner = page.locator(".watch-banner");
    const risk = banner.locator('[role="alert"]');
    const pace = page.locator('[aria-labelledby="ct-pace"] button');
    await page.goto(base + path + pair);
    await controls.locator("summary").click();
    await controls.locator("select").selectOption("Berlin-Spandau");
    await check();
    assert.match(await controls.innerText(),/11:31/);
    await controls.evaluate(el=>el.scrollIntoView({block:"center"}));
    if (process.env.SHOTS) await controls.screenshot({path:process.env.SHOTS+"/watch-"+width+".png"});
    assert.equal(await page.evaluate(() => sessionStorage.asked), undefined);
    assert.equal(await banner.count(),0);
    if (width !== 1280) await controls.locator("input").check();
    await controls.locator(".watch-start").click();
    await banner.waitFor();
    await page.locator('.savebtn[aria-pressed="true"]').first().waitFor();
    assert.equal(await page.evaluate(() => sessionStorage.asked), width !== 1280 ? "1" : undefined);
    assert.equal(queries.filter(q=>q.has("at")).length,1,"watch shares the change request");
    assert.equal(queries.filter(q=>q.has("alternatives")).length,0);
    if (width === 320) assert.match(await controls.innerText(),/nicht verfügbar/);
    if (width === 1280) {
      await page.locator("#typical summary").click();
      await page.locator('#typical .seg[aria-labelledby$="-q3"] button').last().click();
      assert.equal(await pace.last().getAttribute("aria-pressed"),"true");
    } else await pace.last().click();
    if (width === 390) {
      // Only a rider who requested system notifications can keep the live feed
      // active when the document is hidden.
      await page.evaluate(() => {
        Object.defineProperty(document,"visibilityState",{configurable:true,value:"hidden"});
        Object.defineProperty(document,"hidden",{configurable:true,value:true});
      });
    }
    await refresh(tight);
    await risk.getByText(/ICE 547/).waitFor();
    assert.doesNotMatch(await risk.innerText(),/ICE 111/);
    assert.match(await risk.innerText(),/Berlin-Spandau.*11:35.*12/);
    assert.equal(queries.filter(q=>q.has("alternatives")).length,1);
    assert.equal(queries.at(-1).get("to"),"Berlin-Spandau");
    await check();
    if (width === 390) {
      await page.waitForFunction(()=>!!sessionStorage.alerts);
      const [n] = await notifications();
      assert.equal(n.data.href,path+pair);
      assert.equal(n.data.to,"Berlin-Spandau");
      assert.match(n.body,/ICE 547.*Berlin-Spandau.*11:35/);
    } else assert.deepEqual(await notifications(),[]);
    if (process.env.SHOTS) await banner.screenshot({path:process.env.SHOTS+"/banner-"+width+".png"});
    await page.goto(base + (de ? "/de/zuege/" : "/trains/"));
    await risk.getByText(/ICE 547/).waitFor();
    assert.equal((await notifications()).length,width === 390 ? 1 : 0,"no duplicate after navigation");
    await refresh(null);
    await banner.getByText(de ? /erneut/ : /Retrying/).waitFor();
    assert.equal(await risk.count(),0);
    await refresh(tight);
    await risk.getByText(/ICE 547/).waitFor();
    assert.equal((await notifications()).length,width === 390 ? 1 : 0);
    await refresh(plan);
    await banner.getByText(de ? /Warnungen aktiv/ : /Watching/).waitFor();
    await refresh({...plan,b:{...b,canc:true}, spare:null});
    await risk.getByText(/ICE 111/).waitFor();
    if (width === 390) await page.waitForFunction(()=>JSON.parse(sessionStorage.alerts).length===2);
    await refresh({...plan,a:{...a,canc:true}, spare:null});
    await risk.getByText(/ICE 787/).waitFor();
    assert.doesNotMatch(await risk.innerText(),/ICE 111|ICE 547/);
    await refresh({...plan, a:{...a,pt:"2612131123",canc:true},spare:null});
    await risk.waitFor({state:"detached"});
    run = plan;
    await banner.locator("a").click();
    await controls.waitFor({state:"attached"});
    await page.locator('.savebtn[aria-pressed="true"]').first().waitFor();
    await banner.locator("button").click();
    await banner.waitFor({state:"detached"});
    await page.locator('.savebtn[aria-pressed="true"]').first().waitFor();
    await controls.locator("summary").click();
    await controls.locator(".watch-start").click();
    await banner.waitFor();
    if (width === 390) {
      await page.evaluate(()=>{const w=JSON.parse(sessionStorage["zm-watch-v1"]);
        w.expires=Date.now()-1;sessionStorage["zm-watch-v1"]=JSON.stringify(w);});
      await refresh(tight);
    } else await page.locator(".cx-pair .savebtn").click();
    await banner.waitFor({state:"detached"});
    assert.equal(await page.evaluate(()=>sessionStorage.getItem("zm-watch-v1")),null);
    assert.deepEqual(errors,[]);
    await page.close();
    console.log("Journey watch passed at " + width + "px");
  }
} finally { await browser.close(); }
