import assert from "node:assert/strict";
import {chromium} from "playwright";
import {generateVAPIDKeys} from "web-push";
const base=process.env.BASE || "http://127.0.0.1:4599";
const browser=await chromium.launch();
const key=generateVAPIDKeys().publicKey;
try {
  for (const width of [320,390,1280]) {
    const de=width!==390, path=de?"/de/pendeln/":"/commute/";
    const ctx=await browser.newContext({viewport:{width,height:844},isMobile:width<600,hasTouch:width<600,
      locale:de?"de-DE":"en-GB",timezoneId:"America/New_York",permissions:["notifications"]});
    ctx.setDefaultTimeout(13000);
    const errors=[],posts=[],stops=[],active=new Set();
    let failStop=false;
    await ctx.route("**/_vercel/insights/**",r=>r.fulfill({contentType:"text/javascript",body:""}));
    await ctx.route("**/api/live/**",r=>r.fulfill({json:{ok:false,error:"disabled"}}));
    await ctx.route("**/api/push/**",r=>{
      const req=r.request();
      if(req.method()==="GET")return r.fulfill({json:{key}});
      const b=req.postDataJSON();
      if(req.method()==="DELETE"){
        if (failStop) return r.fulfill({json:{ok:false}});
        stops.push(b.token);active.delete(b.token);
        return r.fulfill({json:{ok:true}});
      }
      if(b.kind==="status")return r.fulfill({json:{active:active.has(b.token)}});
      posts.push(b);
      const token=(b.dir==="out"?"a":"b").repeat(64);
      active.add(token);
      return r.fulfill({json:{ok:true,token,expires:Date.now()+28*86400000}});
    });
    await ctx.addInitScript(()=>{
      Object.defineProperty(Notification,"permission",{get:()=> "granted"});
      Notification.requestPermission=async()=>{localStorage.asked=String(1+Number(localStorage.asked||0));return "granted";};
      Object.defineProperty(ServiceWorkerRegistration.prototype,"pushManager",{get(){
        const endpoint=new URL(this.scope).pathname;
        const sub={toJSON:()=>({endpoint}),unsubscribe:async()=>{localStorage[endpoint]="off";return true;}};
        return {subscribe:async opts=>{
          if (!opts.userVisibleOnly||opts.applicationServerKey.length!==65)throw Error();
          localStorage[endpoint]="on";return sub;
        },getSubscription:async()=>localStorage[endpoint]==="on"?sub:null};
      }});
      ServiceWorkerRegistration.prototype.getNotifications=async()=>[];
    });
    let p;
    const load=async hash=>{
      p=await ctx.newPage();
      p.on("pageerror",e=>errors.push(e.message));
      p.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
      await p.goto(base+path+"#"+hash);
    };
    const check=async (name)=>{
      await p.evaluate(()=>document.fonts.ready);
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=visualViewport.width+.5),name);
      assert.doesNotMatch(await p.innerText("main"),/undefined|NaN|\{\w+\}/);
      if(process.env.SHOTS)await panel().screenshot({path:process.env.SHOTS+"/"+name+width+".png"});
    };
    const panel=()=>p.getByTestId("commute-alerts");
    const save=()=>p.locator("main form button[type=submit]").click();
    const expand=()=>panel().locator("summary").click();
    const start=async (time)=>{
      const input=panel().locator('input[type="time"]');
      const button=panel().locator(".watch-start");
      await input.fill("03:00");
      await panel().locator('[role=alert]').waitFor();
      assert(await button.isDisabled());
      await input.fill(time);
      await button.waitFor();
      await check("setup");
      await button.click();
      await panel().locator("button.tr-act").waitFor();
      assert.equal(await panel().locator('[role=status]').count(),0);
      await check("active");
    };
    await load("frankfurt-hbf-mannheim-hbf&by=09:00&day=week");
    await p.locator("form input[type=time]").waitFor();
    await expand();
    assert.equal(await panel().locator("button").count(),0);
    await save();
    await panel().locator('a[href$="#push"]').waitFor();
    assert.equal(await p.evaluate(()=>localStorage.asked),undefined);
    assert.equal(posts.length,0);
    await start("08:00");
    assert.equal(posts[0].kind,"commute");
    assert.equal(posts[0].subscription.endpoint,"/connection-alerts/out/");
    assert.equal(posts[0].usual,"08:00");
    assert.equal(posts[0].slug,"frankfurt-hbf-mannheim-hbf");
    assert.deepEqual(posts[0].days,[0,1,2,3,4]);
    await p.locator("form .seg button").nth(1).click();
    await save();
    await expand();
    await start("17:00");
    assert.equal(posts[1].subscription.endpoint,"/connection-alerts/back/");
    assert.equal(active.size,2);
    const workers=await Promise.all(ctx.serviceWorkers().map(async w=>[await w.evaluate(()=>self.registration.scope),w]));
    const worker=workers.find(([scope])=>scope.endsWith("/back/"))[1];
    await p.close();
    assert.equal(ctx.pages().length,0);
    const result=await worker.evaluate(async lang=>{
      let shown,task,opened;
      self.registration.showNotification=async(title,opts)=>{shown={title,...opts};};
      const emit=async payload=>{
        shown=undefined;
        const event=new PushEvent("push",{data:JSON.stringify({kind:"commute",lang,dir:"back",expires:Date.now()+60000,...payload})});
        event.waitUntil=v=>{task=v;}; self.dispatchEvent(event);await task;
        return shown;
      };
      const expired=await emit({expires:Date.now()-1});
      const confirmation=await emit({confirm:true,usual:"17:00",from:"Mannheim Hbf",to:"Frankfurt Hbf"});
      const cancelled=await emit({cancelled:true,train:"ICE 75",to:"Frankfurt Hbf"});
      const note=await emit({train:"ICE 75",time:"18:00",asOf:"2612151600",to:"Frankfurt Hbf",
        option:{train:"ICE 99",departure:"2612151645",leave:"2612151630"}});
      self.clients.openWindow=async value=>{opened=value;};
      const click=new Event("notificationclick");
      click.notification={data:note.data,close(){}};
      click.waitUntil=v=>{task=v;};self.dispatchEvent(click);await task;
      return {note,opened,cancelled,confirmation,expired};
    },de?"de":"en");
    assert.equal(result.expired,undefined);
    assert.match(result.confirmation.body,/Mannheim.*Frankfurt.*17:00/);
    assert.match(result.cancelled.body,/Frankfurt/);
    assert.match(result.note.title,/ICE 75.*18:00/);
    assert.match(result.note.body,/16:30.*ICE 99.*16:45/);
    assert.equal(result.opened,base+path+"#back&via=push");
    await load("back&via=push");
    await panel().locator("summary").filter({hasText:/17:00/}).waitFor();
    assert.equal(p.url(),base+path+"#back");
    assert.equal(posts.length,2);
    failStop=true;
    await p.locator('form input[type=time]').fill("18:10");
    await save();
    await p.locator("form [role=status]").filter({hasText:/Internet|connection/}).waitFor();
    assert.equal(await p.evaluate(()=>JSON.parse(localStorage["zm-commute-v1"]).back.time),"18:00");
    failStop=false;
    await save();
    await p.waitForFunction(()=>localStorage["/connection-alerts/back/"]==="off");
    assert.equal(active.size,1);
    assert.equal(await p.evaluate(()=>localStorage["/connection-alerts/out/"]),"on");
    await p.locator("form .seg button").first().click();
    await panel().locator("summary").filter({hasText:/08:00/}).waitFor();
    await expand();
    await panel().locator("button.tr-act").click();
    await p.waitForFunction(()=>localStorage["/connection-alerts/out/"]==="off");
    assert.equal(active.size,0);
    assert.equal(stops.length,2);
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log("Opt-in, independent scopes, closed tabs, push tap, stop, edit and failure passed at",width);
  }
} finally { await browser.close(); }
