"use client";

import { useState } from "react";
import { fmt1, fmtInt, fmtShare1, monthLabel, monthShort } from "@/lib/format";
import type { Lang } from "@/lib/i18n";
import { makeT } from "@/lib/t";
import type { Category, MonthPoint } from "@/lib/types";
import { Columns } from "./charts";
import { categoryCopy } from "./pageFormat";

export function MonthlyChart({ series, lang }: { series: Record<Category, MonthPoint[]>; lang: Lang }) {
  const t = makeT(lang),
    [category, setCategory] = useState<Category>("longDistance"),
    months = series[category];
  if (!months.length) return null;
  let worst = 0,
    best = 0;
  months.forEach((m, i) => {
    if (m.avgDelayMin > months[worst].avgDelayMin) worst = i;
    if (m.avgDelayMin < months[best].avgDelayMin) best = i;
  });
  const copy = categoryCopy(lang, category);
  return (
    <div>
      <div className="seg c2 tight" role="group" aria-label={t("network.monthly.show")}>
        {(["longDistance", "regional"] as Category[]).map((c) => (
          <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)}>
            {categoryCopy(lang, c).tab}
          </button>
        ))}
      </div>
      <p className="net-find">
        {t("network.monthly.summary", {
          plural: copy.plural,
          worstMonth: monthLabel(months[worst].month, lang),
          worstVal: fmt1(months[worst].avgDelayMin, lang),
          bestMonth: monthLabel(months[best].month, lang),
          bestVal: fmt1(months[best].avgDelayMin, lang),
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
        height={210}
        gap={5}
        label={t("network.monthly.aria", { plural: copy.plural })}
      />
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
                <td className="v">{fmt1(m.avgDelayMin, lang)}</td>
                <td className="v">{fmtShare1(m.fullCancelPct, lang)}</td>
                <td className="v">{fmtInt(m.runs, lang)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
