import Link from "next/link";
import type { Category, UnitSummary } from "@/lib/types";
import { getAllTrainSlugs, getRoutes, getStats } from "@/lib/data";
import { delayColor, lateShareColor } from "@/lib/colors";
import { fmt1, fmtInt, fmtShare, spanLabel } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { absoluteUrl, unitHref } from "@/lib/site";
import { makeT } from "@/lib/t";
import { Arrow, RouteName } from "../Arrow";
import { Rich } from "../Rich";
import { shortStation } from "@/lib/routeSlug";
import { RouteText } from "../RouteText";
import { Tabs } from "../Tabs";
import { RouteRanking } from "../RouteRanking";
import { PageLd } from "../PageLd";
import { rankingMetadata } from "@/lib/seo";

function UnitTable({ list, lang, category }: { list: UnitSummary[]; lang: Lang; category: Category }) {
  const t = makeT(lang);
  const top = Math.max(...list.map((u) => u.minutes.avg), 1);
  return (
    <table className="bt">
      <colgroup>
        <col style={{ width: 28 }} />
        <col />
        <col style={{ width: 56 }} />
        <col style={{ width: 62 }} />
      </colgroup>
      <thead>
        <tr>
          <th />
          <th>{t(category === "longDistance" ? "rank.th.train" : "rank.th.line")}</th>
          <th />
          <th className="r">{t("rank.th.avg")}</th>
        </tr>
      </thead>
      <tbody>
        {list.map((u, i) => (
          <tr key={u.slug} className="tap">
            <td className="rk">{i + 1}</td>
            <td className="two">
              <Link href={unitHref(u, lang)} prefetch={false}>
                <b>{u.name}</b>
                <span>
                  <RouteText unit={u} lang={lang} />
                </span>
              </Link>
            </td>
            <td className="bar">
              <span>
                <i style={{ width: `${Math.max(2, (100 * u.minutes.avg) / top)}%`, background: delayColor(u.minutes.avg) }} />
              </span>
            </td>
            <td className="v">{t("rank.avg", { x: fmt1(u.minutes.avg, lang) })}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Rankings: one page, three tables. Routes first (people ask about trips), then long-distance trains, then regional lines.
 * The full list of every route has its own page behind a link.
 */
export function RankingPage({ lang }: { lang: Lang }) {
  const t = makeT(lang);
  const stats = getStats();
  const w = stats.window;
  const data = getRoutes();
  const league = data.routes.filter((r) => r.rank !== null).sort((a, b) => (a.rank as number) - (b.rank as number));
  const worst = league.slice(0, 10);
  const trains = stats.rankings.longDistance.minutes.slice(0, 10);
  const lines = stats.rankings.regional.minutes.slice(0, 10);
  const span = spanLabel(w.firstMonth, w.lastMonth, lang);
  const [t1, t2, t3] = trains;
  const r1 = worst[0];
  const l1 = lines[0];
  const p = stats.params;
  const answer = t("rank.answer", {
    span,
    train: t1.name,
    trainUrl: absoluteUrl(unitHref(t1, lang)),
    from: shortStation(t1.origin),
    to: shortStation(t1.dest),
    avg: fmt1(t1.minutes.avg, lang),
    rfrom: shortStation(r1.from),
    rto: shortStation(r1.to),
    routeUrl: absoluteUrl(route(lang, "route", r1.slug)),
    ravg: fmt1(r1.avg, lang),
    line: l1.name,
    lineUrl: absoluteUrl(unitHref(l1, lang)),
    lavg: fmt1(l1.minutes.avg, lang),
  });
  const faq = [
    {
      q: t("rank.faq.q1"),
      a: t("rank.faq.a1", { train: t1.name, from: shortStation(t1.origin), to: shortStation(t1.dest), avg: fmt1(t1.minutes.avg, lang), span, t2: t2.name, a2: fmt1(t2.minutes.avg, lang), t3: t3.name, a3: fmt1(t3.minutes.avg, lang) }),
    },
    { q: t("rank.faq.q2"), a: t("rank.faq.a2", { from: shortStation(r1.from), to: shortStation(r1.to), avg: fmt1(r1.avg, lang), late: fmtShare(r1.late, lang), span }) },
    { q: t("rank.faq.q3"), a: t("rank.faq.a3", { line: l1.name, from: shortStation(l1.origin), to: shortStation(l1.dest), avg: fmt1(l1.minutes.avg, lang), span }) },
    {
      q: t("rank.faq.q4"),
      a: t("rank.faq.a4", { n: w.monthCount, span, runs: fmtInt(p.minRunsForPool, lang), lineRuns: fmtInt(p.minRunsForLinePool, lang), trips: fmtInt(data.params.leagueMinTrips, lang) }),
    },
  ];

  return (
    <main id="main" className="container page">
      <PageLd lang={lang} path={route(lang, "ranking")} meta={rankingMetadata(lang)} name={t("rank.title")} kind="CollectionPage" faq={faq} />
      <div style={{ maxWidth: 720 }}>
      <h1 className="h1" style={{ marginTop: 20 }}>
        {t("rank.title")}
      </h1>
      <p className="lead" style={{ marginTop: 8 }}>
        {t("rank.lead")} {span}.
      </p>
      <p className="sec-sub" style={{ marginTop: 10 }}>
        <Rich text={answer} />
      </p>
      <Tabs ids={["routes", "trains", "lines"]} labels={[t("rank.jump.routes"), t("rank.tab.trains"), t("rank.tab.lines")]} label={t("rank.jump")}>
        <section className="blk" aria-labelledby="routes-h" style={{ marginTop: 20 }}>
          <h2 id="routes-h">{t("rank.avg.title")}</h2>
          <RouteRanking league={league} lang={lang} />
          <Link href={route(lang, "routes")} className="more" prefetch={false}>
            {t("routes.all", { n: data.routes.length })} <Arrow />
          </Link>
        </section>
        <section className="blk" aria-labelledby="trains-h" style={{ marginTop: 20 }}>
          <h2 id="trains-h">{t("rank.trains.title")}</h2>
          <UnitTable list={trains} lang={lang} category="longDistance" />
          <Link href={route(lang, "trains")} className="more" prefetch={false}>
            {t("trains.link", { n: fmtInt(getAllTrainSlugs().length, lang) })} <Arrow />
          </Link>
        </section>
        <section className="blk" aria-labelledby="lines-h" style={{ marginTop: 20 }}>
          <h2 id="lines-h">{t("rank.lines.title")}</h2>
          <UnitTable list={lines} lang={lang} category="regional" />
        </section>
      </Tabs>
      <section className="sec" aria-labelledby="rank-faq">
        <h2 id="rank-faq">{t("rank.faq.title")}</h2>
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
      </div>
    </main>
  );
}
