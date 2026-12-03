import type { Lang } from "./i18n";

export type CompGuideId = "cancelled" | "zugbindung" | "deutschlandticket" | "hotelTaxi" | "seasonTickets";

export type CompGuideSpec = {
  id: CompGuideId;
  slug: Record<Lang, string>;
  prefix: "cg.ca" | "cg.zb" | "cg.dt" | "cg.ht" | "cg.bc";
  facts: [string, string, string];
  yesCount: number;
  noCount: number;
  stepsCount: number;
  faqCount: number;
  sources: readonly ("eu" | "evo3" | "evo11" | "dbRules" | "dbZugbindung" | "dbTerms" | "soep" | "eba")[];
};

/**
 * High-intent passenger-rights sub-guides under /compensation/[slug]/ and /de/entschaedigung/[slug]/.
 * Every rule is sourced from Regulation (EU) 2021/782, German EVO (§§ 3, 11), and DB conditions.
 */
export const COMP_GUIDES: readonly CompGuideSpec[] = [
  {
    id: "cancelled",
    slug: { en: "train-cancelled", de: "zug-ausgefallen" },
    prefix: "cg.ca",
    facts: ["now", "60", "120"],
    yesCount: 3,
    noCount: 2,
    stepsCount: 3,
    faqCount: 1,
    sources: ["eu", "dbRules", "dbZugbindung", "dbTerms"],
  },
  {
    id: "zugbindung",
    slug: { en: "train-binding-lifted", de: "zugbindung-aufgehoben" },
    prefix: "cg.zb",
    facts: ["20", "60", "1y"],
    yesCount: 4,
    noCount: 3,
    stepsCount: 3,
    faqCount: 2,
    sources: ["dbZugbindung", "dbRules", "evo11", "eu", "dbTerms"],
  },
  {
    id: "deutschlandticket",
    slug: { en: "deutschlandticket-delay", de: "deutschlandticket-verspaetung" },
    prefix: "cg.dt",
    facts: ["150", "4eur", "25pct"],
    yesCount: 2,
    noCount: 4,
    stepsCount: 3,
    faqCount: 1,
    sources: ["evo3", "evo11", "dbRules", "eu", "eba"],
  },
  {
    id: "hotelTaxi",
    slug: { en: "hotel-taxi-missed-last-train", de: "hotel-taxi-letzter-zug" },
    prefix: "cg.ht",
    facts: ["120", "night", "100"],
    yesCount: 4,
    noCount: 2,
    stepsCount: 3,
    faqCount: 1,
    sources: ["dbRules", "evo11", "eu", "dbTerms", "soep"],
  },
  {
    id: "seasonTickets",
    slug: { en: "bahncard-100-season-ticket", de: "bahncard-100-zeitkarte" },
    prefix: "cg.bc",
    facts: ["fv", "bc", "cap"],
    yesCount: 4,
    noCount: 2,
    stepsCount: 3,
    faqCount: 1,
    sources: ["dbRules", "eu", "dbTerms", "soep", "eba"],
  },
] as const;

export function getCompGuideBySlug(slug: string, lang: Lang): CompGuideSpec | undefined {
  return COMP_GUIDES.find((g) => g.slug[lang] === slug);
}

export function getCompGuideById(id: CompGuideId): CompGuideSpec {
  const g = COMP_GUIDES.find((x) => x.id === id);
  if (!g) throw new Error(`Unknown compensation guide: ${id}`);
  return g;
}

export function getCompGuideSlugs(lang: Lang): string[] {
  return COMP_GUIDES.map((g) => g.slug[lang]);
}

export function translateCompGuideSlug(slug: string, from: Lang, to: Lang): string | undefined {
  const g = COMP_GUIDES.find((x) => x.slug[from] === slug);
  return g ? g.slug[to] : undefined;
}
