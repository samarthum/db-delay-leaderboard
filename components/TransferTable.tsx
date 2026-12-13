"use client";

import Link from "next/link";
import { useState } from "react";
import { fmtInt, fmtShare } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { shortStation } from "@/lib/routeSlug";
import { makeT } from "@/lib/t";
import { MIN_CONNECTIONS, TRANSFER_GAPS, type TransferRow } from "@/lib/transferTimes";
import { Arrow } from "./Arrow";
import styles from "./TransferTable.module.css";

type Column = "name" | "fast" | "slow";
const rate = (r: TransferRow, col: "fast" | "slow") => (100 * r[col]) / r.n;

export function TransferTable({ rows, lang, span }: { rows: TransferRow[]; lang: Lang; span: string }) {
  const t = makeT(lang);
  const [gap, setGap] = useState(10);
  const [sort, setSort] = useState<{ col: Column; asc: boolean }>({ col: "name", asc: true });
  const selected = rows.filter((r) => r.gap === gap);
  const range = [...selected].sort((a, b) => rate(a, "fast") - rate(b, "fast"));
  const first = range[0], last = range[range.length - 1];
  const { col, asc } = sort;
  selected.sort((a, b) => {
    const diff = col === "name" ? shortStation(a.name).localeCompare(shortStation(b.name), "de")
      : rate(a, col) - rate(b, col);
    return asc ? diff : -diff;
  });
  const header = (key: Column, label: string) => (
    <th scope="col" aria-sort={col !== key ? "none" : asc ? "ascending" : "descending"}>
      <button type="button" onClick={() => setSort({ col: key, asc: key === col ? !asc : key === "name" })}>
        {label}<span aria-hidden="true" />
      </button>
    </th>
  );
  return (
    <>
      <h1 className="h1">{t("transfer.title", { gap })}</h1>
      <p className="basis">{t("cat.longDistance.tab")} · {span}</p>
      <p className="seglabel" id="transfer-gap">{t("transfer.gap")}</p>
      <div className="seg c5" role="group" aria-labelledby="transfer-gap">
        {TRANSFER_GAPS.map((g) => (
          <button type="button" key={g} aria-pressed={gap === g} onClick={() => setGap(g)}>{g}</button>
        ))}
      </div>
      <p aria-live="polite" className={styles.lead}>
        {first && last && t("transfer.lead", {
          first: shortStation(first.name), low: fmtShare(rate(first, "fast"), lang),
          last: shortStation(last.name), high: fmtShare(rate(last, "fast"), lang),
        })}
      </p>
      <Link href={route(lang, "change")} className="more" prefetch={false}>
        {t("transfer.check")} <Arrow />
      </Link>
      <details className="disc">
        <summary>{t("transfer.method")}</summary>
        <p>{t("transfer.scope", { gap, min: MIN_CONNECTIONS })}</p>
        <p>{t("transfer.walk")}</p>
        <p>{t("transfer.exclusions")}</p>
        <Link className="more" href={route(lang, "method")} prefetch={false}>Deutsche Bahn · piebro/deutsche-bahn-data</Link>
        <p>
          <a className="more" href="/transfer-times.csv" download>{t("transfer.csv")}</a>
        </p>
      </details>
      <table className={styles.table}>
        <caption>{t("transfer.heading")}</caption>
        <thead>
          <tr>{header("name", t("conn.station"))}{header("fast", t("conn.min", { n: 2 }))}{header("slow", t("conn.min", { n: 6 }))}</tr>
        </thead>
        <tbody>
          {selected.map((r) => (
            <tr key={r.name}>
              <th scope="row">
                <Link prefetch={false} href={`${route(lang, "change")}?s=${encodeURIComponent(r.name)}&gap=${gap}`}>
                  <strong>{shortStation(r.name)}</strong>
                  <span>{t("transfer.basis", { n: fmtInt(r.n, lang) })}</span>
                </Link>
              </th>
              {(["fast", "slow"] as const).map((key) => (
                <td key={key}>
                  {fmtShare(rate(r, key), lang)}
                  <div className={styles.track}><div style={{ width: rate(r, key) + "%" }} /></div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
