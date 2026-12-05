import Link from "next/link";
import type { RouteEntry } from "@/lib/types";
import type { CrossBorderRoute } from "@/lib/crossBorderRoutes";
import {
  getFullStationName,
  getReverseRoute,
  getRouteCompensation,
  getRoutes,
  getStats,
  getTrainSlugMap,
  hasTrainStopsPair,
} from "@/lib/data";
import { getStationBySlug, getStationSlugMap } from "@/lib/stations";
import { delayColor } from "@/lib/colors";
import { fmt1, fmtDuration, fmtInt, fmtShare1, spanLabel } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { absoluteUrl, routeImagePath } from "@/lib/site";
import { makeT } from "@/lib/t";
import { tripQuery } from "@/lib/trip";
import { clock } from "@/lib/routeSearch";
import { bookingUrl } from "@/lib/booking";
import { crossBorderRouteMetadata, routeMetadata } from "@/lib/seo";
import { Arrow, RouteName } from "../Arrow";
import { RouteList } from "../RouteList";
import { Figure } from "../Figure";
import { Rich } from "../Rich";
import { ShareButton } from "../ShareButton";
import { LiveBoard } from "../LiveBoard";
import { StopLine } from "../charts";
import { NearTime, OutLink, TrainList } from "../TrainList";
import { RememberPage, SaveButton, StickyTitle } from "../PageTools";
import { PageLd } from "../PageLd";

