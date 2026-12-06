import { CLAIM_FORM_SLUG } from "./compGuides";
import { route, type Lang } from "./i18n";

/** The claim form page, filled in as far as a train page knows the trip. Stamps are YYMMDDHHMM (api/live.js). */
export function claimFormHref(
  lang: Lang,
  p: { train: string; on?: string; off?: string; pd?: string; act?: string; asOf?: string },
) {
  const q = new URLSearchParams({ train: p.train });
  if (p.on && p.off) {
    q.set("on", p.on);
    q.set("off", p.off);
  }
  if (p.pd) q.set("date", `20${p.pd.slice(0, 2)}-${p.pd.slice(2, 4)}-${p.pd.slice(4, 6)}`);
  if (p.act) q.set("act", p.act);
  if (p.act && p.asOf) q.set("asof", `${p.asOf.slice(6, 8)}:${p.asOf.slice(8, 10)}`);
  return `${route(lang, "compensation", CLAIM_FORM_SLUG[lang])}?${q}`;
}
