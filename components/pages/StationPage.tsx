import Link from "next/link";
import { getCrossBorderRoutesForStation } from "@/lib/crossBorderRoutes";
import { getAllTrainSlugs, getStats, getTrainsForStation } from "@/lib/data";
import { fmt1, fmtInt, spanLabel } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { stationMetadata } from "@/lib/seo";
import type { StationPageData } from "@/lib/stations";
import type { RouteEntry } from "@/lib/types";
import { makeT } from "@/lib/t";
import { Arrow, RouteName } from "../Arrow";
import { PageLd } from "../PageLd";
import { RememberPage, StickyTitle } from "../PageTools";
import { Rich } from "../Rich";
import { RouteList } from "../RouteList";
import { StationLiveBoard } from "../StationLiveBoard";

const INITIAL_ROUTES = 10;

function StationRoutes({ rows, lang, t }: { rows: RouteEntry[]; lang: Lang; t: ReturnType<typeof makeT> }) {
  const head = rows.slice(0, INITIAL_ROUTES);
  const rest = rows.slice(INITIAL_ROUTES);
  return (
    <>
      <RouteList rows={head} lang={lang} />
      {rest.length > 0 ? (
        <details className="fold" style={{ marginTop: 10 }}>
          <summary>
            <span>{t("station.showAll", { n: fmtInt(rest.length, lang) })}</span>
          </summary>
          <div className="body">
            <RouteList rows={rest} lang={lang} />
          </div>
        </details>
      ) : null}
    </>
  );
}

/** Static hub page for a major German rail station: arrival delay average, live long-distance departures, routes and connections. */
export function StationPage({ st, lang }: { st: StationPageData; lang: Lang }) {
  const t = makeT(lang);
  const w = getStats().window;
  const span = spanLabel(w.firstMonth, w.lastMonth, lang);
  const path = route(lang, "station", st.slug);
  const stationTrains = getTrainsForStation(st.name, 12);
  const cbRoutes = getCrossBorderRoutesForStation(st.name);
  const allTrainCount = getAllTrainSlugs().length;

  return (
    <main id="main" className="container page">
      <PageLd lang={lang} path={path} meta={stationMetadata(st, lang)} name={st.name} trail={[{ name: t("nav.network"), path: route(lang, "network") }]} />
      <RememberPage lang={lang} item={{ href: path, title: st.name, sub: t("station.kicker"), value: t("list.avg", { x: fmt1(st.avg, lang) }) }} />
      <StickyTitle title={st.name} value={t("list.avg", { x: fmt1(st.avg, lang) })} />
      <Link href={route(lang, "network")} className="back" prefetch={false}>
        <Arrow back /> {t("station.back")}
      </Link>

      <div className="two-col">
        <div className="main">
          <div className="titlerow">
            <h1 className="h1">{st.name}</h1>
          </div>

          <div className="fig">
            <div className="figrow">
              <span className="big num">
                {Math.max(0, Math.round(st.avg))}
                <span className="u">{t("unit.min")}</span>
              </span>
              <p className="figtext">
                <Rich text={t("station.fig", { name: st.name })} />
              </p>
            </div>
            <p className="basis" style={{ marginTop: 8 }}>
              {t("station.basis", { arrivals: fmtInt(st.arrivals, lang), span })}
            </p>
          </div>

          {st.hasLive ? <StationLiveBoard station={st.name} lang={lang} /> : null}

          {st.fromRoutes.length > 0 ? (
            <section className="blk" aria-labelledby="station-from">
              <h2 id="station-from">{t("station.from.title", { name: st.name })}</h2>
              <StationRoutes rows={st.fromRoutes} lang={lang} t={t} />
            </section>
          ) : null}
        </div>

        <div className="aside">
          {st.toRoutes.length > 0 ? (
            <section className="blk" aria-labelledby="station-to">
              <h2 id="station-to">{t("station.to.title", { name: st.name })}</h2>
              <StationRoutes rows={st.toRoutes} lang={lang} t={t} />
            </section>
          ) : null}

          {cbRoutes.length > 0 ? (
            <section className="blk" aria-labelledby="station-cb">
              <h2 id="station-cb">{t("station.cb.title", { name: st.name })}</h2>
              <table className="bt">
                <colgroup>
                  <col />
                  <col style={{ width: 92 }} />
                </colgroup>
                <tbody>
                  {cbRoutes.map((r) => (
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
            </section>
          ) : null}

          {stationTrains.length > 0 ? (
            <section className="blk" aria-labelledby="station-trains">
              <h2 id="station-trains">{t("station.trains.title", { name: st.name })}</h2>
              <table className="bt">
                <colgroup>
                  <col />
                  <col style={{ width: 92 }} />
                </colgroup>
                <tbody>
                  {stationTrains.map((tr) => (
                    <tr key={tr.slug} className="tap">
                      <td className="two">
                        <Link href={route(lang, "train", tr.slug)} prefetch={false}>
                          <b>{tr.name}</b>
                          <span>
                            {tr.origin} <Arrow /> {tr.dest}
                          </span>
                        </Link>
                      </td>
                      <td className="v">{tr.avg !== null ? t("list.avg", { x: fmt1(tr.avg, lang) }) : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Link href={route(lang, "trains")} className="more" prefetch={false}>
                {t("trains.link", { n: fmtInt(allTrainCount, lang) })} <Arrow />
              </Link>
            </section>
          ) : null}

          <div className="folds" style={{ marginTop: 18 }}>
            {st.connName ? (
              <Link href={`${route(lang, "change")}?s=${encodeURIComponent(st.connName)}#typical`} className="rowlink" prefetch={false}>
                <span>{t("station.change", { name: st.name })}</span>
              </Link>
            ) : null}
            <Link href={route(lang, "routes")} className="rowlink" prefetch={false}>
              <span>{t("route.rankings")}</span>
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
