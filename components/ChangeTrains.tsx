"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  BUSY,
  LADDER,
  PARTS,
  WALK_FAST,
  WALK_SLOW,
  ladder,
  loadConnections,
  loadDayparts,
  matchStations,
  readGap,
  readPart,
  readSlow,
  readStation,
  stationAt,
  stationFor,
  writeGap,
  writePart,
  writeSlow,
  writeStation,
  type ConnFile,
  type DaypartFile,
  type Part,
} from "@/lib/connections";
import {
  destinationsOf,
  exactTrain,
  loadPairs,
  matchTrains,
  rowsFor,
  stationKey,
  stationsOf,
  type PairFile,
  type PairRow,
} from "@/lib/changeTrains";
import { fmtInt, fmtShare, spanLabel } from "@/lib/format";
import type { Lang } from "@/lib/i18n";
import { clock } from "@/lib/routeSearch";
import { shortStation } from "@/lib/routeSlug";
import { makeT } from "@/lib/t";
import { daysLike, liveStation, useLiveChange, type LiveSide } from "@/lib/liveChange";
import { clockOf } from "./LiveNow";
import { delayColor, LATE, successColor } from "@/lib/colors";
import styles from "./ConnectionTool.module.css";

const DEST_FILTER_ROWS = 8,
  ROUGH_DAYS = 60;

function writeUrl(train: string | null, station: string | null, next: string | null) {
  const p = new URLSearchParams(window.location.search),
    before = p.toString();
  for (const [k, v] of [
    ["t", train],
    ["at", station],
    ["n", next],
  ] as const)
    v ? p.set(k, v) : p.delete(k);
  const q = p.toString();
  if (q !== before)
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname + (q ? `?${q}` : "") + window.location.hash,
    );
}

const Tri = ({
  ok,
  late,
  canc,
  n,
  className,
}: {
  ok: number;
  late: number;
  canc: number;
  n: number;
  className?: string;
}) => (
  <span className={`tri${className ? ` ${className}` : ""}`} aria-hidden="true">
    <i className="m" style={{ width: `${(100 * ok) / n}%` }} />
    <i className="l" style={{ width: `${(100 * late) / n}%` }} />
    <i className="c" style={{ width: `${(100 * canc) / n}%` }} />
  </span>
);

