"use client";

import Link from "next/link";
import { useState } from "react";
import type { TrainDirectoryRow } from "@/lib/data";
import { fmt1 } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { makeT } from "@/lib/t";
import { Arrow } from "./Arrow";

type Train = Pick<TrainDirectoryRow, "slug" | "name" | "num" | "origin" | "dest" | "avg">;
const compact = (s: string) => s.replace(/\s+/g, "").toUpperCase();

export function StationTrains({ station, trains, lang }: { station: string; trains: Train[]; lang: Lang }) {
  const t = makeT(lang), [text, setText] = useState("");
  const q = compact(text);
  const hits = q ? trains.filter((r) => compact(r.name).startsWith(q) || r.num.startsWith(q)) : trains;
  const exact = (r: Train) => compact(r.name) === q || r.num === q;
  if (q) hits.sort((a, b) => Number(exact(b)) - Number(exact(a)));
  const visible = hits.slice(0, 12);
  const more = hits.slice(12).sort((a, b) => a.name.localeCompare(b.name, lang, { numeric: true }));

  return (
    <>
      {trains.length > 12 ? (
        <input type="search" className="station-filter" aria-label={t("station.filter")}
          placeholder={t("station.filter")} value={text} maxLength={24}
          autoComplete="off" onChange={(e) => setText(e.target.value)} />
      ) : null}
      {!visible.length ? <p role="status" className="note">{t("q.noneTitle", { q: text })}</p> : (
        <table className="bt">
          <colgroup><col /><col style={{ width: 92 }} /></colgroup>
          <tbody>
            {visible.map((tr) => (
              <tr key={tr.slug} className="tap">
                <td className="two">
                  <Link href={route(lang, "train", tr.slug)} prefetch={false}>
                    <b>{tr.name}</b>
                    <span>{tr.origin} <Arrow /> {tr.dest}</span>
                  </Link>
                </td>
                <td className="v">{tr.avg === null ? "–" : t("list.avg", { x: fmt1(tr.avg, lang) })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {more.length ? (
        <details className="fold station-numbers">
          <summary><span>{t("station.moreTrains", { name: station })}</span></summary>
          <ul className="body">
            {more.map(({ name, slug }) => (
              <li key={slug}><Link prefetch={false} href={route(lang, "train", slug)}>{name}</Link></li>
            ))}
          </ul>
        </details>
      ) : null}
    </>
  );
}
