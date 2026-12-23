import assert from "node:assert/strict";
import { chromium } from "playwright";
import { generateVAPIDKeys } from "web-push";
const base=process.env.BASE || "http://127.0.0.1:4599";
const browser=await chromium.launch();
const key=generateVAPIDKeys().publicKey;
try {
  for(const width of [320,390,1280]){
    const de=width!==390, segment=width!==1280;
    const path=(de?"/de/zug/":"/train/")+"ice-1541/";
    const station=segment?"Düsseldorf Hbf":"Köln Hbf";
    const query=segment?"?"+new URLSearchParams({on:station,off:"Duisburg Hbf"}):"";
    const url=base+path+query, pd=segment?"2612152351":"2612152327",asOf="2612152304";
    const ctx=await browser.newContext({viewport:{width,height:868},isMobile:width<700,hasTouch:width<700});
    ctx.setDefaultTimeout(14000);
    const errors=[],posts=[],stops=[];
    const token="b".repeat(64);
    let expired=false;
    const on={pt:pd,late:0,live:true,canc:false,src:"db",plat:"4",platChanged:false};
    const off={...on,pt:"2612160007"};
    await ctx.route("**/api/live/**",r=>{
      const q=new URL(r.request().url()).searchParams;
      const run=q.has("on")?{on,off,pd,pa:off.pt,asOf}:{pd,pa:off.pt,asOf,found:true,state:"soon",
        late:0,lateArr:0,plat:"4",platChanged:false,canc:false};
      return r.fulfill({json:{ok:true,train:"ICE 1541",from:"Köln Hbf",to:"Berlin Südkreuz",run}});
    });
    await ctx.route("**/api/push/**",r=>{
      const req=r.request();
      if(req.method()==="GET")return r.fulfill({json:{key}});
      const body=req.postDataJSON();
      if(req.method()==="DELETE"){stops.push(body);return r.fulfill({json:{ok:true}});}
      if(body.kind==="status")return r.fulfill({json:{active:!expired}});
      posts.push(body);
      return r.fulfill({json:{token,expires:Date.parse("2026-12-16T00:27:00Z")}});
    });
    await ctx.addInitScript(()=>{
      window.events=[];
      window.va=(event,args)=>{if(event==="pageview" && args?.path?.startsWith("/out/alerts/"))window.events.push(args.path.split("/").pop());};
      Notification.requestPermission=async()=>{localStorage.asked="1";return localStorage.deny || "granted";};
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
      await page.clock.setFixedTime(new Date("2026-12-15T22:04:00Z"));
      await page.goto(url);
      return page;
    };
    const check=async p=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=visualViewport.width+.5));
    const page=await load(), controls=page.locator(".departure-alerts");
    await controls.locator("summary").click();
    await controls.locator('a[href$="#push"]').waitFor();
    assert.equal(await page.evaluate(()=>localStorage.asked),undefined);
    assert.ok((await controls.innerText()).includes(station));
    assert.equal(posts.length,0);
    await check(page);
    if(process.env.SHOTS)await controls.screenshot({path:process.env.SHOTS+"/depart-"+width+".png"});
    await controls.locator(".alarm-choose").click();
    await page.locator(".own-step:focus").waitFor();
    assert.deepEqual(await page.evaluate(()=>window.events),["open","ready"]);
    await controls.locator(".watch-start").click();
    await controls.locator("summary").filter({hasText:/Push/}).waitFor();
    assert.equal(posts.length,1);
    assert.deepEqual(await page.evaluate(()=>window.events),["open","ready","attempt","activated"]);
    assert.deepEqual(posts[0],{kind:"train",a:"ICE 1541",station,lang:de?"de":"en",departure:pd,
      ...(segment?{off:"Duisburg Hbf"}:{}),subscription:{endpoint:"fixture"}});
    await check(page);
    const worker=ctx.serviceWorkers().find(w=>w.url().endsWith("/connection-alerts/sw.js"));
    assert.ok(worker);
    await page.close();
    assert.equal(ctx.pages().length,0);
    const notices=await worker.evaluate(async payload=>{
      const shown=[];
      self.registration.showNotification=async(title,opts)=>{shown.push({title,...opts});};
      for(const event of [{late:38,ct:"2612160005",plat:"9",moved:true},{canc:true}]){
        const e=new PushEvent("push",{data:JSON.stringify({...payload,...event,expires:Date.now()+60000})});
        let task;
        e.waitUntil=p=>{task=p;};
        self.dispatchEvent(e);
        await task;
      }
      return shown;
    },{...posts[0],asOf});
    assert.ok(notices[0].title.includes(station));
    assert.match(notices[0].body,/9.*38.*00:05/);
    assert.match(notices[1].title,de?/Keine Abfahrt/:/won’t depart/);
    for(const n of notices) assert.equal(n.data.href,path+query);
    const reopened=await load();
    const banner=reopened.locator(".watch-banner");
    await banner.waitFor();
    assert.equal(await banner.locator("a").getAttribute("href"),path+query);
    assert.equal(posts.length,1);
    await check(reopened);
    if(width===1280){
      expired=true;
      await reopened.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
    } else await banner.locator("button").click();
    await banner.waitFor({state:"detached"});
    await reopened.waitForFunction(()=>localStorage.stopped==="1");
    assert.deepEqual(stops,[{token}]);
    assert.equal(await reopened.evaluate(()=>localStorage.getItem("zm-push-v1")),null);
    const again=reopened.locator(".departure-alerts");
    await reopened.evaluate(()=>localStorage.deny="denied");
    await again.locator("summary").click();
    await again.locator(".watch-start").click();
    const warning = again.locator('[role="alert"]');
    await warning.waitFor();
    assert.match(await warning.innerText(),/blocked|blockiert/);
    await reopened.evaluate(()=>localStorage.deny="default");
    await again.locator(".watch-start").click();
    await warning.filter({hasText:/Zulassen|Allow/}).waitFor();
    assert.deepEqual(await reopened.evaluate(()=>window.events.filter(e=>e!=="return")),["open","ready","attempt","blocked","attempt","dismissed"]);
    assert.equal(posts.length,1);
    await check(reopened);
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log("Departure push at "+station+", closed tabs, resume, stop and denied permission passed at "+width+"px");
  }
} finally {await browser.close();}
