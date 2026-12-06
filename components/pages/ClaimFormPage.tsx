import Link from "next/link";
import { CLAIM_FORM_SLUG } from "@/lib/compGuides";
import { makeClaimT } from "@/lib/dict/claim";
import { route, type Lang } from "@/lib/i18n";
import { claimFormMetadata } from "@/lib/seo";
import { makeT } from "@/lib/t";
import { Arrow } from "../Arrow";
import { ClaimForm } from "../ClaimForm";
import s from "../Compensation.module.css";
import { PageLd } from "../PageLd";
import { AlertSignup } from "@/components/AlertSignup";
import { ALERTS_ACTION } from "@/lib/privacy";

/** Where riders claim online (same link as the Compensation page's button). */
const ONLINE_URL = "https://www.bahn.de/service/informationen-buchung/fahrgastrechte";
/** DB's own blank forms, the files copied to public/forms/. */
const BLANK: Record<Lang, string> = {
  de: "https://cms.static-bahn.de/wmedia/redaktion/aushaenge/fahrgastrechte/Fahrgastrechte-Formular_deutsch-feb25-2.pdf",
  en: "https://cms.static-bahn.de/wmedia/redaktion/aushaenge/fahrgastrechte/Fahrgastrechte-Formular_englisch_feb25-2.pdf",
};

/** /compensation/claim-form/ and /de/entschaedigung/fahrgastrechte-formular/: DB's claim form, filled in the browser. */
export function ClaimFormPage({ lang }: { lang: Lang }) {
  const t = makeT(lang),
    c = makeClaimT(lang),
    path = route(lang, "compensation", CLAIM_FORM_SLUG[lang]),
    parentPath = route(lang, "compensation");
  return (
    <main id="main" className="container page">
      <PageLd
        lang={lang}
        path={path}
        meta={claimFormMetadata(lang)}
        name={c("claim.navTitle")}
        trail={[{ name: t("cg.back"), path: parentPath }]}
      />
      <div className={s.page}>
        <Link href={parentPath} className={s.crumbBack} prefetch={false}>
          <Arrow back /> {t("cg.back")}
        </Link>
        <h1 className={s.h1}>{c("claim.h1")}</h1>
        <p className={s.sub}>{c("claim.lead")}</p>
        <ClaimForm lang={lang} />
        {ALERTS_ACTION ? (
          <AlertSignup action={ALERTS_ACTION} pageKey="claim-form" variant="claim" lang={lang} />
        ) : null}
        <section className={s.block} aria-labelledby="claim-then">
          <h2 id="claim-then" className={s.h2}>
            {c("claim.then")}
          </h2>
          <ol className={s.steps}>
            {(["claim.then.1", "claim.then.2", "claim.then.3"] as const).map((k) => (
              <li key={k}>
                <span>
                  <span>{c(k)}</span>
                </span>
              </li>
            ))}
          </ol>
          <p className={s.lead}>
            {c("claim.online")}{" "}
            <a href={ONLINE_URL} rel="noopener" target="_blank">
              {t("comp.cta")}
            </a>
          </p>
          <p className={s.fine}>
            {c("claim.notDb")} {c("claim.formEdition")}{" "}
            <a href={BLANK[lang]} rel="noopener" target="_blank">
              {c("claim.blank")}
            </a>
          </p>
        </section>
      </div>
    </main>
  );
}
