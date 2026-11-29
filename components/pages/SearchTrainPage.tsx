import Link from "next/link";
import { getRoutesForTrain, getSearchParams, getStats, hasConnectionsFrom, hasLiveTrain, isForeignStation } from "@/lib/data";
import { fmt1, fmtDate, fmtDuration, fmtInt, fmtShare1, monthLong, spanLabel } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { foreignOrigin, shownOrigin } from "@/lib/origins";
import { shortStation } from "@/lib/routeSlug";
import { latestMonth, unitName, type SearchUnit } from "@/lib/searchCore";
import { searchTrainMetadata } from "@/lib/seo";
import { absoluteUrl } from "@/lib/site";
import { makeT } from "@/lib/t";
import { RouteName } from "../Arrow";
import { BackLink } from "../BackLink";
import { Figure } from "../Figure";
import { LastWeek } from "../LastWeek";
import { LiveNow } from "../LiveNow";
import { OwnStops } from "../OwnStops";
import { PageLd } from "../PageLd";
import { RememberPage, StickyTitle } from "../PageTools";
import { Rich } from "../Rich";
import { RouteList } from "../RouteList";
import { SaveButton } from "../SaveButton";
import { ShareButton } from "../ShareButton";
import { TripOrLive } from "../TripEnds";
import { WeekdayBars } from "../WeekdayBars";
import { unitKind } from "../pageFormat";
import cardStyles from "../search/SearchResult.module.css";

/**
 * Static page for every long-distance train outside the 49 ranked full-detail files (data/trains/*.json): built from
 * the search-index record so all ~1,765 regular long-distance trains have a canonical, indexable URL with live times,
 * last 7 days, weekday averages, own-stops picker, change-trains link and route links.
 */
