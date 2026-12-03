"use client";

import { pageview } from "@vercel/analytics";
import { liveShareText, useShownLive } from "@/lib/liveShare";
import { makeT } from "@/lib/t";
import { ShareButton, type ShareButtonProps } from "./ShareButton";

/**
 * The share icon of a train page. While the live block shows today's run, it sends today's status (delay or
 * cancellation, expected arrival) with the page link and no picture; otherwise the train's record and its card.
 * Live shares are counted as virtual pageviews at /out/share-live/<page path> (Vercel Hobby has no custom events).
 */
export function TrainShare({ train, ...props }: ShareButtonProps & { train: string }) {
  const live = useShownLive(train);
  const t = makeT(props.lang ?? "en");
  const msg = live ? liveShareText(live, train, t) : null;
  if (!msg) return <ShareButton {...props} />;
  return (
    <ShareButton
      {...props}
      text={msg}
      image={undefined}
      label={t("lshare.btn")}
      message
      onShared={() => {
        const path = `/out/share-live${location.pathname.replace(/\/$/, "")}`;
        pageview({ route: "/out/share-live/[page]", path });
      }}
    />
  );
}
