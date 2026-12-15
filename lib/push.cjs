const crypto = require("node:crypto");
const { QueueClient } = require("@vercel/queue");
const { getCache } = require("@vercel/functions");
const { connectionFeed: db } = require("../api/live.js");
const pairs = require("../data/connection-pairs.json");
const { missingPrivacyContact } = require("./alerts-config.cjs");
const commute = require("./commutePush.cjs");

const queue = new QueueClient({ region: "fra1" });
const topic = "connection-check";
const hash = input => crypto.createHash("sha256").update(input).digest("hex");
const keyFor = config => crypto.hkdfSync("sha256", Buffer.from(config.privateKey, "base64url"),
  Buffer.alloc(0), "zugmonitor/connection-queue/v1", 32);

function configuration(env = process.env) {
  if (env.VERCEL_ENV !== "production" || env.LIVE_ENABLED !== "1" || !env.DB_CLIENT_ID || !env.DB_API_KEY ||
      !env.PUSH_PRIVATE_KEY || missingPrivacyContact({
        name:env.NEXT_PUBLIC_CONTROLLER_NAME, email:env.NEXT_PUBLIC_CONTROLLER_EMAIL,
      }).length) return null;
  const ecdh = crypto.createECDH("prime256v1");
  ecdh.setPrivateKey(Buffer.from(env.PUSH_PRIVATE_KEY, "base64url"));
  return { privateKey:env.PUSH_PRIVATE_KEY, publicKey:ecdh.getPublicKey().toString("base64url"),
    subject:"mailto:" + env.NEXT_PUBLIC_CONTROLLER_EMAIL };
}

// A queue message is short-lived. Keep subscription URLs and trip data out of
// the dashboard, idempotency keys, cache keys and logs.
function seal(value, config) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", keyFor(config), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url");
}

function open(message, config) {
  const data = Buffer.from(message, "base64url");
  const cipher = crypto.createDecipheriv("aes-256-gcm", keyFor(config), data.subarray(0,12));
  cipher.setAuthTag(data.subarray(12,28));
  return JSON.parse(Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString());
}

function subscription(input) {
  const { endpoint, keys } = input ?? {};
  // Never send to arbitrary URLs supplied by a form. Each origin has its own path.
  if (typeof endpoint !== "string" || endpoint.length > 1500 ||
      !/^https:\/\/(?:jmt17\.google\.com\/fcm\/send|fcm\.googleapis\.com\/(?:fcm\/send|wp)|updates\.push\.services\.mozilla\.com\/wpush\/v[12]|web\.push\.apple\.com)\/[A-Za-z0-9_:=.-]{20,}$/.test(endpoint)) return null;
  if (typeof keys?.auth !== "string" || !/^[\w-]{22}$/.test(keys.auth) ||
      typeof keys.p256dh !== "string" || !/^[\w-]{87}$/.test(keys.p256dh)) return null;
  try {
    crypto.ECDH.convertKey(Buffer.from(keys.p256dh, "base64url"), "prime256v1");
  } catch { return null; }
  return { endpoint, keys:{auth:keys.auth,p256dh:keys.p256dh} };
}

function parseJourney(body) {
  const { a, b, station, to, lang, walk, arrival, departure } = body ?? {};
  if (typeof a !== "string" || typeof b !== "string" || !db.TRAIN_RE.test(a) || !db.TRAIN_RE.test(b) ||
      typeof station !== "string" || !Object.hasOwn(pairs[a]?.s ?? {}, station) ||
      !["en","de"].includes(lang) || ![2,6].includes(walk) || !db.lookupStation(to) ||
      ![arrival,departure].every(s => typeof s === "string" && /^\d{10}$/.test(s))) return null;
  const st = pairs[a].s[station], row = st.b.find(r => r[0] === b);
  const from = station.replace("Hauptbahnhof","Hbf").replace("Frankfurt am Main Flughafen Fernbahnhof","Frankfurt Flughafen")
    .replace(/ \((Main|Westf|Breisgau|Saale|Oder)\)/g,"");
  if (!row || !db.lookupStation(from) || db.NO_LONG.has(from) || from === to) return null;
  return { a,b,station,from,to,lang,walk,arrival,departure,ta: st.t,tb: row[4] };
}

function parseDeparture(body, now = db.stampOf(Date.now())) {
  const {a,station,off,lang,departure} = body;
  if (typeof a !== "string" || !db.TRAIN_RE.test(a) || !["de","en"].includes(lang) ||
      typeof station !== "string" || !station || station.length > 80 ||
      (off !== undefined && (typeof off !== "string" || !off || off.length > 80)) ||
      typeof departure !== "string" || !/^\d{10}$/.test(departure)) return null;
  const delta = db.minutesOf(departure) - db.minutesOf(now);
  if (delta <= -120 || delta > 240) return null;
  const st = db.departureStation(a, station, off);
  if (!st) return null;
  return {kind:"train",a,lang,station,...(off ? {off} : {}),departure,eva:st.eva};
}

