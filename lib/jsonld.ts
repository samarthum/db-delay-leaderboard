import type { Metadata } from "next";
import { getStats } from "./data";
import { spanLabel } from "./format";
import { route, type Lang } from "./i18n";
import { DATA_SOURCE_URL, REPO_URL, SITE_NAME, SITE_URL, absoluteUrl } from "./site";
import { makeT } from "./t";

export type Crumb = { name: string; path: string };
export type PageKind = "WebPage" | "CollectionPage" | "AboutPage" | "FAQPage";
export type Faq = { q: string; a: string };

const CC_BY = "https://creativecommons.org/licenses/by/4.0/";
const ORG_ID = `${SITE_URL}/#organization`,
  SITE_ID = `${SITE_URL}/#website`,
  DATASET_ID = `${SITE_URL}/#dataset`;
const LOCALE_TAG: Record<Lang, string> = { en: "en-GB", de: "de-DE" };
const lastDayOf = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

export function titleText(title: Metadata["title"]): string {
  const raw = !title
    ? SITE_NAME
    : typeof title === "string"
      ? title
      : "absolute" in title && title.absolute
        ? title.absolute
        : "default" in title && title.default
          ? title.default
          : SITE_NAME;
  return raw.replace(new RegExp(`\\s·\\s${SITE_NAME}$`), "");
}

function imageOf(meta: Metadata): string | undefined {
  const images = meta.openGraph?.images,
    first = Array.isArray(images) ? images[0] : images;
  return !first
    ? undefined
    : typeof first === "string"
      ? first
      : first instanceof URL
        ? first.toString()
        : first.url.toString();
}

export const plainText = (s: string) =>
  s.replace(/\[([^\]]+)\]\(https?:\/\/[^)\s]+\)/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1");

export function pageLd(p: {
  lang: Lang;
  path: string;
  meta: Metadata;
  name: string;
  trail?: Crumb[];
  kind?: PageKind;
  faq?: Faq[];
  /** For pages whose content does not follow the data date (the privacy page: its text version). */
  dateModified?: string;
}) {
  const url = absoluteUrl(p.path),
    description = typeof p.meta.description === "string" ? p.meta.description : undefined,
    image = imageOf(p.meta);
  const home = route(p.lang, "home");
  const crumbs: Crumb[] =
    p.path === home
      ? [{ name: SITE_NAME, path: home }]
      : [{ name: SITE_NAME, path: home }, ...(p.trail ?? []), { name: p.name, path: p.path }];
  const kind: PageKind = p.faq?.length ? "FAQPage" : (p.kind ?? "WebPage");
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": kind,
        "@id": `${url}#webpage`,
        url,
        name: titleText(p.meta.title),
        ...(description ? { description } : {}),
        inLanguage: LOCALE_TAG[p.lang],
        isPartOf: { "@type": "WebSite", "@id": SITE_ID, name: SITE_NAME, url: SITE_URL },
        dateModified: p.dateModified ?? getStats().generatedAt,
        breadcrumb: { "@id": `${url}#breadcrumb` },
        ...(image ? { primaryImageOfPage: { "@type": "ImageObject", url: image } } : {}),
        ...(kind === "FAQPage"
          ? {
              mainEntity: (p.faq ?? []).map((f) => ({
                "@type": "Question",
                name: f.q,
                acceptedAnswer: { "@type": "Answer", text: f.a },
              })),
            }
          : {}),
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${url}#breadcrumb`,
        itemListElement: crumbs.map((c, i) => ({
          "@type": "ListItem",
          position: i + 1,
          name: c.name,
          item: absoluteUrl(c.path),
        })),
      },
    ],
  };
}

export function siteLd(lang: Lang) {
  const t = makeT(lang),
    { window: w, generatedAt } = getStats(),
    span = spanLabel(w.firstMonth, w.lastMonth, "en");
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": ORG_ID,
        name: SITE_NAME,
        url: SITE_URL,
        logo: { "@type": "ImageObject", url: absoluteUrl("/icons/icon-512.png"), width: 512, height: 512 },
        sameAs: [REPO_URL],
      },
      {
        "@type": "WebSite",
        "@id": SITE_ID,
        url: SITE_URL,
        name: SITE_NAME,
        description: t("seo.app.desc"),
        inLanguage: [LOCALE_TAG.en, LOCALE_TAG.de],
        publisher: { "@id": ORG_ID },
      },
      {
        "@type": "Dataset",
        "@id": DATASET_ID,
        name: `Deutsche Bahn train delays in Germany, ${span}`,
        description:
          "How late long-distance and regional trains in Germany arrived at their last stop, per train, regional line and route: average delay in minutes, the share of trips 15 or more minutes late, the share 6 or more minutes late (Deutsche Bahn's own rule) and the share of cancelled trips. Computed from Deutsche Bahn's published train data and refreshed weekly.",
        url: absoluteUrl(route("en", "home")),
        keywords: [
          "Deutsche Bahn",
          "train delays",
          "Verspätung",
          "Pünktlichkeit",
          "ICE",
          "IC",
          "Regionalverkehr",
          "Germany",
        ],
        license: CC_BY,
        isAccessibleForFree: true,
        creator: { "@type": "Organization", "@id": ORG_ID, name: SITE_NAME, url: SITE_URL },
        isBasedOn: {
          "@type": "Dataset",
          name: "deutsche-bahn-data",
          description:
            "Deutsche Bahn's published train timetable and actual-time records for Germany, processed into monthly Parquet files by the open-source deutsche-bahn-data project. The source for the delay statistics on this site.",
          url: DATA_SOURCE_URL,
          license: CC_BY,
          creator: { "@type": "Person", name: "piebro", url: "https://github.com/piebro" },
        },
        temporalCoverage: `${w.firstMonth}-01/${lastDayOf(w.lastMonth)}`,
        spatialCoverage: { "@type": "Place", name: "Germany" },
        inLanguage: ["en", "de"],
        dateModified: generatedAt,
        variableMeasured: [
          { "@type": "PropertyValue", name: "Average delay at the last stop", unitText: "minutes" },
          { "@type": "PropertyValue", name: "Share of trips 15 or more minutes late", unitText: "percent" },
          {
            "@type": "PropertyValue",
            name: "Share of trips 6 or more minutes late (Deutsche Bahn's own rule)",
            unitText: "percent",
          },
          { "@type": "PropertyValue", name: "Share of trips cancelled", unitText: "percent" },
        ],
        distribution: [
          {
            "@type": "DataDownload",
            encodingFormat: "application/json",
            contentUrl: `${REPO_URL.replace("github.com", "raw.githubusercontent.com")}/main/data/stats.json`,
          },
        ],
        citation: `${SITE_NAME} (${SITE_URL}), delay statistics ${span}, from Deutsche Bahn data (CC BY 4.0).`,
      },
    ],
  };
}
