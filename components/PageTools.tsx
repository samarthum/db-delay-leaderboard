"use client";

import { useEffect, useState } from "react";
import type { Lang } from "@/lib/i18n";
import { remember, type Recent } from "@/lib/recent";
import { isSaved, onSavedChange, toggleSaved, type Saved } from "@/lib/saved";
import { parseTimeParam, timeParam } from "@/lib/routePage";
import { fmt1 } from "@/lib/format";
import { clock } from "@/lib/routeSearch";
import { shortStation } from "@/lib/routeSlug";
import { loadStops } from "@/lib/searchClient";
import { makeT } from "@/lib/t";
import { tripFromUrl, tripQuery } from "@/lib/trip";
import { Arrow } from "./Arrow";
import { usePageStops } from "./TrainStops";
import { tripRecords } from "./TripEnds";

function resolveTracked<T extends { href: string; title: string; sub?: string }>(
  lang: Lang,
  item: T,
  trackUrl: "trip" | "time" | undefined,
  page: ReturnType<typeof usePageStops>,
  onResolved: (next: T) => void,
) {
  if (trackUrl === "trip") {
    const trip = tripFromUrl(window.location.search);
    if (trip) {
      (page ? Promise.resolve(page) : loadStops()).then(
        (idx) => {
          const recs = tripRecords(idx, item.title, trip.on, trip.off);
          if (recs) {
            const on = idx.raw.stations[recs.a[0]],
              off = idx.raw.stations[recs.b[0]];
            onResolved({
              ...item,
              href: item.href + tripQuery({ on, off }),
              value: recs.b[6] === null ? undefined : makeT(lang)("list.avg", { x: fmt1(recs.b[6], lang) }),
              sub: `${shortStation(on)} → ${shortStation(off)}`,
            });
          } else onResolved(item);
        },
        () => onResolved(item),
      );
      return;
    }
  } else if (trackUrl === "time") {
    const tm = parseTimeParam(new URLSearchParams(window.location.search).get("t"));
    if (tm !== null) {
      onResolved({
        ...item,
        href: `${item.href}?t=${timeParam(tm)}`,
        sub: makeT(lang)("save.routeAt", { time: clock(tm), sub: item.sub ?? "" }),
      });
      return;
    }
  }
  onResolved(item);
}

export function RememberPage({
  lang,
  item,
  trackUrl,
}: {
  lang: Lang;
  item: Recent;
  trackUrl?: "trip" | "time";
}) {
  const page = usePageStops();
  useEffect(() => {
    let alive = true;
    const sync = () =>
      resolveTracked(lang, item, trackUrl, page, (next) => {
        if (alive) remember(lang, next);
      });
    sync();
    if (!trackUrl)
      return () => {
        alive = false;
      };
    window.addEventListener("popstate", sync);
    window.addEventListener("gp:url", sync);
    return () => {
      alive = false;
      window.removeEventListener("popstate", sync);
      window.removeEventListener("gp:url", sync);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, item.href, trackUrl, page]);
  return null;
}

export function SaveButton({
  lang,
  item,
  words = false,
  trackUrl,
}: {
  lang: Lang;
  item: Saved;
  words?: boolean;
  trackUrl?: "trip" | "time";
}) {
  const t = makeT(lang),
    [eff, setEff] = useState<Saved>(item),
    [on, setOn] = useState(false),
    [issue, setIssue] = useState<"failed" | "full" | null>(null),
    [confirmed, setConfirmed] = useState<string | null>(null);
  const page = usePageStops();
  useEffect(() => {
    let alive = true;
    const sync = () =>
      resolveTracked(lang, item, trackUrl, page, (next) => {
        if (alive) {
          setEff(next);
          setIssue(null);
          setOn(isSaved(lang, next.href));
        }
      });
    sync();
    const unsub = onSavedChange(sync);
    window.addEventListener("popstate", sync);
    window.addEventListener("gp:url", sync);
    return () => {
      alive = false;
      unsub();
      window.removeEventListener("popstate", sync);
      window.removeEventListener("gp:url", sync);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, item.href, item.sub, item.title, trackUrl, page]);
  const label = on ? t("save.remove") : t(eff.kind === "change" ? "save.addChange" :
    eff.kind === "train" ? "save.addTrain" : "save.addRoute");
  return (
    <button
      type="button"
      className={words ? "savebtn savewords" : "iconlink savebtn"}
      aria-pressed={on}
      aria-label={label}
      title={label}
      onClick={() => {
        const saved = toggleSaved(lang, eff);
        if (typeof saved !== "boolean") {
          setIssue(saved);
          return;
        }
        setOn(saved);
        setConfirmed(saved ? eff.href : null);
      }}
    >
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M12 3.6l2.5 5.4 5.9.6-4.4 4 1.3 5.8L12 16.4l-5.3 3 1.3-5.8-4.4-4 5.9-.6z"
          fill={on ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
      {issue ? <span className="save-feedback save-error" key={issue} role="alert"
        onAnimationEnd={() => setIssue(null)}>{t(`save.${issue}`)}</span>
        : (page || eff.kind === "change") && on && confirmed === eff.href ?
          <span className="save-feedback" role="status">{t("check.saved")}</span> : null}
      {words ? <span>{on ? t("save.wordsOn") : t("save.words")}</span> : null}
    </button>
  );
}

export function StickyTitle({ title, value }: { title: string; value: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const fig = document.querySelector("main .fig");
    if (!fig || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setShow(!e.isIntersecting && e.boundingClientRect.top < 0), {
      threshold: 0,
    });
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

export function BackLink({ lang }: { lang: Lang }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    try {
      const ref = document.referrer ? new URL(document.referrer) : null;
      setShow(
        Boolean(ref && ref.origin === window.location.origin && ref.pathname !== window.location.pathname),
      );
    } catch {
      setShow(false);
    }
  }, []);
  if (!show) return null;
  return (
    <button
      type="button"
      className="back"
      style={{ background: "none", border: 0, padding: 0, cursor: "pointer" }}
      onClick={() => window.history.back()}
    >
      <Arrow back /> {makeT(lang)("back.generic")}
    </button>
  );
}
