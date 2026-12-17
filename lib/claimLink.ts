import { CLAIM_FORM_SLUG } from "./compGuides";
import { route, type Lang } from "./i18n";

// Never offer the DB form on FlixTrain or WESTbahn, including dated shortcuts.
export const supportsDbClaim = (train: string) => !/^(FLX|WB)\s/i.test(train);

/** The claim form page, filled in as far as a train page knows the trip: both stops, or just where the train ends.
 * Stamps are YYMMDDHHMM (api/live.js); date is YYYY-MM-DD. */
export function claimFormHref(
  lang: Lang,
  p: { train: string; on?: string; off?: string; pd?: string; date?: string; act?: string; asOf?: string },
) {
  const q = new URLSearchParams({ train: p.train });
  if (p.on && p.off) q.set("on", p.on);
  if (p.off) q.set("off", p.off);
  if (p.pd) q.set("date", `20${p.pd.slice(0, 2)}-${p.pd.slice(2, 4)}-${p.pd.slice(4, 6)}`);
  else if (p.date) q.set("date", p.date);
  if (p.act) q.set("act", p.act);
  if (p.act && p.asOf) q.set("asof", `${p.asOf.slice(6, 8)}:${p.asOf.slice(8, 10)}`);
  return `${route(lang, "compensation", CLAIM_FORM_SLUG[lang])}?${q}`;
}
