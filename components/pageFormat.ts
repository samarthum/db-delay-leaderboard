import type { Category, UnitSummary } from "@/lib/types";
import type { Lang } from "@/lib/i18n";
import { makeT } from "@/lib/t";

export function categoryCopy(lang: Lang, category: Category) {
  const t = makeT(lang),
    p = category === "longDistance" ? "cat.longDistance" : "cat.regional";
  return {
    tab: t(`${p}.tab`),
    plural: t(`${p}.plural`),
    back: t(`${p}.back`),
    note: category === "regional" ? t("cat.regional.note") : null,
  };
}
const TRAIN_KIND: Record<string, string> = {
  ICE: "ICE",
  IC: "Intercity",
  EC: "EuroCity",
  ECE: "EuroCity Express",
  RJ: "Railjet",
  RJX: "Railjet Express",
  FLX: "FlixTrain",
  TGV: "TGV",
  WB: "WESTbahn",
};
const LINE_KIND: Record<string, string> = {
  RE: "Regional-Express",
  RB: "Regionalbahn",
  IRE: "Interregio-Express",
  MEX: "Metropolexpress",
  RS: "Regio-S-Bahn",
  FEX: "Flughafen-Express",
};
export const unitKind = (t: Pick<UnitSummary, "category" | "type">) =>
  (t.category === "longDistance" ? TRAIN_KIND : LINE_KIND)[t.type] ?? t.type;
export const routeArrow = (lang: Lang, category: Category) =>
  category === "longDistance"
    ? { symbol: "→", words: makeT(lang)("route.to") }
    : { symbol: "↔", words: makeT(lang)("route.and") };
