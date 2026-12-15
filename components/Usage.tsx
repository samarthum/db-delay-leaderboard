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
    try {
      if (sessionStorage.getItem("zm-tab-seen")) return;
      sessionStorage.setItem("zm-tab-seen","1");
      if (!(["en","de"] as const).some(l => readRecent(l).length || readSaved(l).length)) return;
      // Let the analytics library queue the ordinary pageview first.
      setTimeout(() => countAlert("return"), 1000);
    } catch { /* Browser storage is optional. */ }
  }, []);
  return <Analytics beforeSend={event => {
    const url = new URL(event.url);
    if (url.pathname.startsWith("/out/alerts/")) return {...event,url:url.origin+url.pathname};
    return event;
  }} />;
}
