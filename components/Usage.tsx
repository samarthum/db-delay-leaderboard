"use client";

import { Analytics } from "@vercel/analytics/next";
import { useLayoutEffect } from "react";
import { countAlert } from "@/lib/alertCounts";
import { readRecent } from "@/lib/recent";
import { readSaved } from "@/lib/saved";

export function Usage() {
  // Check before RememberPage records the current page. This is a tab count,
  // not a cross-device visitor identifier. Ignore reloads and client navigation.
  useLayoutEffect(() => {
    const hash = new URLSearchParams(location.hash.slice(1));
    if (hash.get("via") === "push" && /^\/(?:commute|de\/pendeln|change|de\/umsteigen|(?:train|de\/zug)\/[a-z]+-\d+)\/$/.test(location.pathname)) {
      hash.delete("via");
      const url = new URL(location.href);
      url.hash = hash.toString().replace(/^(out|back)=$/,"$1");
      history.replaceState(history.state, "", url);
      setTimeout(() => countAlert("push-open"), 0);
      try { sessionStorage.setItem("zm-tab-seen", "1"); } catch { /* Optional. */ }
      return;
    }
    try {
      if (sessionStorage.getItem("zm-tab-seen")) return;
      sessionStorage.setItem("zm-tab-seen","1");
      if (!(["en","de"] as const).some(l => readRecent(l).length || readSaved(l).length)) return;
      // Let the analytics library queue the ordinary pageview first.
      setTimeout(() => countAlert("return"), 1000);
    } catch { /* Browser storage is optional. */ }
  }, []);
  useLayoutEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const focused = (event: MessageEvent) => {
      if (event.data === "zm:push-focus") countAlert("push-focus");
    };
    navigator.serviceWorker.addEventListener("message", focused);
    return () => navigator.serviceWorker.removeEventListener("message", focused);
  }, []);
  return <Analytics beforeSend={event => {
    const url = new URL(event.url);
    // Keep boarding stops and the destination fragment out of analytics, too.
    if (/^\/(out\/alerts|train|de\/zug|change|de\/umsteigen|commute|de\/pendeln)(\/|$)/.test(url.pathname))
      return {...event,url:url.origin+url.pathname};
    return event;
  }} />;
}
