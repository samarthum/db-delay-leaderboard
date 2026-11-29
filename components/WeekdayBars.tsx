"use client";

import { useEffect, useState } from "react";
import { fmt1 } from "@/lib/format";
import type { Lang } from "@/lib/i18n";
import { weekdayExtremes } from "@/lib/searchCore";
import { makeT, type Key } from "@/lib/t";
import styles from "./search/SearchResult.module.css";

function berlinWeekday(): number {
  const wd = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", weekday: "short" }).format(new Date());
  return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(wd);
}

/** Weekday delay breakdown for a train page: SSR-safe bars, with Berlin's current weekday highlighted on the client. */
export function WeekdayBars({ values, minRuns, lang }: { values: (number | null)[]; minRuns: number; lang: Lang }) {
  const t = makeT(lang);
  const [today, setToday] = useState(-1);
  useEffect(() => setToday(berlinWeekday()), []);
  const ext = weekdayExtremes(values);
  const top = Math.max(1, ...values.map((v) => v ?? 0));
  const lateText = (v: number) => (v < 0 ? t("res.early", { x: fmt1(-v, lang) }) : t("res.late", { x: fmt1(v, lang) }));
  const wd = (i: number) => t(`wd.${i}` as Key);
  const described = values.map((v, i) => `${wd(i)} ${v === null ? t("res.daysNoData") : lateText(v)}`).join(", ");

  return (
    <section className="blk" aria-labelledby="days-title">
      <h2 id="days-title">{t("res.days")}</h2>
      {today >= 0 && values[today] !== null ? (
        <p className={styles.today}>
          {t("res.today", {
            days: t(`wdp.${today}` as Key),
            late: lateText(values[today] as number),
          })}
        </p>
      ) : null}
      <p className="sec-sub">
        {ext
          ? t("res.daysText", {
              worst: wd(ext.worst),
              worstAvg: lateText(values[ext.worst] as number),
              best: wd(ext.best),
              bestAvg: lateText(values[ext.best] as number),
            })
          : t("res.daysTooFew")}
      </p>
      <div className={styles.bars} role="img" aria-label={t("res.daysAria", { list: described })}>
        {values.map((v, i) => (
          <div key={i} className={styles.day} aria-hidden="true">
            <span className={styles.dayValue}>{v === null ? "–" : fmt1(v, lang)}</span>
            <span className={styles.dayTrack}>
              <span
                className={`${styles.dayBar} ${ext && ext.worst === i ? styles.dayWorst : ""}`}
                style={{ height: v === null ? 0 : `${Math.max(4, Math.round((Math.max(v, 0) / top) * 100))}%` }}
              />
            </span>
            <span className={`${styles.dayName} ${i === today ? styles.dayToday : ""}`}>{t(`wds.${i}` as Key)}</span>
          </div>
        ))}
      </div>
      <p className="basis" style={{ marginTop: 10 }}>
        {t("res.daysFine", { n: minRuns })}
      </p>
    </section>
  );
}
