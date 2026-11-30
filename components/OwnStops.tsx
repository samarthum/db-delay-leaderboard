"use client";

import { useRouter } from "next/navigation";
import { softGo } from "@/lib/deploy";
import { useEffect, useRef, useState } from "react";
import { route, type Lang } from "@/lib/i18n";
import { timeParam } from "@/lib/routePage";
import { clock, countryOf, type RawStop } from "@/lib/routeSearch";
import { routeSlug, shortStation } from "@/lib/routeSlug";
import { loadRouteTable, loadStops } from "@/lib/searchClient";
import { makeT } from "@/lib/t";
import { tripRecords, useTripParams } from "./TripEnds";

interface Stop {
  name: string;
  /** Planned departure (or arrival at the last stop), minutes after midnight. */
  time: number | null;
  abroad: boolean;
}

/**
 * "Getting on or off at another station?" under the live box of a train page or search card: the train's own German
 * stops in running order, from the per-stop data. Tap where you get on, then where you get off; that opens the route
 * between your two stops with this train's time, where the live board shows both of your ends and the train's own
 * average for exactly that pair (no per-stop figures here: they come from a different set of runs and would not match).
 * Renders nothing when the per-stop data has no record of the train.
 */
export function OwnStops({ train, lang }: { train: string; lang: Lang }) {
  const t = makeT(lang);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [stops, setStops] = useState<Stop[] | null>(null);
  const [on, setOn] = useState<number | null>(null);
  const [hasValidTrip, setHasValidTrip] = useState(false);
  const [onTrainPage, setOnTrainPage] = useState(false);
  const stepRef = useRef<HTMLParagraphElement>(null);
  const trip = useTripParams();
  useEffect(() => {
    setOnTrainPage(/^\/(?:de\/zug|train)\//.test(window.location.pathname));
  }, []);
  useEffect(() => {
    const toggle = () => {
      setOn(null);
      setOpen((prev) => {
        const next = !prev;
        if (next) {
          requestAnimationFrame(() => {
            stepRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
            stepRef.current?.focus();
          });
        }
        return next;
      });
    };
    window.addEventListener("gp:own-open", toggle);
    return () => window.removeEventListener("gp:own-open", toggle);
  }, []);
  useEffect(() => {
    let alive = true;
    const [type, num] = train.split(" ");
    loadStops().then(
      (idx) => {
        // A number can have several timetable variants: take the one with the most stops.
        const runs = idx.raw.trains.filter((x) => x[0] === type && x[1] === num).sort((a, b) => b[2].length - a[2].length);
        if (!alive) return;
        setHasValidTrip(Boolean(trip && tripRecords(idx, train, trip.on, trip.off)));
        if (!runs[0]) return;
        setStops(runs[0][2].map((s: RawStop) => ({ name: idx.raw.stations[s[0]], time: s[1] ?? s[2], abroad: countryOf(idx, s[0]) !== null })));
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [train, trip]);
  if (!stops || stops.length < 3) return null;

  function pick(i: number) {
    if (on === null) return setOn(i);
    if (i <= on || !stops) return;
    const a = stops[on];
    const b = stops[i];
    const time = a.time;
    const stayOnTrain = () => {
      const next = `${window.location.pathname}?${new URLSearchParams({ on: a.name, off: b.name }).toString()}`;
      window.history.pushState(null, "", next);
      window.dispatchEvent(new Event("gp:url"));
      setOpen(false);
      setOn(null);
      requestAnimationFrame(() => document.querySelector(".trip")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    };
    // When editing stops from an active "Your trip" view ("Change stops"), stay on this train page for any stop pair.
    if (hasValidTrip && onTrainPage) return stayOnTrain();
    loadRouteTable().then((table) => {
      const slug = routeSlug(a.name, b.name);
      if (table[slug]) {
        softGo(router, route(lang, "route", slug) + (time !== null ? `?t=${timeParam(time)}` : ""));
      } else if ((a.abroad || b.abroad) && onTrainPage) {
        stayOnTrain();
      } else {
        const q = `${time !== null ? `${clock(time)} ` : ""}${shortStation(a.name)} ${lang === "de" ? "nach" : "to"} ${shortStation(b.name)}`;
        softGo(router, `${route(lang, "home")}?${new URLSearchParams({ q, r: "1" }).toString()}`);
      }
    });
  }

  const hideToggle = hasValidTrip && onTrainPage;
  // When "Your trip" is already showing on a train page, its header has "Change stops": hide the duplicate closed bar.
  if (hideToggle && !open) return null;

  return (
    <section className="own" aria-labelledby="own-h">
      {!hideToggle ? (
        <button type="button" className="own-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span id="own-h">{t("own.toggle")}</span>
          <small>{t("own.toggleSub")}</small>
        </button>
      ) : null}
      {open ? (
        <div className="own-body">
          <p ref={stepRef} tabIndex={-1} className="own-step" id={hideToggle ? "own-h" : undefined} aria-live="polite">
            {on === null ? t("own.stepOn", { train }) : t("own.stepOff", { from: shortStation(stops[on].name) })}
            {on !== null ? (
              <button type="button" className="own-reset" onClick={() => setOn(null)}>
                {t("own.reset")}
              </button>
            ) : null}
          </p>
          <ol className="own-list">
            {stops.map((s, i) => {
              const chosen = i === on;
              const usable = on === null ? i < stops.length - 1 : i > on;
              return (
                <li key={`${s.name}${i}`}>
                  <button type="button" className={chosen ? "own-row own-on" : "own-row"} disabled={!usable && !chosen} aria-pressed={chosen} onClick={() => pick(i)}>
                    <span className="own-time">{s.time === null ? "" : clock(s.time)}</span>
                    <span className="own-name">{shortStation(s.name)}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          <p className="own-fine">{t("own.fine")}</p>
        </div>
      ) : null}
    </section>
  );
}
