"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LATE, liveColor } from "@/lib/colors";
import { route, type Lang } from "@/lib/i18n";
import { shortStation } from "@/lib/routeSlug";
import { makeT } from "@/lib/t";
import LIVE_STATIONS from "@/data/live-stations.json";
import { Arrow } from "./Arrow";
import { Rich } from "./Rich";

export interface StationDeparture {
  cat: string;
  n: string;
  pd: string;
  late: number | null;
  canc: boolean;
  plat: string | null;
  platChanged: boolean;
  dest: string | null;
}

type Answer = { ok: true; station: string; asOf: string; trains: StationDeparture[] } | { ok: false; error: string };

const REFRESH_MS = 60_000;
const clockOf = (stamp: string) => `${stamp.slice(6, 8)}:${stamp.slice(8, 10)}`;

// Reverse lookup from DB Timetables XML station names ("Münster(Westf)Hbf", "Frankfurt(M) Flughafen Fernbf") to site names.
const DB_TO_SITE = new Map<string, string>(
  Object.entries(LIVE_STATIONS as unknown as Record<string, { eva: string; name: string }>).map(([siteName, info]) => [info.name, siteName]),
);

function formatDest(name: string): string {
  const mapped = DB_TO_SITE.get(name);
  if (mapped) return mapped;
  return shortStation(name).replace(/^Frankfurt\(Main\)\s?/, "Frankfurt ");
}

function DestLabel({ name }: { name: string }) {
  const clean = formatDest(name);
  const sp = clean.indexOf(" ");
  if (sp < 0) {
    return (
      <span className="dest">
        <Arrow /> {clean}
      </span>
    );
  }
  return (
    <span className="dest">
      <span className="nobr">
        <Arrow /> {clean.slice(0, sp)}
      </span>
      {clean.slice(sp)}
    </span>
  );
}

/**
 * Live long-distance departure board for a station page. Polls /api/live/?station=<name> every minute while visible.
 * Renders nothing when live data is disabled or before the first response.
 */
export function StationLiveBoard({ station, lang }: { station: string; lang: Lang }) {
  const t = makeT(lang);
  const [answer, setAnswer] = useState<Answer | null>(null);

  useEffect(() => {
    let alive = true;
    let busy = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const url = `/api/live/?station=${encodeURIComponent(station)}`;
    const load = async () => {
      if (busy) return;
      busy = true;
      try {
        const r = await fetch(url);
        const j = (await r.json()) as Answer & { error?: string };
        if (!alive) return;
        if (j.ok) setAnswer(j);
        else if (j.error !== "disabled") setAnswer((prev) => (prev && prev.ok ? prev : j));
      } catch {
        /* offline or static-only host */
      } finally {
        busy = false;
      }
      clearTimeout(timer);
      if (alive && document.visibilityState === "visible") timer = setTimeout(load, REFRESH_MS);
    };
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      clearTimeout(timer);
      void load();
    };
    void load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [station]);

  if (!answer || (!answer.ok && answer.error === "disabled")) return null;

  return (
    <section className="blk live live-st" aria-labelledby="station-live">
      <h2 id="station-live">
        <span className="ln-dot" aria-hidden="true" />
        {t("station.live.title")}
      </h2>
      <p className="sec-sub" style={{ fontSize: 15 }}>
        {t("station.live.sub", { name: station })}
      </p>
      {!answer.ok ? (
        <p className="live-note">{t("live.unavailable")}</p>
      ) : answer.trains.length === 0 ? (
        <p className="live-note">{t("station.live.empty", { name: station })}</p>
      ) : (
        <table className="bt tt">
          <colgroup>
            <col className="c-time" />
            <col />
            <col className="c-st" />
          </colgroup>
          <tbody>
            {answer.trains.map((r) => {
              const status = r.canc ? t("live.canc") : r.late ? t("live.late", { n: r.late }) : t("live.onTime");
              const color = r.canc ? LATE : liveColor(r.late);
              const trainName = `${r.cat} ${r.n}`;
              return (
                <tr key={`${r.cat}${r.n}${r.pd}`} className={r.canc ? "cx" : undefined}>
                  <td className="time">
                    <span className="at">{clockOf(r.pd)}</span>
                    {r.plat ? <span>{r.platChanged ? t("live.platNew", { p: r.plat }) : t("live.plat", { p: r.plat })}</span> : null}
                  </td>
                  <td className="two">
                    <Link href={`${route(lang, "home")}?q=${encodeURIComponent(trainName)}`} prefetch={false}>
                      <b>{trainName}</b>
                      {r.dest ? <DestLabel name={r.dest} /> : null}
                    </Link>
                  </td>
                  <td className="st">
                    <b style={{ ["--c" as string]: color }}>{status}</b>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="live-src">
        {answer.ok ? `${t("live.updated", { time: clockOf(answer.asOf) })} ` : null}
        <Rich text={t("live.source")} />
      </p>
    </section>
  );
}
