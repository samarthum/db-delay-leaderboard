import Link from "next/link";
import { delayColor } from "@/lib/colors";
import { getStats } from "@/lib/data";
import { fmt1, fmtInt, fmtShare1, monthLong } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { getMonthSlugs, type MonthReport, type MonthTrainRow } from "@/lib/months";
import { shortStation } from "@/lib/routeSlug";
import { monthMetadata } from "@/lib/seo";
import { absoluteUrl, monthImagePath } from "@/lib/site";
import { makeT } from "@/lib/t";
import { Arrow } from "../Arrow";
import { PageLd } from "../PageLd";
import { Rich } from "../Rich";
import { ShareButton } from "../ShareButton";

function TrainRows({ rows, lang, t, bars = false }: { rows: MonthTrainRow[]; lang: Lang; t: ReturnType<typeof makeT>; bars?: boolean }) {
  const top = Math.max(1, ...rows.map((r) => Math.max(0, r.avg)));
  return (
    <table className="bt">
      <colgroup>
        <col style={{ width: 28 }} />
        <col />
        {bars ? <col style={{ width: 56 }} /> : null}
        <col style={{ width: bars ? 72 : 114 }} />
      </colgroup>
      <tbody>
        {rows.map((r, i) => (
          <tr key={r.name} className="tap">
            <td className="rk">{i + 1}</td>
            <td className="two">
              <Link href={route(lang, "train", r.slug)} prefetch={false}>
                <b>{r.name}</b>
                <span>
                  {shortStation(r.origin)} <Arrow /> {shortStation(r.dest)}
                </span>
              </Link>
            </td>
            {bars ? (
              <td className="bar">
                <span>
                  <i style={{ width: `${Math.max(2, (100 * Math.max(0, r.avg)) / top)}%`, background: delayColor(Math.max(0, r.avg)) }} />
                </span>
              </td>
            ) : null}
            <td className="v" style={r.avg < 0 ? { color: "var(--safe)" } : undefined}>
              {r.avg < 0 ? t("month.early", { x: fmt1(-r.avg, lang) }) : t("rank.avg", { x: fmt1(r.avg, lang) })}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Shareable monthly punctuality report card: headline average, month-over-month delta, key facts, worst & best trains. */
export function MonthPage({ report, lang }: { report: MonthReport; lang: Lang }) {
  const t = makeT(lang);
  const label = monthLong(report.month, lang);
  const ld = report.longDistance;
  const reg = report.regional;
  const prev = report.prevMonth;
  const diff = prev ? Math.round((ld.avgDelayMin - prev.avgDelayMin) * 10) / 10 : null;
  const vsLine =
    prev && diff !== null
      ? diff < 0
        ? t("month.vsDown", { diff: fmt1(-diff, lang), prev: monthLong(prev.month, lang), prevAvg: fmt1(prev.avgDelayMin, lang) })
        : diff > 0
          ? t("month.vsUp", { diff: fmt1(diff, lang), prev: monthLong(prev.month, lang), prevAvg: fmt1(prev.avgDelayMin, lang) })
          : t("month.vsSame", { prev: monthLong(prev.month, lang), prevAvg: fmt1(prev.avgDelayMin, lang) })
      : null;

  const worseLine =
    report.worseMonths === 0
      ? t("month.worse0", { n: report.windowMonths })
      : t("month.worse", { worse: report.worseMonths, n: report.windowMonths });

  const worstTop = report.worstTrains[0];
  const shareText = worstTop
    ? t("month.shareText", {
        month: label,
        avg: fmt1(ld.avgDelayMin, lang),
        canc: fmtShare1(ld.fullCancelPct, lang),
        worst: worstTop.name,
        worstAvg: fmt1(worstTop.avg, lang),
      })
    : t("month.shareTextNoWorst", {
        month: label,
        avg: fmt1(ld.avgDelayMin, lang),
        canc: fmtShare1(ld.fullCancelPct, lang),
      });
  const path = route(lang, "month", report.month);
  const others = getMonthSlugs().filter((m) => m !== report.month);
  const monthCount = getStats().window.monthCount;

  return (
    <main id="main" className="container page">
      <PageLd lang={lang} path={path} meta={monthMetadata(report, lang)} name={label} trail={[{ name: t("nav.recap"), path: route(lang, "recap") }]} />

      <p className="basis" style={{ marginTop: 18, fontWeight: 600, color: "var(--ink-2)", fontSize: 15 }}>
        {t("month.kicker")}
      </p>
      <div className="titlerow" style={{ marginTop: 2 }}>
        <h1 className="h1">{label}</h1>
        <div className="acts">
          <ShareButton
            look="icon"
            lang={lang}
            title={`${t("month.kicker")}: ${label} · Zugmonitor`}
            text={shareText}
            url={absoluteUrl(path)}
            label={t("month.share")}
            image={monthImagePath(report.month, "month-portrait", lang)}
            filename={`zugmonitor-${report.month}`}
          />
        </div>
      </div>
      <p className="lead" style={{ marginTop: 8, fontSize: 16 }}>
        {t("month.lede", { measured: fmtInt(ld.measured, lang), runs: fmtInt(ld.runs, lang) })}
      </p>

      <div className="two-col">
        <div className="main">
          <div className="fig">
            <div className="figrow">
              <span className="big num">
                {Math.max(0, Math.round(ld.avgDelayMin))}
                <span className="u">{t("unit.min")}</span>
              </span>
              <p className="figtext">
                <Rich text={t("month.fig", { month: label })} />
              </p>
            </div>
            {vsLine ? (
              <p className="lately" style={{ marginTop: 10 }}>
                {vsLine}
              </p>
            ) : null}
            <p className="basis" style={{ marginTop: 6 }}>
              {worseLine}
            </p>
          </div>

          <dl className="kv" style={{ marginTop: 16 }}>
            <div>
              <dt>{t("month.fact.avg")}</dt>
              <dd>
                {fmt1(ld.avgDelayMin, lang)} {t("unit.min")}
              </dd>
            </div>
            <div>
              <dt>{t("month.fact.median")}</dt>
              <dd>
                {fmt1(ld.medianDelayMin, lang)} {t("unit.min")}
              </dd>
            </div>
            <div>
              <dt>
                {t("month.fact.canc")}
                <small>{t("unit.cancNote", { n: fmtInt(ld.runs, lang) })}</small>
              </dt>
              <dd>{fmtShare1(ld.fullCancelPct, lang)}</dd>
            </div>
          </dl>

          <p className="note" style={{ marginTop: 14 }}>
            <strong>{t("month.fact.regional")}:</strong>{" "}
            {t("month.regionalNote", {
              avg: fmt1(reg.avgDelayMin, lang),
              canc: fmtShare1(reg.fullCancelPct, lang),
              runs: fmtInt(reg.runs, lang),
            })}
          </p>

          <div className="actions" style={{ marginTop: 18 }}>
            <ShareButton
              lang={lang}
              title={`${t("month.kicker")}: ${label} · Zugmonitor`}
              text={shareText}
              url={absoluteUrl(path)}
              label={t("month.share")}
              image={monthImagePath(report.month, "month-portrait", lang)}
              filename={`zugmonitor-${report.month}`}
            />
          </div>
        </div>

        <div className="aside">
          {report.worstTrains.length > 0 ? (
            <section className="blk" aria-labelledby="month-worst">
              <h2 id="month-worst">{t("month.worst.title", { month: label })}</h2>
              <p className="sec-sub">{t("month.worst.sub", { min: report.minTrainRuns, month: label })}</p>
              <TrainRows rows={report.worstTrains} lang={lang} t={t} bars />
            </section>
          ) : null}

          {report.bestTrains.length > 0 ? (
            <section className="blk" aria-labelledby="month-best">
              <h2 id="month-best">{t("month.best.title", { month: label })}</h2>
              <p className="sec-sub">{t("month.best.sub", { min: report.minTrainRuns, month: label })}</p>
              <TrainRows rows={report.bestTrains} lang={lang} t={t} />
            </section>
          ) : null}
        </div>
      </div>

      <section className="sec" aria-labelledby="month-more">
        <h2 id="month-more">{others.length > 0 ? t("month.others") : t("month.more")}</h2>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px 20px", marginTop: 8 }}>
          {others.map((m) => (
            <Link key={m} href={route(lang, "month", m)} className="tl" prefetch={false}>
              {monthLong(m, lang)} <Arrow />
            </Link>
          ))}
          <Link href={route(lang, "recap")} className="tl" prefetch={false}>
            {t("month.recapLink", { n: monthCount })} <Arrow />
          </Link>
          <Link href={route(lang, "ranking")} className="tl" prefetch={false}>
            {t("nav.ranking")} <Arrow />
          </Link>
        </div>
      </section>
    </main>
  );
}
