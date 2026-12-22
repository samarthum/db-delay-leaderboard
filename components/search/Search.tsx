"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { softGo } from "@/lib/deploy";
import { asksForFlixTrain } from "@/lib/flixtrain";
import {
  SEARCH_INDEX,
  loadRouteTable,
  loadRouteStops,
  loadTypeahead,
  pickByKey,
  runSearch,
  type RouteTable,
  type SearchOutcome,
} from "@/lib/searchClient";
import { routeSlug, shortStation } from "@/lib/routeSlug";
import { pageFor, timeParam } from "@/lib/routePage";
import {
  clock,
  clockGap,
  destinations,
  diagnoseRoute,
  findTrains,
  parseRoute,
  splitRoute,
  type RouteHit,
  type RouteQuery,
  type StopsIndex,
} from "@/lib/routeSearch";
import { splitLive, trainPageSlug, unitName, type SearchUnit } from "@/lib/searchCore";
import {
  didYouMean,
  findStation,
  flatten,
  suggest,
  type Suggestion,
  type TaIndex,
  type TaStationEntry,
  type TaTrainEntry,
} from "@/lib/typeahead";
import { fmt1, fmtShare, spanLabel } from "@/lib/format";
import { delayColor, lateShareColor } from "@/lib/colors";
import { route, type Lang } from "@/lib/i18n";
import { makeT, type Key } from "@/lib/t";
import { unitHref } from "@/lib/site";
import { tripFromUrl, tripQuery, type TripParams } from "@/lib/trip";
import { localMinutes, partitionUpcoming } from "@/lib/upcomingWindow";
import { countryName } from "../TripEnds";
import { Arrow } from "../Arrow";
import { SearchResult, kindLabel, routeText } from "./SearchResult";
import styles from "./Search.module.css";

type ExampleKind = "route" | "train" | "station";
const HELP: { en: string; de: string; kind: ExampleKind; key: Key }[] = [
  { en: "ICE 1541", de: "ICE 1541", kind: "train", key: "help.train" },
  { en: "Köln to Berlin", de: "Köln nach Berlin", kind: "route", key: "help.route" },
  { en: "8:25 Köln to Berlin", de: "8:25 Köln nach Berlin", kind: "route", key: "help.time" },
  { en: "Hannover Hbf", de: "Hannover Hbf", kind: "station", key: "help.station" },
];
const EXAMPLES_ORDER = [1, 0, 3];
const TYPING_DELAY_MS = 220;

interface Applied {
  q: string;
  u: string | null;
  s: string | null;
  r: boolean;
  trip?: TripParams | null;
}
interface RouteItem {
  kind: "route";
  query: RouteQuery;
  count: number;
  late: number | null;
  avg: number | null;
}
interface AtItem {
  kind: "at";
  hit: RouteHit;
}
interface DestItem {
  kind: "dest";
  name: string;
  trains: number;
  text: string;
}
/** A whole page offered for a brand search ("flixtrain", "flix"): the FlixTrain hub. */
interface PageItem {
  kind: "page";
  href: string;
}
type Item = Suggestion | AtItem | RouteItem | DestItem | PageItem;

function readUrl(): Applied {
  const p = new URLSearchParams(window.location.search);
  return {
    q: (p.get("q") ?? "").trim(),
    u: p.get("u"),
    s: p.get("s"),
    r: p.get("r") === "1",
    trip: tripFromUrl(window.location.search),
  };
}

function urlFor(a: Applied, path?: string): string {
  const p = new URLSearchParams();
  if (a.q) p.set("q", a.q);
  if (a.q && a.u) p.set("u", a.u);
  if (a.s) p.set("s", a.s);
  if (a.q && a.r) p.set("r", "1");
  if (a.q && a.trip && !a.r) {
    p.set("on", a.trip.on);
    p.set("off", a.trip.off);
  }
  const s = p.toString();
  return path
    ? `${path}${s ? `?${s}` : ""}`
    : `${window.location.pathname}${s ? `?${s}` : ""}${window.location.hash}`;
}

const routeHeading = (idx: StopsIndex, q: RouteQuery): [string, string] => [
  q.from.length ? idx.raw.stations[q.from[0]] : idx.raw.foreign[(q.fromForeign ?? [])[0]],
  q.to.length ? idx.raw.stations[q.to[0]] : idx.raw.foreign[q.toForeign[0]],
];
const statText = (train: TaTrainEntry, lang: Lang) =>
  train.avg === null ? fmtShare(train.late, lang) : fmt1(Math.max(0, train.avg), lang);
const keyFor = (u: SearchUnit) => (u.kind === 0 ? null : u.key);

