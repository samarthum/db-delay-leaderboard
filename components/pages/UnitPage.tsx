import Link from "next/link";
import type { Category, HistBin, UnitDetail } from "@/lib/types";
import { LATEST_MONTH_MIN_RUNS, latestMonth, unitName, type SearchUnit } from "@/lib/searchCore";
import {
  recentPlan,
  type ScheduledTrain,
  getPageStops,
  getPageWeek,
  getLatePct,
  getMonthly,
  getRoutes,
  getRoutesForTrain,
  getSearchParams,
  getStats,
  getTrainCompensation,
  getTrainSchedule,
  getUnit,
  connectionStations,
  hasLiveTrain,
  isForeignStation,
} from "@/lib/data";
import { canUseDestHeadline, getAbroadDestHistory } from "@/lib/abroad";
import { LATE } from "@/lib/colors";
import {
  fmt1,
  fmtDate,
  fmtDuration,
  fmtInt,
  fmtPct,
  fmtShare1,
  fmtSigned1,
  fmtStat,
  monthLabel,
  monthLong,
  monthShort,
  orDash,
  spanLabel,
} from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { absoluteUrl, portraitPath, unitHref } from "@/lib/site";
import { rankSentence, searchTrainMetadata, unitMetadata } from "@/lib/seo";
import { makeT, type Key } from "@/lib/t";
import { clock } from "@/lib/routeSearch";
import { shortStation } from "@/lib/routeSlug";
import { foreignOrigin, shownOrigin } from "@/lib/origins";
import { getCompGuideById } from "@/lib/compGuides";
import { RouteName } from "../Arrow";
import { RouteList } from "../RouteList";
import { Figure } from "../Figure";
import { Rich } from "../Rich";
import { RouteText } from "../RouteText";
import { TrainShare } from "../ShareButton";
import { claimFormHref } from "@/lib/claimLink";
import { TrackedLink } from "../WhatNow";
import wnStyles from "../WhatNow.module.css";
import { Columns, StopLine } from "../charts";
import { BackLink, RememberPage, SaveButton, StickyTitle } from "../PageTools";
import { TrainStopsProvider } from "../TrainStops";
import { FirstTrain } from "../FirstTrain";
import { TripOrLive, TrainWeekHistory } from "../TripEnds";
import { OwnStops } from "../OwnStops";
import { dtForTrain, untilKey } from "@/lib/dticket";
import { UsualStops } from "../UsualStops";
import { WeekdayBars } from "../WeekdayBars";
import { categoryCopy, unitKind } from "../pageFormat";
import { PageLd } from "../PageLd";
import { FLIX_RIGHTS_ID, brandedTrainName, isFlixTrain } from "@/lib/flixtrain";
import { TrainBell } from "../TrainBell";
import { AlertSignup } from "@/components/AlertSignup";
import { ALERTS_ACTION } from "@/lib/privacy";
import cardStyles from "../search/SearchResult.module.css";

const shareOf = (bins: HistBin[], from: number) =>
  bins.filter((b) => b.lo !== null && b.lo >= from).reduce((s, b) => s + b.share, 0);

/** On a FlixTrain page, in place of DB's claim fold: the way to the hub's "Compensation from FlixTrain" fold. */
const FlixRightsLink = ({ lang }: { lang: Lang }) => {
  const tr = makeT(lang);
  return (
    <Link
      href={`${route(lang, "flixtrain")}#${FLIX_RIGHTS_ID}`}
      className="rowlink"
      prefetch={false}
      style={{ marginTop: 14, borderTop: "1px solid var(--rule)", borderBottom: "1px solid var(--rule)" }}
    >
      <span>
        {tr("flx.unitLink")}
        <small>{tr("flx.unitSub")}</small>
      </span>
    </Link>
  );
};

