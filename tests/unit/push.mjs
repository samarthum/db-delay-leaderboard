import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import * as webpush from "web-push";
import push from "../../lib/push.cjs";
import handler from "../../api/push.js";
import consumer from "../../api/push-check.js";

assert.equal(typeof consumer,"function");
// Match Vercel's module loader even on recent Node versions that bridge ESM by default.
execFileSync(process.execPath, ["--no-experimental-require-module","-e",
  'require("./api/push"); require("./api/push-check"); import("web-push").then(m=>{if (!m.sendNotification) process.exit(1)})']);
const vapid = webpush.generateVAPIDKeys();
const env = {VERCEL_ENV:"production", PUSH_PRIVATE_KEY:vapid.privateKey, LIVE_ENABLED:"1",
  DB_CLIENT_ID:"fixture", DB_API_KEY:"fixture", NEXT_PUBLIC_CONTROLLER_NAME:"Zugmonitor",
  NEXT_PUBLIC_CONTROLLER_EMAIL:"info@zugmonitor.de"};
const cfg = push.configuration(env);
assert.equal(cfg.publicKey,vapid.publicKey);
for (const k of Object.keys(env)) assert.equal(push.configuration({...env,[k]:""}),null);
assert.equal(push.configuration({...env,VERCEL_ENV:"preview"}),null);

const sub = {endpoint:"https://fcm.googleapis.com/wp/"+randomBytes(90).toString("base64url"),
  keys:{auth:randomBytes(16).toString("base64url"),p256dh:webpush.generateVAPIDKeys().publicKey}};
for (const endpoint of ["https://example.com/fcm/send/","https://fcm.googleapis.com.evil.test/wp/",
  "https://fcm.googleapis.com/wp/../","http://127.0.0.1/","https://web.push.apple.com@localhost/"]) {
  assert.equal(push.subscription({...sub, endpoint:endpoint+"x".repeat(90)}), null);
}
assert.equal(push.subscription({...sub,keys:{...sub.keys,p256dh:"z".repeat(87)}}),null);
const watch = {a:"ICE 787",b:"ICE 545",station:"Hannover Hbf",lang:"en",to:"Berlin Hbf",
  walk:6,arrival:"2612121123",departure:"2612121131",subscription:sub};
const plan = {a:{pt:watch.arrival,ct:"2612121125"}, b:{pt:watch.departure,stops:[watch.to]},
  asOf:"2612121112", spare:6};
const tight = {...plan,a:{...plan.a,ct:"2612121129"},spare:2};
let reading = plan, checks=0, boards=0;
const jobs=[], notices=[], cache=new Map();
const deps = {
  async check(w) { checks++; assert.equal(w.ta,683); return reading; },
  async board() { boards++; return {asOf:plan.asOf, alternatives:[
    {train:"ICE 545",pt:"2612121136"},{train:"ICE 123",pt:"2612121134"},
    {train:"ICE 133",pt:"2612121133",ct:"2612121135",plat:"7"},
  ]}; },
  async marker(k) { return cache.get(k); },
  async mark(k,ttl,v=true) { assert.ok(ttl > 0 && ttl <= 18000); cache.set(k,v); },
  async remove(k) { cache.delete(k); },
  async enqueue(w,c,delay) {
    assert.equal(delay,w.tick ? 120 : 0);
    const msg=push.seal(w,c);
    assert.ok(!msg.includes(sub.endpoint));
    assert.deepEqual(push.open(msg,c),w);
    if (!w.tick) await push.tick(msg,c,deps);
    else jobs.push(msg);
  },
  async notify(w,payload,c) {
    const details=await webpush.generateRequestDetails(w.subscription,JSON.stringify(payload),
      {vapidDetails:c,TTL:90,urgency:"high",topic:w.id.slice(0,32)});
    assert.ok(!details.body.includes(w.station));
    assert.equal(details.headers.TTL,90);
    notices.push(payload);
  },
};
for (const bad of [{a:"ICE 0"},{to:"Munich"},{walk:4},{station:"__proto__"},{subscription:null}])
  assert.equal(await push.register({...watch,...bad},cfg,deps),null);
assert.equal(checks,0);
for (const bad of [{arrival:"2612131123"},{to:"Hamburg Hbf"}])
  assert.equal(await push.register({...watch,...bad},cfg,deps),null);
const {token,expires}=await push.register(watch,cfg,deps);
assert.ok(Math.abs(expires-Date.now()-71*60000)<2500);
assert.equal(boards,0);
const first=jobs.pop();
await push.tick("tampered"+first,cfg,deps);
assert.equal(jobs.length,0);
reading=tight;
await push.tick(first,cfg,deps);
assert.equal(notices[0].option.train,"ICE 133");
await push.tick(first,cfg,deps);
assert.equal(notices.length,1);
const step=async value=>{reading=value;await push.tick(jobs.pop(),cfg,deps);};
await step(null);
await step(tight);
assert.equal(notices.length,1);
await step(plan);
await step(tight);
await step({...plan,b:{...plan.b,canc:true},spare:null});
await step({...plan,a:{...plan.a,canc:true},spare:null});
assert.deepEqual(notices.map(n=>n.episode),["tight","tight","ICE 545","ICE 787"]);
assert.equal(notices.at(-1).option,undefined);
assert.equal(push.risk(watch,{...tight,a:{...tight.a,pt:"2612131123"}}),null);
const count=checks;
await push.tick(push.seal({...push.open(first,cfg),expires:Date.now()-1},cfg),cfg,deps);
assert.equal(checks,count);
assert.equal(await push.stop("garbage",deps),false);
assert.ok(await push.stop(token,deps));
await step(tight);
assert.equal(checks,count);
reading=plan;
const second=await push.register(watch,cfg,deps);
await push.stop(token,deps);
reading=tight;
const last=jobs.pop(),queued=jobs.length;
await push.tick(last,cfg,{...deps,notify:async()=>{throw {statusCode:410};}});
assert.equal(checks,count+3);
assert.equal(jobs.length,queued);
await push.stop(second.token,deps);
Object.assign(process.env,env);
async function request(method,body,origin="https://zugmonitor.de") {
  let response;
  const res={setHeader(){},end(s){response={status:this.statusCode,...JSON.parse(s)};}};
  await handler({method,body,headers:{host:"zugmonitor.de",origin,"content-type":"application/json"}},res);
  return response;
}
assert.deepEqual(await request("GET"),{status:200,key:cfg.publicKey});
assert.equal((await request("DELETE",{token},"https://example.com")).status,403);
assert.equal((await request("POST",{bad:true})).status,400);
assert.equal((await request("POST","x".repeat(5000))).status,413);
console.log("Push registration, encryption, delivery, cancellation, recovery and expiry passed");
