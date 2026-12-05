"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { SEARCH_INDEX, loadLine, loadStops } from "@/lib/searchClient";
import { latestMonth, lineKey, trainPageSlug, unitName, type SearchUnit } from "@/lib/searchCore";
import { fmt1, fmtDate, fmtDuration, fmtInt, fmtShare1, monthLong, spanLabel } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { makeT, type Key } from "@/lib/t";
import { absoluteUrl, portraitPath, unitHref } from "@/lib/site";
import { Arrow } from "../Arrow";
import { foreignOrigin, shownOrigin } from "@/lib/origins";
import { Figure } from "../Figure";
import { LiveNow } from "../LiveNow";
import { TripOrLive, WholeTrainDivider } from "../TripEnds";
import { SaveButton } from "../PageTools";
import { OwnStops } from "../OwnStops";
import { LastWeek } from "../LastWeek";
import { WeekdayBars } from "../WeekdayBars";
import { remember } from "@/lib/recent";
import { Rich } from "../Rich";
import { ShareButton } from "../ShareButton";
import { shortStation } from "@/lib/routeSlug";
import styles from "./SearchResult.module.css";

export const kindLabel = (u: SearchUnit, lang: Lang) => makeT(lang)(`res.kind.${u.kind}` as Key);
export const routeText = (u: SearchUnit) =>
  `${shortStation(u.kind === 0 ? shownOrigin(unitName(u), u.origin) : u.origin)} ${u.kind === 1 ? "↔" : "→"} ${shortStation(u.dest)}`;

function shareUrl(u: SearchUnit, lang: Lang): string {
  const slug = trainPageSlug(u);
  if (slug)
    return absoluteUrl(unitHref({ category: u.kind === 0 ? "longDistance" : "regional", slug }, lang));
  const p = new URLSearchParams({ q: unitName(u) });
  if (u.kind !== 0) p.set("u", u.key);
  return absoluteUrl(`${route(lang, "home")}?${p}`);
}

