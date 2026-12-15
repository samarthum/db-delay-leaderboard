// Service workers run outside the page's translation context.
import { writeFileSync } from "node:fs";
import { loadDict } from "./dict-load.mjs";
const keys = ["smart.confirm","smart.trip","smart.cancel","smart.late","smart.alt","smart.check","depart.cancel","depart.at","live.lateAt","live.platChanged",
  "watch.tight","watch.cancel","watch.option","live.next.tomorrow",
  "live.plat","live.platNew","cx.alt.estimate","cx.alt.plan"];
const copy = {};
for (const lang of ["en","de"]) {
  const {map} = loadDict(lang);
  copy[lang] = {};
  for (const k of keys) {
    if (!map.has(k)) throw new Error("Missing " + k);
    copy[lang][k] = map.get(k);
  }
}
writeFileSync(new URL("../public/connection-alerts/copy.js", import.meta.url),
  "self.PUSH_COPY = " + JSON.stringify(copy) + ";\n");
