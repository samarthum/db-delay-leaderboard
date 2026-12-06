import Link from "next/link";
import { CLAIM_FORM_SLUG, COMP_GUIDES, getCompGuideById, type CompGuideId } from "@/lib/compGuides";
import { getCompensation, getRoutes } from "@/lib/data";
import { fmtInt, fmtShare, fmtShare1, monthLabel, monthShort, spanLabel } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { compGuideMetadata, compensationMetadata } from "@/lib/seo";
import { makeT, type Key } from "@/lib/t";
import { Arrow, RouteName } from "../Arrow";
import { Columns } from "../charts";
import { CompCalc } from "../CompCalc";
import s from "../Compensation.module.css";
import { PageLd } from "../PageLd";
import { AlertSignup } from "@/components/AlertSignup";
import { ALERTS_ACTION } from "@/lib/privacy";

const CLAIM_URL = "https://www.bahn.de/service/informationen-buchung/fahrgastrechte";
const SOURCE_LINKS: Record<string, { key: Key; href: (l: Lang) => string }> = {
  eu: {
    key: "comp.src.eu",
    href: (l) =>
      `https://eur-lex.europa.eu/legal-content/${l === "de" ? "DE" : "EN"}/TXT/?uri=CELEX:32021R0782`,
  },
  db: { key: "comp.src.db", href: () => CLAIM_URL },
  evo3: { key: "cg.src.evo3", href: () => "https://www.gesetze-im-internet.de/evo_2023/__3.html" },
  evo11: { key: "cg.src.evo11", href: () => "https://www.gesetze-im-internet.de/evo_2023/__11.html" },
  dbRules: {
    key: "cg.src.dbRules",
    href: () => "https://www.bahn.de/service/informationen-buchung/fahrgastrechte/rechtliche-regelungen",
  },
  dbZugbindung: {
    key: "cg.src.dbZugbindung",
    href: () => "https://www.bahn.de/faq/zugbindung-aufgehoben-bedeutung",
  },
  dbTerms: { key: "comp.src.terms", href: () => "https://www.bahn.de/agb" },
  soep: { key: "comp.src.soep", href: () => "https://soep-online.de/" },
  eba: {
    key: "comp.src.eba",
    href: () => "https://www.eba.bund.de/DE/Themen/Fahrgastrechte/fahrgastrechte_node.html",
  },
};
const COUNTS: { ok: boolean; title: Key; body: Key }[] = [
  { ok: true, title: "comp2.c.missed", body: "comp2.c.missedSub" },
  { ok: true, title: "comp2.c.canc", body: "comp2.c.cancSub" },
  { ok: true, title: "comp2.c.cheap", body: "comp2.c.cheapSub" },
  { ok: false, title: "comp2.c.known", body: "comp2.c.knownSub" },
  { ok: false, title: "comp2.c.refund", body: "comp2.c.refundSub" },
  { ok: false, title: "comp2.c.small", body: "comp2.c.smallSub" },
];
const CAN: Key[] = [
  "comp2.no.weather",
  "comp2.no.health",
  "comp2.no.track",
  "comp2.no.cable",
  "comp2.no.police",
  "comp2.no.you",
];
const MUST: Key[] = [
  "comp2.yes.strike",
  "comp2.yes.storm",
  "comp2.yes.others",
  "comp2.yes.infra",
  "comp2.yes.works",
];

const ClaimCta = ({ label }: { label: string }) => (
  <a className={s.cta} href={CLAIM_URL} rel="noopener" target="_blank">
    {label}
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d="M8 6h10v10M18 6L6 18" />
    </svg>
  </a>
);

const GuideLinks = ({
  id,
  title,
  guides,
  lang,
  t,
}: {
  id: string;
  title: string;
  guides: typeof COMP_GUIDES;
  lang: Lang;
  t: ReturnType<typeof makeT>;
}) => (
  <section className={s.block} aria-labelledby={id}>
    <h2 id={id} className={s.h2}>
      {title}
    </h2>
    <ul className={s.guideList}>
      {guides.map((g) => (
        <li key={g.id}>
          <Link href={route(lang, "compensation", g.slug[lang])} prefetch={false}>
            <b>{t(`${g.prefix}.navTitle` as Key)}</b>
            <span>{t(`${g.prefix}.navSub` as Key)}</span>
          </Link>
        </li>
      ))}
    </ul>
  </section>
);

