import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import * as webpush from "web-push";
import push from "../../lib/push.cjs";
import smart from "../../lib/commutePush.cjs";
import clock from "../../lib/commuteTime.cjs";
const vapid=webpush.generateVAPIDKeys();
const config={...vapid,subject:"mailto:info@zugmonitor.de"};
const subscription={endpoint:"https://fcm.googleapis.com/wp/"+randomBytes(64).toString("base64url"),
 keys:{auth:randomBytes(16).toString("base64url"),p256dh:webpush.generateVAPIDKeys().publicKey}};
const plan={kind:"commute",lang:"de",dir:"out",slug:"frankfurt-hbf-mannheim-hbf",
 days:[0,1,2,3,4],time:"09:00",usual:"08:00",walk:10,subscription};
for (const bad of [{days:[]},{days:[7]},{days:[1,1]},{walk:121},{slug:"constructor"},{lang:"zz"},
 {time:"25:00"},{usual:"8"},{usual:"09:00"},{usual:"09:30"},{usual:"03:59"},{dir:"both"}])
  assert.equal(smart.parse({...plan,...bad}),null);
let now=Date.parse("2026-12-15T06:30:00Z");
Date.now=()=>now;
const w={...smart.parse(plan),expires:now+28*86400000};
const slot=smart.windowFor(w,now);
assert.equal(slot.startMs,Date.parse("2026-12-15T06:05:00Z"));
assert.equal(slot.endMs,Date.parse("2026-12-15T06:50:00Z"));
assert.equal(smart.windowFor(w,slot.endMs).startMs,slot.startMs+86400000);
const overnight={...w,time:"00:20",usual:"23:50",days:[0]};
assert.equal(smart.windowFor(overnight,now).startMs,Date.parse("2026-12-20T21:55:00Z"));
for(const [date,start] of [["2027-03-26","2027-03-29T05:05Z"],["2027-10-29","2027-11-01T06:05Z"]])
  assert.equal(smart.windowFor(w,Date.parse(date+"T10:00Z")).startMs,Date.parse(start));
for(const [date,start] of [["2027-03-27","2027-04-04T00:00Z"],["2027-10-30","2027-11-07T01:00Z"]])
  assert.equal(smart.windowFor({...w,time:"03:55",usual:"02:55",days:[6]},Date.parse(date+"T10:00Z")).startMs,Date.parse(start));

const usual={train:"ICE 111",pt:"2612150800",ca:"2612150904",cancelled:false};
const alt=(n,dep,arr)=>({train:"ICE "+n,pt:"261215"+dep,pa:"261215"+arr,ct:null,ca:null});
const live={asOf:"2612150730",matched:[usual],alternatives:[
 alt(11,"0741","0830"),alt(22,"0750","0840"),alt(33,"0810","0901"),
 {...alt(44,"0745","0820"),ct:"2612150756"}]};
const warn=board=>smart.warning(w,slot,board,now);
assert.equal(warn(live).option.train,"ICE 22");
assert.equal(warn(live).option.leave,"2612150740");
assert.equal(warn({...live,alternatives:[]}).option,null);
for(const matched of [[],[usual,usual],...[{hidden:true},{ca:null},{pt:"2612140800"},{ca:"2612150900"}].map(x=>[{...usual,...x}])])
  assert.equal(warn({...live,matched}),undefined);
assert.equal(warn({...live,asOf:"2612150725"}),undefined);
assert.equal(warn({...live,matched:[{...usual,ca:null,cancelled:true}]}).cancelled,true);
assert.equal(smart.warning(w,slot,live,slot.endMs),undefined);

