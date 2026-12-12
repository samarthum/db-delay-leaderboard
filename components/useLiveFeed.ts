"use client";

import { useEffect, useState } from "react";

type Failure = { ok: false; error: string };
type Result = { ok: true } | Failure;
type Feed = {
  value: Result | null;
  listeners: Set<(value: Result | null) => void>;
  stop: () => void;
};

// A board and its closest-train row can be on screen together. Share only exact URLs.
// Forget failed readings immediately so an old forecast cannot be shared as current.
const active = new Map<string, Feed>();
function start(url: string): Feed {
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
    if (document.visibilityState === "hidden") return;
    // Keep an open timetable intact during brief app switches (including the share sheet).
    if (feed.value && Date.now() - updated > 90_000) publish(null);
    const controller = (request = new AbortController());
    const limit = setTimeout(() => controller.abort(), 15000);
    let value: Result;
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw new Error();
      value = await response.json();
      if (typeof value?.ok !== "boolean") throw new Error();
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

export function useLiveFeed<T extends Result>(url: string | null): T | null {
  const [reading, setReading] = useState<{ url: string; value: Result | null } | null>(null);
  useEffect(() => {
    if (!url) {
      setReading(null);
      return;
    }
    const feed = active.get(url) ?? start(url);
    const update = (value: Result | null) => setReading({ url, value });
    feed.listeners.add(update);
    update(feed.value);
    return () => {
      feed.listeners.delete(update);
      if (!feed.listeners.size) feed.stop();
    };
  }, [url]);
  return reading?.url === url ? (reading.value as T | null) : null;
}