export function SearchResult({
  unit,
  lang,
  onOpenLine,
}: {
  unit: SearchUnit;
  lang: Lang;
  onOpenLine: (q: string, key: string) => void;
}) {
  const t = makeT(lang),
    { window: win, params } = SEARCH_INDEX,
    span = spanLabel(win.firstMonth, win.lastMonth, lang),
    name = unitName(unit);
  const [line, setLine] = useState<SearchUnit | null>(null),
    [abroadEnd, setAbroadEnd] = useState(false);
  useEffect(() => {
    let on = true;
    setAbroadEnd(false);
    if (unit.kind === 0)
      loadStops().then(
        (idx) => on && setAbroadEnd(idx.raw.foreign.includes(unit.dest)),
        () => undefined,
      );
    return () => {
      on = false;
    };
  }, [unit]);
  const targetSlug = trainPageSlug(unit),
    fullHref = targetSlug
      ? unitHref({ category: unit.kind === 0 ? "longDistance" : "regional", slug: targetSlug }, lang)
      : null;
  const ownHref =
    fullHref ??
    `${route(lang, "home")}?${new URLSearchParams(unit.kind === 0 ? { q: name } : { q: name, u: unit.key })}`;
  useEffect(() => {
    if (!unit.slug)
      remember(lang, {
        href: ownHref,
        title: name,
        sub: routeText(unit),
        value: t("list.avg", { x: fmt1(Math.max(0, unit.avg), lang) }),
        live: unit.kind === 0 ? name : undefined,
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownHref, lang]);
  useEffect(() => {
    let on = true;
    setLine(null);
    loadLine(unit).then(
      (l) => on && setLine(l),
      () => undefined,
    );
    return () => {
      on = false;
    };
  }, [unit]);
  const fOrigin = unit.kind === 0 ? foreignOrigin(name) : null,
    latest = latestMonth(unit, win.lastMonth);
  const shareText = t("res.shareText", {
    name,
    route: routeText(unit),
    late: t(unit.avg < 0 ? "res.early" : "res.late", { x: fmt1(Math.abs(unit.avg), lang) }),
    pct: fmtShare1(unit.late, lang),
    canc: fmtShare1(unit.cancelled, lang),
    span,
  });
  return (
    <article className={styles.card} aria-labelledby="result-name">
      <p className={styles.kicker}>{kindLabel(unit, lang)}</p>
      <div className={styles.titleRow}>
        <h3 id="result-name" className={styles.name}>
          {name}
        </h3>
        <SaveButton
          lang={lang}
          item={{
            kind: "train",
            href: fullHref ?? ownHref,
            title: name,
            sub: routeText(unit),
            avg: unit.avg,
            live: unit.kind === 0 ? name : undefined,
          }}
          words
        />
      </div>
      <p className={styles.route}>{routeText(unit)}</p>
      {unit.kind === 2 && unit.line ? (
        <p className={styles.lineNote}>
          {t("res.runsOn")}{" "}
          {unit.lineHash ? (
            <button
              type="button"
              className={styles.link}
              onClick={() => {
                const [type, num] = unit.line!.split(" ");
                onOpenLine(unit.line!, lineKey(type, num, unit.lineHash!));
              }}
            >
              {unit.line}
            </button>
          ) : (
            unit.line
          )}
          {line ? `, ${routeText(line)}` : ""}.
        </p>
      ) : null}
      {fOrigin ? (
        <p className={styles.lineNote}>
          {t("res.fromBorder", {
            origin: shortStation(fOrigin.origin),
            border: shortStation(fOrigin.border),
          })}
        </p>
      ) : null}
      {abroadEnd ? (
        <p className={styles.fineNote}>{t("res.toBorder", { dest: shortStation(unit.dest) })}</p>
      ) : null}
      {unit.kind === 0 ? (
        <>
          <TripOrLive
            train={name}
            lang={lang}
            fallback={
              <LiveNow
                train={name}
                lang={lang}
                quiet
                dest={abroadEnd ? shortStation(unit.dest) : undefined}
                origin={fOrigin ? undefined : shortStation(unit.origin)}
                usualAvg={unit.avg}
              />
            }
          />
          <OwnStops train={name} lang={lang} />
          <WholeTrainDivider
            train={name}
            from={shortStation(shownOrigin(name, unit.origin))}
            to={shortStation(unit.dest)}
            lang={lang}
          />
          <LastWeek
            train={name}
            lang={lang}
            origin={shortStation(shownOrigin(name, unit.origin))}
            dest={shortStation(unit.dest)}
            endsAbroad={abroadEnd}
            startsAbroad={Boolean(fOrigin)}
          />
        </>
      ) : null}
      <h4 className={styles.past}>{t("res.past", { span })}</h4>
      <div className={styles.leadWrap}>
        <Figure
          avg={unit.avg}
          pct={unit.late}
          pct6={unit.late6}
          lang={lang}
          sentence={<Rich text={t(abroadEnd ? "fig.unitAbroad" : "fig.unit")} />}
          basis={t("home.networkBasis", { trips: fmtInt(unit.measured, lang), span })}
        />
      </div>
      {latest ? (
        <p className="lately">
          {t("res.lately", {
            month: monthLong(latest.month, lang),
            late: t(latest.avg < 0 ? "res.early" : "res.late", { x: fmt1(Math.abs(latest.avg), lang) }),
          })}
        </p>
      ) : null}
      {unit.measured < params.searchFewRuns ? (
        <p className={styles.warning}>
          {t("res.few", {
            n: fmtInt(unit.measured, lang),
            min: params.searchMinRuns,
            fewMin: params.searchFewRuns,
          })}
        </p>
      ) : null}
      <dl className={styles.tiles}>
        <div className={styles.tile}>
          <dt>{t("res.cancPast")}</dt>
          <dd>{unit.cancelled === 0 ? t("res.cancNone") : fmtShare1(unit.cancelled, lang)}</dd>
          <dd className={styles.tileNote}>{t("res.cancelledNote", { n: fmtInt(unit.runs, lang) })}</dd>
        </div>
        <div className={styles.tile}>
          <dt>{t("res.worst")}</dt>
          <dd>{fmtDuration(unit.worst.delay, lang)}</dd>
          <dd className={styles.tileNote}>{fmtDate(unit.worst.date, lang)}</dd>
        </div>
      </dl>
      {unit.worst.origin && unit.worst.dest ? (
        <p className={styles.fine}>{t("res.worstRoute", { o: unit.worst.origin, d: unit.worst.dest })}</p>
      ) : null}
      <WeekdayBars values={unit.weekday} minRuns={params.searchMinWeekdayRuns} lang={lang} card />
      <div className="actions">
        <ShareButton
          lang={lang}
          title={`${name} · Zugmonitor`}
          text={shareText}
          url={shareUrl(unit, lang)}
          label={t("res.shareLabel")}
          image={
            unit.slug
              ? portraitPath(win.lastMonth, unit.slug, lang)
              : line?.slug
                ? portraitPath(win.lastMonth, line.slug, lang)
                : undefined
          }
          filename={unit.slug ?? line?.slug ?? "zugmonitor"}
        />
        {fullHref ? (
          <Link className="tl" href={fullHref} prefetch={false}>
            {t(unit.kind === 0 ? "res.fullTrain" : "res.fullLine")} <Arrow />
          </Link>
        ) : null}
      </div>
    </article>
  );
}
