import Link from "next/link";
import type { CrossBorderRoute } from "@/lib/crossBorderRoutes";
import { delayColor } from "@/lib/colors";
import { getStats } from "@/lib/data";
import { fmt1, fmtDuration, fmtInt, spanLabel } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { clock } from "@/lib/routeSearch";
import { crossBorderRouteMetadata } from "@/lib/seo";
import { getStationSlugMap } from "@/lib/stations";
import { makeT } from "@/lib/t";
import { Arrow, RouteName } from "../Arrow";
import { Figure } from "../Figure";
import { PageLd } from "../PageLd";
import { RememberPage, StickyTitle } from "../PageTools";
import { Rich } from "../Rich";

/**
 * Static page for a curated cross-border corridor (e.g. Frankfurt Hbf -> Amsterdam Centraal,
 * Köln Hbf -> Bruxelles Midi, Frankfurt Hbf -> Zürich HB, München Hbf -> Wien Hbf).
 * Shows real arrival delay history at the destination when available (DB / RdT / Infrabel / SBB)
 * and links every direct train straight into its `?on=&off=` leg view.
 */
export function CrossBorderRoutePage({ r, lang }: { r: CrossBorderRoute; lang: Lang }) {
  const t = makeT(lang);
  const w = getStats().window;
  const span = r.sourceSpan ? spanLabel(r.sourceSpan.firstMonth, r.sourceSpan.lastMonth, lang) : spanLabel(w.firstMonth, w.lastMonth, lang);
  const path = route(lang, "route", r.slug);
  const hasHist = r.avg !== null && r.late !== null && r.measured > 0;
  const stationSlugs = getStationSlugMap();
  const fromStationSlug = r.fromCc === null ? stationSlugs.get(r.from) ?? null : null;
  const toStationSlug = r.toCc === null ? stationSlugs.get(r.to) ?? null : null;
  const stickyVal = hasHist ? t("list.avg", { x: fmt1(r.avg!, lang) }) : `${r.trains.length}`;

  return (
    <main id="main" className="container page">
      <PageLd
        lang={lang}
        path={path}
        meta={crossBorderRouteMetadata(r, lang)}
        name={`${r.from} → ${r.to}`}
        trail={[
          { name: t("nav.ranking"), path: route(lang, "ranking") },
          { name: t("routes.title"), path: route(lang, "routes") },
        ]}
      />
      <RememberPage
        lang={lang}
        item={{
          href: path,
          title: `${r.from} → ${r.to}`,
          sub: t("route.kicker"),
          value: hasHist ? t("list.avg", { x: fmt1(r.avg!, lang) }) : "",
        }}
      />
      <StickyTitle title={`${r.from} → ${r.to}`} value={stickyVal} />
      <Link href={route(lang, "routes")} className="back" prefetch={false}>
        <Arrow back /> {t("route.back")}
      </Link>

      <div className="two-col">
        <div className="main">
          <div className="titlerow">
            <h1 className="h1">
              <RouteName from={r.from} to={r.to} word={t("route.to")} />
            </h1>
          </div>

          {hasHist ? (
            <Figure
              avg={r.avg!}
              pct={r.late!}
              pct6={null}
              lang={lang}
              sentence={<Rich text={t("fig.route", { to: r.to })} />}
              basis={t("cb.basis", { trips: fmtInt(r.measured, lang), to: r.to, source: r.sourceName ?? "Deutsche Bahn", span })}
            />
          ) : (
            <p className="note" style={{ marginTop: 12 }}>
              {t("cb.noHist", { to: r.to })}
            </p>
          )}

          <section className="blk" aria-labelledby="cb-trains">
            <h2 id="cb-trains">{t("route.trains.heading")}</h2>
            <p className="basis" style={{ marginTop: 4, marginBottom: 10 }}>
              {t("cb.trainsSub", { from: r.from, to: r.to })}
            </p>
            <table className="tt">
              <colgroup>
                <col style={{ width: 96 }} />
                <col />
                <col style={{ width: 78 }} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">{t("route.th.dep")}</th>
                  <th scope="col">{t("route.th.train")}</th>
                  <th scope="col" className="num" style={{ textAlign: "right" }}>
                    {t("route.th.late")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {r.trains.map((tr) => {
                  const href = tr.slug
                    ? `${route(lang, "train", tr.slug)}?${new URLSearchParams({ on: r.fromFull, off: r.toFull }).toString()}`
                    : `${route(lang, "home")}?${new URLSearchParams({ q: tr.name, on: r.fromFull, off: r.toFull }).toString()}`;
                  const col = tr.avg !== null ? delayColor(tr.avg) : undefined;
                  return (
                    <tr key={tr.name} className="tap">
                      <td className="num">
                        <Link href={href} prefetch={false}>
                          <b>{clock(tr.dep)}</b>
                          <span className="tt-sub">{clock(tr.arr)}</span>
                        </Link>
                      </td>
                      <td>
                        <Link href={href} prefetch={false}>
                          <b>{tr.name}</b>
                          <span className="tt-sub">{fmtDuration(tr.durMin, lang)}</span>
                        </Link>
                      </td>
                      <td className="num" style={{ textAlign: "right", color: col }}>
                        <Link href={href} prefetch={false}>
                          {tr.avg !== null ? (
                            <b>{t("list.avg", { x: fmt1(Math.max(0, tr.avg), lang) })}</b>
                          ) : (
                            <span className="tt-sub">–</span>
                          )}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </div>

        <div className="aside">
          <div className="folds" style={{ marginTop: 18 }}>
            {r.reverseSlug ? (
              <Link href={route(lang, "route", r.reverseSlug)} className="rowlink" prefetch={false}>
                <span>{t("route.reverse", { to: r.to, from: r.from })}</span>
              </Link>
            ) : null}
            {fromStationSlug ? (
              <Link href={route(lang, "station", fromStationSlug)} className="rowlink" prefetch={false}>
                <span>{t("station.from.title", { name: r.from })}</span>
              </Link>
            ) : null}
            {toStationSlug ? (
              <Link href={route(lang, "station", toStationSlug)} className="rowlink" prefetch={false}>
                <span>{t("station.to.title", { name: r.to })}</span>
              </Link>
            ) : null}
            <Link href={route(lang, "change")} className="rowlink" prefetch={false}>
              <span>{t("nav.change")}</span>
            </Link>
            <Link href={route(lang, "compensation")} className="rowlink" prefetch={false}>
              <span>{t("route.hourLink")}</span>
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