export function Search({
  lang,
  idle,
  title,
  variant = "home",
  initial,
  shortcuts,
}: {
  lang: Lang;
  idle?: React.ReactNode;
  title?: string;
  variant?: "home" | "inline" | "sheet";
  initial?: string;
  shortcuts?: React.ReactNode;
}) {
  const t = makeT(lang),
    uid = useId(),
    router = useRouter();
  const [text, setText] = useState(""),
    [applied, setApplied] = useState<Applied>({ q: "", u: null, s: null, r: false });
  const [answer, setAnswer] = useState<{ q: string; outcome: SearchOutcome } | null>(null),
    [failed, setFailed] = useState(false);
  const [ta, setTa] = useState<TaIndex | null>(null),
    [stops, setStops] = useState<StopsIndex | null>(null),
    [stopsFailed, setStopsFailed] = useState(false);
  const [table, setTable] = useState<RouteTable | null>(null),
    [open, setOpen] = useState(false),
    [active, setActive] = useState(-1),
    [asDoor, setAsDoor] = useState(false);
  const tableRef = useRef<RouteTable | null>(null);
  tableRef.current = table;
  const stopsRef = useRef<StopsIndex | null>(null);
  stopsRef.current = stops;
  const timer = useRef<number | undefined>(undefined),
    input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (variant !== "home") return;
    const mq = window.matchMedia("(max-width: 959px)"),
      set = () => setAsDoor(mq.matches && !window.location.search);
    set();
    mq.addEventListener("change", set);
    return () => mq.removeEventListener("change", set);
  }, [variant]);

  const commit = useCallback(
    (next: Applied, mode: "push" | "replace") => {
      if (variant !== "home") {
        if (!next.q && !next.s) return;
        const href = urlFor(next, route(lang, "home"));
        if (window.location.pathname === route(lang, "home")) {
          window.history.pushState(null, "", href);
          window.dispatchEvent(new Event("gp:url"));
        } else softGo(router, href);
        return;
      }
      const href = urlFor(next);
      if (href !== `${window.location.pathname}${window.location.search}${window.location.hash}`)
        window.history[mode === "push" ? "pushState" : "replaceState"](null, "", href);
      setApplied(next);
    },
    [variant, router, lang],
  );

  useEffect(() => {
    const sync = () => {
      const url = readUrl();
      setText(url.s ?? url.q);
      setApplied(url);
      setOpen(false);
    };
    sync();
    if (initial !== undefined) {
      setText(initial);
      setOpen(Boolean(initial));
      if (variant === "sheet") setApplied({ q: "", u: null, s: null, r: false });
    }
    window.addEventListener("popstate", sync);
    if (variant === "home") window.addEventListener("gp:url", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("gp:url", sync);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variant]);

  const warm = useCallback(() => {
    loadTypeahead().then(setTa, () => undefined);
  }, []);
  const warmStops = useCallback(() => {
    loadRouteStops().then(setStops, () => setStopsFailed(true));
    loadRouteTable().then(setTable);
  }, []);
  useEffect(() => {
    if (applied.q || applied.s) warm();
    if (applied.r) warmStops();
  }, [applied.q, applied.s, applied.r, warm, warmStops]);

  const live = useMemo(() => splitLive(applied.q), [applied.q]);
  useEffect(() => {
    if (!applied.q || applied.s || applied.r || !live.text) {
      setAnswer(null);
      setFailed(false);
      return;
    }
    let current = true;
    setFailed(false);
    runSearch(live.text).then(
      (outcome) => current && setAnswer({ q: applied.q, outcome }),
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [applied.q, applied.s, applied.r, live.text]);

  const suggestions = useMemo(() => (ta && text.trim() ? suggest(ta, text) : null), [ta, text]);
  const routeItem = useMemo<RouteItem | null>(() => {
    if (!stops || !text.trim()) return null;
    const query = parseRoute(stops, text);
    if (!query) return null;
    const slug = table ? pageFor(stops, query, table) : null;
    return slug && table
      ? { kind: "route", query, count: table[slug].t.length, late: table[slug].l, avg: table[slug].a ?? null }
      : { kind: "route", query, count: findTrains(stops, query).length, late: null, avg: null };
  }, [stops, table, text]);

  const atItem = useMemo<AtItem | null>(() => {
    if (!stops || !routeItem || routeItem.query.time === null) return null;
    const time = routeItem.query.time,
      slug = table ? pageFor(stops, routeItem.query, table) : null;
    const rows = slug && table ? table[slug].t.filter((e) => typeof e[5] === "number") : [];
    if (rows.length) {
      const e = [...rows].sort(
        (a, b) =>
          clockGap(a[5] as number, time) - clockGap(b[5] as number, time) ||
          (a[5] as number) - (b[5] as number),
      )[0];
      const [from, to] = routeHeading(stops, routeItem.query);
      return {
        kind: "at",
        hit: {
          type: e[0],
          num: e[1],
          dep: e[5] as number,
          arr: e[6] ?? null,
          fromName: from,
          toName: to,
          late: e[2],
          avg: e[4] ?? null,
        } as RouteHit,
      };
    }
    const hit = findTrains(stops, routeItem.query)[0];
    return hit ? { kind: "at", hit } : null;
  }, [stops, routeItem, table]);

  const pageTarget = useMemo(() => {
    if (!applied.r || !stops || !table) return null;
    const query = parseRoute(stops, applied.q),
      slug = query ? pageFor(stops, query, table) : null;
    return slug && query
      ? route(lang, "route", slug) + (query.time !== null ? `?t=${timeParam(query.time)}` : "")
      : null;
  }, [applied.r, applied.q, stops, table, lang]);
  useEffect(() => {
    if (pageTarget) softGo(router, pageTarget, "replace");
  }, [pageTarget, router]);

  const dests = useMemo<DestItem[]>(() => {
    const d = stops && text.trim() ? destinations(stops, text) : null;
    if (!d) return [];
    const sep = lang === "de" ? "nach" : "to",
      lead = d.time !== null ? `${clock(d.time)} ` : "";
    return d.options.map((o) => ({
      kind: "dest",
      name: o.name,
      trains: o.trains,
      text: `${lead}${d.fromText} ${sep} ${o.name}`,
    }));
  }, [stops, text, lang]);

  const destsShown = useMemo(() => {
    if (!routeItem || !stops) return dests;
    const to = shortStation(routeHeading(stops, routeItem.query)[1]);
    return dests.filter((d) => shortStation(d.name) !== to);
  }, [dests, routeItem, stops]);

  const hubItem = useMemo<PageItem | null>(
    () => (asksForFlixTrain(text, true) ? { kind: "page", href: route(lang, "flixtrain") } : null),
    [text, lang],
  );
  const flat = useMemo<Item[]>(
    () => [
      ...(hubItem ? [hubItem] : []),
      ...(atItem ? [atItem] : []),
      ...(routeItem ? [routeItem] : []),
      ...destsShown,
      ...(suggestions && dests.length === 0 && !routeItem ? flatten(suggestions) : []),
    ],
    [hubItem, atItem, routeItem, dests, destsShown, suggestions],
  );
  const showList = open && text.trim().length > 0 && applied.q !== text.trim();

  function onType(value: string) {
    setText(value);
    setOpen(true);
    setActive(-1);
    if (/\s|→|->|\d:\d/.test(value.trim())) warmStops();
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (stopsRef.current && tableRef.current && splitRoute(value)) {
        const query = parseRoute(stopsRef.current, value);
        if (query) {
          if (!pageFor(stopsRef.current, query, tableRef.current))
            commit({ q: value.trim(), u: null, s: null, r: true }, "replace");
          return;
        }
      }
      if (/^\s*[a-zA-Z]{0,4}\s*\d+[a-zA-Z]?\s*$/.test(value) && /\d{3,}/.test(value))
        commit({ q: value.trim(), u: null, s: null, r: false }, "replace");
    }, TYPING_DELAY_MS);
  }

  function openRoute(value: string) {
    Promise.all([stopsRef.current ?? loadRouteStops(), tableRef.current ?? loadRouteTable()]).then(
      ([idx, tbl]) => {
        const query = parseRoute(idx, value),
          slug = query ? pageFor(idx, query, tbl) : null;
        if (slug && query)
          softGo(
            router,
            route(lang, "route", slug) + (query.time !== null ? `?t=${timeParam(query.time)}` : ""),
          );
        else commit({ q: value, u: null, s: null, r: true }, "push");
      },
      () => commit({ q: value, u: null, s: null, r: false }, "push"),
    );
  }

  function pick(s: Item) {
    window.clearTimeout(timer.current);
    setOpen(false);
    input.current?.blur();
    if (s.kind === "page") softGo(router, s.href);
    else if (s.kind === "at") {
      const name = `${s.hit.type} ${s.hit.num}`;
      setText(name);
      commit({ q: name, u: null, s: null, r: false }, "push");
    } else if (s.kind === "route") openRoute(text.trim());
    else if (s.kind === "dest") {
      setText(s.text);
      openRoute(s.text);
    } else if (s.kind === "station") {
      setText(s.station.name);
      commit({ q: s.station.name, u: null, s: s.station.name, r: false }, "push");
    } else {
      const name = unitName(s.train);
      if (s.train.kind === 0 && !s.train.measured) {
        softGo(router, route(lang, "train", s.train.key));
        return;
      }
      setText(name);
      commit({ q: name, u: s.train.kind === 0 ? null : s.train.key, s: null, r: false }, "push");
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    window.clearTimeout(timer.current);
    const raw = text.trim();
    if (!raw) return;
    if (active >= 0 && flat[active]) return pick(flat[active]);
    if (asksForFlixTrain(raw)) {
      setOpen(false);
      input.current?.blur();
      return softGo(router, route(lang, "flixtrain"));
    }
    const value = splitLive(raw).text || raw;
    const partial = stops ? destinations(stops, value) : null;
    if (partial && !partial.prefix) {
      setOpen(true);
      return;
    }
    setOpen(false);
    input.current?.blur();
    if (routeItem || (stops && splitRoute(value))) return openRoute(value);
    if (!stops && /\s|→|->|\d:\d/.test(value) && /\s(to|nach)\s|→|->/i.test(value)) {
      loadRouteStops().then(
        (idx) => {
          setStops(idx);
          const p2 = destinations(idx, value);
          if (p2 && !p2.prefix) {
            setOpen(true);
            input.current?.focus();
            return;
          }
          if (parseRoute(idx, value) || splitRoute(value)) openRoute(value);
          else commit({ q: raw, u: null, s: null, r: false }, "push");
        },
        () => commit({ q: raw, u: null, s: null, r: false }, "push"),
      );
      return;
    }
    const st = ta ? findStation(ta, value) : null;
    if (st && !/^[a-zA-Z]{0,4}\s*\d/.test(value)) {
      setText(st.name);
      commit({ q: st.name, u: null, s: st.name, r: false }, "push");
    } else commit({ q: raw, u: null, s: null, r: false }, "push");
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" && flat.length > 0) {
      e.preventDefault();
      setOpen(true);
      setActive((a) => (a + 1) % flat.length);
    } else if (e.key === "ArrowUp" && flat.length > 0) {
      e.preventDefault();
      setActive((a) => (a <= 0 ? flat.length - 1 : a - 1));
    } else if (e.key === "Escape") {
      setOpen(false);
      setActive(-1);
    }
  }

  function ask(q: string, u: string | null = null, asRoute = false, trip: TripParams | null = null) {
    window.clearTimeout(timer.current);
    setText(q);
    setOpen(false);
    if (asRoute) return openRoute(q);
    const st = ta ? findStation(ta, q) : null;
    if (st && !/\d/.test(q) && u === null) commit({ q: st.name, u: null, s: st.name, r: false }, "push");
    else commit({ q, u, s: null, r: false, trip }, "push");
  }
  function askStation(name: string) {
    window.clearTimeout(timer.current);
    setText(name);
    setOpen(false);
    input.current?.blur();
    commit({ q: name, u: null, s: name, r: false }, "push");
  }
  const askExample = (kind: ExampleKind, q: string) =>
    kind === "station" ? askStation(q) : ask(q, null, kind === "route");
  function startRoute(from: string) {
    const v = `${from} ${lang === "de" ? "nach" : "to"} `;
    if (asDoor || window.innerWidth < 960) {
      window.dispatchEvent(new CustomEvent("gp:search", { detail: v }));
      return;
    }
    setText(v);
    setOpen(true);
    warmStops();
    input.current?.focus();
  }
  function clear() {
    window.clearTimeout(timer.current);
    setText("");
    setOpen(false);
    commit({ q: "", u: null, s: null, r: false }, "push");
    input.current?.focus();
  }

  const ready = answer !== null && answer.q === applied.q ? answer.outcome : null;
  const indexLoading = !ta || (/\s|→|->|\d:\d/.test(text.trim()) && !stops && !stopsFailed);
  const showHelp = (open || variant === "sheet") && !text.trim() && !applied.q && !applied.s;
  const stationEntry = ta && applied.s ? (ta.stations.find((s) => s.name === applied.s) ?? null) : null;
  const span = spanLabel(SEARCH_INDEX.window.firstMonth, SEARCH_INDEX.window.lastMonth, lang),
    listId = `${uid}-list`,
    hasQuery = Boolean(applied.q || applied.s);
  const shown =
    ready && ready.matches.length > 0
      ? ready.matches.length === 1
        ? ready.matches[0]
        : pickByKey(ready.matches, applied.u)
      : null;
  const targetSlug = shown ? trainPageSlug(shown) : null;
  // Timetable-only services don't have monthly measurement shards yet.
  const scheduled = ready && !applied.r && !applied.s && ready.parsed.num &&
    ta?.trains.find(r => !r.measured && r.kind === 0 && r.num === ready.parsed.num &&
      (ready.parsed.type === r.type || (!ready.parsed.type && !ready.matches.length &&
        ta.trains.filter(x => x.num === r.num).length === 1)));
  const pageHref = scheduled ? route(lang, "train", scheduled.key) + tripQuery(applied.trip) :
    shown && targetSlug && !ready?.typeNote
      ? unitHref({ category: shown.kind === 0 ? "longDistance" : "regional", slug: targetSlug }, lang) +
        tripQuery(applied.trip)
      : null;
  useEffect(() => {
    if (pageHref) softGo(router, pageHref, "replace");
  }, [pageHref, router]);
  // An address like /?q=flixtrain (an old link, or the header search on another page) lands on the FlixTrain hub.
  const hubTarget = !applied.s && asksForFlixTrain(applied.q) ? route(lang, "flixtrain") : null;
  useEffect(() => {
    if (hubTarget) softGo(router, hubTarget, "replace");
  }, [hubTarget, router]);
  const noMatch = ready?.problem === "no-match" ? live.text : null;
  const station1 = useMemo(() => (noMatch && ta ? findStation(ta, noMatch) : null), [noMatch, ta]);
  useEffect(() => {
    if (station1 && !applied.s) {
      setText(station1.name);
      commit({ q: station1.name, u: null, s: station1.name, r: false }, "replace");
    }
  }, [station1, applied.s, commit]);

  return (
    <div className={styles.root} data-active={hasQuery || undefined} data-variant={variant}>
      {title ? (
        <div className={styles.intro}>
          <h1 className={hasQuery ? "h1 visually-hidden" : "h1"}>{title}</h1>
        </div>
      ) : null}
      <form className={styles.field} role="search" onSubmit={submit} autoComplete="off">
        <label htmlFor={`${uid}-q`} className={variant === "sheet" ? "visually-hidden" : styles.label}>
          {t(variant !== "home" ? "own.label" : "home.find")}
        </label>
        <div className={styles.anchor}>
          <div className={styles.inputWrap}>
            <input
              ref={input}
              id={`${uid}-q`}
              className={styles.input}
              type="search"
              name="q"
              value={text}
              onChange={(e) => onType(e.target.value)}
              readOnly={asDoor}
              onClick={() => {
                if (asDoor) window.dispatchEvent(new CustomEvent("gp:search"));
              }}
              onFocus={(e) => {
                if (asDoor) return;
                warm();
                warmStops();
                setOpen(true);
                if (window.innerWidth < 960)
                  e.currentTarget.closest("form")?.scrollIntoView({ block: "start", behavior: "smooth" });
              }}
              onBlur={() => window.setTimeout(() => setOpen(false), 160)}
              onKeyDown={onKeyDown}
              placeholder={t("home.ph")}
              role="combobox"
              aria-expanded={showList && flat.length > 0}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={active >= 0 ? `${uid}-o${active}` : undefined}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="search"
            />
            {text ? (
              <button type="button" className={styles.clear} onClick={clear} aria-label={t("sug.clear")}>
                ×
              </button>
            ) : null}
            <button type="submit" className={styles.go} aria-label={t("home.go")}>
              <Arrow />
            </button>
          </div>
          {showList ? (
            <div id={listId} className={styles.list} role="listbox" aria-label={t("sug.list")}>
              {flat.length === 0 ? (
                <p className={styles.hint}>
                  {indexLoading ? t("sug.loading") : t("sug.empty", { q: text.trim() })}
                </p>
              ) : (
                <Groups
                  suggestions={
                    suggestions && dests.length === 0 && !routeItem
                      ? suggestions
                      : { trains: [], lines: [], stations: [] }
                  }
                  route={routeItem}
                  hub={hubItem}
                  at={atItem}
                  dests={destsShown}
                  stops={stops}
                  flat={flat}
                  active={active}
                  uid={uid}
                  lang={lang}
                  onPick={pick}
                />
              )}
            </div>
          ) : null}
          {showHelp && shortcuts ? shortcuts : null}
          {showHelp ? (
            <div
              className={variant === "sheet" ? styles.helpStatic : styles.help}
              role="group"
              aria-label={t("help.title")}
            >
              <p className={styles.helpTitle}>{t("help.title")}</p>
              <ul>
                {HELP.map((h) => {
                  const label = lang === "de" ? h.de : h.en;
                  return (
                    <li key={h.key}>
                      <button
                        type="button"
                        className={styles.helpItem}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => askExample(h.kind, label)}
                      >
                        <b>{label}</b>
                        <span>{t(h.key)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </div>
      </form>
      {variant === "inline" && !hasQuery ? (
        <p className={styles.eg}>
          <span>{t("home.egLabel")}:</span>
          {EXAMPLES_ORDER.map((i) => {
            const h = HELP[i],
              label = lang === "de" ? h.de : h.en;
            return (
              <button
                key={label}
                type="button"
                className={styles.egLink}
                onClick={() => askExample(h.kind, label)}
              >
                {label}
              </button>
            );
          })}
        </p>
      ) : null}
      {!hasQuery && idle ? <div className={styles.idle}>{idle}</div> : null}
      <div className={styles.results} aria-live="polite">
        {applied.q && !live.text && !applied.s && !applied.r ? (
          <NoMatch q={applied.q} ta={ta} lang={lang} askStation={askStation} askExample={askExample} />
        ) : failed ? (
          <p className={styles.message}>{t("q.failed")}</p>
        ) : applied.r ? (
          stops && table ? (
            pageTarget ? (
              <p className={styles.loading}>{t("q.loading", { q: applied.q })}</p>
            ) : (
              <RouteView idx={stops} q={applied.q} lang={lang} ask={ask} />
            )
          ) : stopsFailed ? (
            <p className={styles.message}>{t("rt.failed")}</p>
          ) : (
            <p className={styles.loading}>{t("q.loading", { q: applied.q })}</p>
          )
        ) : applied.s ? (
          stationEntry && ta ? (
            <StationView
              station={stationEntry}
              ta={ta}
              lang={lang}
              span={span}
              ask={ask}
              startRoute={startRoute}
            />
          ) : (
            <p className={styles.loading}>{t("q.loading", { q: applied.s })}</p>
          )
        ) : applied.q && !ready ? (
          <p className={styles.loading}>{t("q.loading", { q: applied.q })}</p>
        ) : ready && (pageHref || station1) ? (
          <p className={styles.loading}>{t("q.loading", { q: applied.q })}</p>
        ) : ready ? (
          <Answer
            outcome={ready}
            u={applied.u}
            lang={lang}
            span={span}
            ask={ask}
            ta={ta}
            askStation={askStation}
            askExample={askExample}
          />
        ) : null}
      </div>
    </div>
  );
}

function RouteView({
  idx,
  q,
  lang,
  ask,
}: {
  idx: StopsIndex;
  q: string;
  lang: Lang;
  ask: (q: string, u?: string | null, asRoute?: boolean, trip?: TripParams | null) => void;
}) {
  const t = makeT(lang),
    diag = useMemo(() => diagnoseRoute(idx, q), [idx, q]);
  const query = diag && "query" in diag ? diag.query : null,
    found = useMemo(() => (query ? findTrains(idx, query) : []), [idx, query]);
  const [allLater, setAllLater] = useState(false),
    [earlierClicks, setEarlierClicks] = useState(0),
    [nowMin, setNowMin] = useState<number | null>(null),
    [table, setTable] = useState<RouteTable | null>(null);
  useEffect(() => {
    setNowMin(localMinutes());
    loadRouteTable().then(setTable);
  }, []);
  useEffect(() => {
    setEarlierClicks(0);
    setAllLater(false);
  }, [q]);
  const heading = query ? routeHeading(idx, query) : null;
  const pageSlug =
    heading && query?.to.length && query.from.length ? routeSlug(heading[0], heading[1]) : null;
  const exact = pageSlug && table ? table[pageSlug] : undefined;
  const hits = useMemo(() => {
    if (!exact) return found;
    const byTrain = new Map(exact.t.map((e) => [`${e[0]} ${e[1]}`, e]));
    return found.map((h) => {
      const e = byTrain.get(`${h.type} ${h.num}`);
      return e && routeSlug(h.fromName, h.toName) === pageSlug ? { ...h, late: e[2], measured: e[3] } : h;
    });
  }, [found, exact, pageSlug]);
  if (!query)
    return (
      <div className={styles.none}>
        <p className={styles.noneTitle}>{t("q.noneTitle", { q })}</p>
        {diag && "missing" in diag ? (
          <>
            <p className={styles.message}>{t("rt.unknown", { place: diag.missing })}</p>
            <p className={styles.message}>{t("rt.abroad")}</p>
          </>
        ) : diag && "fromAbroad" in diag ? (
          <p className={styles.message}>{t("rt.fromAbroad", { place: diag.fromAbroad })}</p>
        ) : diag && "same" in diag ? (
          <p className={styles.message}>{t("rt.same")}</p>
        ) : (
          <p className={styles.message}>{t("q.noneNoNum")}</p>
        )}
      </div>
    );
  const [from, to] = routeHeading(idx, query),
    abroad = query.to.length === 0,
    sliced =
      nowMin !== null && query.time === null
        ? partitionUpcoming(hits, (h) => h.dep, nowMin, 4, earlierClicks, 8, allLater)
        : {
            visible: allLater ? hits : hits.slice(0, 8),
            hiddenLater: allLater ? 0 : Math.max(0, hits.length - 8),
            hiddenEarlier: 0,
            allPassed: false,
          },
    shown = sliced.visible,
    hiddenLater = sliced.hiddenLater,
    win = idx.raw.window;
  return (
    <section className={styles.station} aria-labelledby="route-name">
      <h2 id="route-name" className={styles.stationName}>
        {shortStation(from)}
        <span className={styles.arrow} aria-hidden="true">
          {" → "}
        </span>
        <span className="visually-hidden"> {t("route.to")} </span>
        {shortStation(to)}
      </h2>
      <p className={styles.stationSub}>
        {spanLabel(win.firstMonth, win.lastMonth, lang)}
        {query.time !== null ? ` · ${t("rt.nearTime", { time: clock(query.time) })}` : ""}
      </p>
      {exact && pageSlug ? (
        <Link href={route(lang, "route", pageSlug)} className={styles.full} prefetch={false}>
          {t("route.full")} <span aria-hidden="true">→</span>
        </Link>
      ) : null}
      {hits.length === 0 ? (
        <div className={styles.none}>
          <p className={styles.message}>{t("rt.none", { from, to })}</p>
          <p className={styles.message}>{t("rt.noneHint")}</p>
          {!abroad && !query.fromForeign?.length ? (
            <button
              type="button"
              className={styles.chip}
              onClick={() => ask(`${to} ${lang === "de" ? "nach" : "to"} ${from}`, null, true)}
            >
              {t("rt.reverse", { from, to })}
            </button>
          ) : null}
        </div>
      ) : (
        <>
          {sliced.hiddenEarlier > 0 ? (
            <button
              type="button"
              className={styles.earlier}
              aria-label={t("rt.earlierAria", { n: sliced.hiddenEarlier })}
              onClick={() => setEarlierClicks((c) => c + 1)}
            >
              <Arrow up />
              <span>{t("rt.earlier", { n: sliced.hiddenEarlier })}</span>
            </button>
          ) : null}
          <div className={styles.rows}>
            {shown.map((h) => (
              <div key={`${h.type}${h.num}`} className={styles.row}>
                <button
                  type="button"
                  className={styles.option}
                  onClick={() =>
                    ask(
                      `${h.type} ${h.num}`,
                      null,
                      false,
                      h.fromAbroad || h.abroad ? null : { on: h.fromName, off: h.toName },
                    )
                  }
                >
                  <span className={styles.optName}>
                    {h.type} {h.num}
                  </span>
                  <span className={styles.optRoute}>
                    {h.fromAbroad ? `${shortStation(h.fromName)} ` : ""}
                    {clock(h.dep)} → {h.arr === null ? "" : clock(h.arr)}
                    {h.toName === to ? "" : ` ${h.toName}`}
                  </span>
                  {h.noHistory ? (
                    <span
                      className={styles.optStat}
                      style={{ color: "var(--muted)" }}
                      aria-label={t("rt.noHistAria", { country: countryName(h.toCc ?? "", t), to: h.toName })}
                    >
                      {t("rt.noHist")}
                    </span>
                  ) : h.late === null ? (
                    <span className={styles.optStat} style={{ color: "var(--muted)" }}>
                      {t("rt.few")}
                    </span>
                  ) : (
                    <span
                      className={styles.optStat}
                      style={{ color: lateShareColor(h.late) }}
                      aria-label={t("rt.lateAria", { pct: fmtShare(h.late, lang), to: h.toName })}
                    >
                      {t("rt.late", { pct: fmtShare(h.late, lang) })}
                    </span>
                  )}
                </button>
              </div>
            ))}
          </div>
          {hiddenLater > 0 ? (
            <button type="button" className={styles.showAll} onClick={() => setAllLater(true)}>
              {sliced.hiddenEarlier > 0
                ? t("rt.later", { n: hiddenLater })
                : t("rt.showAll", { n: hits.length })}
            </button>
          ) : null}
          {abroad ? <p className={styles.fine}>{t("rt.border")}</p> : null}
          {hits.some((h) => h.fromCc || h.toCc) ? (
            <p className={styles.fine}>
              Transitous ·{" "}
              {(idx.raw.sources ?? [])
                .map(
                  (cc) =>
                    ({ NL: "Rijden de Treinen", BE: "Infrabel", CH: "opentransportdata.swiss" })[cc] ?? "",
                )
                .filter(Boolean)
                .join(" · ")}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}

function Groups({
  suggestions,
  route: routeItem,
  hub,
  at,
  dests,
  stops,
  flat,
  active,
  uid,
  lang,
  onPick,
}: {
  suggestions: NonNullable<ReturnType<typeof suggest>>;
  route: RouteItem | null;
  hub: PageItem | null;
  at: AtItem | null;
  dests: DestItem[];
  stops: StopsIndex | null;
  flat: Item[];
  active: number;
  uid: string;
  lang: Lang;
  onPick: (s: Item) => void;
}) {
  const t = makeT(lang);
  const opt = (item: Item, key: string, body: React.ReactNode) => {
    const i = flat.indexOf(item);
    return (
      <button
        key={key}
        id={`${uid}-o${i}`}
        type="button"
        role="option"
        aria-selected={i === active}
        className={styles.option}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onPick(item)}
      >
        {body}
      </button>
    );
  };
  const grp = (title: string, body: React.ReactNode) => (
    <div key={title} className={styles.group} role="group" aria-label={title}>
      <p className={styles.groupTitle} aria-hidden="true">
        {title}
      </p>
      {body}
    </div>
  );
  const groups: [Key, Suggestion[]][] = [
    ["sug.trainsAvg", suggestions.trains],
    ["sug.lines", suggestions.lines],
    ["sug.stations", suggestions.stations],
  ];
  return (
    <>
      {hub ? grp(t("sug.page"), opt(hub, "hub", <span className={styles.optStation}>{t("flx.h1")}</span>)) : null}
      {at
        ? grp(
            t("sug.yourTrain"),
            opt(
              at,
              "at",
              <>
                <span className={styles.optName}>
                  {at.hit.type} {at.hit.num}
                </span>
                <span className={styles.optRoute}>
                  {clock(at.hit.dep)} {shortStation(at.hit.fromName)} →{" "}
                  {at.hit.arr === null ? "" : `${clock(at.hit.arr)} `}
                  {shortStation(at.hit.toName)}
                </span>
                {at.hit.avg !== null && at.hit.late !== null ? (
                  <span className={styles.optStat} style={{ color: delayColor(at.hit.avg) }}>
                    {t("list.avg", { x: fmt1(Math.max(0, at.hit.avg), lang) })}
                  </span>
                ) : (
                  <span className={styles.optStat} style={{ color: "var(--muted)" }}>
                    {t("rt.few")}
                  </span>
                )}
              </>,
            ),
          )
        : null}
      {routeItem && stops
        ? grp(
            t(routeItem.avg !== null ? "sug.routeAvg" : "sug.routes"),
            opt(
              routeItem,
              "route",
              <>
                <span className={styles.optStation}>
                  {routeHeading(stops, routeItem.query).map(shortStation).join(" → ")}
                  {routeItem.query.time !== null ? (
                    <small className={styles.optSub}>
                      {t("sug.routeNear", { time: clock(routeItem.query.time) })}
                    </small>
                  ) : null}
                </span>
                {routeItem.avg !== null ? (
                  <span className={styles.optStat} style={{ color: delayColor(routeItem.avg) }}>
                    {t("list.avg", { x: fmt1(Math.max(0, routeItem.avg), lang) })}
                  </span>
                ) : routeItem.late !== null ? (
                  <span className={styles.optStat} style={{ color: lateShareColor(routeItem.late) }}>
                    {t("rt.late", { pct: fmtShare(routeItem.late, lang) })}
                  </span>
                ) : (
                  <span className={styles.optStat} style={{ color: "var(--muted)" }}>
                    {routeItem.count === 1
                      ? t("sug.routeCountOne")
                      : t("sug.routeCount", { n: routeItem.count })}
                  </span>
                )}
              </>,
            ),
          )
        : null}
      {dests.length > 0
        ? grp(
            t(routeItem ? "sug.otherDest" : "sug.stations"),
            dests.map((d) =>
              opt(
                d,
                d.name,
                <>
                  <span className={styles.optStation}>{shortStation(d.name)}</span>
                  <span className={styles.optStat} style={{ color: "var(--muted)" }}>
                    {routeItem
                      ? ""
                      : d.trains === 1
                        ? t("sug.routeCountOne")
                        : t("sug.routeCount", { n: d.trains })}
                  </span>
                </>,
              ),
            ),
          )
        : null}
      {groups
        .filter(([, items]) => items.length > 0)
        .map(([title, items]) =>
          grp(
            t(title),
            items.map((s) =>
              opt(
                s,
                s.kind === "station" ? `s-${s.station.name}` : s.train.key,
                s.kind === "station" ? (
                  <>
                    <span className={styles.optStation}>{shortStation(s.station.name)}</span>
                    <span className={styles.optStat} style={{ color: "var(--muted)" }}>
                      {s.station.trains.length === 1
                        ? t("sug.stationOne")
                        : t("sug.stationMany", { n: s.station.trains.length })}
                    </span>
                  </>
                ) : (
                  <>
                    <span className={styles.optName}>{unitName(s.train)}</span>
                    <span
                      className={styles.optRoute}
                    >{`${shortStation(s.train.origin)} ${s.train.kind === 1 ? "↔" : "→"} ${shortStation(s.train.dest)}`}</span>
                    {!!s.train.measured && <span
                      className={styles.optStat}
                      style={{
                        color: s.train.avg === null ? lateShareColor(s.train.late) : delayColor(s.train.avg),
                      }}
                      aria-label={
                        s.train.avg === null
                          ? t("sug.lateAria", { pct: statText(s.train, lang) })
                          : t("sug.avg", { x: statText(s.train, lang) })
                      }
                    >
                      {s.train.avg === null
                        ? t("sug.late", { pct: statText(s.train, lang) })
                        : t("list.avg", { x: statText(s.train, lang) })}
                    </span>}
                  </>
                ),
              ),
            ),
          ),
        )}
    </>
  );
}

function StationView({
  station,
  ta,
  lang,
  span,
  ask,
  startRoute,
}: {
  station: TaStationEntry;
  ta: TaIndex;
  lang: Lang;
  span: string;
  ask: (q: string, u?: string | null) => void;
  startRoute: (from: string) => void;
}) {
  const t = makeT(lang),
    rows = station.trains
      .map((i) => ta.trains[i])
      .sort((a, b) => (b.avg ?? b.late) - (a.avg ?? a.late) || b.measured - a.measured),
    [all, setAll] = useState(false);
  return (
    <section className={styles.station} aria-labelledby="station-name">
      <h2 id="station-name" className={styles.stationName}>
        {shortStation(station.name)}
      </h2>
      <p className={styles.stationSub}>{t("st.sub", { span })}</p>
      <button
        type="button"
        className={`rowlink ${styles.through}`}
        onClick={() => startRoute(shortStation(station.name))}
      >
        <span>
          {t("st.where", { station: shortStation(station.name) })}
          <small>{t("st.whereSub")}</small>
        </span>
      </button>
      {rows.length === 0 ? (
        <p className={styles.message}>{t("st.empty")}</p>
      ) : (
        <div className={styles.rows}>
          {(all ? rows : rows.slice(0, 12)).map((tr) => (
            <div key={tr.key} className={styles.row}>
              <button type="button" className={styles.option} onClick={() => ask(unitName(tr))}>
                <span className={styles.optName}>{unitName(tr)}</span>
                <span
                  className={`${styles.optRoute} ${styles.optWrap}`}
                >{`${shortStation(tr.origin)} → ${shortStation(tr.dest)}`}</span>
                {!!tr.measured && <span
                  className={styles.optStat}
                  style={{ color: tr.avg === null ? lateShareColor(tr.late) : delayColor(tr.avg) }}
                >
                  {tr.avg === null
                    ? t("st.late", { pct: fmtShare(tr.late, lang) })
                    : t("list.avg", { x: fmt1(Math.max(0, tr.avg), lang) })}
                </span>}
              </button>
            </div>
          ))}
        </div>
      )}
      {rows.length > 12 && !all ? (
        <button type="button" className={styles.showAll} onClick={() => setAll(true)}>
          {lang === "de" ? `Alle ${rows.length} zeigen` : `Show all ${rows.length}`}
        </button>
      ) : null}
    </section>
  );
}

const Suggestions = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className={styles.suggest}>
    <p className={styles.suggestTitle}>{title}</p>
    <div className={styles.chips}>{children}</div>
  </div>
);

function NoMatch({
  q,
  ta,
  lang,
  askStation,
  askExample,
}: {
  q: string;
  ta: TaIndex | null;
  lang: Lang;
  askStation: (name: string) => void;
  askExample: (kind: ExampleKind, text: string) => void;
}) {
  const t = makeT(lang),
    found =
      ta && q.trim()
        ? suggest(ta, q)
            .stations.map((s) => (s.kind === "station" ? s.station : null))
            .filter((s): s is TaStationEntry => s !== null)
        : [];
  if (found.length > 1)
    return (
      <section className={styles.picker} aria-labelledby="pick-title">
        <h2 id="pick-title" className={styles.pickerTitle}>
          {t("pick.title", { q })}
        </h2>
        <ul>
          {found.map((s) => (
            <li key={s.name}>
              <button type="button" className={styles.pickerRow} onClick={() => askStation(s.name)}>
                <b>{s.name}</b>
                <span>{t("pick.trains", { n: s.trains.length })}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    );
  const near = ta
    ? didYouMean(
        ta.stations.map((s) => s.name),
        q,
      )
    : [];
  return (
    <div className={styles.none}>
      <p className={styles.noneTitle}>{t("q.noneHelp", { q })}</p>
      {near.length > 0 ? (
        <Suggestions title={t("q.didYouMean")}>
          {near.map((n) => (
            <button key={n} type="button" className={styles.chip} onClick={() => askStation(n)}>
              {n}
            </button>
          ))}
        </Suggestions>
      ) : null}
      <ul className={styles.helpList}>
        {HELP.map((h) => {
          const label = lang === "de" ? h.de : h.en;
          return (
            <li key={h.key}>
              <button type="button" className={styles.helpItem} onClick={() => askExample(h.kind, label)}>
                <b>{label}</b>
                <span>{t(h.key)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Answer({
  outcome,
  u,
  lang,
  span,
  ask,
  ta,
  askStation,
  askExample,
}: {
  outcome: SearchOutcome;
  u: string | null;
  lang: Lang;
  span: string;
  ask: (q: string, u?: string | null) => void;
  ta: TaIndex | null;
  askStation: (name: string) => void;
  askExample: (kind: ExampleKind, text: string) => void;
}) {
  const t = makeT(lang),
    { parsed, matches } = outcome;
  if (outcome.problem === "no-match")
    return <NoMatch q={parsed.raw} ta={ta} lang={lang} askStation={askStation} askExample={askExample} />;
  if (outcome.problem === "need-number")
    return <p className={styles.message}>{t("q.needNumber", { type: parsed.type ?? "" })}</p>;
  if (outcome.problem === "unsupported" && outcome.unsupported)
    return (
      <p className={styles.message}>
        {t("q.unsupported", { what: t(`unsup.${outcome.unsupported}` as Key) })}
      </p>
    );
  if (matches.length > 0) {
    const selected = matches.length === 1 ? matches[0] : pickByKey(matches, u),
      note = outcome.typeNote,
      name = parsed.type ? `${parsed.type} ${parsed.num}` : (parsed.num ?? "");
    return (
      <>
        {note ? (
          <p className={styles.note}>
            {note.used.length > 0
              ? t("q.typeNone", {
                  typed: note.typed,
                  used: note.used.join(` ${t("q.and")} `),
                  num: parsed.num ?? "",
                })
              : t("q.typeNoneAll", { typed: note.typed, num: parsed.num ?? "" })}
          </p>
        ) : null}
        {matches.length > 1 ? (
          <div className={styles.choose}>
            <p className={styles.chooseTitle}>
              {t("q.choose", { n: matches.length, name })} {selected ? t("q.chooseOne") : t("q.choosePick")}
            </p>
            <ul className={styles.options}>
              {matches.slice(0, 12).map((m) => (
                <li key={m.key}>
                  <button
                    type="button"
                    className={`${styles.pick} ${selected?.key === m.key ? styles.pickOn : ""}`}
                    onClick={() => ask(parsed.raw, m.key)}
                    aria-pressed={selected?.key === m.key}
                  >
                    <span>
                      <span className={styles.pickName}>{unitName(m)}</span>
                      <span className={styles.pickKind}>{kindLabel(m, lang)}</span>
                    </span>
                    <span className={styles.pickRoute}>{routeText(m)}</span>
                    <span className={styles.pickStat} style={{ color: delayColor(m.avg) }}>
                      {t("sug.avg", { x: fmt1(Math.max(0, m.avg), lang) })}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {matches.length > 12 ? (
              <p className={styles.more}>{t("q.more", { n: matches.length - 12 })}</p>
            ) : null}
          </div>
        ) : null}
        {selected ? <SearchResult unit={selected} lang={lang} onOpenLine={(q, key) => ask(q, key)} /> : null}
      </>
    );
  }
  return (
    <div className={styles.none}>
      <p className={styles.noneTitle}>{t("q.noneTitle", { q: parsed.raw })}</p>
      <p className={styles.message}>
        {parsed.num === null
          ? t("q.noneNoNum")
          : t("q.noneBody", { min: SEARCH_INDEX.params.searchMinRuns, span })}
      </p>
      {outcome.typos.length > 0 ? (
        <Suggestions title={t("q.didYouMean")}>
          {outcome.typos.map((s) => (
            <button
              key={`${s.type} ${s.num}`}
              type="button"
              className={styles.chip}
              onClick={() => ask(`${s.type} ${s.num}`)}
            >
              {s.type} {s.num}
            </button>
          ))}
        </Suggestions>
      ) : null}
      {outcome.sameNumber.length > 0 ? (
        <Suggestions title={t("q.trainsNumbered", { num: parsed.num ?? "" })}>
          {outcome.sameNumber.map((s) => (
            <button
              key={s.key}
              type="button"
              className={styles.chip}
              onClick={() => ask(unitName(s), keyFor(s))}
            >
              {unitName(s)}
            </button>
          ))}
        </Suggestions>
      ) : null}
      {outcome.prefix.length > 0 ? (
        <Suggestions title={t("q.numbersStarting", { num: parsed.num ?? "" })}>
          {outcome.prefix.map((s) => (
            <button
              key={s.key}
              type="button"
              className={styles.chip}
              onClick={() => ask(unitName(s), keyFor(s))}
            >
              {unitName(s)}
            </button>
          ))}
        </Suggestions>
      ) : null}
    </div>
  );
}
