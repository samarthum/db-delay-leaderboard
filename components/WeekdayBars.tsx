"use client";

import { useEffect, useState } from "react";
import { fmt1 } from "@/lib/format";
import type { Lang } from "@/lib/i18n";
import { weekdayExtremes } from "@/lib/searchCore";
import { makeT, type Key } from "@/lib/t";
import styles from "./search/SearchResult.module.css";

const berlinWeekday = () =>
  ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", weekday: "short" }).format(new Date()),
  );

export function WeekdayBars({
  values,
  minRuns,
  lang,
  card = false,
}: {
  values: (number | null)[];
  minRuns: number;
  lang: Lang;
  card?: boolean;
}) {
  const t = makeT(lang),
    [today, setToday] = useState(-1);
  useEffect(() => setToday(berlinWeekday()), []);
  const ext = weekdayExtremes(values),
    top = Math.max(1, ...values.map((v) => v ?? 0));
  const described = values
    .map(
      (v, i) =>
        `${t(`wd.${i}` as Key)} ${v === null ? t("res.daysNoData") : t(v < 0 ? "res.early" : "res.late", { x: fmt1(Math.abs(v), lang) })}`,
    )
    .join(", ");
  return (
    <section className={card ? styles.days : "blk"} aria-labelledby="days-title">
      {card ? (
        <h4 id="days-title" className={styles.h}>
          {t("res.days")}
        </h4>
      ) : (
        <h2 id="days-title">{t("res.days")}</h2>
      )}
      {!ext ? <p className={card ? styles.text : "sec-sub"}>{t("res.daysTooFew")}</p> : null}
      <div className={styles.bars} role="img" aria-label={t("res.daysAria", { list: described })}>
        {values.map((v, i) => (
          <div key={i} className={styles.day} aria-hidden="true">
            <span className={styles.dayValue}>{v === null ? "–" : fmt1(v, lang)}</span>
            <span className={styles.dayTrack}>
              <span
                className={`${styles.dayBar} ${ext && ext.worst === i ? styles.dayWorst : ""}`}
                style={{
                  height: v === null ? 0 : `${Math.max(4, Math.round((Math.max(v, 0) / top) * 100))}%`,
                }}
              />
            </span>
            <span className={`${styles.dayName} ${i === today ? styles.dayToday : ""}`}>
              {t(`wds.${i}` as Key)}
            </span>
          </div>
        ))}
      </div>
      {values.some((v) => v === null) ? (
        <p className={card ? styles.fine : "basis"} style={card ? undefined : { marginTop: 8 }}>
          {t("res.daysFine", { n: minRuns })}
        </p>
      ) : null}
    </section>
  );
}
