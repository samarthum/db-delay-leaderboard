import Link from "next/link";
import { delayColor } from "@/lib/colors";
import { getFlixHub, getFlixTrains, getSearchParams, getStats } from "@/lib/data";
import { FLIX_RIGHTS_ID } from "@/lib/flixtrain";
import { fmt1, fmtInt, fmtShare1, spanLabel } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { flixtrainMetadata } from "@/lib/seo";
import { makeT } from "@/lib/t";
import { Arrow } from "../Arrow";
import { Figure } from "../Figure";
import { MonthlyChart } from "../MonthlyChart";
import { OpenOnHash } from "../OpenOnHash";
import { PageLd } from "../PageLd";
import { Rich } from "../Rich";

const RIGHTS = ["flx.r1", "flx.r2", "flx.r3", "flx.r4", "flx.r5"] as const;

/** /flixtrain/ and /de/flixtrain/: how late FlixTrain is, its regular FLX trains, and where to claim (from Flix, not DB).
 *  With data/types.json: FlixTrain's own average, 15+ share, 60+ share, cancellations and months, each against DB's
 *  ICE and IC. Until the monthly job has written that file: the verified 60+ shares of compensation.json only
 *  (`getFlixHub` decides, for the meta description and llms files too). */
export function FlixTrainPage({ lang }: { lang: Lang }) {
  const t = makeT(lang),
    w = getStats().window,
    span = spanLabel(w.firstMonth, w.lastMonth, lang),
    trains = getFlixTrains(),
    { full, lite } = getFlixHub();
  const path = route(lang, "flixtrain"),
    n = fmtInt(trains.length, lang);
  return (
    <main id="main" className="container page">
      <PageLd
        lang={lang}
        path={path}
        meta={flixtrainMetadata(lang)}
        name={t("flx.h1")}
        kind="CollectionPage"
        trail={[{ name: t("cat.longDistance.back"), path: route(lang, "trains") }]}
      />
      <OpenOnHash id={FLIX_RIGHTS_ID} />
      <Link href={route(lang, "trains")} className="back" prefetch={false}>
        <Arrow back /> {t("cat.longDistance.back")}
      </Link>
      <h1 className="h1" style={{ marginTop: 4 }}>
        {t("flx.h1")}
      </h1>

      {full ? (
        <>
          <Figure
            avg={full.flx.avgDelayMin!}
            pct={full.flx.latePct!}
            pct6={full.flx.late6Pct}
            sentence={<Rich text={t("flx.fig")} />}
            basis={t("home.networkBasis", { trips: fmtInt(full.flx.measured, lang), span })}
            lang={lang}
            decimals
            flix
          />
          {full.db.latePct !== null ? (
            <p className="lead" style={{ marginTop: 14 }}>
              {/* Whole minutes, like the figure's big number right above it: one precision for the two averages. */}
              {t("flx.vsDb", {
                avg: fmtInt(Math.max(0, Math.round(full.db.avgDelayMin!)), lang),
                late: fmtShare1(full.db.latePct, lang),
              })}
            </p>
          ) : null}
          <dl className="kv" style={{ marginTop: 16 }}>
            {full.flx.late60Pct !== null && full.db.late60Pct !== null ? (
              <div>
                <dt>
                  {t("flx.t60")}
                  <small>{t("flx.vs.db", { pct: fmtShare1(full.db.late60Pct, lang) })}</small>
                </dt>
                <dd>{fmtShare1(full.flx.late60Pct, lang)}</dd>
              </div>
            ) : null}
            {full.flx.fullCancelPct !== null && full.db.fullCancelPct !== null ? (
              <div>
                <dt>
                  {t("unit.cancTile")}
                  <small>{t("flx.vs.db", { pct: fmtShare1(full.db.fullCancelPct, lang) })}</small>
                </dt>
                <dd>{fmtShare1(full.flx.fullCancelPct, lang)}</dd>
              </div>
            ) : null}
          </dl>
          <section className="sec" aria-labelledby="flx-monthly">
            <h2 id="flx-monthly">{t("network.monthly.title")}</h2>
            <MonthlyChart
              series={{ FLX: full.flx.monthly }}
              tabs={[{ key: "FLX", tab: t("flx.chart.tab"), plural: t("flx.chart.plural") }]}
              reference={{
                values: full.flx.monthly.map(
                  (m) => full.db.monthly.find((d) => d.month === m.month)?.avgDelayMin ?? null,
                ),
                note: t("flx.chart.ref"),
              }}
              lang={lang}
            />
          </section>
        </>
      ) : lite ? (
        <>
          <p className="lead" style={{ marginTop: 8 }}>
            <Rich text={t("flx.lite", { p60: fmtShare1(lite.flxP60, lang), ice60: fmtShare1(lite.iceP60, lang) })} />
          </p>
          <p className="basis" style={{ marginTop: 8 }}>
            {t("home.networkBasis", { trips: fmtInt(lite.measured, lang), span })}
          </p>
        </>
      ) : null}

      <section className="sec" aria-labelledby="flx-trains">
        <h2 id="flx-trains">{t("flx.trains")}</h2>
        <p className="basis">{t("flx.trains.sub", { n, min: fmtInt(getSearchParams().searchMinRuns, lang), span })}</p>
        <table className="bt">
          <colgroup>
            <col />
            <col style={{ width: 84 }} />
          </colgroup>
          <tbody>
            {trains.map((row) => (
              <tr key={row.slug} className="tap">
                <td className="two">
                  <Link href={route(lang, "train", row.slug)} prefetch={false}>
                    <b>{row.name}</b>
                    <span>
                      {row.origin} <Arrow /> {row.dest}
                    </span>
                  </Link>
                </td>
                <td className="v" style={{ color: delayColor(row.avg) }}>
                  {t("list.avg", { x: fmt1(Math.max(0, row.avg), lang) })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div className="folds" style={{ marginTop: 28 }}>
        <details className="fold" id={FLIX_RIGHTS_ID}>
          <summary>
            <span>{t("flx.r.sum")}</span>
          </summary>
          <div className="body">
            {RIGHTS.map((k) => (
              <p key={k} className="note">
                <Rich text={t(k)} />
              </p>
            ))}
            <p className="basis" style={{ marginTop: 12 }}>
              <Rich text={t("flx.r.src")} />
            </p>
          </div>
        </details>
      </div>
    </main>
  );
}