const Sources = ({
  keys,
  checked,
  lang,
  t,
}: {
  keys: readonly string[];
  checked: string;
  lang: Lang;
  t: ReturnType<typeof makeT>;
}) => (
  <section className="sec" aria-labelledby="src">
    <h2 id="src">{t("comp.src.title")}</h2>
    <ul className="plain">
      {keys.map((k) => (
        <li key={k}>
          <a href={SOURCE_LINKS[k].href(lang)} className="tl" rel="noopener" target="_blank">
            {t(SOURCE_LINKS[k].key)}
          </a>
        </li>
      ))}
    </ul>
    <p className="note" style={{ marginTop: 12 }}>
      {checked}
    </p>
  </section>
);

export function CompensationPage({ lang }: { lang: Lang }) {
  const t = makeT(lang),
    c = getCompensation(),
    span = spanLabel(c.window.firstMonth, c.window.lastMonth, lang);
  const top = getRoutes()
    .routes.filter((r) => r.rank !== null && c.routes[r.slug])
    .sort((a, b) => (c.routes[b.slug][1] ?? 0) - (c.routes[a.slug][1] ?? 0))
    .slice(0, 8);
  const topMax = Math.max(...top.map((r) => c.routes[r.slug][1] ?? 0), 1),
    months = c.monthly;
  const worst = months.reduce((best, m, i) => ((m.p60 ?? 0) > (months[best].p60 ?? 0) ? i : best), 0);
  const pc = lang === "de" ? "\u00a0%" : "%",
    d120 = Math.round(c.network.p120),
    d60 = Math.max(0, Math.round(c.network.p60) - d120),
    oneIn = Math.round(100 / c.network.p60);
  const compFaq = [
    { q: t("comp2.calc.title"), a: `${t("comp2.rule.aria")} ${t("comp2.rule.note")}` },
    {
      q: t("comp.how.title"),
      a: `${t("comp2.how.1")}: ${t("comp2.how.1Sub")} ${t("comp2.how.2")}: ${t("comp2.how.2Sub")} ${t("comp2.how.3")}: ${t("comp2.how.3Sub")}`,
    },
    {
      q: t("comp2.counts.title"),
      a: `${t("comp2.counts.lead")} ${t("comp2.c.missed")}: ${t("comp2.c.missedSub")} ${t("comp2.c.canc")}: ${t("comp2.c.cancSub")} ${t("comp2.c.cheap")}: ${t("comp2.c.cheapSub")}`,
    },
    {
      q: t("comp2.now.title"),
      a: `${t("comp2.now.20")}: ${t("comp2.now.20Sub")} ${t("comp2.now.60")}: ${t("comp2.now.opt1")} ${t("comp2.now.opt1Sub")} ${t("comp2.now.care")}`,
    },
    {
      q: t("comp2.no.title"),
      a: `${t("comp2.no.lead")} ${t("comp.refuse.cannot")} ${t("comp.refuse.can")} ${t("comp2.no.fine")}`,
    },
  ];
  return (
    <main id="main" className="container page">
      <PageLd
        lang={lang}
        path={route(lang, "compensation")}
        meta={compensationMetadata(lang)}
        name={t("comp2.title")}
        faq={compFaq}
      />
      <div className={s.page}>
        <h1 className={s.h1}>{t("comp2.title")}</h1>
        <p className={s.sub}>{t("comp2.sub")}</p>
        <div className={s.rule} role="img" aria-label={t("comp2.rule.aria")}>
          <div className={s.ruleBar}>
            <div className={s.bz0}>
              <b>0{pc}</b>
              <small>{t("comp2.rule.0")}</small>
            </div>
            <div className={s.bz60}>
              <b>25{pc}</b>
              <small>{t("comp2.rule.60")}</small>
            </div>
            <div className={s.bz120}>
              <b>50{pc}</b>
              <small>{t("comp2.rule.120")}</small>
            </div>
          </div>
          <div className={s.ruleTicks} aria-hidden="true">
            <span style={{ left: 0 }}>{t("comp2.rule.start")}</span>
            <span style={{ left: "33.33%" }}>{t("comp2.unit", { n: 60 })}</span>
            <span style={{ left: "66.67%" }}>{t("comp2.unit", { n: 120 })}</span>
            <span style={{ left: "100%" }}>{t("comp2.rule.more")}</span>
          </div>
        </div>
        <CompCalc lang={lang} />
        <section className={s.block} id="claim" aria-labelledby="c-how">
          <h2 id="c-how" className={s.h2}>
            {t("comp2.how.title")}
          </h2>
          <ol className={s.steps}>
            {([1, 2, 3] as const).map((n) => (
              <li key={n}>
                <span>
                  <b>{t(`comp2.how.${n}` as Key)}</b>
                  <span>{t(`comp2.how.${n}Sub` as Key)}</span>
                </span>
              </li>
            ))}
          </ol>
          <ClaimCta label={t("comp.cta")} />
          <p className={s.formLink}>
            <Link href={route(lang, "compensation", CLAIM_FORM_SLUG[lang])} prefetch={false}>
              {t("cf.link")}
            </Link>{" "}
            {t("cf.sub")}
          </p>
          <p className={s.refused}>
            <b>{t("comp2.how.refused")}</b> {t("comp2.how.refusedSub")}
          </p>
        </section>
        {ALERTS_ACTION ? (
          <AlertSignup action={ALERTS_ACTION} pageKey="compensation" variant="claim" lang={lang} />
        ) : null}
        <section className={s.block} aria-labelledby="c-counts">
          <h2 id="c-counts" className={s.h2}>
            {t("comp2.counts.title")}
          </h2>
          <p className={s.lead}>{t("comp2.counts.lead")}</p>
          <div className={s.trip} role="img" aria-label={t("comp2.trip.aria")}>
            <div className={s.tripLine}>
              <i className={`${s.dot} ${s.solid}`} style={{ left: "6%" }} />
              <i className={s.dot} style={{ left: "50%" }} />
              <span className={s.gap} style={{ left: "66%", width: "28%" }} />
              <i className={`${s.dot} ${s.solid}`} style={{ left: "94%" }} />
            </div>
            <div className={s.tripLabels}>
              <span>
                <b>{t("comp2.trip.start")}</b>
                {t("comp2.trip.startSub")}
              </span>
              <span>
                <b>{t("comp2.trip.change")}</b>
                {t("comp2.trip.changeSub")}
              </span>
              <span>
                <b>{t("comp2.trip.dest")}</b>
                {t("comp2.trip.destSub")}
              </span>
            </div>
          </div>
          <div className={s.split2}>
            {[true, false].map((yes) => (
              <div key={String(yes)}>
                <p className={s.colHead2}>
                  <span aria-hidden="true">{yes ? "✓" : "✕"}</span>{" "}
                  {t(yes ? "comp2.c.yesHead" : "comp2.c.noHead")}
                </p>
                <ul className={s.facts}>
                  {COUNTS.filter((x) => x.ok === yes).map((x) => (
                    <li key={x.title}>
                      <b>{t(x.title)}</b>
                      {t(x.body)}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
        <section className={s.block} aria-labelledby="c-now">
          <h2 id="c-now" className={s.h2}>
            {t("comp2.now.title")}
          </h2>
          <p className={s.lead}>{t("comp2.now.lead")}</p>
          <ol className={s.ladder}>
            <li>
              <span className={s.step}>{t("comp2.unit", { n: 20 })}</span>
              <div>
                <h3>{t("comp2.now.20")}</h3>
                <p>{t("comp2.now.20Sub")}</p>
              </div>
            </li>
            <li>
              <span className={s.step}>{t("comp2.unit", { n: 60 })}</span>
              <div>
                <h3>{t("comp2.now.60")}</h3>
                <div className={s.opts}>
                  {([1, 2, 3] as const).map((n) => (
                    <span key={n}>
                      <b>{t(`comp2.now.opt${n}` as Key)}</b> {t(`comp2.now.opt${n}Sub` as Key)}
                    </span>
                  ))}
                </div>
                <p>{t("comp2.now.care")}</p>
              </div>
            </li>
            <li>
              <span className={s.step}>{t("comp2.unit", { n: 100 })}</span>
              <div>
                <h3>{t("comp2.now.100")}</h3>
                <p>{t("comp2.now.100Sub")}</p>
              </div>
            </li>
          </ol>
        </section>
        <section className={s.block} aria-labelledby="c-no">
          <h2 id="c-no" className={s.h2}>
            {t("comp2.no.title")}
          </h2>
          <p className={s.lead}>{t("comp2.no.lead")}</p>
          <div className={s.split2}>
            <div>
              <p className={s.colHead2}>
                <span aria-hidden="true">€</span>
                {t("comp2.yes.head")}
              </p>
              <ul className={s.facts}>
                {MUST.map((k) => (
                  <li key={k}>{t(k)}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className={s.colHead2}>
                <span aria-hidden="true">✕</span>
                {t("comp2.no.head")}
              </p>
              <ul className={s.facts}>
                {CAN.map((k) => (
                  <li key={k}>{t(k)}</li>
                ))}
              </ul>
            </div>
          </div>
          <p className={s.fine}>{t("comp2.no.fine")}</p>
        </section>
        <section className={s.block} aria-labelledby="c-often">
          <h2 id="c-often" className={s.h2}>
            {t("comp.often.title")}
          </h2>
          <div className={s.often}>
            <p className={s.oneIn}>
              {t("comp2.often.oneIn", { n: oneIn })}
              <small>{t("comp2.often.trains")}</small>
            </p>
            <p>{t("comp2.often.sub", { pct: fmtShare1(c.network.p60, lang), span })}</p>
          </div>
          <div className={s.dots} role="img" aria-label={t("comp2.often.aria", { a: d60 + d120, b: d120 })}>
            {Array.from({ length: 100 }, (_, i) => (
              <i key={i} className={i < d120 ? s.d120 : i < d120 + d60 ? s.d60 : undefined} />
            ))}
          </div>
          <p className={s.legend} aria-hidden="true">
            <span>
              <i style={{ background: "var(--z60)", boxShadow: "inset 0 0 0 1.5px var(--ink)" }} />
              {t("comp.row60")}
            </span>
            <span>
              <i style={{ background: "var(--z120)", boxShadow: "inset 0 0 0 1.5px var(--ink)" }} />
              {t("comp.row120")}
            </span>
          </p>
        </section>
        <div className="folds" style={{ marginTop: 36 }}>
          <details className="fold">
            <summary>
              <span>{t("comp.routes.title")}</span>
            </summary>
            <div className="body">
              <p className="sec-sub" style={{ marginTop: 0 }}>
                {t("comp.routes.sub", { n: fmtInt(getRoutes().params.leagueMinTrips, lang), span })}
              </p>
              <table className="bt">
                <colgroup>
                  <col />
                  <col style={{ width: 70 }} />
                  <col style={{ width: 54 }} />
                </colgroup>
                <tbody>
                  {top.map((r) => {
                    const p = c.routes[r.slug][1] ?? 0;
                    return (
                      <tr key={r.slug} className="tap">
                        <td className="two">
                          <Link href={route(lang, "route", r.slug)} prefetch={false}>
                            <b>
                              <RouteName from={r.from} to={r.to} word={t("route.to")} />
                            </b>
                          </Link>
                        </td>
                        <td className="bar">
                          <span>
                            <i style={{ width: `${(100 * p) / topMax}%`, background: "var(--ink)" }} />
                          </span>
                        </td>
                        <td className="v">{fmtShare(p, lang)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </details>
          <details className="fold">
            <summary>
              <span>{t("comp.months.title")}</span>
            </summary>
            <div className="body">
              <p className="sec-sub" style={{ marginTop: 0 }}>
                {t("comp.months.sub", {
                  worst: monthLabel(months[worst].month, lang),
                  pct: fmtShare1(months[worst].p60 ?? 0, lang),
                })}
              </p>
              <Columns
                items={months.map((m, i) => ({
                  label: monthShort(m.month, lang).charAt(0),
                  value: m.p60,
                  color: i === worst ? "#14161A" : "#9AA0A8",
                }))}
                lang={lang}
                unit="pct"
                ymax={12}
                height={210}
                gap={5}
                label={t("comp.months.aria")}
              />
              <p className="basis" style={{ marginTop: 10 }}>
                {t("comp.basis", { n: fmtInt(c.network.measured, lang), span })}
              </p>
            </div>
          </details>
          <details className="fold">
            <summary>
              <span>{t("comp.tickets.title")}</span>
            </summary>
            <div className="body">
              <ul className="plain">
                {(["comp.tickets.1", "comp.tickets.2", "comp.tickets.3", "comp.tickets.4"] as Key[]).map(
                  (k) => (
                    <li key={k}>{t(k)}</li>
                  ),
                )}
              </ul>
            </div>
          </details>
          <details className="fold">
            <summary>
              <span>{t("comp2.detail.title")}</span>
            </summary>
            <div className="body">
              <ul className="plain">
                {(
                  [
                    "comp.claim.2",
                    "comp.claim.6",
                    "comp.expect.2",
                    "comp.expect.3",
                    "comp.expect.4",
                    "comp.refuse.can",
                    "comp.refuse.cannot",
                    "comp.refuse.db",
                    "comp.refuse.note",
                    "comp.how.1",
                    "comp.how.2",
                    "comp.how.3",
                    "comp.how.5",
                  ] as Key[]
                ).map((k) => (
                  <li key={k}>{t(k)}</li>
                ))}
              </ul>
            </div>
          </details>
        </div>
        <GuideLinks id="c-guides" title={t("cg.more.title")} guides={COMP_GUIDES} lang={lang} t={t} />
        <Sources
          keys={["eu", "db", "dbTerms", "soep", "eba"]}
          checked={t("comp.checked")}
          lang={lang}
          t={t}
        />
      </div>
    </main>
  );
}

export function CompGuidePage({ id, lang }: { id: CompGuideId; lang: Lang }) {
  const t = makeT(lang),
    g = getCompGuideById(id),
    p = g.prefix,
    path = route(lang, "compensation", g.slug[lang]),
    parentPath = route(lang, "compensation");
  const pair = (n: number, pre: string) =>
    Array.from({ length: n }, (_, i) => ({
      title: t(`${p}.${pre}${i + 1}.t` as Key),
      body: t(`${p}.${pre}${i + 1}.b` as Key),
    }));
  const faqs = Array.from({ length: g.faqCount }, (_, i) => ({
    q: t(`${p}.q${i + 1}.q` as Key),
    a: t(`${p}.q${i + 1}.a` as Key),
  }));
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
        <div className={s.factsStrip}>
          {[1, 2, 3].map((n) => (
            <div key={n}>
              <b>{t(`${p}.f${n}.v` as Key)}</b>
              <small>{t(`${p}.f${n}.l` as Key)}</small>
            </div>
          ))}
        </div>
        <section className={s.block} aria-label={`${t("cg.yesHead")} / ${t("cg.noHead")}`}>
          <div className={s.split2}>
            <div>
              <p className={s.colHead2}>
                <span aria-hidden="true">✓</span> {t("cg.yesHead")}
              </p>
              <ul className={s.facts}>
                {pair(g.yesCount, "y").map((x) => (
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
                {pair(g.noCount, "n").map((x) => (
                  <li key={x.title}>
                    <b>{x.title}</b>
                    {x.body}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
        <section className={s.block} aria-labelledby="cg-steps">
          <h2 id="cg-steps" className={s.h2}>
            {t("cg.stepsTitle")}
          </h2>
          <ol className={s.steps}>
            {pair(g.stepsCount, "s").map((st) => (
              <li key={st.title}>
                <span>
                  <b>{st.title}</b>
                  <span>{st.body}</span>
                </span>
              </li>
            ))}
          </ol>
          <ClaimCta label={t("comp.cta")} />
          <p className={s.formLink}>
            <Link href={route(lang, "compensation", CLAIM_FORM_SLUG[lang])} prefetch={false}>
              {t("cf.link")}
            </Link>{" "}
            {t("cf.sub")}
          </p>
          <p>
            <Link href={parentPath} className={s.calcCta} prefetch={false}>
              {t("cg.calcLink")} <Arrow />
            </Link>
          </p>
          {id === "deutschlandticket" ? (
            <p style={{ marginTop: 0 }}>
              <Link href={route(lang, "dticket")} className={s.calcCta} prefetch={false}>
                {t("dt.guideLink")} <Arrow />
              </Link>
            </p>
          ) : null}
        </section>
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
        <GuideLinks
          id="cg-other"
          title={t("cg.other.title")}
          guides={COMP_GUIDES.filter((x) => x.id !== id)}
          lang={lang}
          t={t}
        />
        <Sources keys={g.sources} checked={t("cg.checked")} lang={lang} t={t} />
      </div>
    </main>
  );
}
