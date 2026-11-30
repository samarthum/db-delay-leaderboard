import Link from "next/link";
import type { RouteEntry } from "@/lib/types";
import { getCrossBorderRoutes, type CrossBorderRoute } from "@/lib/crossBorderRoutes";
import { getAllTrainSlugs, getRoutes } from "@/lib/data";
import { fmt1, fmtInt, spanLabel } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { absoluteUrl, routeImagePath } from "@/lib/site";
import { makeT } from "@/lib/t";
import { Arrow, RouteName } from "../Arrow";
import { RouteList } from "../RouteList";
import { ShareButton } from "../ShareButton";
import { PageLd } from "../PageLd";
import { routesMetadata } from "@/lib/seo";

function RouteRows({ rows, lang, ranked }: { rows: RouteEntry[]; lang: Lang; ranked?: boolean; db?: boolean }) {
  return <RouteList rows={rows} lang={lang} rank={ranked} />;
}

function CrossBorderRows({ rows, lang, t }: { rows: CrossBorderRoute[]; lang: Lang; t: ReturnType<typeof makeT> }) {
  return (
    <table className="bt">
      <colgroup>
        <col />
        <col style={{ width: 92 }} />
      </colgroup>
      <tbody>
        {rows.map((r) => (
          <tr key={r.slug} className="tap">
            <td className="two">
              <Link href={route(lang, "route", r.slug)} prefetch={false}>
                <b>
                  <RouteName from={r.from} to={r.to} word={t("route.to")} />
                </b>
              </Link>
            </td>
            <td className="v">{r.avg !== null ? t("list.avg", { x: fmt1(r.avg, lang) }) : `${r.trains.length}`}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Every route that has a page: the ones late most often, the ones closest to the timetable, cross-border corridors, and the whole list A to Z. */
export function RoutesPage({ lang }: { lang: Lang }) {
  const t = makeT(lang);
  const data = getRoutes();
  const span = spanLabel(data.window.firstMonth, data.window.lastMonth, lang);
  const league = data.routes.filter((r) => r.rank !== null).sort((a, b) => b.avg - a.avg);
  const worst = league.slice(0, 10);
  const best = league.slice(-5).reverse();
  const all = [...data.routes].sort((a, b) => a.from.localeCompare(b.from, "de") || a.to.localeCompare(b.to, "de"));
  const cb = getCrossBorderRoutes();
  const cbTop = cb.slice(0, 10);
  const cbRest = cb.slice(10);
  const trainCount = getAllTrainSlugs().length;
  const top = worst[0];
  const bottom = best[0];
  const shareText = t("routes.shareText", { from: top.from, to: top.to, pct: fmt1(top.avg, lang), bestFrom: bottom.from, bestTo: bottom.to, bestPct: fmt1(bottom.avg, lang) });

  return (
    <main id="main" className="container page">
      <PageLd lang={lang} path={route(lang, "routes")} meta={routesMetadata(lang)} name={t("routes.title")} kind="CollectionPage" trail={[{ name: t("nav.ranking"), path: route(lang, "ranking") }]} />
      <Link href={route(lang, "ranking")} className="back" prefetch={false}>
        <Arrow back /> {t("rank.title")}
      </Link>
      <h1 className="h1" style={{ marginTop: 4 }}>
        {t("routes.title")}
      </h1>
      <p className="lead" style={{ marginTop: 8 }}>
        {t("routes.sub", { n: league.length, span })}
      </p>
      <div className="actions">
        <ShareButton lang={lang} title={`${t("routes.title")} · Zugmonitor`} text={shareText} url={absoluteUrl(route(lang, "routes"))} label={t("routes.share")} image={routeImagePath(data.window.lastMonth, "ranking-portrait", lang)} filename="zugmonitor-routes" />
      </div>

      <div className="two-col wide">
        <div className="main">
          <section className="sec" aria-labelledby="worst">
            <h2 id="worst">{t("routes.latest")}</h2>
            <RouteRows rows={worst} lang={lang} ranked db />
          </section>
        </div>
        <div className="aside">
          <section className="sec" aria-labelledby="best">
            <h2 id="best">{t("routes.best")}</h2>
            <RouteRows rows={best} lang={lang} />
          </section>
        </div>
      </div>

      {cb.length > 0 ? (
        <section className="sec" aria-labelledby="cb" style={{ maxWidth: 720 }}>
          <h2 id="cb">{t("routes.crossBorder", { n: fmtInt(cb.length, lang) })}</h2>
          <CrossBorderRows rows={cbTop} lang={lang} t={t} />
          {cbRest.length > 0 ? (
            <details className="disc" style={{ marginTop: 10 }}>
              <summary>{t("routes.crossBorder", { n: fmtInt(cb.length, lang) })}</summary>
              <CrossBorderRows rows={cbRest} lang={lang} t={t} />
            </details>
          ) : null}
        </section>
      ) : null}

      <section className="sec" aria-labelledby="all">
        <h2 id="all">{t("routes.all", { n: all.length })}</h2>
        <details className="disc">
          <summary>{t("routes.all", { n: all.length })}</summary>
          <RouteRows rows={all} lang={lang} />
        </details>
        <p style={{ marginTop: 16 }}>
          <Link href={route(lang, "trains")} className="more" prefetch={false}>
            {t("trains.link", { n: fmtInt(trainCount, lang) })} <Arrow />
          </Link>
        </p>
      </section>
    </main>
  );
}
