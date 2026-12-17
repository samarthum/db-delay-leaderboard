"use client";

import { useEffect, useState } from "react";

type Failure = { ok: false; error: string };
type Result = { ok: true } | Failure;
type Feed = {
  value: Result | null;
  listeners: Set<(value: Result | null) => void>;
  watchers: number;
  visibility: () => void;
  stop: () => void;
};

// A board and its closest-train row can be on screen together. Share only exact URLs.
// Forget failed readings immediately so an old forecast cannot be shared as current.
const active = new Map<string, Feed>();

declare global {
  interface Window {
    zmFirstTrain?: { url: string; controller: AbortController; response: Promise<Result | null>; started: number; release(): void };
  }
}

function takeFirstLookup(url: string) {
  const first = window.zmFirstTrain;
  if (!first || first.url !== url) return;
  delete window.zmFirstTrain;
  first.release();
  if (!first.controller.signal.aborted && Date.now() - first.started < 15_000) return first;
  first.controller.abort();
}

function start(url: string, watch: boolean): Feed {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let updated = 0;
  let request: AbortController | undefined;
  const clear = () => {
    clearTimeout(timer);
    request?.abort();
    request = undefined;
  };
  const publish = (value: Result | null) => {
    feed.value = value;
    feed.listeners.forEach((f) => f(value));
  };
  const refresh = async () => {
    clear();
    if (document.visibilityState === "hidden" && !feed.watchers) return;
    // Keep an open timetable intact during brief app switches (including the share sheet).
    if (feed.value && Date.now() - updated > 90_000) publish(null);
    const first = takeFirstLookup(url);
    const controller = (request = first?.controller ?? new AbortController());
    const remaining = first ? 15_000 - (Date.now() - first.started) : 15_000;
    const limit = setTimeout(() => controller.abort(), remaining);
    let value: Result;
    try {
      const data = await (first?.response ?? fetch(url, { signal: controller.signal })
        .then(response => response.ok ? response.json() : null));
      if (typeof data?.ok !== "boolean") throw new Error();
      value = data;
    } catch {
      value = { ok: false, error: "upstream" };
    } finally {
      clearTimeout(limit);
    }
    if (controller !== request) return;
    request = undefined;
    updated = Date.now();
    publish(value);
    if (value.ok || !["unknown", "disabled"].includes(value.error))
      timer = setTimeout(refresh, 60_000);
  };
  const feed: Feed = {
    value: null,
    watchers: watch ? 1 : 0,
    visibility: refresh,
    listeners: new Set(),
    stop() {
      clear();
      document.removeEventListener("visibilitychange", refresh);
      active.delete(url);
    },
  };
  active.set(url, feed);
  document.addEventListener("visibilitychange", refresh);
  void refresh();
  return feed;
}

export function useLiveFeed<T extends Result>(url: string | null, watch = false): T | null {
  const [reading, setReading] = useState<{ url: string; value: Result | null } | null>(null);
  useEffect(() => {
    if (!url) {
      setReading(null);
      return;
    }
    const existing = active.get(url);
    const feed = existing ?? start(url, watch);
    // Only an explicitly watched journey can poll while a tab is hidden.
    if (existing && watch && ++feed.watchers === 1 && document.hidden) feed.visibility();
    const update = (value: Result | null) => setReading({ url, value });
    feed.listeners.add(update);
    update(feed.value);
    return () => {
      feed.listeners.delete(update);
      if (watch && --feed.watchers === 0 && document.hidden) feed.visibility();
      if (!feed.listeners.size) feed.stop();
    };
  }, [url, watch]);
  return reading?.url === url ? (reading.value as T | null) : null;
}
