import Link from "next/link";
import type { Stats } from "@/lib/types";
import { fmt1, fmtInt, fmtShare1, monthLong, spanLabel } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { getMonthly } from "@/lib/data";
import { getLatestMonthSlug, getMonthReport } from "@/lib/months";
import { absoluteUrl, ogImagePath } from "@/lib/site";
import { makeT } from "@/lib/t";
import { Arrow } from "../Arrow";
import { Figure } from "../Figure";
import { Rich } from "../Rich";
import { ShareButton } from "../ShareButton";
import { PageLd } from "../PageLd";
import { recapMetadata } from "@/lib/seo";

export function RecapPage({ stats, lang }: { stats: Stats; lang: Lang }) {
  const t = makeT(lang);
  const { recap, window: w } = stats;
  const ld = recap.longDistance;
  const reg = recap.regional;
  const span = spanLabel(w.firstMonth, w.lastMonth, lang);
  const shareText = t("recap.shareText", { span, avg: fmt1(ld.avgDelayMin, lang), late: fmtShare1(ld.latePct, lang), canc: fmtShare1(ld.cancelledPct, lang) });
  const latestMonth = getMonthReport(getLatestMonthSlug());
  const series = getMonthly().series.longDistance.filter((m) => w.months.includes(m.month));
  const worstM = series.reduce((a, b) => (b.avgDelayMin > a.avgDelayMin ? b : a));
  const bestM = series.reduce((a, b) => (b.avgDelayMin < a.avgDelayMin ? b : a));
  const faq = [
    {
      q: t("recap.faq.q1"),
      a: t("recap.faq.a1", { avg: fmt1(ld.avgDelayMin, lang), span, late: fmtShare1(ld.latePct, lang), late60: fmtShare1(ld.late60Pct, lang), canc: fmtShare1(ld.cancelledPct, lang), ravg: fmt1(reg.avgDelayMin, lang) }),
    },
    { q: t("recap.faq.q2"), a: t("recap.faq.a2", { p6: fmtShare1(100 - ld.late6Pct, lang), span }) },
    {
      q: t("recap.faq.q3"),
      a: t("recap.faq.a3", { worst: monthLong(worstM.month, lang), wavg: fmt1(worstM.avgDelayMin, lang), best: monthLong(bestM.month, lang), bavg: fmt1(bestM.avgDelayMin, lang) }),
    },
  ];

  return (
    <main id="main" className="container page">
      <PageLd lang={lang} path={route(lang, "recap")} meta={recapMetadata(lang)} name={t("recap.title")} faq={faq} />
      <p className="basis" style={{ marginTop: 18, fontWeight: 600, color: "var(--ink-2)", fontSize: 15 }}>
        {t("recap.kicker", { span, n: w.monthCount })}
      </p>
      <h1 className="h1" style={{ marginTop: 2 }}>
        {t("recap.title")}
      </h1>
      <p className="lead" style={{ marginTop: 8, fontSize: 16 }}>
        {t("recap.lede", { measured: fmtInt(ld.measured, lang), runs: fmtInt(ld.runs, lang) })}
      </p>

      <div className="two-col">
        <div className="main">
          <Figure avg={ld.avgDelayMin} pct={ld.latePct} pct6={ld.late6Pct} lang={lang} sentence={<Rich text={t("fig.home")} />} basis={t("home.basis", { trips: fmtInt(ld.measured, lang), span })} />
        </div>
        <div className="aside">
          <section className="sec" aria-labelledby="facts">
            <h2 id="facts">{t("recap.facts")}</h2>
            <dl className="plain">
              <div>
                <dt>{t("recap.fact.avg")}</dt>
                <dd>
                  {fmt1(ld.avgDelayMin, lang)} {t("unit.min")}
                </dd>
              </div>
              <div>
                <dt>{t("recap.fact.late60")}</dt>
                <dd>{fmtShare1(ld.late60Pct, lang)}</dd>
              </div>
              <div>
                <dt>{t("recap.fact.canc")}</dt>
                <dd>{fmtShare1(ld.cancelledPct, lang)}</dd>
              </div>
            </dl>
            <p className="note" style={{ marginTop: 12 }}>
              {t("recap.regional", { avg: fmt1(reg.avgDelayMin, lang), late: fmtShare1(reg.latePct, lang), canc: fmtShare1(reg.cancelledPct, lang) })}
            </p>
          </section>
        </div>
      </div>

      <div className="actions">
        <ShareButton lang={lang} title={`Zugmonitor: ${span}`} text={shareText} url={absoluteUrl(route(lang, "recap"))} label={t("recap.share")} image={ogImagePath(w.lastMonth, "recap-tall", lang)} filename="zugmonitor-recap" />
      </div>

      <Link href={route(lang, "month", latestMonth.month)} className="rowlink" prefetch={false} style={{ marginTop: 18, borderTop: "1px solid var(--rule)", borderBottom: "1px solid var(--rule)" }}>
        <span>
          {t("month.latestLink", { month: monthLong(latestMonth.month, lang) })}
          <small>
            {t("month.latestSub", {
              avg: fmt1(latestMonth.longDistance.avgDelayMin, lang),
              canc: fmtShare1(latestMonth.longDistance.fullCancelPct, lang),
            })}
          </small>
        </span>
      </Link>

      <section className="sec" aria-labelledby="how">
        <h2 id="how">{t("recap.how")}</h2>
        <p className="sec-sub">{t("recap.howText", { n: w.monthCount, span, late: stats.params.lateMinutes })}</p>
        <p className="sec-sub">
          <Rich text={t("recap.links", { home: absoluteUrl(route(lang, "home")), ranking: absoluteUrl(route(lang, "ranking")) })} />
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px 20px", marginTop: 12 }}>
          <Link href={route(lang, "months")} className="more" prefetch={false}>
            {t("months.link")} <Arrow />
          </Link>
          <Link href={route(lang, "home")} className="more" prefetch={false}>
            {t("more.next")} <Arrow />
          </Link>
        </div>
      </section>

      <section className="sec" aria-labelledby="recap-faq">
        <h2 id="recap-faq">{t("recap.faq.title")}</h2>
        <div className="folds" style={{ marginTop: 14 }}>
          {faq.map((f) => (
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
    </main>
  );
}