async function departure(w) {
  const event = await db.dbEvent({eva:w.eva}, w.a, "dp", db.minutesOf(w.departure));
  return event && {...event, asOf:db.stampOf(Date.now())};
}

const check = async w => w.kind === "train" ? departure(w) : (await db.changeNow(db.lookupStation(w.from), w.a, w.ta, w.b, w.tb)).run;
const board = w => db.alternatives(db.lookupStation(w.from), db.lookupStation(w.to));
const cache = () => getCache({namespace:"zugmonitor-push-v1"});
const services = {
  check, board, commuteBoard:commute.fetchBoard,
  async marker(key) { return cache().get(key); },
  async mark(key, ttl, value = true) { await cache().set(key, value, {ttl, name:"connection-watch"}); },
  async remove(key) { await cache().delete(key); },
  async enqueue(job, config, delaySeconds) {
    await queue.send(topic, seal(job, config), {
      delaySeconds, retentionSeconds:job.kind === "commute" ? delaySeconds + 3600 : 300,
      idempotencyKey:hash(job.id + ":" + job.tick),
    });
  },
  async notify(job, payload, config) {
    // Vercel's CommonJS runtime disables require(ESM). Load the ESM-only
    // sender lazily so other checks do not need to load it at all.
    const { sendNotification } = await import("web-push");
    await sendNotification(job.subscription, JSON.stringify(payload), {
      vapidDetails:config, TTL:Math.min(90,Math.max(1,Math.floor((payload.expires-Date.now())/1000))),
      urgency:"high", timeout:6000, topic:job.id.slice(0,32),
    });
  },
};

// At most one active job per browser endpoint. An evicted record stops work.
// The stop token combines an opaque cache address and a random capability.
const activeKey = id => "active:" + id.slice(0,32);
// Cache transport errors also look like misses. Confirm a miss before
// dropping a recurring schedule or reporting a stop as successful.
async function lookup(deps,key) {
  return await deps.marker(key) ?? await deps.marker(key);
}
async function active(token, deps = services) {
  if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) return false;
  const record = await lookup(deps,activeKey(token));
  if (record?.signature === hash(token)) {
    return !!await lookup(deps,"pulse:" + token.slice(0,32) + record.signature);
  }
  return record === hash(token);
}
async function stop(token, deps = services) {
  if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) return false;
  const record = await lookup(deps,activeKey(token));
  if ((record?.signature ?? record) === hash(token)) {
    await deps.remove(activeKey(token));
    if ((await deps.marker(activeKey(token)))?.signature === hash(token)) throw Error("Stop failed");
  }
  return true;
}

async function register(body, config, deps = services) {
  const sub = subscription(body?.subscription);
  if (body?.kind === "commute") {
    const plan = commute.parse(body);
    return plan && sub ? activate(plan,sub,commute.lifetime/60,config,deps) : null;
  }
  const w = body?.kind === "train" ? parseDeparture(body) : parseJourney(body);
  if (!w || !sub) return null;
  const run = await deps.check(w);
  const duration = watchDuration(w, run);
  if (duration < 1 || duration > 300) return null;
  return activate(w, sub, duration, config, deps);
}

function watchDuration(w, run) {
  if (w.kind === "train") {
    if (!run || run.pt !== w.departure || run.canc || (run.ct || run.pt) <= run.asOf) return 0;
    return Math.min(300, db.minutesOf(w.departure) - db.minutesOf(run.asOf) + 120);
  }
  if (!run?.a || !run.b || run.a.pt !== w.arrival || run.b.pt !== w.departure || run.a.canc || run.b.canc ||
      (run.a.ct || run.a.pt) <= run.asOf || (run.b.ct || run.b.pt) <= run.asOf || !run.b.stops?.includes(w.to)) return 0;
  const delta = (w.ta - db.minutesOf(run.asOf) % 1440 + 1440) % 1440;
  return (delta > 240 ? delta - 1440 : delta) + 60;
}

async function activate(w, sub, duration, config, deps) {
  const expires = Date.now() + duration * 60000;
  const recurring = w.kind === "commute";
  const slot = crypto.createHmac("sha256", keyFor(config))
    .update((recurring ? "commute:"+w.dir+":" : "") + sub.endpoint).digest("hex").slice(0,32);
  const token = slot + crypto.randomBytes(16).toString("hex");
  const id = slot + hash(token);
  const record = recurring ? {signature:hash(token),plan:seal({...w,subscription:sub,id,expires},config)} : hash(token);
  await deps.mark(activeKey(id), duration * 60, record);
  const stored = await deps.marker(activeKey(id));
  if ((stored?.signature ?? stored) !== hash(token)) {
    console.warn("Push activation cache unavailable");
    throw Error("Push watch unavailable");
  }
  try {
    await deps.enqueue(recurring ? {kind:"commute",id,expires,tick:0} :
      { ...w, subscription:sub, id, expires, tick:0, sent:"" }, config, 0);
  } catch (error) {
    await stop(token,deps);
    throw error;
  }
  // Do not display "Push alerts on" until a consumer in the same region
  // has actually decrypted this job and read its activation record.
  for (const ms of [150,300,600,1200,2400,3000]) {
    if (await deps.marker("ready:" + id)) return { token, expires };
    await new Promise(resolve => setTimeout(resolve, ms));
  }
  if (await deps.marker("ready:" + id)) return { token, expires };
  await stop(token, deps);
  console.warn("Push worker acknowledgement timed out");
  throw Error("Push worker unavailable");
}

