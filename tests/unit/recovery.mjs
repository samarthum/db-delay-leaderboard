// Fixed 23:42 in Berlin. Exercise the real handler with DB Timetables XML.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
Date.now = () => Date.parse("2026-12-12T22:42:00Z");
Object.assign(process.env, { LIVE_ENABLED: "1", DB_CLIENT_ID: "test", DB_API_KEY: "test" });
const calls = [];
const event = (id, number, info) => `<s id="${id}-1"><tl c="ICE" n="${number}"/>${info}</s>`;
const planned = (id, n, pt, path = "Berlin Hbf") =>
  event(id, n, `<dp pt="${pt}" pp="5" ppth="${path}"/>`);
global.fetch = async url => {
  const path = new URL(url).pathname.split("/v1")[1];
  calls.push(path);
  let body = "";
  if (path.endsWith("/261212/23")) {
    body += event("a", "787", '<ar pt="2612122357"/>');
    body += planned("old", "321", "2612122341");
    body += planned("late", "322", "2612122339");
    body += planned("early", "323", "2612122355");
    body += planned("hidden", "324", "2612122356");
    body += planned("local", "325", "2612122357").replace("ICE","RE");
  }
  if (path.endsWith("/261213/00")) {
    body += planned("b", "545", "2612130004",
      "Hannover Hbf|Unknown|Wolfsburg Hbf|Berlin Spandau|Berlin Hbf|Berlin Hauptbahnhof|Berlin Ostbahnhof");
    body += planned("skip", "326", "2612130010");
    body += planned("cancel", "327", "2612130011");
    body += planned("removed", "328", "2612130012");
    body += planned("added", "329", "2612130013", "Hamm(Westf)Hbf");
    body += planned("direct", "547", "2612130014");
  }
  if (path.endsWith("/261213/01")) body += planned("later", "331", "2612130143");
  if (path === "/fchg/8000152") {
    body += event("b", "545", '<dp cs="c" cpth=""/>');
    body += event("late", "322", '<dp ct="2612130020" cp="8"/>');
    body += event("early", "323", '<dp ct="2612122340"/>');
    body += event("hidden", "324", '<dp hi="1"/>');
    body += event("skip", "326", '<dp cpth="Hamburg Hbf"/>');
    body += event("removed", "328", '<dp cpth=""/>');
    body += event("added", "329", '<dp cpth="Berlin Hbf"/>');
  }
  if (path === "/fchg/8098160") body += '<s id="cancel-4"><ar cs="c"/></s>';
  return new Response("<timetable>" + body + "</timetable>");
};
const handler = createRequire(import.meta.url)("../../api/live.js");
const read = params => new Promise(resolve => handler(
  { method: "GET", url: "/api/live/?" + new URLSearchParams(params) },
  { setHeader() {}, end(s) { resolve(JSON.parse(s)); } }
));
const from = "Hannover Hbf";
const {run} = await read({at:from, a:"ICE 787", ta:1437, b:"ICE 545", tb:4});
assert.ok(run.b.canc);
assert.deepEqual(run.b.stops, ["Berlin-Spandau", "Berlin Hbf"]);
assert.equal(calls.length, 3);
const board = await read({from, to:"Berlin Hbf", alternatives:1});
assert.deepEqual(board.alternatives.map(d => d.train), ["ICE 329","ICE 547","ICE 322"]);
assert.deepEqual(board.alternatives[1].trip, {on:"Hannover Hbf", off:"Berlin Hauptbahnhof"});
assert.deepEqual(board.alternatives[2], {
  train:"ICE 322", pt:"2612122339", ct:"2612130020", plat:"8", platChanged:true,
});
assert.equal(calls.length, 6, "reuse the change lookups and check one destination");
for (const to of ["Wolfsburg Hbf", "constructor", from, "Unknown"])
  assert.equal((await read({from, to, alternatives:1})).error, "stations");
assert.equal(calls.length, 6);
console.log("Direct alternatives passed with changed routes, cancellations, cached requests and midnight");
