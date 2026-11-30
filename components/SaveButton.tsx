"use client";

import { useEffect, useState } from "react";
import type { Lang } from "@/lib/i18n";
import { parseTimeParam, timeParam } from "@/lib/routePage";
import { clock } from "@/lib/routeSearch";
import { shortStation } from "@/lib/routeSlug";
import { isSaved, onSavedChange, toggleSaved, type Saved } from "@/lib/saved";
import { loadStops } from "@/lib/searchClient";
import { makeT } from "@/lib/t";
import { tripFromUrl, tripQuery } from "@/lib/trip";
import { tripRecords } from "./TripEnds";

/** A 44 px star on a train or route page's title row: keeps the page on "Your trains" on the home page (this device only). */
export function SaveButton({
  lang,
  item,
  words = false,
  trackUrl,
}: {
  lang: Lang;
  item: Saved;
  /** Say it in words next to the star ("Save to home"). */
  words?: boolean;
  /** Keep active URL params (?on=&off= for a valid train leg, ?t= for a route time) in the saved bookmark. */
  trackUrl?: "trip" | "time";
}) {
  const t = makeT(lang);
  const [eff, setEff] = useState<Saved>(item);
  const [on, setOn] = useState(false);

  useEffect(() => {
    let alive = true;
    const apply = (next: Saved) => {
      if (!alive) return;
      setEff(next);
      setOn(isSaved(lang, next.href));
    };
    const sync = () => {
      if (trackUrl === "trip") {
        const trip = tripFromUrl(window.location.search);
        if (trip) {
          // Only save the leg when stops.json actually validates this train + pair.
          loadStops().then(
            (idx) => {
              const recs = tripRecords(idx, item.title, trip.on, trip.off);
              if (recs) {
                const canonOn = idx.raw.stations[recs.a[0]];
                const canonOff = idx.raw.stations[recs.b[0]];
                apply({ ...item, href: item.href + tripQuery({ on: canonOn, off: canonOff }), sub: `${shortStation(canonOn)} → ${shortStation(canonOff)}` });
              } else {
                apply(item);
              }
            },
            () => apply(item),
          );
          return;
        }
      } else if (trackUrl === "time") {
        const tm = parseTimeParam(new URLSearchParams(window.location.search).get("t"));
        if (tm !== null) {
          apply({ ...item, href: `${item.href}?t=${timeParam(tm)}`, sub: t("save.routeAt", { time: clock(tm), sub: item.sub }) });
          return;
        }
      }
      apply(item);
    };
    sync();
    const unsubSaved = onSavedChange(sync);
    window.addEventListener("popstate", sync);
    window.addEventListener("gp:url", sync);
    return () => {
      alive = false;
      unsubSaved();
      window.removeEventListener("popstate", sync);
      window.removeEventListener("gp:url", sync);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, item.href, item.sub, item.title, trackUrl]);

  const label = on ? t("save.remove") : t(eff.kind === "train" ? "save.addTrain" : "save.addRoute");
  return (
    <button type="button" className={words ? "savebtn savewords" : "iconlink savebtn"} aria-pressed={on} aria-label={label} title={label} onClick={() => setOn(toggleSaved(lang, eff))}>
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 3.6l2.5 5.4 5.9.6-4.4 4 1.3 5.8L12 16.4l-5.3 3 1.3-5.8-4.4-4 5.9-.6z" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      </svg>
      {words ? <span>{on ? t("save.wordsOn") : t("save.words")}</span> : null}
    </button>
  );
}
