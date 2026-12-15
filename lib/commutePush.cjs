const db = require("../api/live.js").connectionFeed;
const { validPlan, commuteSpan, berlinMinute, dbMinute, nextDeadline, steadyClock, optionsFor } = require("./commuteTime.cjs");
const DAY = 86400;
const lifetime = 28 * DAY;
const lead = 45;
const poll = 180;
const ttl = 90;

function parse(body) {
  const { dir, lang, slug, time, walk, days, usual } = body;
  if (!["out","back"].includes(dir) || !["de","en"].includes(lang) ||
      !validPlan(body) || new Set(days).size !== days.length || !commuteSpan(time, usual)) return null;
  const route = require("../data/routes.json").routes.find(r => r.slug === slug);
  if (!route || !Object.hasOwn(require("../data/arrivals.json").routes, slug)) return null;
  const { from, to } = route;
  if (![from,to].every(s => db.lookupStation(s) && !db.NO_LONG.has(s))) return null;
  return { kind:"commute", dir, lang, from, to, time, walk, days, usual };
}

// The weekday belongs to arrival. Use real instants for queue delay across
// weekends, skipping any journey whose Berlin wall times are ambiguous.
function windowFor(w, ms) {
  const span = commuteSpan(w.time, w.usual);
  let target = nextDeadline(w, berlinMinute(ms) + span + w.walk);
  for (let i=0; i<8; i++) {
    const departure = target - span, leave = departure - w.walk;
    const start = leave - lead;
    if (steadyClock(start, target)) {
      const offset = berlinMinute((start-60)*60000) === start ? 60 : 120;
      return { target, departure, leave, startMs:(start-offset)*60000, endMs:(leave-offset)*60000 };
    }
    target = nextDeadline(w, target);
  }
  throw Error("No commute window");
}

function warning(w, slot, board, ms) {
  const now = berlinMinute(ms);
  if (!board || ms < slot.startMs || ms >= slot.endMs || !(Math.abs(dbMinute(board.asOf)-now) <= 2) ||
      board.matched?.length !== 1) return;
  const train = board.matched[0];
  if (train.hidden || dbMinute(train.pt) !== slot.departure || !db.TRAIN_RE.test(train.train)) return;
  if (!train.cancelled && !(dbMinute(train.ca) > slot.target)) return;
  const expires = Math.min(ms + ttl*1000, slot.endMs, w.expires);
  // Don't suggest an alternative whose leave-by time might have passed
  // by the time the notification is delivered.
  const { first } = optionsFor(board.alternatives.filter(s => s.pt !== train.pt),
    now, slot.target, w.walk, 3);
  const option = first && first.spare >= 0 &&
    {train:first.train, leave:db.stampAt(first.leave), departure:first.pt};
  return {kind:"commute",dir:w.dir,lang:w.lang,to:w.to,expires,asOf:board.asOf,
    train:train.train,cancelled:train.cancelled,time:w.time,option:option || null};
}

function fetchBoard(w, departure) {
  return db.alternatives(db.lookupStation(w.from), db.lookupStation(w.to), true, db.stampAt(departure));
}

// Delayed messages contain only the opaque job reference and counters. The
// encrypted schedule is removed on stop. Never recreate it from a retry.
async function run(job, w, config, deps, current) {
  const {id,tick,expires} = job;
  const schedule = async seconds => {
    const delay = Math.min(DAY, Math.max(1, Math.ceil(seconds)));
    if (Date.now() + delay*1000 >= expires || !await current()) return;
    await deps.enqueue({...job,tick:tick+1}, config, delay);
    await deps.mark("pulse:"+id, delay+3600);
  };
  if (!tick) {
    await schedule(15);
    await deps.mark("ready:"+id, 30);
    return;
  }

  const slot = windowFor(w, Date.now());
  const confirm = tick === 1;
  let payload;
  if (confirm) {
    payload = {kind:"commute",confirm:true,dir:w.dir,lang:w.lang,from:w.from,to:w.to,
      usual:w.usual,expires:Math.min(expires, Date.now()+ttl*1000)};
  } else if (Date.now() >= slot.startMs) {
    const board = await deps.commuteBoard(w,slot.departure).catch(() => null);
    payload = warning(w,slot,board,Date.now());
  }
  let next = slot.startMs;
  if (payload) {
    const key = "notice:"+id+":"+tick;
    let sent = await deps.marker(key);
    if (!sent) {
      if (!await current() || payload.expires <= Date.now()) return schedule(1);
      try {
        await deps.notify(w,payload,config);
        sent = true;
        await deps.mark(key, 3600);
      } catch (error) {
        if ([400,401,403,404,410].includes(error.statusCode)) {
          if (await current()) await deps.remove("active:"+id.slice(0,32));
          return;
        }
        if (confirm) throw Error("Confirmation unavailable");
      }
    }
    if (sent && !confirm) next = windowFor(w,slot.endMs).startMs;
  }
  if (!confirm && next <= Date.now()) {
    // At most one warning per arrival day. Missing readings simply retry.
    next = Math.min(Date.now()+poll*1000,slot.endMs);
  }
  await schedule((next-Date.now())/1000);
}
module.exports = { parse, lifetime, fetchBoard, run, windowFor, warning };
