"use client";

import { useEffect, useState } from "react";
import type { Lang } from "@/lib/i18n";
import { remember, type Recent } from "@/lib/recent";
import { parseTimeParam, timeParam } from "@/lib/routePage";
import { clock } from "@/lib/routeSearch";
import { shortStation } from "@/lib/routeSlug";
import { loadStops } from "@/lib/searchClient";
import { makeT } from "@/lib/t";
import { tripFromUrl, tripQuery } from "@/lib/trip";
import { tripRecords } from "./TripEnds";

/** Puts this page on the visitor's "Recent" list in the search sheet. Renders nothing. */
export function RememberPage({ lang, item, trackUrl }: { lang: Lang; item: Recent; trackUrl?: "trip" | "time" }) {
  useEffect(() => {
    let alive = true;
    const sync = () => {
      if (trackUrl === "trip") {
        const trip = tripFromUrl(window.location.search);
        if (trip) {
          loadStops().then(
            (idx) => {
              if (!alive) return;
              const recs = tripRecords(idx, item.title, trip.on, trip.off);
              if (recs) {
                const canonOn = idx.raw.stations[recs.a[0]];
                const canonOff = idx.raw.stations[recs.b[0]];
                remember(lang, { ...item, href: item.href + tripQuery({ on: canonOn, off: canonOff }), sub: `${shortStation(canonOn)} → ${shortStation(canonOff)}` });
              } else {
                remember(lang, item);
              }
            },
            () => alive && remember(lang, item),
          );
          return;
        }
      } else if (trackUrl === "time") {
        const tm = parseTimeParam(new URLSearchParams(window.location.search).get("t"));
        if (tm !== null) {
          const t = makeT(lang);
          remember(lang, { ...item, href: `${item.href}?t=${timeParam(tm)}`, sub: t("save.routeAt", { time: clock(tm), sub: item.sub ?? "" }) });
          return;
        }
      }
      remember(lang, item);
    };
    sync();
    if (!trackUrl) {
      return () => {
        alive = false;
      };
    }
    window.addEventListener("popstate", sync);
    window.addEventListener("gp:url", sync);
    return () => {
      alive = false;
      window.removeEventListener("popstate", sync);
      window.removeEventListener("gp:url", sync);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, item.href, trackUrl]);
  return null;
}

/**
 * Phones: once the page's big figure has scrolled away, a slim bar keeps what this page is about and its number
 * ("Hamburg Hbf → Berlin Hbf · 41%") at the top. Hidden while the figure is on screen and on wide screens.
 */
export function StickyTitle({ title, value }: { title: string; value: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const fig = document.querySelector("main .fig");
    if (!fig || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setShow(!e.isIntersecting && e.boundingClientRect.top < 0), { threshold: 0 });
    io.observe(fig);
    return () => io.disconnect();
  }, []);
  return (
    <div className="sticky-title" data-show={show || undefined} aria-hidden="true">
      <div className="container">
        <span className="st-t">{title}</span>
        <span className="st-v">{value}</span>
      </div>
    </div>
  );
}