function TrainRights({
  train,
  endsAbroad,
  lang,
  arr = null,
}: {
  train: string;
  endsAbroad: boolean;
  lang: Lang;
  /** Planned arrival at the last stop, minutes of the day. */
  arr?: number | null;
}) {
  if (isFlixTrain(train)) return <FlixRightsLink lang={lang} />;
  if (/^WB\s/i.test(train)) return null;
  const c = getTrainCompensation(train);
  if (!c || c[0] < 100 || c[1] < 2) return null;
  const [measured, n60, n120] = c,
    t = makeT(lang),
    w = getStats().window,
    pct = (n: number) => fmtShare1((100 * n) / measured, lang);
  // A train due in at night strands riders who miss their last connection: link the hotel and taxi guide too.
  const night = arr !== null && (arr % 1440 >= 21 * 60 || arr % 1440 < 4 * 60);
  const links = (night ? (["cancelled", "zugbindung", "hotelTaxi"] as const) : (["cancelled", "zugbindung"] as const)).map(
    (id) => getCompGuideById(id),
  );
  return (
    <div className={`folds ${wnStyles.rights}`} data-testid="train-rights">
      <details className="fold">
        <summary>
          <span>{t("tr.sum", { p60: pct(n60) })}</span>
        </summary>
        <div className="body">
          <p>
            {t(n120 > 0 ? "tr.body" : "tr.body0", {
              n: fmtInt(measured, lang),
              n60: fmtInt(n60, lang),
              n120: fmtInt(n120, lang),
              p120: pct(n120),
              where: t(endsAbroad ? "tr.whereDe" : "tr.where"),
              span: spanLabel(w.firstMonth, w.lastMonth, lang),
            })}
          </p>
          <p>{t("tr.rule")}</p>
          <p className={wnStyles.links}>
            <TrackedLink name="static-comp" href={route(lang, "compensation")}>
              {t("wn.calc")}
            </TrackedLink>
            <TrackedLink name="static-claimform" href={claimFormHref(lang, { train })}>
              {t("cf.link")}
            </TrackedLink>
            {links.map((g) => (
              <TrackedLink
                key={g.id}
                name={`static-guide-${g.id}`}
                href={route(lang, "compensation", g.slug[lang])}
              >
                {t(`${g.prefix}.navTitle` as Key)}
              </TrackedLink>
            ))}
          </p>
        </div>
      </details>
    </div>
  );
}

function TrainHead({
  name,
  kindLine,
  path,
  sub,
  shownAvg,
  liveName,
  shareText,
  url,
  shareLabel,
  image,
  slug,
  isLine,
  lang,
  routeLine,
  sched,
  extra,
  origin,
  dest,
  endsAbroad,
  fOrigin,
  abroadDest,
  usualAvg,
  quiet,
}: {
  name: string;
  kindLine: string;
  path: string;
  sub: string;
  shownAvg?: number;
  liveName?: string;
  shareText: string;
  url: string;
  shareLabel: string;
  image?: string;
  slug: string;
  isLine: boolean;
  lang: Lang;
  routeLine: React.ReactNode;
  sched: ReturnType<typeof getTrainSchedule>;
  extra?: React.ReactNode;
  origin: string;
  dest: string;
  endsAbroad: boolean;
  fOrigin: ReturnType<typeof foreignOrigin>;
  abroadDest: ReturnType<typeof getAbroadDestHistory>;
  usualAvg?: number;
  quiet?: boolean;
}) {
  const tr = makeT(lang),
    plan = isLine ? null : recentPlan(name),
    originShown = plan?.from ?? (isLine ? origin : shownOrigin(name, origin)),
    destShown = plan?.to ?? dest;
  if (plan) sub = `${plan.from} → ${plan.to}`;
  return (
    <>
      {isLine && kindLine ? (
        <p className="basis" style={{ marginTop: 10, fontSize: 15, fontWeight: 600, color: "var(--ink-2)" }}>
          {kindLine}
        </p>
      ) : null}
      <div className={isLine ? "titlerow" : "titlerow train-title"} style={{ marginTop: isLine && kindLine ? 2 : 10 }}>
        <h1 className="h1">{brandedTrainName(name)}</h1>
        <div className="acts">
          {!isLine && <TrainBell lang={lang} train={name} />}
          <SaveButton
            lang={lang}
            trackUrl={!isLine ? "trip" : undefined}
            item={{ kind: "train", href: path, title: name, sub, avg: shownAvg, live: liveName }}
          />
          <TrainShare
            train={name}
            look="icon"
            lang={lang}
            title={`${name} · Zugmonitor`}
            text={shareText}
            url={url}
            label={shareLabel}
            image={image}
            filename={slug}
          />
        </div>
      </div>
      <p className="lead" style={{ marginTop: 8, fontSize: 16 }}>
        {plan ? <RouteName from={plan.from} to={plan.to} word={tr("route.to")} /> : routeLine}
      </p>
      {plan ? (
        <p className="basis tr-sched num">
          {tr("train.planDate", { date: fmtDate(plan.date, lang) })} · {plan.dep}–{plan.arr}
          {plan.overnight ? ` (${tr("check.nextDay")})` : null}
        </p>
      ) : sched ? (
        <p className="basis tr-sched num">
          {tr("check.usual")} · {tr("train.sched", {
            dep: clock(sched.dep),
            arr: clock(sched.arr),
            dur: fmtDuration(sched.durMin, lang),
          })}
        </p>
      ) : null}
      {extra}
      {fOrigin ? (
        <p className="note" style={{ marginTop: 8 }}>
          {tr("res.fromBorder", {
            origin: shortStation(fOrigin.origin),
            border: shortStation(fOrigin.border),
          })}
        </p>
      ) : null}
      {!isLine && !plan && endsAbroad && !abroadDest ? (
        <p className="note" style={{ marginTop: 8 }}>
          {tr("res.toBorder", { dest: shortStation(dest) })}
        </p>
      ) : null}
      {!isLine ? <DtNote name={name} origin={origin} dest={dest} lang={lang} /> : null}
      {!isLine ? (
        <>
          <TripOrLive
            train={name}
            lang={lang}
            trainPage
            changes={connectionStations(name)}
            live={liveName ? {
              loading: <FirstTrain train={name} lang={lang} />,
              dest: !plan && endsAbroad ? shortStation(dest) : undefined,
              origin: fOrigin ? undefined : shortStation(originShown),
              usualDest: shortStation(dest), usualAvg, abroadUsualAvg: abroadDest?.avg,
              whatNow: true,
            } : undefined}
            unavailable={quiet && !liveName}
          />
          <OwnStops train={name} lang={lang} />
          <TrainWeekHistory
            train={name}
            initial={getPageWeek(name)}
            from={shortStation(originShown)}
            to={shortStation(destShown)}
            lang={lang}
            compact
            endsAbroad={!plan && endsAbroad}
            startsAbroad={Boolean(fOrigin)}
          />
        </>
      ) : null}
    </>
  );
}

