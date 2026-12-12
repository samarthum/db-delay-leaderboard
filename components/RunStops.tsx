"use client";

import { useState } from "react";
import { clockOf } from "@/lib/liveClock";
import type { Lang } from "@/lib/i18n";
import { makeT } from "@/lib/t";
import { useLiveFeed } from "./useLiveFeed";

type Time = { plan: string; estimate: string | null };
type Call = { name: string; arrival: Time | null; departure: Time | null; cancelled: boolean; track: string | null };
type Answer = { ok: true; board: { calls: Call[]; asOf: string; pd: string; from: string } | null }
  | { ok: false; error: string };

export function RunStops({ train, departure, from, lang }: {
  train: string; departure: string; from: string; lang: Lang;
}) {
  const t = makeT(lang);
  const [open, setOpen] = useState(false);
  const answer = useLiveFeed<Answer>(open ? `/api/live/?train=${encodeURIComponent(train)}&calls=1` : null);
  const board = answer?.ok && answer.board?.pd === departure && answer.board.from === from ? answer.board : null;
  const next = board?.calls.findIndex((c) => !c.cancelled && c.arrival && c.arrival.plan > board.asOf);
  const time = (v: Time | null) => {
    if (!v) return "–";
    const changed = v.estimate && v.estimate !== v.plan;
    return (
      <>
        {changed ? <s>{clockOf(v.plan)}</s> : null}
        <span className="visually-hidden">{t(v.estimate ? "check.expected" : "check.plan")} </span>
        <b>{clockOf(v.estimate ?? v.plan)}</b>
        {(v.estimate ?? v.plan).slice(0, 6) > departure.slice(0, 6) ? <small>{t("check.nextDay")}</small> : null}
      </>
    );
  };
  return (
    <details className="run-stops" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{t("check.calls")}</summary>
      {!board ? <p role="status">{t(answer ? "check.callsMissing" : "check.loading")}</p> : (
        <>
          <div className="run-head"><span><s>{t("check.plan")}</s> {t("check.expected")}</span><span>{t("live.arr")}</span><span>{t("live.dep")}</span></div>
          <ol>
            {board.calls.map((c, i) => (
              <li key={i} data-next={i === next || undefined}>
                <span>
                  {i === next ? <small>{t("check.upcoming")}</small> : null}
                  {c.name}
                  {c.track && !c.cancelled ? <small>{t("live.plat", { p: c.track })}</small> : null}
                </span>
                {c.cancelled ? <strong>{t("live.canc")}</strong> : (
                  <><span className="num">{time(c.arrival)}</span><span className="num">{time(c.departure)}</span></>
                )}
              </li>
            ))}
          </ol>
          <p className="ln-src">{t("check.callsSource", { time: clockOf(board.asOf) })}</p>
        </>
      )}
    </details>
  );
}
