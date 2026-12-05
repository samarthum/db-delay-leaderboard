"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LATE, liveColor } from "@/lib/colors";
import { route, type Lang } from "@/lib/i18n";
import { shortStation } from "@/lib/routeSlug";
import { makeT } from "@/lib/t";
import LIVE_STATIONS from "@/data/live-stations.json";
import { Arrow } from "./Arrow";
import { clockOf } from "./LiveNow";
import { Rich } from "./Rich";

export interface LiveTrain {
  cat: string;
  n: string;
  pd: string;
  late: number | null;
  canc: boolean;
  plat: string | null;
  platChanged: boolean;
  pa: string | null;
  lateArr: number | null;
  arrCanc: boolean;
}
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
type BoardAns<T> = { ok: true; asOf: string; trains: T[] } | { ok: false; error: string };

let shared: { asOf: string; trains: LiveTrain[] } | null = null;
const listeners = new Set<() => void>();
export function useSharedBoard() {
  const [, bump] = useState(0);
  useEffect(() => {
    const f = () => bump((x) => x + 1);
    listeners.add(f);
    return () => {
      listeners.delete(f);
    };
  }, []);
  return shared;
}

function usePolledBoard<T>(url: string, onOk?: (a: { asOf: string; trains: T[] }) => void) {
  const [answer, setAnswer] = useState<BoardAns<T> | null>(null);
  useEffect(() => {
    let alive = true,
      busy = false,
      timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      if (busy) return;
      busy = true;
      try {
        const j = (await (await fetch(url)).json()) as BoardAns<T>;
        if (alive) {
          if (j.ok) {
            setAnswer(j);
            onOk?.(j);
          } else if (j.error !== "disabled") setAnswer((prev) => (prev?.ok ? prev : j));
        }
      } catch {
      } finally {
        busy = false;
      }
      clearTimeout(timer);
      if (alive && document.visibilityState === "visible") timer = setTimeout(load, 60_000);
    };
    const onVis = () => {
      if (document.visibilityState === "visible") {
        clearTimeout(timer);
        void load();
      }
    };
    void load();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);
  return answer;
}

export function LiveBoard({
  from,
  to,
  lang,
  trainHrefs,
}: {
  from: string;
  to: string;
  lang: Lang;
  trainHrefs?: Record<string, string>;
}) {
  const t = makeT(lang);
  const answer = usePolledBoard<LiveTrain>(
    `/api/live/?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    (j) => {
      shared = j;
      listeners.forEach((f) => f());
    },
  );
  if (!answer || !answer.ok || answer.trains.length === 0) return null;
  return (
    <section className="blk live" aria-labelledby="live">
      <h2 id="live">
        <span className="ln-dot" aria-hidden="true" />
        {t("live.title")}
      </h2>
      <table className="bt tt">
        <colgroup>
          <col style={{ width: 104 }} />
          <col style={{ width: 80 }} />
          <col />
        </colgroup>
        <tbody>
          {answer.trains.map((r) => {
            const arrival = r.canc
              ? null
              : r.arrCanc
                ? t("live.arrCanc", { to })
                : r.lateArr === null
                  ? null
                  : r.lateArr > 0
                    ? t("live.arrLate", { n: r.lateArr })
                    : t("live.arrOn");
            return (
              <tr key={`${r.cat}${r.n}${r.pd}`} className={r.canc ? "cx" : undefined}>
                <td className="time">
                  <span className="at">{clockOf(r.pd)}</span>
                  {r.plat ? (
                    <span>{t(r.platChanged ? "live.platNew" : "live.plat", { p: r.plat })}</span>
                  ) : null}
                </td>
                <td className="tn">
                  <Link
                    href={
                      trainHrefs?.[`${r.cat} ${r.n}`] ??
                      `${route(lang, "home")}?q=${encodeURIComponent(`${r.cat} ${r.n}`)}`
                    }
                    prefetch={false}
                  >
                    {r.cat} {r.n}
                  </Link>
                </td>
                <td className="st">
                  <b style={{ ["--c" as string]: r.canc ? LATE : liveColor(r.late) }}>
                    {r.canc ? t("live.canc") : r.late ? t("live.late", { n: r.late }) : t("live.onTime")}
                  </b>
                  {arrival ? <small>{arrival}</small> : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="live-src">
        {t("live.updated", { time: clockOf(answer.asOf) })} <Rich text={t("live.source")} />
      </p>
    </section>
  );
}

const DB_TO_SITE = new Map<string, string>(
  Object.entries(LIVE_STATIONS as unknown as Record<string, { eva: string; name: string }>).map(
    ([siteName, info]) => [info.name, siteName],
  ),
);
function DestLabel({ name }: { name: string }) {
  const clean = DB_TO_SITE.get(name) ?? shortStation(name).replace(/^Frankfurt\(Main\)\s?/, "Frankfurt "),
    sp = clean.indexOf(" ");
  return (
    <span className="dest">
      {sp < 0 ? (
        <>
          <Arrow /> {clean}
        </>
      ) : (
        <>
          <span className="nobr">
            <Arrow /> {clean.slice(0, sp)}
          </span>
          {clean.slice(sp)}
        </>
      )}
    </span>
  );
}

export function StationLiveBoard({ station, lang }: { station: string; lang: Lang }) {
  const t = makeT(lang),
    answer = usePolledBoard<StationDeparture>(`/api/live/?station=${encodeURIComponent(station)}`);
  if (!answer || (!answer.ok && answer.error === "disabled")) return null;
  return (
    <section className="blk live live-st" aria-labelledby="station-live">
      <h2 id="station-live">
        <span className="ln-dot" aria-hidden="true" />
        {t("station.live.title")}
      </h2>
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
              const trainName = `${r.cat} ${r.n}`;
              return (
                <tr key={`${r.cat}${r.n}${r.pd}`} className={r.canc ? "cx" : undefined}>
                  <td className="time">
                    <span className="at">{clockOf(r.pd)}</span>
                    {r.plat ? (
                      <span>{t(r.platChanged ? "live.platNew" : "live.plat", { p: r.plat })}</span>
                    ) : null}
                  </td>
                  <td className="two">
                    <Link href={`${route(lang, "home")}?q=${encodeURIComponent(trainName)}`} prefetch={false}>
                      <b>{trainName}</b>
                      {r.dest ? <DestLabel name={r.dest} /> : null}
                    </Link>
                  </td>
                  <td className="st">
                    <b style={{ ["--c" as string]: r.canc ? LATE : liveColor(r.late) }}>
                      {r.canc ? t("live.canc") : r.late ? t("live.late", { n: r.late }) : t("live.onTime")}
                    </b>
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
