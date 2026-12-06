import { notFound } from "next/navigation";
import { route, type Lang } from "@/lib/i18n";
import {
  ALERTS_UI,
  CONTROLLER,
  PRIVACY_PUBLISHED,
  PRIVACY_VERSION,
  UNCONFIRMED_DAYS,
  WAITLIST_MONTHS,
} from "@/lib/privacy";
import { privacyMetadata } from "@/lib/seo";
import { makePrivacyT, type PrivacyKey } from "@/lib/dict/privacy";
import { fmtDate } from "@/lib/format";
import { PageLd } from "../PageLd";

/** The folds, in reading order. The waitlist section exists only while the waitlist form is on. */
function sections(): { h: PrivacyKey; p: PrivacyKey[] }[] {
  return [
    { h: "privacy.hosting.h", p: ["privacy.hosting.p1", "privacy.hosting.p2", "privacy.hosting.p3"] },
    { h: "privacy.stats.h", p: ["privacy.stats.p"] },
    { h: "privacy.live.h", p: ["privacy.live.p"] },
    { h: "privacy.device.h", p: [ALERTS_UI ? "privacy.device.pAlerts" : "privacy.device.p"] },
    ...(ALERTS_UI
      ? [
          {
            h: "privacy.alerts.h" as PrivacyKey,
            p: ["privacy.alerts.p1", "privacy.alerts.p2", "privacy.alerts.p3"] as PrivacyKey[],
          },
        ]
      : []),
    { h: "privacy.contact.h", p: ["privacy.contact.p"] },
    { h: "privacy.rights.h", p: ["privacy.rights.p1", "privacy.rights.p2", "privacy.rights.p3"] },
  ];
}

/**
 * Privacy notice. Published when the controller details are set (lib/privacy.ts), independent of the waitlist.
 * Unpublished, the route renders not-found and scripts/postbuild.mjs removes it from out/ (a real 404).
 */
export function PrivacyPage({ lang }: { lang: Lang }) {
  if (!PRIVACY_PUBLISHED) notFound();
  const t = makePrivacyT(lang),
    path = route(lang, "privacy"),
    vars = { ...CONTROLLER, months: WAITLIST_MONTHS, days: UNCONFIRMED_DAYS, version: fmtDate(PRIVACY_VERSION, lang) };
  return (
    <main id="main" className="container page">
      <PageLd
        lang={lang}
        path={path}
        meta={privacyMetadata(lang, true)}
        name={t("privacy.h1")}
        trail={[]}
        dateModified={PRIVACY_VERSION}
      />
      <h1 className="h1" style={{ marginTop: 20 }}>
        {t("privacy.h1")}
      </h1>
      <p className="lead" style={{ marginTop: 10, fontSize: 16 }}>
        {t("privacy.who", vars)}
      </p>
      <p className="basis" style={{ marginTop: 6 }}>
        {t("privacy.version", vars)}
      </p>
      <div className="folds">
        {sections().map((sec) => (
          <details key={sec.h} className="fold">
            <summary>
              <span>{t(sec.h)}</span>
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
