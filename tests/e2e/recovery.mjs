// Fixed German clock and DB fixtures, including when verifying deployed assets.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.BASE || "http://127.0.0.1:4599";
const pair = "?t=ICE+787&at=Hannover+Hbf&n=ICE+545";
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath:process.env.CHROMIUM } : {});
const a = { pt:"2612121123", ct:"2612121129", late:6, canc:false, plat:"3" };
const b = { pt:"2612121131", ct:"2612121132", late:1, canc:false, plat:"9", stops:["Berlin-Spandau","Berlin Hbf"] };
const plan = { a, b, spare:3, asOf:"2612121112" };
const departure = (number, time) => ({ train:"ICE " + number, pt:"261212" + time, ct:null, plat:"4" });
const berlin = [
  departure(540,1134), departure(545,1135), departure(787,1135),
  { ...departure(547,1128), ct:"2612121135", trip:{on:"Hannover Hbf",off:"Berlin Hauptbahnhof"}, plat:"12", platChanged:true },
  departure(549,1148), departure(551,1150), departure(553,1159),
];
try {
  for (const width of [320,390,1280]) {
    const de = width !== 390;
    const page = await browser.newPage({ viewport:{ width, height:844 }, timezoneId:"America/New_York",
      isMobile:width < 700, hasTouch:width < 700 });
    page.setDefaultTimeout(12000);
    await page.clock.setFixedTime(new Date("2026-12-12T10:12:00Z"));
    const requests = [], errors = [];
    let run = plan, fail = false, trains = berlin;
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
    await page.route("**/api/live/**", r => {
      const q = new URL(r.request().url()).searchParams;
      if (q.has("at")) return r.fulfill({ json:{ ok:true, run } });
      if (!q.has("alternatives")) return r.fulfill({ json:{ ok:false, error:"disabled" } });
      requests.push(q);
      const alternatives = q.get("to") === "Berlin Hbf" ? trains : [];
      return r.fulfill({ json:fail ? {ok:false, error:"busy"} : {ok:true, alternatives, asOf:run.asOf} });
    });
    const check = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const refresh = async () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    const alt = page.locator(".cx-alt"), choice = alt.locator("select");
    const rows = alt.locator(".cx-time");
    const pace = page.locator('[aria-labelledby="ct-pace"] button');
    await page.goto(base + (de ? "/de/umsteigen/" : "/change/") + pair);
    await page.waitForSelector(".cx-today");
    assert.equal(requests.length,0);
    await pace.last().click();
    await rows.last().waitFor();
    assert.equal(requests[0].get("from"), "Hannover Hbf");
    assert.equal(requests[0].get("to"), "Berlin Hbf");
    assert.deepEqual(await rows.locator(":scope > b").allTextContents(), ["ICE 547","ICE 549","ICE 551"]);
    assert.match(await rows.first().innerText(), de ? /Jetzt Gleis 12/ : /Now platform 12/i);
    assert.match(await rows.first().innerText(), /11:28\s*11:35/);
    assert.ok((await rows.nth(1).innerText()).includes(de ? "Fahrplan" : "Scheduled"));
    assert.match(await rows.first().getAttribute("href"), /ICE%20547&on=Hannover\+Hbf&off=Berlin\+Hauptbahnhof/);
    assert.ok((await alt.locator(".cx-alt-foot a").getAttribute("href")).includes("8098160"));
    await alt.evaluate(el => el.scrollIntoView({block:"center"}));
    await choice.focus();
    await check();
    if (process.env.SHOTS) await alt.screenshot({path:process.env.SHOTS + "/" + width + ".png"});
    await choice.selectOption("Berlin-Spandau");
    await alt.getByText(de ? /Keine passende/ : /No matching/).waitFor();
    assert.equal(await rows.count(),0);
    assert.ok((await alt.locator(".cx-alt-foot a").getAttribute("href")).includes("8010404"));
    await check();
    await pace.first().click();
    await alt.waitFor({state:"detached"});
    run = { ...plan, b:{ ...b, canc:true }, spare:null };
    await refresh();
    await alt.getByText(de ? /Keine passende/ : /No matching/).waitFor();
    await choice.selectOption("Berlin Hbf");
    await rows.first().waitFor();
    assert.match(await rows.first().innerText(),/ICE 540/);
    fail = true;
    await refresh();
    await alt.getByText(de ? /Keine Live-Daten verfügbar/ : /Live times unavailable/).waitFor();
    assert.equal(await rows.count(),0);
    fail = false;
    run = { ...plan, a:{...a, ct:"2612121134"}, spare:-2 };
    await refresh();
    await rows.first().waitFor();
    assert.match(await rows.first().innerText(),/ICE 549/);
    run = { ...plan, a:null, spare:null };
    await refresh();
    await alt.waitFor({state:"detached"});
    run = { ...plan, b:{...b, canc:true, stops:[]}, spare:null };
    await refresh();
    await page.getByText(de ? /keine anderen Züge/ : /can’t check other trains/).waitFor();
    assert.equal(await rows.count(),0);
    run = { ...plan, b:{...b, ct:"2612121131"}, spare:2 };
    await refresh();
    await page.locator(".cx-today-l").filter({hasText:/^2\s[Mm]in/}).waitFor();
    assert.equal(await alt.count(),0, "exact walking time is enough for the original train");
    const count = requests.length;
    run = { ...plan, a:{...a, ct:"2612121350"}, spare:-138 };
    await refresh();
    await alt.getByText(de ? /mehr als 2 Stunden/ : /more than 2 hours/).waitFor();
    assert.equal(requests.length,count);
    run = { ...plan, a:{...a, ct:"2612122359"}, b:{...b, stops:["Berlin Hbf"],canc:true}, spare:null, asOf:"2612122350" };
    trains = [{...departure(549,0),pt:"2612130000"}, {...departure(551,0),pt:"2612130001"}];
    await refresh();
    await alt.getByText(de ? "morgen" : "tomorrow").waitFor();
    assert.equal(await rows.count(),1);
    assert.match(await rows.first().innerText(),/00:01/);
    await check();
    if (width === 390) {
      run = { ...plan, b:{ ...b, canc:true }, spare:null };
      trains = berlin.slice(3);
      await refresh();
      await rows.first().filter({hasText:"ICE 547"}).click();
      await page.waitForURL(/\/train\/ice-547\/\?on=Hannover\+Hbf&off=Berlin\+Hauptbahnhof/);
      await page.locator(".trip").first().waitFor();
    }
    assert.deepEqual(errors,[]);
    await page.close();
    console.log("Connection alternatives passed at " + width + "px");
  }
} finally { await browser.close(); }
