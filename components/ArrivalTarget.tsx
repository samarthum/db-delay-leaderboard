"use client";

import { useState } from "react";
import Link from "next/link";
import { clockAfter } from "@/lib/liveClock";
import { route, type Lang } from "@/lib/i18n";
import { makeT } from "@/lib/t";
import { Arrow } from "./Arrow";
import styles from "./ArrivalTarget.module.css";

// DB uses Berlin wall time. Compare an explicit local date and clock, including
// a late arrival that rolls past midnight. No target is sent to the server.
export function ArrivalTarget({ lang, from, to, planned, late, cancelled }: {
  lang: Lang; from: string; to: string; planned: string; late: number | null; cancelled?: boolean;
}) {
  const t = makeT(lang);
  const [time, setTime] = useState("");
  const [day, setDay] = useState(0);
  const start = Date.UTC(2000 + Number(planned.slice(0, 2)), Number(planned.slice(2, 4)) - 1, Number(planned.slice(4, 6)));
  const date = (offset: number) => new Date(start + offset * 86400000).toLocaleDateString(
    lang === "de" ? "de-DE" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const expected = Number(planned.slice(6, 8)) * 60 + Number(planned.slice(8)) + (late ?? 0);
  const [h, m] = time.split(":").map(Number);
  const margin = day * 1440 + h * 60 + m - expected;
  const forecast = clockAfter(planned, late ?? 0);
  const result = cancelled ? t("train.targetCancel") : late === null ? t("train.forecastMissing") :
    t(margin > 0 ? "train.spare" : margin < 0 ? "train.over" : "train.exact", {
      time: expected >= 1440 ? date(1) + " " + forecast : forecast, n: Math.abs(margin),
    });
  const query = new URLSearchParams({ q: from + (lang === "de" ? " nach " : " to ") + to, r: "1" });
  return (
    <details className={styles.target}>
      <summary>{t("train.target")}</summary>
      <label>{t("train.targetWhen")} · {to}
        <input type="time" value={time} onChange={e => setTime(e.target.value)} />
      </label>
      <label>{t("train.targetDate")}
        <select value={day} onChange={e => setDay(Number(e.target.value))}>
          {[-1, 0, 1].map(d => <option key={d} value={d}>{date(d)}</option>)}
        </select>
      </label>
      <output aria-live="polite">{time ? result : ""}</output>
      {time && (cancelled || (late !== null && margin < 0)) &&
        <Link prefetch={false} href={route(lang, "home") + "?" + query} className="tl">
          {t("train.other")} <Arrow />
        </Link>}
    </details>
  );
}
