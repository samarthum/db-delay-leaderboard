"use client";

import { Children, useEffect, useState, type ReactNode } from "react";
import type { RouteEntry } from "@/lib/types";
import type { Lang } from "@/lib/i18n";
import { makeT } from "@/lib/t";
import { RouteList } from "./RouteList";

export function Tabs({
  ids,
  labels,
  label,
  children,
}: {
  ids: string[];
  labels: string[];
  label: string;
  children: ReactNode;
}) {
  const panels = Children.toArray(children),
    [on, setOn] = useState(0);
  useEffect(() => {
    const read = () => {
      const i = ids.indexOf(window.location.hash.slice(1));
      if (i >= 0) setOn(i);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [ids]);
  return (
    <>
      <div
        className={`seg c${labels.length} tight`}
        role="group"
        aria-label={label}
        style={{ marginTop: 16 }}
      >
        {labels.map((l, i) => (
          <button
            key={ids[i]}
            type="button"
            aria-pressed={on === i}
            aria-controls={`${ids[i]}-panel`}
            onClick={() => {
              setOn(i);
              window.history.replaceState(null, "", i === 0 ? window.location.pathname : `#${ids[i]}`);
            }}
          >
            {l}
          </button>
        ))}
      </div>
      {panels.map((p, i) => (
        <div key={ids[i]} id={`${ids[i]}-panel`} hidden={on !== i}>
          {p}
        </div>
      ))}
    </>
  );
}

export function RouteRanking({ league, lang }: { league: RouteEntry[]; lang: Lang }) {
  const t = makeT(lang),
    [by, setBy] = useState<"avg" | "late">("avg");
  const rows = [...league].sort((a, b) => (by === "avg" ? b.avg - a.avg : b.late - a.late)).slice(0, 10);
  return (
    <>
      <div className="seg c2 tight" role="group" aria-label={t("rank.sort.label")} style={{ marginTop: 14 }}>
        <button type="button" aria-pressed={by === "avg"} onClick={() => setBy("avg")}>
          {t("rank.sort.avg")}
        </button>
        <button type="button" aria-pressed={by === "late"} onClick={() => setBy("late")}>
          {t("rank.sort.late")}
        </button>
      </div>
      <RouteList rows={rows} lang={lang} by={by} rank db />
    </>
  );
}
