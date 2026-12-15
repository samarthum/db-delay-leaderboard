// The browser installs the actual service worker. Never enrol a production user
// or hit the live queue from the browser sweep.
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {generateVAPIDKeys} from "web-push";
const base = process.env.BASE || "http://127.0.0.1:4599";
const pair = "?t=ICE+787&at=Hannover+Hbf&n=ICE+545";
const plan = {
  a:{pt:"2612121123",ct:"2612121125",late:2,canc:false,plat:"3"},
  b:{pt:"2612121131",ct:null,late:0,canc:false,plat:"9",stops:["Berlin-Spandau","Berlin Hbf"]},
  spare:6,asOf:"2612121112",
};
const browser=await chromium.launch();
const key=generateVAPIDKeys().publicKey;
try {
  for (const width of [320,390,1280]) {
    const de=width!==390, path=de?"/de/umsteigen/":"/change/", url=base+path+pair;
    const ctx=await browser.newContext({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700});
    ctx.setDefaultTimeout(12000);
    const errors=[],posts=[],stops=[];
    let fail=false;
    const token="a".repeat(64);
    await ctx.route("**/api/live/**",r=>r.fulfill({json:{ok:true,run:plan}}));
    await ctx.route("**/api/push/**",r=>{
      const req=r.request();
      if(req.method()==="GET")return r.fulfill({json:{key}});
      if(req.method()==="DELETE"){
        stops.push(req.postDataJSON());
        return r.fulfill({json:{ok:true}});
      }
      posts.push(req.postDataJSON());
      return r.fulfill({json:fail?{ok:false}:{token,expires:Date.parse("2026-12-12T11:23:00Z")}});
    });
    await ctx.addInitScript(()=>{
      localStorage.setItem("gp-conn-station","Hannover Hbf");
      Notification.requestPermission=async()=>{localStorage.asked="1";return "granted";};
      const sub={toJSON:()=>({endpoint:"fixture"}),unsubscribe:async()=>{localStorage.stopped="1";return true;}};
      Object.defineProperty(ServiceWorkerRegistration.prototype,"pushManager",{get:()=>({
        subscribe:async options=>{
          if (!options.userVisibleOnly||options.applicationServerKey.length!==65)throw Error();
          return sub;
        },getSubscription:async()=>sub,
      })});
      ServiceWorkerRegistration.prototype.getNotifications=async()=>[];
    });
    const load=async()=>{
      const page=await ctx.newPage();
      page.on("pageerror",e=>errors.push(e.message));
      page.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
      await page.clock.setFixedTime(new Date("2026-12-12T10:12:00Z"));
      await page.goto(url);
      return page;
    };
    const check=async p=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=visualViewport.width+.5));
    const page=await load(), controls=page.locator(".watch-controls");
    await controls.locator("summary").click();
    await controls.locator("select").selectOption("Berlin-Spandau");
    await controls.locator("input").check();
    await controls.locator('a[href$="#push"]').waitFor();
    assert.equal(await page.evaluate(()=>localStorage.asked),undefined);
    assert.equal(posts.length,0);
    await check(page);
    if(process.env.SHOTS)await controls.screenshot({path:process.env.SHOTS+"/push-"+width+".png"});
    await controls.locator(".watch-start").click();
    await controls.locator("summary").filter({hasText:/Push/}).waitFor();
    assert.equal(posts.length,1);
    assert.equal(posts[0].to,"Berlin-Spandau");
    assert.equal(posts[0].arrival,plan.a.pt);
    assert.equal(posts[0].departure,plan.b.pt);
    assert.equal(await controls.locator("select").count(),0);
    assert.equal(await page.evaluate(()=>sessionStorage.getItem("zm-watch-v1")),null);
    await check(page);
    const worker=ctx.serviceWorkers().find(w=>w.url().endsWith("/connection-alerts/sw.js"));
    assert.ok(worker);
    await page.close();
    assert.equal(ctx.pages().length,0);
    const notice=await worker.evaluate(async payload=>{
      let shown;
      self.registration.showNotification=async(title,opts)=>{shown={title,...opts};};
      const e=new PushEvent("push",{data:JSON.stringify({...payload,expires:Date.now()+60000})});
      let task;
      e.waitUntil=p=>{task=p;};
      self.dispatchEvent(e);
      await task;
      return shown;
    },{...posts[0],from:"Hannover Hbf",asOf:plan.asOf,episode:de?"ICE 545":"tight",
      option:{train:"ICE 547",pt:"2612121136",ct:"2612121137",plat:"7"}});
    assert.match(notice.title,de?/ICE 545.*Hannover|Hannover.*ICE 545/:/at risk.*Hannover/);
    assert.match(notice.body,/ICE 547.*Berlin-Spandau.*11:37.*7/);
    assert.equal(notice.data.href,path+pair);
    const reopened=await load();
    const banner=reopened.locator(".watch-banner");
    await banner.waitFor();
    assert.equal(posts.length,1);
    await banner.locator("button").click();
    await banner.waitFor({state:"detached"});
    await reopened.waitForFunction(()=>localStorage.stopped==="1");
    assert.deepEqual(stops,[{token}]);
    assert.equal(await reopened.evaluate(()=>localStorage.getItem("zm-push-v1")),null);
    const again=reopened.locator(".watch-controls");
    fail=true;
    await again.locator("summary").click();
    await again.locator("input").check();
    await again.locator(".watch-start").click();
    await again.locator('[role="status"]').filter({hasText:/Push/}).waitFor();
    assert.equal(await reopened.evaluate(()=>JSON.parse(sessionStorage["zm-watch-v1"]).device),"failed");
    await check(reopened);
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log("Closed-tab push, resume, stop and fallback passed at "+width+"px");
  }
} finally {await browser.close();}
