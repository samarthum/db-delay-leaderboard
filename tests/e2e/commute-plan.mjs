import { chromium } from "playwright";
import assert from "node:assert/strict";
const base=process.env.BASE || "http://127.0.0.1:4599";
const browser=await chromium.launch();
const slug="frankfurt-hbf-mannheim-hbf",reverse="mannheim-hbf-frankfurt-hbf";
const service=(train,dep,arr,forecast,plat="7")=>({
  train,pt:"261215"+dep,ct:null,pa:"261215"+arr,ca:forecast && "261215"+forecast,
  plat,platChanged:false,
});
try {
  for (const width of [320,390,1280]) {
    const de=width!==390, home=de?"/de/":"/", path=de?"/de/pendeln/":"/commute/";
    const ctx=await browser.newContext({viewport:{width,height:844},isMobile:width<600,hasTouch:width<600,
      locale:de?"de-DE":"en-GB",timezoneId:"America/New_York"});
    ctx.setDefaultTimeout(15000);
    const errors=[],calls=[];
    let fail=false;
    await ctx.route("**/_vercel/insights/**",r=>r.fulfill({contentType:"text/javascript",body:""}));
    await ctx.route("**/api/live/**",r=>{
      const q=new URL(r.request().url()).searchParams;
      if (!q.has("commute")) return r.fulfill({json:{ok:false,error:"disabled"}});
      calls.push(q);
      const back=q.get("from")==="Mannheim Hbf";
      return r.fulfill({json:fail ? {ok:false,error:"busy"} : {
        ok:true,asOf:back?"2612151645":"2612150725",
        alternatives:back?[service("ECE 4","1703","1740","1745")]:[
          service("ICE 571","0730","0810","0812"),
          {...service("ICE 591","0750","0830","0840"),ct:"2612150800",platChanged:true},
          service("ECE 151","0802","0843",null,"5"),
        ],
      }});
    });
    const page=await ctx.newPage();
    page.on("pageerror",e=>errors.push(e.message));
    page.on("console",m=>{if(m.type()==="error") errors.push(m.text());});
    await page.clock.setFixedTime(new Date("2026-12-15T06:25:00Z"));
    const check=async label=>{
      await page.evaluate(()=>document.fonts.ready);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=visualViewport.width+.5),label);
      assert.doesNotMatch(await page.innerText("main"),/undefined|NaN|\{\w+\}/);
      if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+"/"+label+"-"+width+".png",fullPage:true});
    };
    const board=page.getByTestId("commute-board");
    const save=page.locator('main form button[type=submit]');
    const time=page.locator('main input[type=time]');
    const walk=page.locator('main input[type=number]');
    const days=page.locator('main fieldset button');
    await page.goto(base+path+"#"+slug+"&by=09:00&day=week");
    await board.getByText("ICE 591",{exact:true}).waitFor();
    assert.equal(await days.count(),7);
    assert.equal(await page.locator("fieldset button[aria-pressed=true]").count(),5);
    assert.equal(await page.locator('link[rel=canonical]').getAttribute("href"),"https://zugmonitor.de"+path);
    const text=async()=>board.innerText();
    assert.match(await text(),/07:35/);
    assert.match(await text(),/08:40/);
    assert.match(await text(),/ECE 151/);
    assert.doesNotMatch(await text(),/ICE 571/);
    await check("editor");
    await walk.fill("30");
    assert.doesNotMatch(await text(),/ICE 591/);
    await walk.fill("15");
    await time.fill("08:39");
    assert.doesNotMatch(await text(),/07:35/);
    assert.match(await text(),/1\s*min/i);
    await time.fill("09:00");
    for(let i=0;i<5;i++) await days.nth(i).click();
    assert(await save.isDisabled());
    await days.nth(1).click();
    await save.click();
    await page.waitForFunction(()=>localStorage.getItem("zm-commute-v1"));
    await page.locator("form .seg button").nth(1).click();
    assert.equal(await page.locator("main select").nth(1).inputValue(),reverse);
    assert.equal(await time.inputValue(),"18:00");
    await save.click();
    await page.goto(base+home);
    await board.getByText("ICE 591",{exact:true}).waitFor();
    assert.match(await text(),/07:35/);
    await check("home");
    await page.clock.setFixedTime(new Date("2026-12-15T15:45:00Z"));
    await page.reload();
    await board.getByText("ECE 4",{exact:true}).waitFor();
    assert.match(await text(),/16:48/);
    await board.locator('a[href$="#back"]').click();
    await board.getByText("ECE 4",{exact:true}).waitFor();
    await page.locator("main form button.tr-act").last().click();
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("zm-commute-v1")).back),undefined);
    await page.goto(base+home);
    await board.locator('a[href*="sort=rate"]').waitFor();
    assert.match(await text(),/22/);
    await check("history");
    await page.clock.setFixedTime(new Date("2026-12-15T06:25:00Z"));
    fail=true;
    await page.reload();
    await board.getByText(/Live-Daten fehlen|Live check unavailable/).waitFor();
    assert.doesNotMatch(await text(),/07:35/);
    assert(calls.every(q=>[...q.keys()].sort().join()==="commute,from,to"));
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log("Commute deadlines, saved directions, automatic switch, privacy, history and failed feed passed at",width);
  }
} finally { await browser.close(); }
