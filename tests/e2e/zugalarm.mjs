import { chromium } from "playwright";
import assert from "node:assert/strict";
import { generateVAPIDKeys } from "web-push";
const base = process.env.BASE || "http://127.0.0.1:4599";
const browser = await chromium.launch();
const key = generateVAPIDKeys().publicKey;
const pd="2612152327", asOf="2612152304";
try {
  for (const width of [320,390,1280]) {
    const de=width!==390, home=de?"/de/":"/", path=de?"/de/zug/ice-1541/":"/train/ice-1541/";
    const alarm=de?"/de/zugalarm/":"/train-alerts/";
    const ctx=await browser.newContext({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700});
    ctx.setDefaultTimeout(16000);
    const errors=[],posts=[];
    let eligible=true;
    await ctx.route("**/_vercel/insights/**",r=>r.fulfill({contentType:"text/javascript",body:""}));
    await ctx.route("**/api/live/**",r=>{
      const q=new URL(r.request().url()).searchParams;
      const run=q.has("on") ? {asOf,on:{pt:"2612152351",live:true,late:8,plat:"5",canc:false,src:"db"},off:null,pd:"2612152351",pa:"2612160007"} :
        {asOf,pd,found:true,late:6,plat:"4",platChanged:false,canc:false,state:"soon"};
      return r.fulfill({json:{ok:true,from:"Köln Hbf",to:"Berlin Südkreuz",run:eligible?run:null}});
    });
    await ctx.route("**/api/push/**",r=>{
      const req=r.request();
      if(req.method()==="GET")return r.fulfill({json:{key}});
      if(req.method()==="DELETE")return r.fulfill({json:{ok:true}});
      const body=req.postDataJSON();
      if(body.kind==="status")return r.fulfill({json:{active:true}});
      posts.push(body);
      return r.fulfill({json:{token:"d".repeat(64),expires:Date.parse("2026-12-16T00:27:00Z")}});
    });
    await ctx.addInitScript(()=>{
      window.counts=[];
      window.va=(event,args)=>{if(event==="pageview" && args?.path?.startsWith("/out/alerts/"))window.counts.push(args);};
      Notification.requestPermission=async()=>{sessionStorage.asked="1";return "granted";};
      const sub={toJSON:()=>({endpoint:"fixture"}),unsubscribe:async()=>true};
      Object.defineProperty(ServiceWorkerRegistration.prototype,"pushManager",{get:()=>({
        subscribe:async()=>sub,getSubscription:async()=>sub,
      })});
      ServiceWorkerRegistration.prototype.getNotifications=async()=>[];
    });
    const load=async()=>{
      const page=await ctx.newPage();
      await page.clock.setFixedTime(new Date("2026-12-15T22:04:00Z"));
      page.on("pageerror",e=>errors.push(e.message));
      page.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
      return page;
    };
    const check=async p=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=visualViewport.width+.5));
    const shot=async(p,id)=>{ if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+"/"+id+"-"+width+".png"}); };
    const page=await load();
    await page.goto(base+alarm);
    assert.equal(await page.locator("link[rel=canonical]").getAttribute("href"),"https://zugmonitor.de"+alarm);
    await check(page);
    await shot(page,"landing");
    const box=page.locator("#alarm-number");
    await box.fill("999999");
    await page.locator(".alarm-search [role=status]").waitFor();
    await box.fill("154");
    await page.locator(".alarm-search [role=option]").first().waitFor();
    await box.press("ArrowDown");
    assert.equal(await page.locator('.alarm-search [aria-selected=true]').count(),1);
    await check(page);
    await box.fill(width===320?"ICE1541":"1541");
    await box.press("Enter");
    await page.waitForURL(base+path+"#train-alert");
    const panel=page.locator("#train-alert");
    await panel.locator("a[href$='#push']").waitFor();
    await check(page);
    assert.match(await panel.innerText(),/Köln Hbf/);
    await shot(page,"setup");
    assert.equal(await page.evaluate(()=>sessionStorage.asked),undefined);
    assert.equal(posts.length,0);
    await panel.locator("summary").click();
    await page.getByTestId("alert-jump").click();
    await panel.locator(".watch-start").waitFor();
    assert.equal(await page.evaluate(()=>document.activeElement?.closest("details")?.id),"train-alert");
    assert.ok(await page.evaluate(()=>window.counts.some(x=>x.path==="/out/alerts/open")));
    eligible=false;
    await page.goto(base+path);
    await page.getByTestId("alert-jump").click();
    await panel.getByRole("button").first().waitFor();
    await panel.getByRole("button").first().click();
    await page.locator(".own-step").waitFor();
    await check(page);
    assert.deepEqual(await page.evaluate(()=>window.counts.map(c=>c.path).filter(x=>!x.endsWith("/return"))),["/out/alerts/open"]);
    eligible=true;
    const limited=await load();
    await limited.addInitScript(width=>{
      if (width===320) Object.defineProperty(navigator,"userAgent",{value:"iPhone"});
      if (width===390) delete window.PushManager;
    },width);
    if (width===1280) await limited.route("**/api/push/**",r=>r.fulfill({json:{ok:false}}));
    await limited.goto(base+path+"#train-alert");
    const reason=width===320?"install":width===390?"unsupported":"key-error";
    await limited.waitForFunction(reason=>window.counts.some(e=>e.path==="/out/alerts/"+reason),reason);
    assert.equal(await limited.locator("#train-alert .watch-start").count(),0);
    assert.equal(await limited.evaluate(()=>sessionStorage.asked),undefined);
    assert.equal(posts.length,0);
    await check(limited);
    await limited.close();
    const href=width===1280?path:path+"?on=D%C3%BCsseldorf+Hbf&off=Duisburg+Hbf";
    await page.evaluate(({lang,href})=>localStorage.setItem("gp-saved-v1",JSON.stringify({
      [lang]:[{kind:"train",href,title:"ICE 1541",live:"ICE 1541",sub:"Düsseldorf Hbf → Duisburg Hbf"}]
    })),{lang:de?"de":"en",href});
    const p=await load();
    await p.goto(base+home);
    await p.locator('a.home-alarm[href="'+alarm+'"]').waitFor();
    const quick=p.locator(".alarm-quick button");
    await quick.waitFor();
    assert.match(await p.locator(".yt li").first().innerText(),width===1280?/Gleis 4/:/(Gleis|Platform) 5/);
    await check(p);
    await shot(p,"saved");
    await p.waitForFunction(()=>window.counts.some(e=>e.path==="/out/alerts/return"));
    await quick.click();
    await p.locator(".watch-banner").waitFor();
    assert.equal(posts.length,1);
    assert.equal(posts[0].station,width===1280?"Köln Hbf":"Düsseldorf Hbf");
    assert.equal(posts[0].departure,width===1280?pd:"2612152351");
    const counts=await p.evaluate(()=>window.counts);
    assert.deepEqual(counts.map(x=>x.path),["/out/alerts/return","/out/alerts/saved","/out/alerts/attempt","/out/alerts/activated"]);
    assert.ok(counts.every(x=>x.path===x.route && Object.keys(x).length===2));
    await p.locator(".watch-banner button").click();
    await p.reload();
    await quick.waitFor();
    await p.waitForTimeout(1100);
    assert.equal(await p.evaluate(()=>window.counts.length),0);
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log("Alert search, bell, boarding choice, saved shortcut and anonymous counts passed at "+width+"px");
  }
} finally { await browser.close(); }
