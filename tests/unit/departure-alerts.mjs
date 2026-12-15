import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {generateVAPIDKeys} from "web-push";
import push from "../../lib/push.cjs";

const cfg=generateVAPIDKeys();
const subscription={endpoint:"https://fcm.googleapis.com/wp/"+randomBytes(90).toString("base64url"),
  keys:{auth:randomBytes(16).toString("base64url"),p256dh:generateVAPIDKeys().publicKey}};
const now=Date.now;
Date.now=()=>Date.parse("2026-12-15T22:04:00Z");
const watch={kind:"train",a:"ICE 1541",station:"Köln Hbf",lang:"de",departure:"2612152327",subscription};
const plan={pt:watch.departure,ct:null,late:0,canc:false,asOf:"2612152304",plat:"4",platChanged:false};
const cache=new Map(),jobs=[],notices=[];
let run=plan, checks=0;
const deps={
  async check(w) { checks++; assert.equal(w.kind,"train"); assert.equal(w.eva,"8000207"); return run; },
  async marker(k){return cache.get(k);},
  async mark(k,ttl,v=true){assert.ok(ttl>0 && ttl<=18000);cache.set(k,v);},
  async remove(k){cache.delete(k);},
  async enqueue(job,c,delay){
    const msg=push.seal(job,c);
    assert.deepEqual(push.open(msg,c),job);
    if(delay){assert.equal(delay,120); jobs.push(msg);}
    else await push.tick(msg,c,deps);
  },
  async notify(w,payload){
    assert.equal(payload.kind,"train");
    assert.equal(payload.station,w.station);
    assert.equal(payload.departure,w.departure);
    assert.ok(!payload.subscription);
    notices.push(payload);
  },
};
const segment={...watch,station:"Düsseldorf Hbf",off:"Duisburg Hbf",departure:"2612152351"};
assert.ok(push.parseDeparture(segment));
for(const bad of [{a:"ICE 0"},{station:"Berlin Hbf"},{off:"Berlin Ostkreuz"},{departure:"2612162327"},
  {departure:"2612151800"},{departure:"not a stamp"},{lang:"fr"},{subscription:null}])
  assert.equal(await push.register({...watch,...bad},cfg,deps),null);
assert.equal(push.parseDeparture({...segment,off:"Köln Hbf"}),null);
assert.equal(checks,0);
for(const value of [null,{...plan,pt:"2612152330"},{...plan,canc:true},{...plan,asOf:watch.departure}]) {
  run=value;
  assert.equal(await push.register(watch,cfg,deps),null);
}
run=plan;
const {token,expires}=await push.register(watch,cfg,deps);
assert.equal(expires-Date.now(),143*60000);
assert.equal(await push.active(token,deps),true);
assert.equal(notices.length,0);
const step=async value=>{ run=value;assert.equal(jobs.length,1);await push.tick(jobs.pop(),cfg,deps); };
const delayed={...plan,late:5,ct:"2612152332"};
await step({...plan,late:4,ct:"2612152331"});
assert.equal(notices.length,0);
await step(delayed);
await step(null);
await step({...plan,pt:"2612162327",canc:true});
await step({...plan,late:14,ct:"2612152341"});
assert.equal(notices.length,1);
await step({...plan,late:15,ct:"2612152342"});
assert.equal(notices.at(-1).late,15);
const changed={...plan,plat:"11",platChanged:true};
await step(changed);
await step({...plan,plat:null});
await step(changed);
assert.equal(notices.length,3);
assert.equal(notices.at(-1).moved,true);
await step(plan);
assert.equal(notices.at(-1).plat,"4");
await step({...changed,late:42,ct:"2612160009"});
assert.equal(notices.length,5,"simultaneous delay and platform change give one notification");
await step({...plan,canc:true,late:null});
await step({...plan,canc:true,late:null});
assert.equal(notices.length,6);
assert.equal(notices.at(-1).canc,true);
await step({...plan,asOf:"2612152328"});
assert.equal(jobs.length,0);
assert.equal(await push.active(token,deps),false);
run=changed;
const next=await push.register(watch,cfg,deps);
assert.equal(notices.length,7,"already reported platform change reaches the rider");
await push.stop(next.token,deps);
await step(delayed);
assert.equal(notices.length,7);
assert.equal(jobs.length,0);
Date.now=now;
console.log("Boarding stop, service date, delay thresholds, changed and restored platforms, cancellation and stop passed");