export function SearchTrainPage({ unit, slug, lang }: { unit: SearchUnit; slug: string; lang: Lang }) {
  const tr = makeT(lang);
  const stats = getStats();
  const w = stats.window;
  const span = spanLabel(w.firstMonth, w.lastMonth, lang);
  const params = getSearchParams();
  const name = unitName(unit);
  const path = route(lang, "train", slug);
  const url = absoluteUrl(path);
  const originShown = shownOrigin(name, unit.origin);
  const endsAbroad = isForeignStation(unit.dest);
  const canChange = hasConnectionsFrom(name);
  const runs = getRoutesForTrain(name, 5);
  const latest = latestMonth(unit, w.lastMonth);
  const few = unit.measured < params.searchFewRuns;
  const liveName = hasLiveTrain(name) ? name : undefined;
  const sub = `${shortStation(originShown)} → ${shortStation(unit.dest)}`;
  const lateText = unit.avg < 0 ? tr("res.early", { x: fmt1(-unit.avg, lang) }) : tr("res.late", { x: fmt1(unit.avg, lang) });
  const shareText = tr("res.shareText", {
    name,
    route: sub,
    late: lateText,
    pct: fmtShare1(unit.late, lang),
    canc: fmtShare1(unit.cancelled, lang),
    span,
  });

  return (
    <main id="main" className="container page">
      <PageLd lang={lang} path={path} meta={searchTrainMetadata(unit, slug, lang)} name={name} trail={[]} />
      <RememberPage lang={lang} item={{ href: path, title: name, sub, value: tr("list.avg", { x: fmt1(Math.max(0, unit.avg), lang) }), live: liveName }} />
      <StickyTitle title={name} value={tr("list.avg", { x: fmt1(Math.max(0, unit.avg), lang) })} />
      <BackLink lang={lang} />

      <div className="two-col">
        <div className="main">
          <p className="basis" style={{ marginTop: 10, fontSize: 15, fontWeight: 600, color: "var(--ink-2)" }}>
            {unitKind({ category: "longDistance", type: unit.type })}
          </p>
          <div className="titlerow" style={{ marginTop: 2 }}>
            <h1 className="h1">{name}</h1>
            <div className="acts">
              <SaveButton lang={lang} item={{ kind: "train", href: path, title: name, sub, avg: unit.avg, live: liveName }} />
              <ShareButton look="icon" lang={lang} title={`${name} · Zugmonitor`} text={shareText} url={url} label={tr("unit.shareTrain")} filename={slug} />
            </div>
          </div>
          <p className="lead" style={{ marginTop: 8, fontSize: 16 }}>
            <RouteName from={shortStation(originShown)} to={shortStation(unit.dest)} word={tr("route.to")} />
          </p>

          {foreignOrigin(name) ? (
            <p className="note" style={{ marginTop: 8 }}>
              {tr("res.fromBorder", { origin: shortStation(foreignOrigin(name)!.origin), border: shortStation(foreignOrigin(name)!.border) })}
            </p>
          ) : null}
          {endsAbroad ? (
            <p className="note" style={{ marginTop: 8 }}>
              {tr("res.toBorder", { dest: shortStation(unit.dest) })}
            </p>
          ) : null}

          <TripOrLive
            train={name}
            lang={lang}
            fallback={<LiveNow train={name} lang={lang} quiet dest={endsAbroad ? shortStation(unit.dest) : undefined} origin={foreignOrigin(name) ? undefined : shortStation(unit.origin)} />}
          />
          <OwnStops train={name} lang={lang} />
          <LastWeek train={name} lang={lang} />

          <h2 className="past-h">{tr("res.past", { span })}</h2>
          <Figure
            avg={unit.avg}
            pct={unit.late}
            pct6={unit.late6}
            lang={lang}
            sentence={<Rich text={tr(endsAbroad ? "fig.unitAbroad" : "fig.unit")} />}
            basis={tr("home.networkBasis", { trips: fmtInt(unit.measured, lang), span })}
          />
          {latest ? (
            <p className="lately">
              {tr("res.lately", { month: monthLong(latest.month, lang), late: tr(latest.avg < 0 ? "res.early" : "res.late", { x: fmt1(Math.abs(latest.avg), lang) }) })}
            </p>
          ) : null}
          {few ? <p className={cardStyles.warning}>{tr("res.few", { n: fmtInt(unit.measured, lang), min: params.searchMinRuns, fewMin: params.searchFewRuns })}</p> : null}

          <dl className="kv">
            <div>
              <dt>
                {tr("unit.cancTile")}
                <small>{tr("unit.cancNote", { n: fmtInt(unit.runs, lang) })}</small>
              </dt>
              <dd>{unit.cancelled === 0 ? tr("res.cancNone") : fmtShare1(unit.cancelled, lang)}</dd>
            </div>
            <div>
              <dt>
                {tr("unit.worst")}
                <small>{fmtDate(unit.worst.date, lang)}</small>
              </dt>
              <dd>{fmtDuration(unit.worst.delay, lang)}</dd>
            </div>
          </dl>
          {unit.worst.origin && unit.worst.dest ? (
            <p className="basis" style={{ marginTop: 8 }}>
              {tr("res.worstRoute", { o: shortStation(unit.worst.origin), d: shortStation(unit.worst.dest) })}
            </p>
          ) : null}

          {canChange ? (
            <Link href={`${route(lang, "change")}?t=${encodeURIComponent(name)}`} className="rowlink" prefetch={false} style={{ borderBottom: "1px solid var(--rule)" }}>
              <span>
                {tr("conn.train.title", { train: name })}
                <small>{tr("cx.train.link")}</small>
              </span>
            </Link>
          ) : null}
        </div>

        <div className="aside">
          <WeekdayBars values={unit.weekday} minRuns={params.searchMinWeekdayRuns} lang={lang} />
          {runs.length > 0 ? (
            <section className="blk" aria-labelledby="train-routes">
              <h2 id="train-routes">{tr("unit.routesTitle", { name })}</h2>
              <p className="sec-sub">{tr("unit.routesSub")}</p>
              <RouteList rows={runs} lang={lang} />
            </section>
          ) : null}
        </div>
      </div>
    </main>
  );
}
