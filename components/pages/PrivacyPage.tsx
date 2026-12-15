import { notFound } from "next/navigation";
import { route, type Lang } from "@/lib/i18n";
import {
  AFFILIATE_NETWORKS,
  ALERTS_ACTION,
  IMPRINT_PUBLISHED,
  PRIVACY_DRAFT,
  PRIVACY_SHOWN,
  PRIVACY_PUBLISHED,
  shownController,
  PRIVACY_VERSION,
} from "@/lib/privacy";
import { privacyMetadata } from "@/lib/seo";
import { makePrivacyT, type PrivacyKey } from "@/lib/dict/privacy";
import { fmtDate } from "@/lib/format";
import { PageLd } from "../PageLd";

/**
 * The folds, in reading order. The waitlist section exists only while the waitlist form is on, the affiliate section
 * only while AFFILIATE_NETWORKS names a programme whose links are on the site.
 */
function sections(): { h: PrivacyKey; p: PrivacyKey[] }[] {
  return [
    { h: "privacy.hosting.h", p: ["privacy.hosting.p1", "privacy.hosting.p2", "privacy.hosting.p3"] },
    { h: "privacy.stats.h", p: ["privacy.stats.p", "privacy.usage.p"] },
    { h: "privacy.live.h", p: ["privacy.live.p"] },
    { h: "privacy.device.h", p: ["privacy.device.p"] },
    { h: "privacy.push.h", p: ["privacy.push.p","privacy.push.commute","privacy.push.consent"] },
    ...(ALERTS_ACTION
      ? [
          {
            h: "privacy.alerts.h" as PrivacyKey,
            p: ["privacy.alerts.p1", "privacy.alerts.p2", "privacy.alerts.p3"] as PrivacyKey[],
          },
        ]
      : []),
    ...(AFFILIATE_NETWORKS.length
      ? [{ h: "privacy.affiliate.h" as PrivacyKey, p: ["privacy.affiliate.p"] as PrivacyKey[] }]
      : []),
    { h: "privacy.contact.h", p: ["privacy.contact.p"] },
    { h: "privacy.rights.h", p: ["privacy.rights.p1", "privacy.rights.p2", "privacy.rights.p3"] },
  ];
}

/**
 * Privacy notice. Published when the controller details are set (lib/privacy.ts), independent of the waitlist; a draft
 * with bracketed placeholders on preview builds.
 * Unpublished, the route renders not-found and scripts/postbuild.mjs removes it from out/ (a real 404).
 */
export function PrivacyPage({ lang }: { lang: Lang }) {
  if (!PRIVACY_SHOWN) notFound();
  const t = makePrivacyT(lang),
    path = route(lang, "privacy"),
    who = shownController(lang, PRIVACY_DRAFT),
    networks = AFFILIATE_NETWORKS.join(", "),
    vars = { ...who, networks, version: fmtDate(PRIVACY_VERSION, lang) };
  return (
    <main id="main" className="container page">
      <PageLd
        lang={lang}
        path={path}
        meta={privacyMetadata(lang, PRIVACY_PUBLISHED)}
        name={t("privacy.h1")}
        trail={[]}
        dateModified={PRIVACY_VERSION}
      />
      <h1 className="h1" style={{ marginTop: 20 }}>
        {t("privacy.h1")}
      </h1>
      <p className="lead" style={{ marginTop: 10, fontSize: 16 }}>
        {t("privacy.who", vars)}{" "}
        {PRIVACY_DRAFT ? who.email : <a href={`mailto:${who.email}`}>{who.email}</a>}
        {IMPRINT_PUBLISHED ? (
          <> · <a href={route(lang, "imprint")}>{t("nav.imprint")}</a></>
        ) : null}
      </p>
      <p className="basis" style={{ marginTop: 6 }}>
        {t("privacy.version", vars)}
      </p>
      {PRIVACY_DRAFT ? (
        <p className="basis" style={{ marginTop: 6 }}>
          {t("legal.draft")}
        </p>
      ) : null}
      <div className="folds">
        {sections().map((sec) => (
          <details key={sec.h} className="fold">
            <summary>
              <span id={sec.h === "privacy.push.h" ? "push" : undefined}>{t(sec.h)}</span>
            </summary>
            <div className="body">
              {sec.p.map((k) => (
                <p key={k} className="note" style={{ marginTop: 8 }}>
                  {t(k, vars)}
                </p>
              ))}
            </div>
          </details>
        ))}
      </div>
    </main>
  );
}