export function ChangeTrains({ lang, span }: { lang: Lang; span: string }) {
  const t = makeT(lang);
  const [file, setFile] = useState<PairFile | null>(null),
    [failed, setFailed] = useState(false);
  const [text, setText] = useState(""),
    [train, setTrain] = useState<string | null>(null);
  const [station, setStation] = useState<string | null>(null),
    [next, setNext] = useState<string | null>(null);
  const [dest, setDest] = useState<string | null>(null),
    [slow, setSlow] = useState(false),
    [ready, setReady] = useState(false);
  const answerRef = useRef<HTMLTableRowElement>(null),
    inputRef = useRef<HTMLInputElement>(null);
  const warm = () => {
    if (!file) loadPairs().then(setFile, () => setFailed(true));
  };

  useEffect(() => {
    setSlow(readSlow());
    const q = new URLSearchParams(window.location.search),
      want = { t: q.get("t"), s: q.get("at"), n: q.get("n") };
    if (!want.t) {
      setReady(true);
      return;
    }
    loadPairs().then(
      (f) => {
        setFile(f);
        const key = exactTrain(f, want.t as string);
        if (key) {
          setTrain(key);
          setText(key);
          const only = stationsOf(f[key]),
            chosen = (want.s ? stationKey(f[key], want.s) : null) ?? (only.length === 1 ? only[0] : null);
          setStation(chosen);
          if (chosen && want.n && f[key].s[chosen].b.some((b) => b[0] === want.n)) setNext(want.n);
        } else setText(want.t as string);
        setReady(true);
      },
      () => {
        setFailed(true);
        setReady(true);
      },
    );
  }, []);
  useEffect(() => {
    if (ready) writeUrl(train, station, next);
  }, [ready, train, station, next]);

  const walk = slow ? WALK_SLOW : WALK_FAST,
    otherWalk = slow ? WALK_FAST : WALK_SLOW;
  const matches = useMemo(
    () => (file && text.trim() && text.trim() !== train ? matchTrains(file, text) : []),
    [file, text, train],
  );
  const tr = file && train ? file[train] : null,
    stations = useMemo(() => (tr ? stationsOf(tr) : []), [tr]);
  const st = tr && station ? tr.s[station] : null,
    rows = useMemo(() => (st ? rowsFor(st, walk) : []), [st, walk]);
  const dests = useMemo(
    () => (rows.length > DEST_FILTER_ROWS ? destinationsOf(rows).slice(0, 5) : []),
    [rows],
  );
  const shown = dest ? rows.filter((r) => r.to === dest) : rows,
    sel = rows.find((r) => r.train === next) ?? null;
  const other = useMemo(
    () => (sel && st ? (rowsFor(st, otherWalk).find((r) => r.train === sel.train) ?? null) : null),
    [sel, st, otherWalk],
  );
  const range = useMemo(
    () =>
      !dest || sel || shown.length < 2
        ? null
        : { lo: Math.min(...shown.map((r) => r.pct)), hi: Math.max(...shown.map((r) => r.pct)) },
    [dest, sel, shown],
  );

  const pickTrain = (key: string) => {
    if (!file) return;
    const only = stationsOf(file[key]);
    setTrain(key);
    setText(key);
    setStation(only.length === 1 ? only[0] : null);
    setNext(null);
    setDest(null);
  };
  const pickStation = (s: string) => {
    setStation(s);
    setNext(null);
    setDest(null);
  };
  const pickNext = (r: PairRow) => {
    setNext(r.train === next ? null : r.train);
    window.setTimeout(() => answerRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 60);
  };
  const pickPace = (v: boolean) => {
    setSlow(v);
    writeSlow(v);
  };
  const reset = () => {
    setTrain(null);
    setStation(null);
    setNext(null);
    setDest(null);
  };

  const liveAt = station ? liveStation(station) : null;
  const liveA = useLiveChange(liveAt, train, st ? st.t : null, null, null);
  const liveP = useLiveChange(liveAt, train, st ? st.t : null, sel ? sel.train : null, sel ? sel.dep : null);
  const aNow: LiveSide | null = liveP?.a || liveA?.a || null,
    arrives = st && train ? st.a : null;

  return (
    <section className="sec" aria-labelledby="ct-q1" style={{ marginTop: 8, paddingTop: 0, borderTop: 0 }}>
      {!train ? (
        <p className="sec-sub" style={{ marginTop: 0 }}>
          {t("cx.sub")}
        </p>
      ) : null}
      {train && tr ? (
        <div className="sum" id="ct-q1">
          <span className="tx">
            <b>{train}</b> {`${shortStation(tr.o)} → ${shortStation(tr.d)}`}
          </span>
          <button
            type="button"
            onClick={() => {
              reset();
              warm();
              window.setTimeout(() => inputRef.current?.focus(), 30);
            }}
          >
            {t("cx.edit")}
          </button>
        </div>
      ) : (
        <>
          <p className="seglabel" id="ct-q1">
            {t("cx.q1")}
          </p>
          <form
            className={styles.find}
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              const hit = file ? (exactTrain(file, text) ?? matchTrains(file, text, 1)[0]) : null;
              if (hit) pickTrain(hit);
            }}
          >
            <label htmlFor="ct-train" className="visually-hidden">
              {t("cx.q1")}
            </label>
            <input
              id="ct-train"
              ref={inputRef}
              className={styles.input}
              type="search"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (train && e.target.value.trim() !== train) reset();
                warm();
              }}
              onFocus={warm}
              placeholder={t("cx.ph")}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="characters"
              inputMode="search"
              spellCheck={false}
              enterKeyHint="go"
            />
            {matches.length > 0 && file ? (
              <ul className={styles.found}>
                {matches.map((k) => (
                  <li key={k}>
                    <button type="button" onClick={() => pickTrain(k)}>
                      <b>{k}</b>{" "}
                      <span
                        style={{ fontWeight: 400, color: "var(--ink-2)" }}
                      >{`${shortStation(file[k].o)} → ${shortStation(file[k].d)}`}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            {text.trim() && !train && file && matches.length === 0 ? (
              <p className="note">{t("cx.none", { q: text.trim() })}</p>
            ) : null}
            {text.trim() && !train && !file && !failed ? <p className="note">{t("conn.loading")}</p> : null}
          </form>
        </>
      )}
      {failed ? <p className="note">{t("conn.failed")}</p> : null}
      {tr && stations.length > 0 && !(st && station) ? (
        <>
          <p className="seglabel" id="ct-q2">
            {t("cx.q2")}
          </p>
          <div className="seg wrap" role="group" aria-labelledby="ct-q2">
            {stations.map((s) => (
              <button key={s} type="button" aria-pressed={station === s} onClick={() => pickStation(s)}>
                {shortStation(s)}
              </button>
            ))}
          </div>
        </>
      ) : null}
      {st && station && train ? (
        <>
          <div className="sum" id="ct-q2">
            <span className="tx">{t("cx.at", { station: shortStation(station) })}</span>
            {stations.length > 1 ? (
              <button
                type="button"
                onClick={() => {
                  setStation(null);
                  setNext(null);
                  setDest(null);
                }}
              >
                {t("cx.edit")}
              </button>
            ) : null}
          </div>
          <p className="seglabel" id="ct-q3">
            {t("cx.q3")}
          </p>
          <p className="basis" style={{ marginTop: 2 }}>
            {t("cx.due", { a: train, time: clock(st.t) })}
          </p>
          {aNow ? (
            <p
              className="cx-live"
              style={{ ["--c" as string]: aNow.canc ? LATE : delayColor(aNow.late ?? 0) }}
            >
              <span className="ln-dot" aria-hidden="true" />
              <b>{t("live.now.title")}</b>{" "}
              {aNow.canc
                ? t("cx.live.aCanc", { a: train })
                : (aNow.late ?? 0) > 0
                  ? t("cx.live.aLate", { a: train, n: aNow.late ?? 0, time: clockOf(aNow.ct || aNow.pt) })
                  : t("cx.live.aOn", { a: train })}
              {aNow.plat
                ? ` · ${aNow.platChanged ? t("live.platNew", { p: aNow.plat }) : t("live.plat", { p: aNow.plat })}`
                : ""}
            </p>
          ) : null}
          <p className="seglabel" id="ct-pace">
            {t("conn.q3")}
          </p>
          <div className="seg c2" role="group" aria-labelledby="ct-pace">
            <button type="button" aria-pressed={!slow} onClick={() => pickPace(false)}>
              {t("conn.p2")}
            </button>
            <button type="button" aria-pressed={slow} onClick={() => pickPace(true)}>
              {t("conn.p6")}
            </button>
          </div>
          {dests.length >= 3 ? (
            <>
              <p className="seglabel" id="ct-to">
                {t("cx.to")}
              </p>
              <div className="seg wrap" role="group" aria-labelledby="ct-to">
                <button type="button" aria-pressed={dest === null} onClick={() => setDest(null)}>
                  {t("cx.toAll")}
                </button>
                {dests.map((d) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={dest === d}
                    onClick={() => setDest(dest === d ? null : d)}
                  >
                    {shortStation(d)}
                  </button>
                ))}
              </div>
            </>
          ) : null}
          {range && dest ? (
            <p className={styles.sentence} style={{ marginTop: 14 }}>
              {t("cx.range", {
                dest: shortStation(dest),
                lo: fmtShare(range.lo, lang),
                hi: fmtShare(range.hi, lang),
              })}
            </p>
          ) : null}
          <table className="bt ct">
            <colgroup>
              <col style={{ width: 60 }} />
              <col />
              <col style={{ width: 64 }} />
              <col style={{ width: 56 }} />
            </colgroup>
            <thead>
              <tr>
                <th>{t("cx.th.time")}</th>
                <th>{t("cx.th.next")}</th>
                <th />
                <th className="r">{t("cx.th.made")}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const open = r.train === next,
                  A = liveP?.a,
                  B = liveP?.b;
                const like = A && !A.canc ? daysLike(r.bins, A.late ?? 0, slow) : null;
                const lRange = like
                  ? like.hi === null
                    ? t("cx.live.rangeOpen", { lo: like.lo })
                    : t("cx.live.range", { lo: like.lo, hi: like.hi })
                  : "";
                return (
                  <Fragment key={r.train}>
                    <tr className={`tap${open ? " sel" : ""}${r.n < 40 ? " few" : ""}`}>
                      <td className="tm">{clock(r.dep)}</td>
                      <td className="two">
                        <button
                          type="button"
                          className="rowbtn"
                          aria-pressed={open}
                          onClick={() => pickNext(r)}
                        >
                          <b>{t("cx.row", { train: r.train, dest: shortStation(r.to || "—") })}</b>
                          <span>{t("cx.row.sub", { gap: r.gap, n: fmtInt(r.n, lang) })}</span>
                        </button>
                      </td>
                      <td className="tb">
                        <Tri ok={r.ok} late={r.late} canc={r.cancelled} n={r.n} />
                      </td>
                      <td className="v">{fmtShare(r.pct, lang)}</td>
                    </tr>
                    {open && arrives ? (
                      <tr className="det" ref={answerRef}>
                        <td colSpan={4}>
                          <div className="res">
                            {A && !A.canc && liveP ? (
                              <div className="cx-today">
                                <p className="cx-today-h">
                                  <span className="ln-dot" aria-hidden="true" />
                                  {t("cx.live.title")}
                                </p>
                                <p className="cx-today-l">
                                  {B?.canc
                                    ? t("cx.live.bCanc", { b: r.train })
                                    : liveP.spare !== null
                                      ? liveP.spare <= 0
                                        ? t("cx.live.spareNone", { a: train, b: r.train })
                                        : liveP.spare < walk
                                          ? t("cx.live.spareShort", { n: liveP.spare })
                                          : t("cx.live.spare", { n: liveP.spare })
                                      : (A.late ?? 0) > 0
                                        ? t("cx.live.aLate", {
                                            a: train,
                                            n: A.late ?? 0,
                                            time: clockOf(A.ct || A.pt),
                                          })
                                        : t("cx.live.aOn", { a: train })}
                                </p>
                                {liveP.spare !== null && B ? (
                                  <p className="fine" style={{ marginTop: 2 }}>
                                    {t("cx.live.both", {
                                      a: train,
                                      al:
                                        (A.late ?? 0) > 0
                                          ? t("live.late", { n: A.late ?? 0 })
                                          : t("live.onTime"),
                                      b: r.train,
                                      bl:
                                        (B.late ?? 0) > 0
                                          ? t("live.late", { n: B.late ?? 0 })
                                          : t("live.onTime"),
                                    })}
                                  </p>
                                ) : null}
                                {like ? (
                                  <p className="cx-today-like">
                                    {t("cx.live.like", {
                                      a: train,
                                      range: lRange,
                                      ok: fmtInt(like.ok, lang),
                                      n: fmtInt(like.n, lang),
                                    })}
                                  </p>
                                ) : null}
                                <p className="fine" style={{ marginTop: 4 }}>
                                  {t("cx.live.src", { time: clockOf(liveP.asOf) })}
                                </p>
                              </div>
                            ) : null}
                            <p className="lead">
                              <span className="big">{fmtShare(r.pct, lang)}</span>
                              <span className="lt">
                                {t("cx.res.lead", { ok: fmtInt(r.ok, lang), n: fmtInt(r.n, lang) })}
                              </span>
                            </p>
                            <Tri ok={r.ok} late={r.late} canc={r.cancelled} n={r.n} className="full" />
                            <ul className="parts">
                              <li>
                                <i className="m" />
                                {t("cx.leg.made")} <b>{fmtInt(r.ok, lang)}</b>
                              </li>
                              <li>
                                <i className="l" />
                                {t("cx.leg.late")} <b>{fmtInt(r.late, lang)}</b>
                              </li>
                              <li>
                                <i className="c" />
                                {t("cx.res.canc", { b: r.train })} <b>{fmtInt(r.cancelled, lang)}</b>
                              </li>
                            </ul>
                            {r.cancelled > r.late && r.cancelled > 0 ? (
                              <p className="why">{t("cx.res.why", { b: r.train })}</p>
                            ) : null}
                            <p className="fine">
                              {t("cx.res.where", {
                                a: train,
                                b: r.train,
                                station: shortStation(station),
                                gap: r.gap,
                              })}{" "}
                              {t("cx.res.assume", {
                                walk,
                                other: otherWalk,
                                ok2: fmtInt(other ? other.ok : r.ok, lang),
                                n: fmtInt(r.n, lang),
                                pct2: fmtShare(other ? other.pct : r.pct, lang),
                              })}
                            </p>
                            <p className="fine">
                              {arrives[1] > 0
                                ? t("cx.a.late", {
                                    a: train,
                                    station: shortStation(station),
                                    x: arrives[1],
                                    pct: arrives[4],
                                  })
                                : t("cx.a.ontime", {
                                    a: train,
                                    station: shortStation(station),
                                    pct: arrives[4],
                                  })}{" "}
                              {r.leftMed > 0
                                ? t("cx.b.late", { b: r.train, x: r.leftMed })
                                : t("cx.b.ontime", { b: r.train })}
                            </p>
                            {r.n < ROUGH_DAYS ? (
                              <p className="fine">{t("cx.res.rough", { n: fmtInt(r.n, lang) })}</p>
                            ) : null}
                            <p className="fine">
                              {liveP?.a ? t("cx.res.histLive", { span }) : t("cx.res.hist", { span })}
                            </p>
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          {shown.length === 0 ? (
            <p className="note">{t("cx.noRows", { station: shortStation(station) })}</p>
          ) : null}
          <ul className="parts key" aria-hidden="true">
            <li>
              <i className="m" />
              {t("cx.leg.made")}
            </li>
            <li>
              <i className="l" />
              {t("cx.leg.late")}
            </li>
            <li>
              <i className="c" />
              {t("cx.leg.canc")}
            </li>
          </ul>
          <div className="visually-hidden" role="status" aria-live="polite">
            {sel
              ? t("cx.answer", {
                  a: train,
                  b: sel.train,
                  station: shortStation(station),
                  gap: sel.gap,
                  pct: fmtShare(sel.pct, lang),
                  ok: fmtInt(sel.ok, lang),
                  n: fmtInt(sel.n, lang),
                })
              : ""}
          </div>
          <p className="note" style={{ marginTop: 12 }}>
            {t("cx.note", { span })}
          </p>
        </>
      ) : null}
    </section>
  );
}

export function TypicalGuide({ lang }: { lang: Lang }) {
  const t = makeT(lang),
    ref = useRef<HTMLDetailsElement>(null),
    uid = useRef(`conn-${Math.random().toString(36).slice(2, 7)}`).current;
  const [file, setFile] = useState<ConnFile | null>(null),
    [failed, setFailed] = useState(false),
    [name, setName] = useState<string | null>(null);
  const [gap, setGap] = useState<number | null>(null),
    [slow, setSlow] = useState(false),
    [typing, setTyping] = useState(false),
    [query, setQuery] = useState("");
  const [part, setPart] = useState<Part | null>(null),
    [parts, setParts] = useState<DaypartFile | null>(null),
    [partsFailed, setPartsFailed] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if ((q.has("s") || window.location.hash === "#typical") && ref.current) {
      ref.current.open = true;
      ref.current.scrollIntoView({ block: "start" });
    }
    setSlow(readSlow());
    const remembered = readPart();
    setPart(remembered);
    if (remembered) loadDayparts().then(setParts, () => setPartsFailed(true));
    setGap(readGap());
    setName(q.get("s") ?? readStation());
    loadConnections().then(setFile, () => setFailed(true));
  }, []);

  const walk = slow ? WALK_SLOW : WALK_FAST,
    st = useMemo(() => (file && name ? stationFor(file, name) : null), [file, name]);
  const stPart = useMemo(() => (st && part && parts ? stationAt(parts, st, part) : null), [st, part, parts]);
  const rows = useMemo(
    () =>
      !file || !st
        ? []
        : part
          ? stPart
            ? ladder(stPart, walk, file.params.walk)
            : []
          : ladder(st, walk, file.params.walk),
    [file, st, part, stPart, walk],
  );
  const found = useMemo(() => (file && query.trim() ? matchStations(file, query) : []), [file, query]);
  const row = rows.find((r) => r.gap === gap) ?? null,
    span = file ? spanLabel(file.window.firstMonth, file.window.lastMonth, lang) : "";
  const chips = useMemo(() => {
    const base = file ? BUSY.filter((n) => stationFor(file, n)) : BUSY;
    return st && !base.includes(st.name) ? [st.name, ...base] : base;
  }, [file, st]);
  const label = st ? shortStation(st.name) : name ? shortStation(name) : "";
  const pickStation = (n: string) => {
    setName(n);
    writeStation(n);
    setTyping(false);
    setQuery("");
  };
  const pickGap = (g: number) => {
    setGap(g);
    writeGap(g);
  };
  const pickPart = (v: Part | null) => {
    setPart(v);
    writePart(v);
    if (v && !parts) loadDayparts().then(setParts, () => setPartsFailed(true));
  };
  const pickPace = (v: boolean) => {
    setSlow(v);
    writeSlow(v);
  };

  return (
    <details className="disc" id="typical" ref={ref} style={{ marginTop: 28 }}>
      <summary>{t("cx.typical.title")}</summary>
      <section className={styles.tool} aria-labelledby={`${uid}-h`}>
        <h2 id={`${uid}-h`} className="visually-hidden">
          {t("conn.title")}
        </h2>
        <p className="sec-sub">{t("cx.typical.sub")}</p>
        <p className="seglabel" id={`${uid}-q1`}>
          {t("conn.q1")}
        </p>
        <div className="seg c2" role="group" aria-labelledby={`${uid}-q1`}>
          {chips.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={st?.name === n || (!st && name === n)}
              onClick={() => pickStation(n)}
            >
              {shortStation(n)}
            </button>
          ))}
          <button type="button" aria-expanded={typing} onClick={() => setTyping((v) => !v)}>
            {t("conn.other")}
          </button>
        </div>
        {typing ? (
          <div className={styles.find}>
            <label htmlFor={`${uid}-s`} className="visually-hidden">
              {t("conn.station")}
            </label>
            <input
              id={`${uid}-s`}
              className={styles.input}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("conn.placeholder")}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus
            />
            {query.trim() ? (
              found.length > 0 ? (
                <ul className={styles.found}>
                  {found.map((s) => (
                    <li key={s.name}>
                      <button type="button" onClick={() => pickStation(s.name)}>
                        {s.name}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="note">{t("conn.none", { q: query.trim() })}</p>
              )
            ) : null}
          </div>
        ) : null}
        {failed ? <p className="note">{t("conn.failed")}</p> : null}
        {!file && !failed && name ? <p className="note">{t("conn.loading")}</p> : null}
        {file && name && !st ? <p className="note">{t("conn.none", { q: shortStation(name) })}</p> : null}
        {file && st ? (
          <>
            <p className="seglabel" id={`${uid}-qp`}>
              {t("conn.part.q")}
            </p>
            <div className="seg c5" role="group" aria-labelledby={`${uid}-qp`}>
              <button type="button" aria-pressed={part === null} onClick={() => pickPart(null)}>
                {t("conn.part.any")}
              </button>
              {PARTS.map((p) => (
                <button key={p} type="button" aria-pressed={part === p} onClick={() => pickPart(p)}>
                  {t(`conn.part.${p}`)}
                </button>
              ))}
            </div>
            {partsFailed ? <p className="note">{t("conn.failed")}</p> : null}
            {part && !parts && !partsFailed ? <p className="note">{t("conn.loading")}</p> : null}
            <p className="seglabel" id={`${uid}-q2`}>
              {t("conn.q2")}
            </p>
            <div className="seg c5" role="group" aria-labelledby={`${uid}-q2`}>
              {LADDER.map((g) => (
                <button key={g} type="button" aria-pressed={gap === g} onClick={() => pickGap(g)}>
                  {t("conn.min", { n: g })}
                </button>
              ))}
            </div>
            <p className="seglabel" id={`${uid}-q3`}>
              {t("conn.q3")}
            </p>
            <div className="seg c2" role="group" aria-labelledby={`${uid}-q3`}>
              <button type="button" aria-pressed={!slow} onClick={() => pickPace(false)}>
                {t("conn.p2")}
              </button>
              <button type="button" aria-pressed={slow} onClick={() => pickPace(true)}>
                {t("conn.p6")}
              </button>
            </div>
            <div className={styles.answer} aria-live="polite">
              {row ? (
                <>
                  <p className={styles.sentence}>
                    {part
                      ? t("conn.answer.part", {
                          station: label,
                          gap: row.gap,
                          pct: fmtShare(row.pct, lang),
                          when: t(`conn.part.when.${part}`),
                        })
                      : t("conn.answer", { station: label, gap: row.gap, pct: fmtShare(row.pct, lang) })}
                  </p>
                  <p className="basis">
                    {t("conn.answerSub", {
                      ok: fmtInt(row.ok, lang),
                      n: fmtInt(row.n, lang),
                      walk,
                      canc: fmtInt(row.cancelled, lang),
                    })}
                  </p>
                </>
              ) : (
                <p className={styles.sentence}>{t("conn.pick")}</p>
              )}
            </div>
            <h3 className={styles.others}>{t("conn.others", { station: label })}</h3>
            <table className="bt">
              <colgroup>
                <col style={{ width: 84 }} />
                <col />
                <col style={{ width: 56 }} />
              </colgroup>
              <thead>
                <tr>
                  <th>{t("conn.rows")}</th>
                  <th />
                  <th className="r">{t("conn.worked")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.gap} className={`tap${r.gap === gap ? " sel" : ""}`}>
                    <td className="k">
                      <button
                        type="button"
                        className="rowbtn"
                        aria-pressed={r.gap === gap}
                        onClick={() => pickGap(r.gap)}
                      >
                        {t("conn.min", { n: r.gap })}
                      </button>
                    </td>
                    <td className="bar">
                      <span>
                        <i style={{ width: `${Math.max(0.8, r.pct)}%`, background: successColor(r.pct) }} />
                      </span>
                    </td>
                    <td className="v">{fmtShare(r.pct, lang)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="legend">
              {(
                [
                  ["conn.leg1", 90],
                  ["conn.leg2", 70],
                  ["conn.leg3", 55],
                  ["conn.leg4", 20],
                ] as const
              ).map(([k, v]) => (
                <span key={k}>
                  <i style={{ background: successColor(v) }} />
                  {t(k)}
                </span>
              ))}
            </div>
            <p className="note" style={{ marginTop: 12 }}>
              {t("conn.dips")} {t("conn.caveat", { span })}
            </p>
          </>
        ) : null}
      </section>
    </details>
  );
}
