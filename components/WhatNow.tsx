"use client";

import { pageview } from "@vercel/analytics";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { claimFormHref, supportsDbClaim } from "@/lib/claimLink";
import { getCompGuideById, type CompGuideId } from "@/lib/compGuides";
import { liveColor } from "@/lib/colors";
import { route, type Lang } from "@/lib/i18n";
import { makeT, type Key } from "@/lib/t";
import { clockAfter, clockOf, type LiveRun } from "./LiveNow";
import s from "./WhatNow.module.css";

export function TrackedLink({
  href,
  name,
  className,
  children,
}: {
  href: string;
  name: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={className}
      prefetch={false}
      onClick={() =>
        pageview({
          route: `/out/whatnow/${name}/[page]`,
          path: `/out/whatnow/${name}${location.pathname.replace(/\/$/, "")}`,
        })
      }
    >
      {children}
    </Link>
  );
}

export type Tier = "canc" | "stop" | "20" | "60" | "120";
export function tierOf(run: LiveRun): Tier | null {
  if (run.canc) return "canc";
  if (run.arrCanc) return "stop";
  const d = run.pa && run.arrLive !== false && run.lateArr != null ? run.lateArr : (run.late ?? 0);
  return d >= 120 ? "120" : d >= 60 ? "60" : d >= 20 ? "20" : null;
}
export const whatNowTier = (train: string, run: LiveRun): Tier | null =>
  supportsDbClaim(train) ? tierOf(run) : null;

const KEY_OF: Record<string, string> = { "Frankfurt (Oder)": "Frankfurt" };
const GUIDE: Record<Tier, CompGuideId | null> = {
  canc: "cancelled",
  stop: "cancelled",
  "20": "zugbindung",
  "60": null,
  "120": null,
};
interface AltTrain {
  cat: string;
  n: string;
  pd: string;
  late: number | null;
  canc: boolean;
}

export function WhatNow({
  train,
  run,
  from,
  to,
  lang,
}: {
  train: string;
  run: LiveRun;
  from: string;
  to: string;
  lang: Lang;
}) {
  const t = makeT(lang),
    tier = whatNowTier(train, run),
    wantAlt = tier !== null && (run.canc || run.state === "soon");
  const fromKey = KEY_OF[from] ?? from,
    toKey = KEY_OF[to] ?? to,
    [alt, setAlt] = useState<AltTrain[] | null>(null);
  useEffect(() => {
    if (!wantAlt) return;
    let alive = true;
    fetch(`/api/live/?from=${encodeURIComponent(fromKey)}&to=${encodeURIComponent(toKey)}`)
      .then((r) => r.json() as Promise<{ ok: true; trains: AltTrain[] } | { ok: false }>)
      .then((j) => {
        if (alive && j.ok)
          setAlt(
            j.trains
              .filter((x) => `${x.cat} ${x.n}` !== train && !x.canc && !/^(FLX|WB)$/i.test(x.cat))
              .slice(0, 3),
          );
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [wantAlt, fromKey, toKey, train]);
  if (!tier) return null;
  const guide = GUIDE[tier],
    g = guide ? getCompGuideById(guide) : null,
    night = getCompGuideById("hotelTaxi");
  const allHref = `${route(lang, "home")}?${new URLSearchParams({ q: `${clockOf(run.pd)} ${from} ${lang === "de" ? "nach" : "to"} ${to}`, r: "1" })}`;
  const rules: Key[] =
    tier === "canc" || tier === "stop"
      ? ["wn.r.canc", "wn.r.60", "wn.r.comp", "wn.r.care", "wn.r.100", "wn.r.night"]
      : tier === "20"
        ? ["wn.r.20", "wn.r.comp"]
        : ["wn.r.60", "wn.r.comp", "wn.r.care", "wn.r.100", "wn.r.night"];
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
                      <TrackedLink
                        name="alt"
                        href={`${route(lang, "home")}?q=${encodeURIComponent(`${x.cat} ${x.n}`)}`}
                      >
                        {x.cat} {x.n}
                      </TrackedLink>
                    </td>
                    <td className="st">
                      <b style={{ ["--c" as string]: liveColor(late) }}>
                        {late > 0 ? t("live.late", { n: late }) : t("live.onTime")}
                      </b>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : wantAlt ? (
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
                    <TrackedLink
                      name={`guide-${night.id}`}
                      href={route(lang, "compensation", night.slug[lang])}
                    >
                      {t(`${night.prefix}.navTitle` as Key)}
                    </TrackedLink>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
          <p className={s.links}>
            {tier !== "20" ? (
              <TrackedLink
                name="claimform"
                href={claimFormHref(lang, {
                  train,
                  on: from,
                  off: to,
                  pd: run.pd,
                  act:
                    run.pa && run.arrLive !== false && !run.arrCanc && !run.canc && run.lateArr != null
                      ? clockAfter(run.pa, run.lateArr)
                      : undefined,
                  asOf: run.asOf,
                })}
              >
                {t("cf.link")}
              </TrackedLink>
            ) : null}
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
