import Link from "next/link";
import type { Category, UnitSummary } from "@/lib/types";
import { getAllTrainSlugs, getRoutes, getStats } from "@/lib/data";
import { delayColor } from "@/lib/colors";
import { fmt1, fmtInt, spanLabel } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { absoluteUrl, unitHref } from "@/lib/site";
import { makeT } from "@/lib/t";
import { shortStation } from "@/lib/routeSlug";
import { rankingMetadata } from "@/lib/seo";
import { Arrow } from "../Arrow";
import { Rich } from "../Rich";
import { RouteText } from "../RouteText";
import { RouteRanking, Tabs } from "../Tabs";
import { PageLd } from "../PageLd";

function UnitTable({
  list,
  lang,
  category,
  start = 0,
  head = true,
}: {
  list: UnitSummary[];
  lang: Lang;
  category: Category;
  start?: number;
  head?: boolean;
}) {
  const t = makeT(lang),
    top = Math.max(...list.map((u) => u.minutes.avg), 1);
  return (
    <table className="bt">
      <colgroup>
        <col style={{ width: 28 }} />
        <col />
        <col style={{ width: 56 }} />
        <col style={{ width: 62 }} />
      </colgroup>
      {head ? (
        <thead>
          <tr>
            <th />
            <th>{t(category === "longDistance" ? "rank.th.train" : "rank.th.line")}</th>
            <th />
            <th className="r">{t("rank.th.avg")}</th>
          </tr>
        </thead>
      ) : null}
      <tbody>
        {list.map((u, i) => (
          <tr key={u.slug} className="tap">
            <td className="rk">{start + i + 1}</td>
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
                <i
                  style={{
                    width: `${Math.max(2, (100 * u.minutes.avg) / top)}%`,
                    background: delayColor(u.minutes.avg),
                  }}
                />
              </span>
            </td>
            <td className="v">{t("rank.avg", { x: fmt1(u.minutes.avg, lang) })}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function RankingPage({ lang }: { lang: Lang }) {
  const t = makeT(lang),
    stats = getStats(),
    w = stats.window,
    data = getRoutes();
  const league = data.routes
    .filter((r) => r.rank !== null)
    .sort((a, b) => (a.rank as number) - (b.rank as number));
  const trains = stats.rankings.longDistance.minutes.slice(0, 10),
    lines = stats.rankings.regional.minutes.slice(0, 10);
  // Every regional line with a page (both rankings), worst first: the rest go in a closed list under the top 10.
  const allLines = [
    ...new Map(
      [...stats.rankings.regional.minutes, ...stats.rankings.regional.percent].map((u) => [u.slug, u]),
    ).values(),
  ].sort((a, b) => b.minutes.avg - a.minutes.avg);
  const t1 = trains[0],
    r1 = league[0],
    l1 = lines[0];
  const answer = t("rank.answer", {
    span: spanLabel(w.firstMonth, w.lastMonth, lang),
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
  return (
    <main id="main" className="container page">
      <PageLd
        lang={lang}
        path={route(lang, "ranking")}
        meta={rankingMetadata(lang)}
        name={t("rank.title")}
        kind="CollectionPage"
      />
      <div style={{ maxWidth: 720 }}>
        <h1 className="h1" style={{ marginTop: 20 }}>
          {t("rank.title")}
        </h1>
        <p className="lead" style={{ marginTop: 8 }}>
          <Rich text={answer} />
        </p>
        <Tabs
          ids={["routes", "trains", "lines"]}
          labels={[t("rank.jump.routes"), t("rank.tab.trains"), t("rank.tab.lines")]}
          label={t("rank.jump")}
        >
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
            <Link href={route(lang, "flixtrain")} className="more" style={{ display: "flex" }} prefetch={false}>
              {t("flx.dirLink")} <Arrow />
            </Link>
          </section>
          <section className="blk" aria-labelledby="lines-h" style={{ marginTop: 20 }}>
            <h2 id="lines-h">{t("rank.lines.title")}</h2>
            <UnitTable list={lines} lang={lang} category="regional" />
            {allLines.length > lines.length ? (
              <details className="disc" style={{ marginTop: 10 }}>
                <summary>{t("rank.lines.all", { n: allLines.length })}</summary>
                <UnitTable
                  list={allLines.filter((u) => !lines.some((x) => x.slug === u.slug))}
                  lang={lang}
                  category="regional"
                  start={lines.length}
                  head={false}
                />
              </details>
            ) : null}
          </section>
        </Tabs>
      </div>
    </main>
  );
}