// Real DB XML parser and route matching. A cancelled call stays out of
// alternatives and is available only as an explicit matched disruption.
global.fetch=async url=>{
  const path=new URL(url).pathname.split("/v1")[1];
  let xml="";
  if(path==="/plan/8000105/261215/08") xml='<s id="service-1"><tl c="ICE" n="111"/><dp pt="2612150800" ppth="Mannheim Hbf"/></s>';
  if(path==="/fchg/8000244") xml='<s id="service-2"><ar cs="c"/></s>';
  return new Response("<timetable>"+xml+"</timetable>");
};
const cancelled=await smart.fetchBoard(w,slot.departure);
assert.equal(warn(cancelled).cancelled,true);
assert.deepEqual(cancelled.alternatives,[]);
assert.deepEqual((await smart.fetchBoard(w,slot.departure+1)).matched,[]);

const cache=new Map(),jobs=[],notices=[];
let reading=live,requests=0;
const deps={
  async marker(k){return cache.get(k);},
  async mark(k,ttl,v=true){assert(ttl>0 && ttl<=smart.lifetime);cache.set(k,v);},
  async remove(k){cache.delete(k);},
  async commuteBoard(){requests++;return reading;},
  async enqueue(job,c,delay){
    const message=push.seal(job,c);
    assert.deepEqual(Object.keys(push.open(message,c)).sort(),["expires","id","kind","tick"]);
    if (!job.tick) await push.tick(message,c,deps); else jobs.push({message,delay});
  },
  async notify(w,payload){
    const details=await webpush.generateRequestDetails(w.subscription,JSON.stringify(payload),{vapidDetails:config});
    assert(!details.body.includes(w.to));
    notices.push(payload);
  },
};
const a=await push.register(plan,config,deps);
assert.equal(a.expires-now,smart.lifetime*1000);
assert(await push.active(a.token,deps));
assert.equal(JSON.stringify([...cache]).includes(subscription.endpoint),false);
assert.equal(JSON.stringify([...cache]).includes("Mannheim"),false);
const step=async()=>{
 const {message,delay}=jobs.shift();
 now+=delay*1000;
 await push.tick(message,config,deps);
 return message;
};
assert.equal(jobs[0].delay,15);
await step();
assert(notices[0].confirm);
assert.equal(requests,0);
reading=null;
await step();
assert.equal(notices.length,1);
assert.equal(jobs[0].delay,180);
reading={...live,asOf:"2612150733"};
const message=await step();
assert.equal(notices[1].option.train,"ICE 22");
assert(jobs[0].delay>20*3600 && jobs[0].delay<=86400);
await push.tick(message,config,deps);
assert.equal(notices.length,2);
jobs.pop();
const b=await push.register({...plan,dir:"back"},config,deps);
assert(await push.active(a.token,deps) && await push.active(b.token,deps));
await push.stop(a.token,deps);
assert(!await push.active(a.token,deps) && await push.active(b.token,deps));
const prior=requests;
await step();
assert.equal(requests,prior);
assert.equal(jobs.length,1);
await push.tick(jobs.pop().message,config,{...deps,notify:async()=>{throw {statusCode:410};}});
assert.equal(await push.active(b.token,deps),false);
assert.equal(jobs.length,0);
assert.equal(clock.commuteSpan("01:00","23:55"),65);
console.log("Commute alerts passed for Berlin time, overnight and DST, DB disruptions, margin, deduplication, schedule, expiry and independent stop.");

// Advance the whole activation without a visitor opening the site. No
// timetable polling overnight, bounded queue hops, and no work after expiry.
now=Date.parse("2026-12-15T00:00:00Z");
reading=null;
requests=0;
const everyDay=await push.register({...plan,days:[0,1,2,3,4,5,6]},config,deps);
let ticks=0;
while (jobs.length) {
  assert(++ticks<600);
  assert(jobs[0].delay>0 && jobs[0].delay<=86400);
  const old=requests;
  await step();
  assert(now<everyDay.expires);
  if (old!==requests) {
    const m=clock.berlinMinute(now)%1440;
    assert(m>=425 && m<470);
  }
}
assert.equal(requests,28*15);
assert.equal(notices.length,3);
console.log("Simulated 28 days with",ticks,"wakeups and",requests,"checks, all within their windows.");
