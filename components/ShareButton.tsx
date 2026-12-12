"use client";

import { pageview } from "@vercel/analytics";
import { useState } from "react";
import type { Lang } from "@/lib/i18n";
import { usePageStops } from "./TrainStops";
import { tripRecords, useTripParams } from "./TripEnds";
import { tripQuery } from "@/lib/trip";
import { shortStation } from "@/lib/routeSlug";
import { liveShareText, useShownLive } from "@/lib/liveShare";
import { makeT } from "@/lib/t";
import styles from "./ShareButton.module.css";

export interface ShareButtonProps {
  title: string;
  text: string;
  url: string;
  label: string;
  lang?: Lang;
  image?: string;
  filename?: string;
  look?: "button" | "icon";
  message?: boolean;
  onShared?: () => void;
}

export function ShareButton({
  title,
  text,
  url,
  label,
  lang = "en",
  image,
  filename = "zugmonitor",
  look = "button",
  message = false,
  onShared,
}: ShareButtonProps) {
  const [status, setStatus] = useState(""),
    t = makeT(lang);
  async function share() {
    let files: File[] | undefined;
    if (image) {
      try {
        const res = await fetch(image);
        if (res.ok) {
          const file = new File([await res.blob()], `${filename}.png`, { type: "image/png" });
          if (navigator.canShare?.({ files: [file] })) files = [file];
        }
      } catch {}
    }
    if (typeof navigator.share === "function") {
      try {
        await navigator.share(files ? { title, text, url, files } : { title, text, url });
        onShared?.();
        return;
      } catch (err) {
        if ((err as DOMException).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(message ? `${text}\n${url}` : url);
      setStatus(t(message ? "lshare.copied" : "share.copied"));
      onShared?.();
    } catch {
      setStatus(message ? t("lshare.copyThis", { msg: `${text} ${url}` }) : t("share.copyThis", { url }));
    }
    window.setTimeout(() => setStatus(""), 6000);
  }
  if (look === "icon")
    return (
      <div className={styles.iconWrap}>
        <button type="button" className={styles.icon} onClick={share} aria-label={label} title={label}>
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
            <path
              d="M12 3v12M7.5 7.5L12 3l4.5 4.5M5 11v9h14v-9"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="square"
            />
          </svg>
        </button>
        <p className={styles.toast} aria-live="polite" role="status">
          {status}
        </p>
      </div>
    );
  return (
    <div className={styles.share}>
      <button type="button" className="btn" onClick={share}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
          <path d="M12 3v12M7 8l5-5 5 5M5 13v7h14v-7" fill="none" stroke="currentColor" strokeWidth="2.2" />
        </svg>
        {label}
      </button>
      <p className={styles.status} aria-live="polite" role="status">
        {status}
      </p>
    </div>
  );
}

export function TrainShare({ train, ...props }: ShareButtonProps & { train: string }) {
  const live = useShownLive(train),
    t = makeT(props.lang ?? "en"),
    trip = useTripParams(), idx = usePageStops(),
    recs = idx && trip ? tripRecords(idx, train, trip.on, trip.off) : null,
    leg = idx && recs ? { on: idx.raw.stations[recs.a[0]], off: idx.raw.stations[recs.b[0]] } : null,
    query = tripQuery(leg),
    msg = live && (live.query ?? "") === query ? liveShareText(live, train, t) : null;
  if (!msg && leg) return (
    <ShareButton {...props} image={undefined} label={t("check.share")} url={props.url + query}
      text={t("check.leg", { train, from: shortStation(leg.on), to: shortStation(leg.off) })} />
  );
  if (!msg) return <ShareButton {...props} />;
  return (
    <ShareButton
      {...props}
      url={props.url + query}
      text={msg}
      image={undefined}
      label={t("lshare.btn")}
      message
      onShared={() =>
        pageview({
          route: "/out/share-live/[page]",
          path: `/out/share-live${location.pathname.replace(/\/$/, "")}`,
        })
      }
    />
  );
}
