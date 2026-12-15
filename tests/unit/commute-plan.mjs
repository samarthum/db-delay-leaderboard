import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {berlinMinute, dbMinute, nextDeadline, optionsFor, validPlan, steadyClock} from "../../lib/commutePlan.ts";
import {compareArrivals} from "../../lib/arriveBy.ts";

const p = {slug:"frankfurt-hbf-mannheim-hbf",time:"00:45",walk:10,days:[0,1,2,3,4]};
const now = dbMinute("2612142330"), target = dbMinute("2612150045");
Date.now = () => Date.parse("2026-12-14T22:30:00Z");
assert.equal(berlinMinute(),now);
assert.equal(berlinMinute(Date.parse("2026-06-30T22:01:00Z")),dbMinute("2607010001"));
assert.equal(nextDeadline(p,now),target);
assert.equal(nextDeadline(p,dbMinute("2612180045")),dbMinute("2612210045"));
assert.equal(nextDeadline({...p,days:[1]},target),target+7*1440);
assert(validPlan(p));
for (const patch of [{days:[]},{time:"24:00"},{days:[7]},{walk:-1},{walk:1.5},{slug:"../../"}])
  assert(!validPlan({...p,...patch}));
assert(Number.isNaN(dbMinute("2614140000")));
assert(!steadyClock(dbMinute("2703280150"),dbMinute("2703280310")));
assert(!steadyClock(dbMinute("2710310210"),dbMinute("2710310250")));
assert(steadyClock(dbMinute("2703280340"),dbMinute("2703280510")));
const friday = [["ICE 207",1300,1368,[0,0,0],[55,0,3,0,49,150,6]]];
assert.equal(compareArrivals(friday,15,"weekend",true,"week").length,0);
assert.equal(compareArrivals(friday,15,"weekend",true,"weekend")[0].hit,49);

Object.assign(process.env,{ LIVE_ENABLED:"1", DB_CLIENT_ID:"test", DB_API_KEY:"test" });
const calls = [];
global.fetch = async url => {
  const path = new URL(url).pathname.split("/v1")[1];
  calls.push(path);
  const event = (id, tag, n="151") => `<s id="${id}-${tag.startsWith("ar")?3:1}"><tl c="ECE" n="${n}"/><${tag}/></s>`;
  let xml="";
  if (path==="/plan/8000105/261214/23") {
    for(const [id,n,minute] of [["first",151,43],["second",153,55],["hidden",155,50],["changed",157,51],
      ["cancel",159,52],["tooSoon",161,34],["missing",163,48],["late",165,56]])
      xml+=event(id,`dp pt="26121423${minute}" pp="1" ppth="Mannheim Hbf"`,n);
  }
  if (path==="/plan/8000244/261215/00") {
    xml+=event("first",'ar pt="2612150015"')+event("second",'ar pt="2612150045"',"153");
    xml+=event("hidden",'ar pt="2612150031" hi="1"')+event("cancel",'ar pt="2612150030"');
    xml+=event("tooSoon",'ar pt="2612150008"')+event("late",'ar pt="2612150035"');
    xml+=event("unrelated",'ar pt="2612150001"');
  }
  if(path==="/fchg/8000105") xml+=event("first",'dp cp="8" ct="2612142349"')+
    event("changed",'dp cpth="Berlin Hbf"')+event("late",'dp ct="2612150010"');
  if(path==="/fchg/8000244") xml+=event("first",'ar ct="2612150021"')+event("cancel",'ar cs="c"');
  return new Response("<timetable>"+xml+"</timetable>");
};
const handler = createRequire(import.meta.url)("../../api/live.js");
const read = (to="Mannheim Hbf") => new Promise(resolve => handler(
  {method:"GET",url:"/api/live/?"+new URLSearchParams({from:"Frankfurt Hbf",to,commute:"1"})},
  {setHeader(){},end(s){resolve(JSON.parse(s));}}
));
const board=await read();
assert.deepEqual(board.alternatives.map(d=>d.train),["ECE 161","ECE 163","ECE 151","ECE 153","ECE 165"]);
const {first,backup}=optionsFor(board.alternatives,now,target,10);
assert.equal(first.train,"ECE 151");
assert.equal(first.leave,now+3);
assert.equal(first.spare,24);
assert.equal(first.plat,"8");
assert.equal(first.platChanged,true);
assert.equal(backup.spare,0);
assert.equal(backup.train,"ECE 153");
assert.equal(backup.ca,null);
assert.equal(optionsFor(board.alternatives,now+4,target,10).first.train,backup.train);
assert.equal(optionsFor(board.alternatives,now,target-30,10).backup,undefined);
assert.equal(optionsFor(board.alternatives,now,target,30).first,undefined);
assert.equal(optionsFor([{...first,ct:"2612142341"}],now,target,10).first.leave,now+1);
assert.deepEqual(await read(),board);
assert.equal(calls.length,12);
assert.equal((await read("Wolfsburg Hbf")).error,"stations");
console.log("Commute plan passed for midnight, weekly rollover, both stops, missing forecasts, earlier trains, deadline and fallback");