function risk(w, run) {
  const a = run?.a?.pt === w.arrival ? run.a : null;
  const b = run?.b?.pt === w.departure ? run.b : null;
  if (a?.canc) return w.a;
  if (b?.canc) return w.b;
  if (!a || !b || run.spare == null) return null;
  return run.spare < w.walk ? "tight" : "";
}

async function replacement(w, run, deps) {
  if (run.a?.pt !== w.arrival || run.a.canc || run.b?.pt !== w.departure || !run.b.stops?.includes(w.to)) return;
  const ready = db.minutesOf(run.a.ct || run.a.pt) + w.walk;
  if (ready > db.minutesOf(run.asOf) + 120) return;
  const result = await deps.board(w);
  return result.alternatives.find(d => d.train !== w.a && d.train !== w.b && (d.ct || d.pt) > result.asOf && (d.ct || d.pt) > run.asOf &&
    db.minutesOf(d.ct || d.pt) >= ready);
}

// Keep the last confirmed platform and delay independently. Missing readings
// must not reset either. A return to the original platform also matters.
function departureUpdate(w, run) {
  if (!run || run.pt !== w.departure) return null;
  const previous = w.sent || {};
  if (run.canc) return {state:{cancel:true}, alert:!previous.cancel};
  if ((run.ct || run.pt) <= run.asOf) return {finished:true};
  const moved = !!run.plat && (previous.plat ? previous.plat !== run.plat : run.platChanged);
  const delayed = run.late >= (previous.late ? previous.late + 10 : 5);
  const late = delayed ? run.late : run.late != null && run.late < 5 ? 0 : previous.late ?? 0;
  return {state:{plat:run.plat || previous.plat || null, late}, alert:moved || delayed, moved};
}

async function tick(message, config, deps = services) {
  if (!config) return;
  let w;
  try { w = open(message, config); } catch { return; }
  if (w.kind === "commute") {
    if (w.expires <= Date.now() || w.tick >= 600) return;
    const record = await lookup(deps,activeKey(w.id));
    if (record?.signature !== w.id.slice(32)) return;
    const plan = open(record.plan,config);
    if (plan.id !== w.id || plan.expires !== w.expires) return;
    return commute.run(w,plan,config,deps,async () =>
      (await lookup(deps,activeKey(w.id)))?.signature === record.signature);
  }
  if (w.expires <= Date.now() || w.tick >= 151 || await deps.marker(activeKey(w.id)) !== w.id.slice(32)) return;
  if (w.tick === 0) await deps.mark("ready:" + w.id, 30);
  const run = await deps.check(w).catch(() => null);
  let payload, state;
  const { a,b,lang,station,from,to,expires } = w;
  if (w.kind === "train") {
    const update = departureUpdate(w, run);
    if (update?.finished) {
      if (await deps.marker(activeKey(w.id)) === w.id.slice(32)) await deps.remove(activeKey(w.id));
      return;
    }
    if (update?.alert) {
      state = update.state;
      payload = {kind:"train",a,lang,station,off:w.off,expires,departure:w.departure,
        asOf:run.asOf,canc:run.canc,late:run.late,ct:run.ct,plat:run.plat,moved:update.moved};
    } else if (update) w.sent = update.state;
  } else {
    const episode = risk(w, run);
    if (episode && episode !== w.sent) {
      state = episode;
      payload = {a,b,lang,station,from,to,expires,episode,asOf:run.asOf};
    } else if (episode === "") w.sent = "";
  }
  if (payload) {
    const key = "sent:" + w.id + ":" + w.tick;
    if (!await deps.marker(key)) {
      if (w.kind !== "train") payload.option = await replacement(w, run, deps).catch(() => undefined);
      if (Date.now() >= w.expires || await deps.marker(activeKey(w.id)) !== w.id.slice(32)) return;
      try {
        await deps.notify(w, payload, config);
        await deps.mark(key, 330);
        w.sent = state;
      } catch (error) {
        console.warn("Web Push delivery failed", Number(error.statusCode) || 0);
        if ([400,401,403,404,410].includes(error.statusCode)) return;
      }
    } else w.sent = state;
  }
  // Unknown readings never clear a previously sent warning.
  if (w.expires > Date.now() + 120000) await deps.enqueue({...w,tick:w.tick+1}, config, 120);
}
module.exports = { queue, configuration, register, tick, stop, active, services, seal, open, parseJourney, parseDeparture, subscription, risk };
