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

export function OwnStops({ train, lang }: { train: string; lang: Lang }) {
  const t = makeT(lang),
    router = useRouter(),
    stepRef = useRef<HTMLParagraphElement>(null),
    trip = useTripParams();
  const [open, setOpen] = useState(false),
    [stops, setStops] = useState<{ name: string; time: number | null; abroad: boolean }[] | null>(null);
  const [on, setOn] = useState<number | null>(null),
    [hasValidTrip, setHasValidTrip] = useState(false),
    [onTrainPage, setOnTrainPage] = useState(false);

  useEffect(() => {
    setOnTrainPage(/^\/(?:de\/zug|train)\//.test(window.location.pathname));
  }, []);
  useEffect(() => {
    const toggle = () => {
      setOn(null);
      setOpen((prev) => {
        if (!prev)
          requestAnimationFrame(() => {
            stepRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
            stepRef.current?.focus();
          });
        return !prev;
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
        const runs = idx.raw.trains
          .filter((x) => x[0] === type && x[1] === num)
          .sort((a, b) => b[2].length - a[2].length);
        if (!alive) return;
        setHasValidTrip(Boolean(trip && tripRecords(idx, train, trip.on, trip.off)));
        if (runs[0])
          setStops(
            runs[0][2].map((s: RawStop) => ({
              name: idx.raw.stations[s[0]],
              time: s[1] ?? s[2],
              abroad: countryOf(idx, s[0]) !== null,
            })),
          );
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
    const a = stops[on],
      b = stops[i],
      time = a.time;
    const stay = () => {
      window.history.pushState(
        null,
        "",
        `${window.location.pathname}?${new URLSearchParams({ on: a.name, off: b.name })}`,
      );
      window.dispatchEvent(new Event("gp:url"));
      setOpen(false);
      setOn(null);
      requestAnimationFrame(() =>
        document.querySelector(".trip")?.scrollIntoView({ behavior: "smooth", block: "start" }),
      );
    };
    if (hasValidTrip && onTrainPage) return stay();
    loadRouteTable().then((table) => {
      const slug = routeSlug(a.name, b.name);
      if (table[slug])
        softGo(router, route(lang, "route", slug) + (time !== null ? `?t=${timeParam(time)}` : ""));
      else if ((a.abroad || b.abroad) && onTrainPage) stay();
      else
        softGo(
          router,
          `${route(lang, "home")}?${new URLSearchParams({ q: `${time !== null ? `${clock(time)} ` : ""}${shortStation(a.name)} ${lang === "de" ? "nach" : "to"} ${shortStation(b.name)}`, r: "1" })}`,
        );
    });
  }

  const hideToggle = hasValidTrip && onTrainPage;
  if (hideToggle && !open) return null;
  return (
    <section className="own" aria-labelledby="own-h">
      {!hideToggle ? (
        <button type="button" className="own-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span id="own-h">{t("own.toggle")}</span>
        </button>
      ) : null}
      {open ? (
        <div className="own-body">
          <p
            ref={stepRef}
            tabIndex={-1}
            className="own-step"
            id={hideToggle ? "own-h" : undefined}
            aria-live="polite"
          >
            {on === null
              ? t("own.stepOn", { train })
              : t("own.stepOff", { from: shortStation(stops[on].name) })}
            {on !== null ? (
              <button type="button" className="own-reset" onClick={() => setOn(null)}>
                {t("own.reset")}
              </button>
            ) : null}
          </p>
          <ol className="own-list">
            {stops.map((s, i) => {
              const chosen = i === on,
                usable = on === null ? i < stops.length - 1 : i > on;
              return (
                <li key={`${s.name}${i}`}>
                  <button
                    type="button"
                    className={chosen ? "own-row own-on" : "own-row"}
                    disabled={!usable && !chosen}
                    aria-pressed={chosen}
                    onClick={() => pick(i)}
                  >
                    <span className="own-time">{s.time === null ? "" : clock(s.time)}</span>
                    <span className="own-name">{shortStation(s.name)}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      ) : null}
    </section>
  );
}
