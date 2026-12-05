"use client";

import { useState } from "react";
import { fmt1, fmtInt, fmtShare1, monthLabel, monthShort } from "@/lib/format";
import type { Lang } from "@/lib/i18n";
import { makeT } from "@/lib/t";
import type { Category, MonthPoint } from "@/lib/types";
import { Columns } from "./charts";
import { categoryCopy } from "./pageFormat";

type Point = Pick<MonthPoint, "month" | "runs"> & { avgDelayMin: number | null; fullCancelPct: number | null };
/** One series the chart can show: its tab label and the plural used in its sentences ("long-distance trains"). */
export interface ChartTab {
  key: string;
  tab: string;
  plural: string;
}

/** Average delay per month. By default long-distance and regional with a toggle (Network page); `tabs` picks other
 *  series (one tab hides the toggle), `reference` adds a dashed comparison line with its one-line note. */
export function MonthlyChart({
  series,
  lang,
  tabs,
  reference,
}: {
  series: Record<string, Point[]>;
  lang: Lang;
  tabs?: ChartTab[];
  reference?: { values: (number | null)[]; note: string };
}) {
  const t = makeT(lang),
    shown: ChartTab[] =
      tabs ??
      (["longDistance", "regional"] as Category[]).map((c) => ({
        key: c,
        tab: categoryCopy(lang, c).tab,
        plural: categoryCopy(lang, c).plural,
      })),
    [key, setKey] = useState(shown[0].key),
    copy = shown.find((s) => s.key === key) ?? shown[0],
    months = series[copy.key] ?? [];
  const known = months
    .map((m, i) => ({ v: m.avgDelayMin, i }))
    .filter((x): x is { v: number; i: number } => x.v !== null);
  if (!known.length) return null;
  const worst = known.reduce((a, b) => (b.v > a.v ? b : a)).i,
    best = known.reduce((a, b) => (b.v < a.v ? b : a)).i;
  return (
    <div>
      {shown.length > 1 ? (
        <div className="seg c2 tight" role="group" aria-label={t("network.monthly.show")}>
          {shown.map((c) => (
            <button key={c.key} type="button" aria-pressed={key === c.key} onClick={() => setKey(c.key)}>
              {c.tab}
            </button>
          ))}
        </div>
      ) : null}
      <p className="net-find">
        {t("network.monthly.summary", {
          plural: copy.plural,
          worstMonth: monthLabel(months[worst].month, lang),
          worstVal: fmt1(months[worst].avgDelayMin!, lang),
          bestMonth: monthLabel(months[best].month, lang),
          bestVal: fmt1(months[best].avgDelayMin!, lang),
        })}
      </p>
      <Columns
        items={months.map((m, i) => ({
          label: monthShort(m.month, lang).charAt(0),
          value: m.avgDelayMin,
          color: i === worst ? "#14161A" : "#9AA0A8",
        }))}
        lang={lang}
        unit="min"
        reference={reference?.values}
        height={210}
        gap={5}
        label={t("network.monthly.aria", { plural: copy.plural })}
      />
      {reference ? <p className="basis">{reference.note}</p> : null}
      <details className="disc">
        <summary>{t("network.monthly.tableCaption", { cat: copy.tab })}</summary>
        <table className="bt">
          <thead>
            <tr>
              <th scope="col">{t("network.monthly.colMonth")}</th>
              <th scope="col" className="r">
                {t("network.monthly.colAvg")}
              </th>
              <th scope="col" className="r">
                {t("network.monthly.colCanc")}
              </th>
              <th scope="col" className="r">
                {t("network.monthly.colRuns")}
              </th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month} className="ro">
                <th scope="row" style={{ fontWeight: 600 }}>
                  {monthLabel(m.month, lang)}
                </th>
                <td className="v">{m.avgDelayMin === null ? "–" : fmt1(m.avgDelayMin, lang)}</td>
                <td className="v">{m.fullCancelPct === null ? "–" : fmtShare1(m.fullCancelPct, lang)}</td>
                <td className="v">{fmtInt(m.runs, lang)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
