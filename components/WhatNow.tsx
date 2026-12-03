"use client";

import { pageview } from "@vercel/analytics";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { getCompGuideById, type CompGuideId } from "@/lib/compGuides";
import { liveColor } from "@/lib/colors";
import { route, type Lang } from "@/lib/i18n";
import { makeT, type Key } from "@/lib/t";
import type { LiveRun } from "./LiveNow";
import s from "./WhatNow.module.css";

/**
 * Internal link that counts its clicks the way OutLink does (Vercel Hobby has no custom events): a virtual pageview at
 * /out/whatnow/<name>/<current path>. Read it in Web Analytics under Pages, filtered to /out/whatnow/.
 */
export function TrackedLink({ href, name, className, children }: { href: string; name: string; className?: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className={className}
      prefetch={false}
      onClick={() => {
        const path = `/out/whatnow/${name}${location.pathname.replace(/\/$/, "")}`;
        pageview({ route: `/out/whatnow/${name}/[page]`, path });
      }}
    >
      {children}
    </Link>
  );
}

/**
 * The rights tier a live run is in: cancelled, its last stop cancelled ("stop": only riders going there are affected), or
 * the expected delay passed 20, 60 or 120 minutes. null below 20.
 */
export type Tier = "canc" | "stop" | "20" | "60" | "120";

/**
 * The delay that decides the tier: DB's forecast at the train's last stop when it has one, else the delay at departure.
 * A rider's own destination may be another stop, so the copy is always conditional on their arrival.
 */
export function tierOf(run: LiveRun): Tier | null {
  if (run.canc) return "canc";
  if (run.arrCanc) return "stop";
  const arrKnown = run.pa && run.arrLive !== false && run.lateArr !== null && run.lateArr !== undefined;
  const d = arrKnown ? (run.lateArr as number) : (run.late ?? 0);
  return d >= 120 ? "120" : d >= 60 ? "60" : d >= 20 ? "20" : null;
}

/** The tier WhatNow shows for this train, or null when it shows nothing (also for FlixTrain and WESTbahn). */
export function whatNowTier(train: string, run: LiveRun): Tier | null {
  return /^(FLX|WB)\s/i.test(train) ? null : tierOf(run);
}

// /api/live/ names stations by the site's key; LiveNow shows "Frankfurt" (Oder) in full. Map back for the route lookup.
const KEY_OF: Record<string, string> = { "Frankfurt (Oder)": "Frankfurt" };

interface AltTrain {
  cat: string;
  n: string;
  pd: string;
  late: number | null;
  canc: boolean;
}
type Board = { ok: true; trains: AltTrain[] } | { ok: false; error?: string };

const clockOf = (stamp: string) => `${stamp.slice(6, 8)}:${stamp.slice(8, 10)}`;
const GUIDE: Record<Tier, CompGuideId | null> = { canc: "cancelled", stop: "cancelled", "20": "zugbindung", "60": null, "120": null };
const MAX_ALT = 3;

/**
 * "What now?" under a train's live status, only while it is cancelled or expected 20+ min late: the one thing the rider
 * may do now, the next trains between the same two stations (one request, only when the rider is still at the start,
 * through the CDN-cached route endpoint), one guide link, and the rules in a closed fold. DB trains only: FlixTrain and
 * WESTbahn have their own conditions.
 */
