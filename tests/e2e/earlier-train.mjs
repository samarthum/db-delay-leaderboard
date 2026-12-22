import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";

const base = process.env.BASE ?? "http://127.0.0.1:4599";
const study = fs.readFileSync(new URL("../../out/earlier-train.csv",import.meta.url),"utf8");
const expected = study.trim().split(/\r?\n/).slice(1);
const [,, , , , ,days, first,,,hitA,,second,,,hitB,,onlyA,onlyB] =
  (expected.find(r => r.includes('"Dortmund Hbf","Frankfurt Flughafen"')) ?? expected[0]).replaceAll('"','').split(",");
const browser = await chromium.launch({ args: ["--font-render-hinting=none"] });
try {
  for (const width of [390,320,1280]) {
    const p = await browser.newPage({ viewport:{width,height:900}, isMobile:width<600, hasTouch:width<600 });
    p.setDefaultTimeout(15000);
    const errors = [];
    p.on("pageerror", e => errors.push(e.message));
    p.on("console", m => { if (m.type()==="error") errors.push(m.text()); });
    await p.route("**/_vercel/**", r => r.fulfill({ contentType:"text/javascript", body:"" }));
    await p.addInitScript(() => Object.defineProperty(navigator, "share", {value:async d => {window.shared=d.url;}}));
    const check = async () => {
      await p.evaluate(()=>document.fonts.ready);
      assert(await p.evaluate(()=>document.documentElement.scrollWidth <= visualViewport.width+.5), p.url());
      assert.doesNotMatch(await p.innerText("main"),/undefined|NaN|\{\w+\}/);
    };
    for(const [lang,path] of [["de","/de/frueherer-zug/"],["en","/earlier-train/"]]) {
      await p.goto(base+path);
      await p.waitForSelector('html[data-guard="on"]');
      const time=p.locator("#by-time"), rows=p.locator("main ol li");
      assert.equal(await time.inputValue(),"10:00");
      assert.equal(await rows.count(),2);
      for(const [i,name,hit,only] of [[0,first,hitA,onlyA],[1,second,hitB,onlyB]]) {
        const text=await rows.nth(i).innerText();
        assert(text.includes(name) && text.includes(hit+(lang==="de"?" von ":" of ")+days),text);
        assert.equal((await p.locator("main dd").nth(i).innerText()).split(" ")[0],only);
      }
      await check();
      if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+"/early-"+width+"-"+lang+".png",fullPage:true});
      const csv=p.locator('a[download][href="/earlier-train.csv"]');
      assert((await p.locator("#study").innerText()).includes(String(expected.length)));
      const totals = [0,0,0];
      for (const row of expected) {
        const [a,b] = row.split(",").slice(-2).map(Number);
        totals[a > b ? 0 : b > a ? 1 : 2]++;
      }
      assert.deepEqual((await p.locator("#study dd").allInnerTexts()).map(Number),totals);
      if(width===390 && lang==="de") {
        const response=await p.request.get(base+"/earlier-train.csv");
        assert.equal(response.status(),200);
        assert((await response.text())===study);
      }
      await p.locator("main .btn").click();
      await p.waitForFunction(()=>window.shared);
      assert((await p.evaluate(()=>window.shared)).startsWith("https://zugmonitor.de"+path+"#"));
      await time.fill("00:00");
      assert.equal(await rows.count(),0);
      await check();
      await p.locator("main details summary").click();
      await check();
      await time.fill("10:00");
      await p.locator("#by-days + div button").nth(2).click();
      assert(p.url().includes("day=weekend"));
      await p.locator("#by-days + div button").first().click();
      await p.locator("main button:has(svg)").first().click();
      await p.locator("main [role=status] h2").waitFor();
      assert(p.url().includes("day=all"));
      await check();
      await p.goto(base+path+"#study");
      await p.waitForFunction(()=>document.querySelectorAll("main ol li").length===2);
      await p.goto(base+path+"#missing&by=10:00&day=all");
      await p.waitForFunction(()=>!document.querySelector("main ol"));
      await check();
    }
    assert.deepEqual(errors,[]);
    await p.close();
    console.log("Earlier train results, CSV, controls and sharing verified EN+DE at",width);
  }
} finally { await browser.close(); }