/** One quiet line under the timetable when the Deutschlandticket counts on part of this train's run. */
const DtNote = ({ name, origin, dest, lang }: { name: string; origin: string; dest: string; lang: Lang }) => {
  const tr = makeT(lang);
  return (
    <>
      {/* A stretch that can't be placed on this page's route (another run under the number) gets no line here;
          the ICE/IC page still lists the train. */}
      {dtForTrain(name, { origin, dest })
        .filter((r) => !r.otherRuns)
        .map(({ sec, from, to }) => {
        const vars = { from, to, until: tr(untilKey(sec), { date: fmtDate(sec.until, lang) }) };
        return (
          <p key={sec.id} className="note" style={{ marginTop: 8 }} data-testid="dt-line">
            <Link href={`${route(lang, "dticket", "ice-ic")}#${sec.id}`} className="tl" prefetch={false}>
              {tr(sec.timetable ? "dt.train.lineTimetable" : "dt.train.line", vars)}
            </Link>
          </p>
        );
      })}
    </>
  );
};

export function UnitPage({ category, slug, lang }: { category: Category; slug: string; lang: Lang }) {
  const tr = makeT(lang),
    t = getUnit(category, slug),
    stats = getStats(),
    monthly = getMonthly();
  const path = unitHref(t, lang),
    url = absoluteUrl(path),
    copy = categoryCopy(lang, category),
    isLine = category === "regional",
    w = stats.window;
  const span = spanLabel(w.firstMonth, w.lastMonth, lang),
    endsAbroad = isForeignStation(t.dest),
    fOrigin = !isLine ? foreignOrigin(t.name) : null;
  const originShown = isLine ? t.origin : shownOrigin(t.name, t.origin),
    sched = !isLine ? getTrainSchedule(t.name, originShown, t.dest) : null;
  const abroadDest = !isLine && endsAbroad ? getAbroadDestHistory(t.name, t.dest) : null;
  const lastM = t.monthly.at(-1),
    latest =
      lastM && lastM.avg !== null && lastM.runs >= LATEST_MONTH_MIN_RUNS && lastM.month === w.lastMonth
        ? { month: lastM.month, avg: lastM.avg }
        : null;
  const min = tr("unit.min"),
    latePct = getLatePct(slug) ?? shareOf(t.histogram, 15);
  const worstMonth = t.monthly
    .filter((m) => m.avg !== null)
    .reduce<UnitDetail["monthly"][number] | null>(
      (a, b) => (!a || (b.avg ?? 0) > (a.avg ?? 0) ? b : a),
      null,
    );
  let jump: { i: number; from: string; to: string; delta: number } | null = null;
  for (let i = 1; i < t.stops.length; i++) {
    const d = t.stops[i].avgDelay - t.stops[i - 1].avgDelay;
    if (d > 0 && (!jump || d > jump.delta))
      jump = { i, from: t.stops[i - 1].name, to: t.stops[i].name, delta: d };
  }
  const onTime = t.histogram.filter((b) => b.hi !== null && b.hi <= 5).reduce((s, b) => s + b.share, 0);
  const hourShare = shareOf(t.histogram, 60),
    net = new Map(monthly.series[category].map((m) => [m.month, m.avgDelayMin]));
  const emptyMonths = t.monthly.filter((m) => m.avg === null).map((m) => monthLabel(m.month, lang));
  const plan = isLine ? null : recentPlan(t.name);
  const sub = `${shortStation(originShown)} → ${shortStation(t.dest)}`,
    liveName = !isLine && hasLiveTrain(t.name) ? t.name : undefined;
  const where = tr(isLine ? "unit.where.line" : "unit.where.train", {
    o: shortStation(originShown),
    d: shortStation(t.dest),
  });
  const shareText = tr("unit.shareText", {
    name: t.name,
    where,
    pct: fmtShare1(latePct, lang),
    avg: Math.round(t.minutes.avg),
    rank: rankSentence(t, lang),
  }).trim();
  const runs = isLine
    ? []
    : getRoutes()
        .routes.filter((r) => r.list.some((x) => `${x[0]} ${x[1]}` === t.name))
        .sort((a, b) => b.trips - a.trips)
        .slice(0, 5);
  // A FlixTrain page's heading already names the brand ("FlixTrain FLX 1237"), so its kind line keeps only the rank.
  const flix = !isLine && isFlixTrain(t.name),
    kindLine =
      t.rank.minutes !== null && !isLine
        ? flix
          ? tr("unit.rankOnly", { n: t.rank.minutes })
          : tr("unit.rankLine", { kind: unitKind(t), n: t.rank.minutes })
        : flix
          ? ""
          : unitKind(t);
  const pc = lang === "de" ? "\u00a0%" : "%";
  const groups: { title: string; rows: [string, string][] }[] = [
    {
      title: tr("unit.g.minutes"),
      rows: [
        [tr("unit.r.avg"), `${fmtSigned1(t.minutes.avg, lang)} ${min}`],
        [tr("unit.r.median"), `${fmtStat(t.minutes.median, lang)} ${min}`],
        [tr("unit.r.p90"), `${fmtStat(t.minutes.p90, lang)} ${min}`],
        [tr("unit.r.sd"), `${fmt1(t.minutes.sd, lang)} ${min}`],
      ],
    },
    {
      title: tr("unit.g.percent"),
      rows: [
        [tr("unit.r.avg"), orDash(t.percent.avg, (v) => fmtPct(v, lang))],
        [tr("unit.r.medianShort"), orDash(t.percent.median, (v) => `${fmtStat(v, lang)}${pc}`)],
        [tr("unit.r.p90Short"), orDash(t.percent.p90, (v) => `${fmtStat(v, lang)}${pc}`)],
        [tr("unit.r.sdShort"), orDash(t.percent.sd, (v) => tr("unit.r.pts", { x: fmt1(v, lang) }))],
      ],
    },
    {
      title: tr("unit.g.trips"),
      rows: [
        [tr("unit.r.runs"), fmtInt(t.runs, lang)],
        [tr("unit.r.measured"), fmtInt(t.measured, lang)],
        [tr("unit.r.measuredPct"), fmtInt(t.measuredPct, lang)],
        [tr("unit.r.planned"), orDash(t.avgScheduledMin, (v) => fmtDuration(v, lang))],
        [tr("unit.r.canc"), fmtShare1(t.fullCancelPct, lang)],
        [tr("unit.r.partial"), fmtShare1(t.partialCancelPct, lang)],
      ],
    },
  ];
  const routesNote = isLine
    ? tr("unit.routes.line", { n: fmtInt(t.routeVariants, lang) })
    : t.routeVariants === 1
      ? tr("unit.routes.one")
      : tr("unit.routes.many", { n: t.routeVariants });

  return (
    <main id="main" className="container page">
      <PageLd
        lang={lang}
        path={path}
        meta={unitMetadata(t, lang, latePct)}
        name={brandedTrainName(t.name)}
        trail={[{ name: tr("nav.ranking"), path: route(lang, "ranking") }]}
      />
      <TrainStopsProvider raw={isLine ? null : getPageStops(t.name)}>
      <RememberPage
        lang={lang}
        trackUrl={!isLine ? "trip" : undefined}
        item={{
          href: path,
          title: t.name,
          sub: plan ? `${plan.from} → ${plan.to}` : sub,
          value: tr("list.avg", { x: fmt1(t.minutes.avg, lang) }),
          live: liveName,
        }}
      />
      <StickyTitle title={t.name} value={(isLine ? "" : "Ø ") + tr("list.avg", { x: fmt1(t.minutes.avg, lang) })} />
      <BackLink lang={lang} />
      <div className="two-col">
        <div className="main">
          <TrainHead
            name={t.name}
            kindLine={kindLine}
            path={path}
            sub={sub}
            shownAvg={t.minutes.avg}
            liveName={liveName}
            shareText={shareText}
            url={url}
            shareLabel={tr(isLine ? "unit.shareLine" : "unit.shareTrain")}
            image={portraitPath(w.lastMonth, slug, lang)}
            slug={slug}
            isLine={isLine}
            lang={lang}
            routeLine={
              isLine ? (
                <RouteText unit={t} lang={lang} />
              ) : (
                <>
                  <RouteName
                    from={shortStation(originShown)}
                    to={shortStation(t.dest)}
                    word={tr("route.to")}
                  />
                  {sched || endsAbroad || fOrigin || t.avgScheduledMin === null ? null : (
                    <>, {fmtDuration(t.avgScheduledMin, lang)}</>
                  )}
                </>
              )
            }
            sched={sched}
            extra={
              t.alsoRunsAs.length > 0 ? (
                <p className="basis">{tr("unit.alsoRunsAs", { list: t.alsoRunsAs.join(", ") })}</p>
              ) : null
            }
            origin={t.origin}
            dest={t.dest}
            endsAbroad={endsAbroad}
            fOrigin={fOrigin}
            abroadDest={abroadDest}
            usualAvg={t.minutes.avg}
          />
          <h2 className="past-h">{tr("res.pastShort")}</h2>
          <Figure
            avg={t.minutes.avg}
            pct={latePct}
            pct6={t.late6Pct}
            lang={lang}
            flix={flix}
            sentence={<Rich text={tr(endsAbroad ? "fig.unitAbroad" : "fig.end")} />}
            basis={tr("home.networkBasis", { trips: fmtInt(t.measured, lang), span })}
          />
          {abroadDest ? (
            <p className="lately">
              {tr("abroad.unitDestCallout", {
                dest: shortStation(t.dest),
                late: tr(abroadDest.avg < 0 ? "res.early" : "res.late", {
                  x: fmt1(Math.abs(abroadDest.avg), lang),
                }),
                pct: fmtShare1(abroadDest.latePct, lang),
                trips: fmtInt(abroadDest.measured, lang),
                source: abroadDest.sourceName,
              })}
            </p>
          ) : null}
          {latest ? (
            <p className="lately">
              {tr("res.lately", {
                month: monthLong(latest.month, lang),
                late: tr(latest.avg < 0 ? "res.early" : "res.late", { x: fmt1(Math.abs(latest.avg), lang) }),
              })}
            </p>
          ) : null}
          {ALERTS_ACTION && !isLine ? (
            <AlertSignup action={ALERTS_ACTION} slug={slug} trainName={t.name} variant="train" lang={lang} />
          ) : null}
          <dl className="kv">
            <div>
              <dt>
                {tr("unit.cancTile")}
                <small>{tr("unit.cancNote", { n: fmtInt(t.runs, lang) })}</small>
              </dt>
              <dd>{fmtShare1(t.fullCancelPct, lang)}</dd>
            </div>
            {t.worstRun ? (
              <div>
                <dt>
                  {tr("unit.worst")}
                  <small>{fmtDate(t.worstRun.date, lang)}</small>
                </dt>
                <dd>{fmtDuration(t.worstRun.delayMin, lang)}</dd>
              </div>
            ) : null}
          </dl>
          {!isLine ? <TrainRights train={t.name} endsAbroad={endsAbroad} lang={lang} arr={sched?.arr ?? null} /> : null}
        </div>
        <div className="aside">
          {!isLine ? <UsualStops train={t.name} lang={lang} /> : null}
          <section className="blk" aria-labelledby="distribution">
            <h2 id="distribution">
              {hourShare >= 10
                ? tr("unit.hist.hour", { pct: fmtShare1(hourShare, lang) })
                : tr("unit.hist.late", { pct: fmtShare1(shareOf(t.histogram, 15), lang) })}
            </h2>
            <p className="sec-sub">{tr("unit.hist.onTime", { pct: fmtShare1(onTime, lang) })}</p>
            <Columns
              items={t.histogram.map((b, i) => ({
                label: b.lo === null ? tr("unit.hist.early") : b.hi === null ? `${b.lo}+` : b.label,
                value: b.share,
                color: i < 3 ? "#9AA0A8" : LATE,
              }))}
              lang={lang}
              unit="pct"
              threshold={3}
              thresholdLabel={lang === "de" ? "15 Min." : "15 min"}
              height={180}
              gap={6}
              label={tr("unit.hist.aria", {
                list: t.histogram.map((b) => `${b.label} ${fmtShare1(b.share, lang)}`).join(", "),
              })}
            />
          </section>
        </div>
      </div>
      <div className="folds">
        {t.stops.length > 0 ? (
          <details className="fold">
            <summary>
              <span>
                {jump
                  ? tr("unit.route.jump", {
                      from: shortStation(jump.from),
                      to: shortStation(jump.to),
                      delta: fmt1(jump.delta, lang),
                    })
                  : tr("unit.route.default")}
              </span>
            </summary>
            <div className="body">
              {isLine ? (
                <p className="sec-sub">
                  {tr("unit.stops.cap", {
                    extra: tr("unit.route.extra", {
                      a: shortStation(t.stops[0].name),
                      b: shortStation(t.stops.at(-1)!.name),
                    }),
                  })}
                </p>
              ) : null}
              <StopLine
                points={t.stops.map((s) => ({ name: shortStation(s.name), value: s.avgDelay }))}
                lang={lang}
                unit="min"
                xmax={Math.max(20, Math.ceil(Math.max(...t.stops.map((s) => s.avgDelay)) / 10) * 10)}
                jump={jump?.i ?? null}
                rowh={28}
                labelW={160}
                label={tr("unit.curve.aria", {
                  name: t.name,
                  list: t.stops.map((s) => `${shortStation(s.name)} ${fmt1(s.avgDelay, lang)}`).join(", "),
                })}
              />
            </div>
          </details>
        ) : null}
        <details className="fold">
          <summary>
            <span>
              {worstMonth && worstMonth.avg !== null
                ? tr("unit.month.worst", {
                    month: monthLabel(worstMonth.month, lang),
                    avg: fmt1(worstMonth.avg, lang),
                  })
                : tr("unit.month.default")}
            </span>
          </summary>
          <div className="body">
            <p className="sec-sub">{tr("unit.month.cap", { plural: copy.plural })}</p>
            <Columns
              items={t.monthly.map((m) => ({
                label: monthShort(m.month, lang).charAt(0),
                value: m.avg,
                color: m.month === worstMonth?.month ? "#14161A" : "#9AA0A8",
              }))}
              lang={lang}
              unit="min"
              reference={t.monthly.map((m) => net.get(m.month) ?? null)}
              height={190}
              gap={5}
              showValues={false}
              label={tr("unit.month.aria", {
                list: t.monthly
                  .map((m) => `${monthLabel(m.month, lang)} ${m.avg === null ? "–" : fmt1(m.avg, lang)}`)
                  .join(", "),
              })}
            />
            {emptyMonths.length > 0 ? (
              <p className="basis">{tr("unit.month.noTrips", { months: emptyMonths.join(", ") })}</p>
            ) : null}
          </div>
        </details>
        {runs.length > 0 ? (
          <details className="fold">
            <summary>
              <span>{tr("unit.routesTitle", { name: t.name })}</span>
            </summary>
            <div className="body">
              <RouteList rows={runs} lang={lang} />
            </div>
          </details>
        ) : null}
        <details className="fold">
          <summary>
            <span>{tr("unit.numbers")}</span>
          </summary>
          <div className="body numbers" style={{ marginTop: 0, paddingTop: 0, borderTop: 0 }}>
            <div className="groups">
              {groups.map((g) => (
                <div key={g.title}>
                  <h3>{g.title}</h3>
                  <dl>
                    {g.rows.map(([k, v]) => (
                      <div key={k}>
                        <dt>{k}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
            </div>
            <p className="note">
              {routesNote}{" "}
              {t.stops.length > 0
                ? `${tr("unit.stopsFrom", { n: fmtInt(t.stopsSequenceRuns, lang), runs: fmtInt(t.runs, lang) })} `
                : ""}
              {isLine ? "" : tr("unit.abroad")}
            </p>
          </div>
        </details>
      </div>
      </TrainStopsProvider>
    </main>
  );
}

/** A recurring service can return before the monthly history has any measurements. */
function ScheduledPage({ unit, slug, lang }: { unit: ScheduledTrain; slug: string; lang: Lang }) {
  const name = unitName(unit), t = makeT(lang), path = route(lang, "train", slug);
  const sub = `${unit.origin} → ${unit.dest}`;
  return (
    <main id="main" className="container page">
      <PageLd lang={lang} path={path} meta={searchTrainMetadata(unit, slug, lang)}
        name={brandedTrainName(name)} trail={[]} />
      <TrainStopsProvider raw={getPageStops(name)}>
        <RememberPage lang={lang} trackUrl="trip" item={{ href: path, title: name, sub, value: "", live: name }} />
        <BackLink lang={lang} />
        <div className="two-col">
          <div className="main">
            <TrainHead name={name} kindLine="" path={path} sub={sub} liveName={name}
              shareText={name + " · " + sub} url={absoluteUrl(path)} shareLabel={t("unit.shareTrain")}
              slug={slug} isLine={false} lang={lang} routeLine={null} sched={null}
              origin={unit.origin} dest={unit.dest} endsAbroad={false} fOrigin={null} abroadDest={null} />
            <UsualStops train={name} lang={lang} />
            {isFlixTrain(name) && <FlixRightsLink lang={lang} />}
          </div>
        </div>
      </TrainStopsProvider>
    </main>
  );
}

export function SearchTrainPage({ unit, slug, lang }: { unit: SearchUnit | ScheduledTrain; slug: string; lang: Lang }) {
  if ("scheduleOnly" in unit) return <ScheduledPage unit={unit} slug={slug} lang={lang} />;
  const tr = makeT(lang),
    w = getStats().window,
    span = spanLabel(w.firstMonth, w.lastMonth, lang),
    params = getSearchParams();
  const name = unitName(unit),
    path = route(lang, "train", slug),
    url = absoluteUrl(path),
    originShown = shownOrigin(name, unit.origin);
  const fOrigin = foreignOrigin(name),
    endsAbroad = isForeignStation(unit.dest),
    abroadDest = endsAbroad ? getAbroadDestHistory(name, unit.dest) : null;
  const swapHeadline = abroadDest !== null && canUseDestHeadline(abroadDest, unit),
    runs = getRoutesForTrain(name, 5);
  const latest = latestMonth(unit, w.lastMonth),
    sched = getTrainSchedule(name, originShown, unit.dest),
    liveName = hasLiveTrain(name) ? name : undefined;
  const plan = recentPlan(name);
  const sub = `${shortStation(originShown)} → ${shortStation(unit.dest)}`,
    shownAvg = swapHeadline ? abroadDest.avg : unit.avg,
    shownLate = swapHeadline ? abroadDest.latePct : unit.late;
  const fmtLate = (v: number) => tr(v < 0 ? "res.early" : "res.late", { x: fmt1(Math.abs(v), lang) });
  const shareText = tr("res.shareText", {
    name,
    route: sub,
    late: fmtLate(shownAvg),
    pct: fmtShare1(shownLate, lang),
    canc: fmtShare1(unit.cancelled, lang),
    span,
  });

  return (
    <main id="main" className="container page">
      <PageLd
        lang={lang}
        path={path}
        meta={searchTrainMetadata(unit, slug, lang)}
        name={brandedTrainName(name)}
        trail={[]}
      />
      <TrainStopsProvider raw={getPageStops(name)}>
      <RememberPage
        lang={lang}
        trackUrl="trip"
        item={{
          href: path,
          title: name,
          sub: plan ? `${plan.from} → ${plan.to}` : sub,
          value: tr("list.avg", { x: fmt1(Math.max(0, shownAvg), lang) }),
          live: liveName,
        }}
      />
      <StickyTitle title={name} value={"Ø " + tr("list.avg", { x: fmt1(Math.max(0, shownAvg), lang) })} />
      <BackLink lang={lang} />
      <div className="two-col">
        <div className="main">
          <TrainHead
            name={name}
            kindLine={isFlixTrain(name) ? "" : unitKind({ category: "longDistance", type: unit.type })}
            path={path}
            sub={sub}
            shownAvg={shownAvg}
            liveName={liveName}
            shareText={shareText}
            url={url}
            shareLabel={tr("unit.shareTrain")}
            slug={slug}
            isLine={false}
            lang={lang}
            routeLine={
              <RouteName
                from={shortStation(originShown)}
                to={shortStation(unit.dest)}
                word={tr("route.to")}
              />
            }
            sched={sched}
            origin={unit.origin}
            dest={unit.dest}
            endsAbroad={endsAbroad}
            fOrigin={fOrigin}
            abroadDest={abroadDest}
            usualAvg={unit.avg}
            quiet
          />
          <h2 className="past-h">{tr("res.pastShort")}</h2>
          {swapHeadline ? (
            <>
              <Figure
                avg={abroadDest.avg}
                pct={abroadDest.latePct}
                pct6={null}
                lang={lang}
                sentence={<Rich text={tr("fig.unitDest", { dest: shortStation(unit.dest) })} />}
                basis={tr("abroad.destBasis", {
                  trips: fmtInt(abroadDest.measured, lang),
                  dest: shortStation(unit.dest),
                  source: abroadDest.sourceName,
                  span: spanLabel(abroadDest.firstMonth, abroadDest.lastMonth, lang),
                })}
              />
              <p className="note" style={{ marginTop: 10 }}>
                {unit.late6 !== null
                  ? tr("abroad.deNote", {
                      late: fmtLate(unit.avg),
                      pct: fmtShare1(unit.late, lang),
                      pct6: fmtShare1(unit.late6, lang),
                    })
                  : tr("abroad.deNoteNo6", { late: fmtLate(unit.avg), pct: fmtShare1(unit.late, lang) })}
              </p>
            </>
          ) : (
            <>
              <Figure
                avg={unit.avg}
                pct={unit.late}
                pct6={unit.late6}
                lang={lang}
                flix={isFlixTrain(name)}
                sentence={<Rich text={tr(endsAbroad ? "fig.unitAbroad" : "fig.end")} />}
                basis={tr("home.networkBasis", { trips: fmtInt(unit.measured, lang), span })}
              />
              {abroadDest ? (
                <p className="note" style={{ marginTop: 10 }}>
                  {abroadDest.cancelledPct !== null && abroadDest.cancelledPct >= 5
                    ? tr("abroad.destCalloutCanc", {
                        dest: shortStation(unit.dest),
                        late: fmtLate(abroadDest.avg),
                        trips: fmtInt(abroadDest.measured, lang),
                        pct: fmtShare1(abroadDest.latePct, lang),
                        canc: fmtShare1(abroadDest.cancelledPct, lang),
                        runs: fmtInt(abroadDest.runs, lang),
                        source: abroadDest.sourceName,
                      })
                    : tr("abroad.destCallout", {
                        dest: shortStation(unit.dest),
                        late: fmtLate(abroadDest.avg),
                        trips: fmtInt(abroadDest.measured, lang),
                        pct: fmtShare1(abroadDest.latePct, lang),
                        source: abroadDest.sourceName,
                      })}
                </p>
              ) : null}
            </>
          )}
          {latest ? (
            <p className="lately">
              {tr("res.lately", { month: monthLong(latest.month, lang), late: fmtLate(latest.avg) })}
            </p>
          ) : null}
          {unit.measured < params.searchFewRuns ? (
            <p className={cardStyles.warning}>
              {tr("res.few", {
                n: fmtInt(unit.measured, lang),
                min: params.searchMinRuns,
                fewMin: params.searchFewRuns,
              })}
            </p>
          ) : null}
          {ALERTS_ACTION ? (
            <AlertSignup action={ALERTS_ACTION} slug={slug} trainName={name} variant="train" lang={lang} />
          ) : null}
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
          <TrainRights train={name} endsAbroad={endsAbroad} lang={lang} arr={sched?.arr ?? null} />
        </div>
        <div className="aside">
          <UsualStops train={name} lang={lang} />
          <WeekdayBars values={unit.weekday} minRuns={params.searchMinWeekdayRuns} lang={lang} />
          {runs.length > 0 ? (
            <section className="blk" aria-labelledby="train-routes">
              <h2 id="train-routes">{tr("unit.routesTitle", { name })}</h2>
              <RouteList rows={runs} lang={lang} />
            </section>
          ) : null}
        </div>
      </div>
      </TrainStopsProvider>
    </main>
  );
}