export function WhatNow({ train, run, from, to, lang }: { train: string; run: LiveRun; from: string; to: string; lang: Lang }) {
  const t = makeT(lang);
  const tier = whatNowTier(train, run);
  // Other trains help only before departure (or when this one is cancelled outright): once it runs, the rider is aboard.
  const wantAlt = tier !== null && (run.canc || run.state === "soon");
  const fromKey = KEY_OF[from] ?? from;
  const toKey = KEY_OF[to] ?? to;
  const [alt, setAlt] = useState<AltTrain[] | null>(null);
  useEffect(() => {
    if (!wantAlt) return;
    let alive = true;
    // Same URL as the route page's live board, so the CDN answers from the same cache entry. Once, no refresh.
    fetch(`/api/live/?from=${encodeURIComponent(fromKey)}&to=${encodeURIComponent(toKey)}`)
      .then((r) => r.json() as Promise<Board>)
      .then((j) => {
        // A Sparpreis is valid on other DB trains only: never offer FlixTrain or WESTbahn here.
        if (alive && j.ok) setAlt(j.trains.filter((x) => `${x.cat} ${x.n}` !== train && !x.canc && !/^(FLX|WB)$/i.test(x.cat)).slice(0, MAX_ALT));
      })
      .catch(() => {
        /* offline, unknown station (abroad), or no function on this host: no list */
      });
    return () => {
      alive = false;
    };
  }, [wantAlt, fromKey, toKey, train]);

  if (!tier) return null;
  const guide = GUIDE[tier];
  const g = guide ? getCompGuideById(guide) : null;
  const allHref = `${route(lang, "home")}?${new URLSearchParams({ q: `${clockOf(run.pd)} ${from} ${lang === "de" ? "nach" : "to"} ${to}`, r: "1" }).toString()}`;
  // The rules in the closed fold, for this tier; the night rule links its guide.
  const rules: Key[] =
    tier === "canc" || tier === "stop"
      ? ["wn.r.canc", "wn.r.60", "wn.r.comp", "wn.r.care", "wn.r.100", "wn.r.night"]
      : tier === "20"
        ? ["wn.r.20", "wn.r.comp"]
        : ["wn.r.60", "wn.r.comp", "wn.r.care", "wn.r.100", "wn.r.night"];
  const night = getCompGuideById("hotelTaxi");
  return (
    <div className={s.wn} data-tier={tier} data-testid="whatnow">
      <p className={s.do}>{t(`wn.do.${tier}` as Key, { to })}</p>
      {wantAlt && alt && alt.length > 0 ? (
        <div className={`live ${s.alt}`}>
          <p className={s.h}>{t("wn.alt", { to })}</p>
          <table className="bt tt">
            <colgroup>
              <col style={{ width: 64 }} />
              <col style={{ width: 96 }} />
              <col />
            </colgroup>
            <tbody>
              {alt.map((x) => {
                const late = x.late ?? 0;
                return (
                  <tr key={`${x.cat}${x.n}${x.pd}`}>
                    <td className="time">
                      <span className="at">{clockOf(x.pd)}</span>
                    </td>
                    <td className="tn">
                      <TrackedLink name="alt" href={`${route(lang, "home")}?q=${encodeURIComponent(`${x.cat} ${x.n}`)}`}>
                        {x.cat} {x.n}
                      </TrackedLink>
                    </td>
                    <td className="st">
                      <b style={{ ["--c" as string]: liveColor(late) }}>{late > 0 ? t("live.late", { n: late }) : t("live.onTime")}</b>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      {wantAlt && !(alt && alt.length > 0) ? (
        <p className={s.links}>
          <TrackedLink name="route" href={allHref}>
            {t("live.others", { from, to })}
          </TrackedLink>
        </p>
      ) : null}
      <details className={`fold ${s.fold}`}>
        <summary>
          <span>{t("wn.rights")}</span>
        </summary>
        <div className="body">
          <ul className="plain">
            {rules.map((k) => (
              <li key={k}>
                {t(k)}
                {k === "wn.r.night" ? (
                  <>
                    {" "}
                    <TrackedLink name={`guide-${night.id}`} href={route(lang, "compensation", night.slug[lang])}>
                      {t(`${night.prefix}.navTitle` as Key)}
                    </TrackedLink>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
          <p className={s.links}>
            {g ? (
              <TrackedLink name={`guide-${g.id}`} href={route(lang, "compensation", g.slug[lang])}>
                {t(`${g.prefix}.navTitle` as Key)}
              </TrackedLink>
            ) : (
              <TrackedLink name="comp" href={route(lang, "compensation")}>
                {t("wn.calc")}
              </TrackedLink>
            )}
          </p>
        </div>
      </details>
    </div>
  );
}
