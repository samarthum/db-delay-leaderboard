"use client";

import { useRouter } from "next/navigation";
import { softGo } from "@/lib/deploy";
import { useEffect, useRef, useState } from "react";
import { route, type Lang } from "@/lib/i18n";
import { timeParam } from "@/lib/routePage";
import { clock } from "@/lib/routeSearch";
import { routeSlug, shortStation } from "@/lib/routeSlug";
import { loadRouteTable } from "@/lib/searchClient";
import { usePageStops, useStops } from "./TrainStops";
import { makeT } from "@/lib/t";
import { tripRecords, useTripParams } from "./TripEnds";

export function OwnStops({ train, lang }: { train: string; lang: Lang }) {
  const t = makeT(lang),
    router = useRouter(),
    stepRef = useRef<HTMLParagraphElement>(null),
    trip = useTripParams();
  const [open, setOpen] = useState(false), [on, setOn] = useState<number | null>(null);
  const idx = useStops(), onTrainPage = Boolean(usePageStops());
  const stops = idx?.raw.trains.find((x) => x[0] + " " + x[1] === train)?.[2];
  const hasValidTrip = idx && trip && tripRecords(idx, train, trip.on, trip.off);
  useEffect(() => {
    setOpen(false);
    setOn(null);
  }, [train, trip?.on, trip?.off]);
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
  if (!idx || !stops || stops.length < 2) return null;
  const name = (i: number) => idx.raw.stations[stops[i][0]];
  function pick(i: number) {
    if (on === null) {
      setOn(i);
      requestAnimationFrame(() => document.querySelector(".own-on")?.scrollIntoView({ block: "center" }));
      return;
    }
    if (i <= on || !stops) return;
    const a = { name: name(on) }, b = { name: name(i) }, time = stops[on][1];
    if (onTrainPage) {
      window.history.pushState(null, "", window.location.pathname + "?" +
        new URLSearchParams({ on: a.name, off: b.name }));
      window.dispatchEvent(new Event("gp:url"));
      setOpen(false);
      setOn(null);
      requestAnimationFrame(() => {
        const panel = document.querySelector<HTMLElement>(".trip");
        panel?.focus({ preventScroll: true });
        panel?.scrollIntoView({ block: "start" });
      });
      return;
    }
    loadRouteTable().then((table) => {
      const slug = routeSlug(a.name, b.name);
      if (table[slug])
        softGo(router, route(lang, "route", slug) + (time !== null ? `?t=${timeParam(time)}` : ""));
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
        <button type="button" className="own-toggle" aria-expanded={open} onClick={() => { setOn(null); setOpen(!open); }}>
          <span id="own-h">{t("check.stops")}</span>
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
              : t("own.stepOff", { from: shortStation(name(on)) })}
            {on !== null ? (
              <button type="button" className="own-reset" onClick={() => setOn(null)}>
                {t("own.reset")}
              </button>
            ) : null}
          </p>
          <p className="own-hint">{t(on === null ? "check.usualDep" : "check.usualArr")}</p>
          <ol className="own-list">
            {stops.map((s, i) => {
              const chosen = i === on,
                departure = chosen || on === null,
                time = departure ? s[1] : s[2],
                afterMidnight = on !== null && i > on && time !== null && time < (stops[on][1] ?? 0),
                usable = time !== null && (on === null
                  ? stops.slice(i + 1).some((z) => z[2] !== null && z[8] > s[8])
                  : i > on && s[8] > stops[on][8] && name(i) !== name(on));
              return (
                <li key={i}>
                  <button
                    type="button"
                    className={chosen ? "own-row own-on" : "own-row"}
                    disabled={!usable && !chosen}
                    aria-pressed={chosen}
                    onClick={() => chosen ? setOn(null) : pick(i)}
                  >
                    <span className="own-time">{time === null ? "–" : clock(time)}</span>
                    <span className="own-name">{shortStation(name(i))}
                      {afterMidnight ? <small>{t("check.nextDay")}</small> : null}
                    </span>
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
