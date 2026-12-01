import Link from "next/link";
import { COMP_GUIDES, getCompGuideById, type CompGuideId } from "@/lib/compGuides";
import { route, type Lang } from "@/lib/i18n";
import { compGuideMetadata } from "@/lib/seo";
import { makeT, type Key } from "@/lib/t";
import { Arrow } from "../Arrow";
import s from "../Compensation.module.css";
import { PageLd } from "../PageLd";

const CLAIM_URL = "https://www.bahn.de/service/informationen-buchung/fahrgastrechte";

const SOURCE_LINKS: Record<
  "eu" | "evo3" | "evo11" | "dbRules" | "dbZugbindung" | "dbTerms" | "soep" | "eba",
  { key: Key; href: (lang: Lang) => string }
> = {
  eu: { key: "comp.src.eu", href: (l) => `https://eur-lex.europa.eu/legal-content/${l === "de" ? "DE" : "EN"}/TXT/?uri=CELEX:32021R0782` },
  evo3: { key: "cg.src.evo3", href: () => "https://www.gesetze-im-internet.de/evo_2023/__3.html" },
  evo11: { key: "cg.src.evo11", href: () => "https://www.gesetze-im-internet.de/evo_2023/__11.html" },
  dbRules: { key: "cg.src.dbRules", href: () => "https://www.bahn.de/service/informationen-buchung/fahrgastrechte/rechtliche-regelungen" },
  dbZugbindung: { key: "cg.src.dbZugbindung", href: () => "https://www.bahn.de/faq/zugbindung-aufgehoben-bedeutung" },
  dbTerms: { key: "comp.src.terms", href: () => "https://www.bahn.de/agb" },
  soep: { key: "comp.src.soep", href: () => "https://soep-online.de/" },
  eba: { key: "comp.src.eba", href: () => "https://www.eba.bund.de/DE/Themen/Fahrgastrechte/fahrgastrechte_node.html" },
};

export function CompGuidePage({ id, lang }: { id: CompGuideId; lang: Lang }) {
  const t = makeT(lang);
  const g = getCompGuideById(id);
  const p = g.prefix;
  const path = route(lang, "compensation", g.slug[lang]);
  const parentPath = route(lang, "compensation");

  const yesItems = Array.from({ length: g.yesCount }, (_, i) => ({
    title: t(`${p}.y${i + 1}.t` as Key),
    body: t(`${p}.y${i + 1}.b` as Key),
  }));
  const noItems = Array.from({ length: g.noCount }, (_, i) => ({
    title: t(`${p}.n${i + 1}.t` as Key),
    body: t(`${p}.n${i + 1}.b` as Key),
  }));
  const steps = Array.from({ length: g.stepsCount }, (_, i) => ({
    title: t(`${p}.s${i + 1}.t` as Key),
    body: t(`${p}.s${i + 1}.b` as Key),
  }));
  const faqs = Array.from({ length: g.faqCount }, (_, i) => ({
    q: t(`${p}.q${i + 1}.q` as Key),
    a: t(`${p}.q${i + 1}.a` as Key),
  }));
  const others = COMP_GUIDES.filter((x) => x.id !== id);

  return (
    <main id="main" className="container page">
      <PageLd
        lang={lang}
        path={path}
        meta={compGuideMetadata(id, lang)}
        name={t(`${p}.navTitle` as Key)}
        trail={[{ name: t("cg.back"), path: parentPath }]}
        faq={faqs}
      />
      <div className={s.page}>
        <Link href={parentPath} className={s.crumbBack} prefetch={false}>
          <Arrow back /> {t("cg.back")}
        </Link>
        <h1 className={s.h1}>{t(`${p}.h1` as Key)}</h1>
        <p className={s.sub}>{t(`${p}.lead` as Key)}</p>

        {/* Key thresholds strip */}
        <div className={s.factsStrip}>
          {[1, 2, 3].map((n) => (
            <div key={n}>
              <b>{t(`${p}.f${n}.v` as Key)}</b>
              <small>{t(`${p}.f${n}.l` as Key)}</small>
            </div>
          ))}
        </div>

        {/* Two hairline columns: what applies vs limits */}
        <section className={s.block} aria-label={`${t("cg.yesHead")} / ${t("cg.noHead")}`}>
          <div className={s.split2}>
            <div>
              <p className={s.colHead2}>
                <span aria-hidden="true">✓</span> {t("cg.yesHead")}
              </p>
              <ul className={s.facts}>
                {yesItems.map((x) => (
                  <li key={x.title}>
                    <b>{x.title}</b>
                    {x.body}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className={s.colHead2}>
                <span aria-hidden="true">✕</span> {t("cg.noHead")}
              </p>
              <ul className={s.facts}>
                {noItems.map((x) => (
                  <li key={x.title}>
                    <b>{x.title}</b>
                    {x.body}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Step-by-step */}
        <section className={s.block} aria-labelledby="cg-steps">
          <h2 id="cg-steps" className={s.h2}>
            {t("cg.stepsTitle")}
          </h2>
          <ol className={s.steps}>
            {steps.map((st) => (
              <li key={st.title}>
                <span>
                  <b>{st.title}</b>
                  <span>{st.body}</span>
                </span>
              </li>
            ))}
          </ol>
          <a className={s.cta} href={CLAIM_URL} rel="noopener" target="_blank">
            {t("comp.cta")}
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M8 6h10v10M18 6L6 18" />
            </svg>
          </a>
          <p>
            <Link href={parentPath} className={s.calcCta} prefetch={false}>
              {t("cg.calcLink")} <Arrow />
            </Link>
          </p>
        </section>

        {/* Visible FAQ matching FAQPage JSON-LD */}
        <section className={s.block} aria-labelledby="cg-faq">
          <h2 id="cg-faq" className={s.h2}>
            {t("cg.faqTitle")}
          </h2>
          <div className="folds" style={{ marginTop: 14 }}>
            {faqs.map((f) => (
              <details key={f.q} className="fold">
                <summary>
                  <span>{f.q}</span>
                </summary>
                <div className="body">
                  <p style={{ margin: 0 }}>{f.a}</p>
                </div>
              </details>
            ))}
          </div>
        </section>

        {/* Cross-links to sibling guides */}
        <section className={s.block} aria-labelledby="cg-other">
          <h2 id="cg-other" className={s.h2}>
            {t("cg.other.title")}
          </h2>
          <ul className={s.guideList}>
            {others.map((o) => (
              <li key={o.id}>
                <Link href={route(lang, "compensation", o.slug[lang])} prefetch={false}>
                  <b>{t(`${o.prefix}.navTitle` as Key)}</b>
                  <span>{t(`${o.prefix}.navSub` as Key)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {/* Sources */}
        <section className="sec" aria-labelledby="src">
          <h2 id="src">{t("comp.src.title")}</h2>
          <ul className="plain">
            {g.sources.map((srcKey) => {
              const src = SOURCE_LINKS[srcKey];
              return (
                <li key={srcKey}>
                  <a href={src.href(lang)} className="tl" rel="noopener" target="_blank">
                    {t(src.key)}
                  </a>
                </li>
              );
            })}
          </ul>
          <p className="note" style={{ marginTop: 12 }}>
            {t("cg.checked")}
          </p>
        </section>
      </div>
    </main>
  );
}
