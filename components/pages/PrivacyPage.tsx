import { notFound } from "next/navigation";
import { route, type Lang } from "@/lib/i18n";
import { CONTROLLER, PRIVACY_VERSION, WAITLIST_MONTHS, privacyMode } from "@/lib/privacy";
import { privacyMetadata } from "@/lib/seo";
import { makeT, type Key } from "@/lib/t";
import { fmtDate } from "@/lib/format";
import { PageLd } from "../PageLd";

const SECTIONS: { h: Key; p: Key[] }[] = [
  { h: "privacy.alerts.h", p: ["privacy.alerts.p1", "privacy.alerts.p2", "privacy.alerts.p3"] },
  { h: "privacy.hosting.h", p: ["privacy.hosting.p"] },
  { h: "privacy.stats.h", p: ["privacy.stats.p"] },
  { h: "privacy.device.h", p: ["privacy.device.p"] },
  { h: "privacy.live.h", p: ["privacy.live.p"] },
  { h: "privacy.rights.h", p: ["privacy.rights.p"] },
];

/** Draft privacy notice. Built only with the waitlist flag on; see lib/privacy.ts for the gate. */
export function PrivacyPage({ lang }: { lang: Lang }) {
  const mode = privacyMode();
  if (mode === "off") notFound();
  const t = makeT(lang),
    path = route(lang, "privacy"),
    vars = { ...CONTROLLER, months: WAITLIST_MONTHS, version: fmtDate(PRIVACY_VERSION, lang) };
  return (
    <main id="main" className="container page">
      <PageLd lang={lang} path={path} meta={privacyMetadata(lang, mode === "live")} name={t("privacy.h1")} trail={[]} />
      <h1 className="h1" style={{ marginTop: 20 }}>
        {t("privacy.h1")}
      </h1>
      {mode === "draft" ? (
        <p className="note" style={{ marginTop: 10, fontWeight: 700 }} data-testid="privacy-draft">
          {t("privacy.draft")}
        </p>
      ) : null}
      <p className="lead" style={{ marginTop: 10, fontSize: 16 }}>
        {t("privacy.who", vars)}
      </p>
      <p className="basis" style={{ marginTop: 6 }}>
        {t("privacy.version", vars)}
      </p>
      <div className="folds">
        {SECTIONS.map((sec) => (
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