export function RoutePage({ r, lang }: { r: RouteEntry; lang: Lang }) {
  const t = makeT(lang),
    w = getStats().window,
    span = spanLabel(w.firstMonth, w.lastMonth, lang),
    all = getRoutes(),
    slugs = getTrainSlugMap();
  const reverse = getReverseRoute(r),
    comp = getRouteCompensation(r.slug),
    others = all.routes
      .filter((x) => x.from === r.from && x.slug !== r.slug)
      .sort((a, b) => b.trips - a.trips)
      .slice(0, 5);
  const fromSlug = getStationSlugMap().get(r.from),
    fromStation = fromSlug ? getStationBySlug(fromSlug) : null;
  const path = route(lang, "route", r.slug),
    fullFrom = getFullStationName(r.from),
    fullTo = getFullStationName(r.to),
    rawTrip = tripQuery({ on: fullFrom, off: fullTo });
  const suffixFor = (name: string) => (hasTrainStopsPair(name, fullFrom, fullTo) ? rawTrip : "");
  const hrefFor = (nm: string) => {
    const sl = slugs.get(nm);
    return sl ? route(lang, "train", sl) : null;
  };
  const liveSlugs: Record<string, string> = {};
  for (const tr of r.list) {
    const nm = `${tr[0]} ${tr[1]}`,
      h = hrefFor(nm);
    if (h) liveSlugs[nm] = h + suffixFor(nm);
  }
  const nearRows = r.list.map((tr) => {
    const nm = `${tr[0]} ${tr[1]}`;
    return {
      name: nm,
      href: hrefFor(nm),
      tripSuffix: suffixFor(nm),
      dep: tr[2],
      arr: tr[3],
      late: tr[4],
      avg: tr[6] ?? null,
    };
  });
  const trainRows = r.list.map((tr) => {
    const nm = `${tr[0]} ${tr[1]}`;
    return { t: tr, href: hrefFor(nm), tripSuffix: suffixFor(nm) };
  });
  const pts = r.curve?.points ?? [];
  let jump: { i: number; from: string; to: string } | null = null,
    best = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = pts[i][1] - pts[i - 1][1];
    if (d > best) {
      best = d;
      jump = { i, from: pts[i - 1][0], to: pts[i][0] };
    }
  }
  const xmax = pts.length ? Math.max(40, Math.ceil(Math.max(...pts.map((p) => p[1])) / 20) * 20) : 60,
    book = bookingUrl(r.from, r.to);
  const sub = t("route.sub", { n: fmtInt(r.trains, lang), dur: fmtDuration(r.minutes, lang) }),
    title = `${r.from} → ${r.to}`,
    avgVal = t("list.avg", { x: fmt1(r.avg, lang) });

  return (
    <main id="main" className="container page">
      <PageLd
        lang={lang}
        path={path}
        meta={routeMetadata(r, lang)}
        name={title}
        trail={[
          { name: t("nav.ranking"), path: route(lang, "ranking") },
          { name: t("routes.title"), path: route(lang, "routes") },
        ]}
      />
      <RememberPage lang={lang} trackUrl="time" item={{ href: path, title, sub, value: avgVal }} />
      <StickyTitle title={title} value={avgVal} />
      <Link href={route(lang, "routes")} className="back" prefetch={false}>
        <Arrow back /> {t("route.back")}
      </Link>
      <div className="two-col">
        <div className="main">
          <div className="titlerow">
            <h1 className="h1">
              <RouteName from={r.from} to={r.to} word={t("route.to")} />
            </h1>
            <div className="acts">
              {reverse ? (
                <Link
                  href={route(lang, "route", reverse.slug)}
                  className="iconlink"
                  prefetch={false}
                  aria-label={t("route.swap", { from: reverse.from, to: reverse.to })}
                  title={t("route.swap", { from: reverse.from, to: reverse.to })}
                >
                  <svg
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="square"
                    aria-hidden="true"
                  >
                    <path d="M7 4v15M3.5 15.5L7 19l3.5-3.5M17 20V5M13.5 8.5L17 5l3.5 3.5" />
                  </svg>
                </Link>
              ) : null}
              <SaveButton
                lang={lang}
                trackUrl="time"
                item={{ kind: "route", href: path, title, sub, avg: r.avg }}
              />
              <ShareButton
                look="icon"
                lang={lang}
                title={`${title} · Zugmonitor`}
                text={t("route.shareText", {
                  from: r.from,
                  to: r.to,
                  avg: Math.round(r.avg),
                  pct: fmtShare1(r.late, lang),
                  pct6: fmtShare1(r.late6, lang),
                  span,
                })}
                url={absoluteUrl(path)}
                label={t("route.share")}
                image={routeImagePath(w.lastMonth, `${r.slug}-portrait`, lang)}
                filename={r.slug}
              />
            </div>
          </div>
          <p className="lead" style={{ marginTop: 6, fontSize: 16 }}>
            {sub}
            {r.rank !== null ? ` ${t("route.rankLine", { n: r.rank, total: all.leagueSize })}` : ""}
          </p>
          <NearTime rows={nearRows} from={r.from} to={r.to} lang={lang} />
          <Figure
            avg={r.avg}
            pct={r.late}
            pct6={r.late6}
            lang={lang}
            sentence={<Rich text={t("fig.route", { to: r.to })} />}
            basis={t("home.networkBasis", { trips: fmtInt(r.trips, lang), span })}
          />
          <LiveBoard from={r.from} to={r.to} lang={lang} trainHrefs={liveSlugs} />
          <section className="blk" aria-labelledby="trains">
            <h2 id="trains">{t("route.trains.heading")}</h2>
            <TrainList rows={trainRows} lang={lang} />
            {book ? (
              <OutLink className="cta" href={book} name="bahn">
                {t("route.book", { from: r.from, to: r.to })} <Arrow />
              </OutLink>
            ) : null}
          </section>
        </div>
        <div className="aside">
          <div className="folds">
            <details className="fold">
              <summary>
                <span>
                  {t("route.facts")}
                  <small>
                    {fmt1(r.avg, lang)} {t("unit.min")} · {fmtShare1(r.canc, lang)}{" "}
                    {t("route.cancTile").toLowerCase()}
                  </small>
                </span>
              </summary>
              <div className="body">
                <dl className="kv">
                  <div>
                    <dt>
                      {t("route.avgTile")}
                      <small>{t("route.avgOn", { to: r.to })}</small>
                    </dt>
                    <dd>
                      {fmt1(r.avg, lang)} {t("unit.min")}
                    </dd>
                  </div>
                  <div>
                    <dt>
                      {t("route.cancTile")}
                      <small>{t("route.cancNote", { n: fmtInt(r.runs, lang) })}</small>
                    </dt>
                    <dd>{fmtShare1(r.canc, lang)}</dd>
                  </div>
                  {comp && comp[1] !== null ? (
                    <div>
                      <dt>{t("route.hourTile")}</dt>
                      <dd>{fmtShare1(comp[1], lang)}</dd>
                    </div>
                  ) : null}
                </dl>
              </div>
            </details>
            {pts.length > 0 && r.curve ? (
              <details className="fold">
                <summary>
                  <span>
                    {jump
                      ? t("route.curve.jump", { from: jump.from, to: jump.to })
                      : t("route.curve.default")}
                  </span>
                </summary>
                <div className="body">
                  <p className="sec-sub">{t("route.curve.sub", { train: r.curve.train })}</p>
                  <StopLine
                    points={pts.map((p) => ({ name: p[0], value: p[1] }))}
                    lang={lang}
                    unit="pct"
                    xmax={xmax}
                    jump={jump?.i ?? null}
                    label={t("route.curve.aria", {
                      train: r.curve.train,
                      list: pts.map((p) => `${p[0]} ${fmtShare1(p[1], lang)}`).join(", "),
                    })}
                  />
                </div>
              </details>
            ) : null}
            {others.length > 0 ? (
              <details className="fold">
                <summary>
                  <span>{t("route.more", { from: r.from })}</span>
                </summary>
                <div className="body">
                  <RouteList rows={others} lang={lang} />
                  {fromStation ? (
                    <Link href={route(lang, "station", fromStation.slug)} className="more" prefetch={false}>
                      {t(fromStation.hasLive ? "station.routeLink" : "station.routeLinkNoLive", {
                        name: fromStation.name,
                      })}{" "}
                      <Arrow />
                    </Link>
                  ) : null}
                  <Link href={route(lang, "routes")} className="more" prefetch={false}>
                    {t("route.rankings")} <Arrow />
                  </Link>
                </div>
              </details>
            ) : fromStation ? (
              <Link href={route(lang, "station", fromStation.slug)} className="rowlink" prefetch={false}>
                <span>
                  {t(fromStation.hasLive ? "station.routeLink" : "station.routeLinkNoLive", {
                    name: fromStation.name,
                  })}
                </span>
              </Link>
            ) : null}
            <Link
              href={`${route(lang, "change")}?s=${encodeURIComponent(r.to)}#typical`}
              className="rowlink"
              prefetch={false}
            >
              <span>{t("route.changes", { to: r.to })}</span>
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

export function CrossBorderRoutePage({ r, lang }: { r: CrossBorderRoute; lang: Lang }) {
  const t = makeT(lang),
    w = getStats().window,
    span = r.sourceSpan
      ? spanLabel(r.sourceSpan.firstMonth, r.sourceSpan.lastMonth, lang)
      : spanLabel(w.firstMonth, w.lastMonth, lang);
  const path = route(lang, "route", r.slug),
    hasHist = r.avg !== null && r.late !== null && r.measured > 0,
    stationSlugs = getStationSlugMap();
  const fromSt = r.fromCc === null ? (stationSlugs.get(r.from) ?? null) : null,
    toSt = r.toCc === null ? (stationSlugs.get(r.to) ?? null) : null;
  const title = `${r.from} → ${r.to}`,
    val = hasHist ? t("list.avg", { x: fmt1(r.avg!, lang) }) : "";
  return (
    <main id="main" className="container page">
      <PageLd
        lang={lang}
        path={path}
        meta={crossBorderRouteMetadata(r, lang)}
        name={title}
        trail={[
          { name: t("nav.ranking"), path: route(lang, "ranking") },
          { name: t("routes.title"), path: route(lang, "routes") },
        ]}
      />
      <RememberPage lang={lang} item={{ href: path, title, sub: t("route.kicker"), value: val }} />
      <StickyTitle title={title} value={val || `${r.trains.length}`} />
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
              basis={t("cb.basis", {
                trips: fmtInt(r.measured, lang),
                to: r.to,
                source: r.sourceName ?? "Deutsche Bahn",
                span,
              })}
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
                  const qs = new URLSearchParams(
                    tr.slug
                      ? { on: r.fromFull, off: r.toFull }
                      : { q: tr.name, on: r.fromFull, off: r.toFull },
                  );
                  const href = `${tr.slug ? route(lang, "train", tr.slug) : route(lang, "home")}?${qs}`;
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
                      <td
                        className="num"
                        style={{
                          textAlign: "right",
                          color: tr.avg !== null ? delayColor(tr.avg) : undefined,
                        }}
                      >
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
            {fromSt ? (
              <Link href={route(lang, "station", fromSt)} className="rowlink" prefetch={false}>
                <span>{t("station.from.title", { name: r.from })}</span>
              </Link>
            ) : null}
            {toSt ? (
              <Link href={route(lang, "station", toSt)} className="rowlink" prefetch={false}>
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
