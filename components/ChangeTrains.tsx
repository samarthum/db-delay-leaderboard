"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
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
  loadIncomingTrain,
  matchTrains,
  rowsFor,
  stationKey,
  stationsOf,
  type PairFile,
  type PairRow,
} from "@/lib/changeTrains";
import { fmtInt, fmtShare, spanLabel } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { absoluteUrl } from "@/lib/site";
import { ShareButton } from "./ShareButton";
import { SaveButton } from "./PageTools";
import { clock } from "@/lib/routeSearch";
import { shortStation } from "@/lib/routeSlug";
import { makeT } from "@/lib/t";
import { liveStation, useLiveChange } from "@/lib/liveChange";
import { WatchControls } from "./WatchControls";
import { ConnectionToday } from "./ConnectionToday";
import { clockOf } from "@/lib/liveClock";
import { RouteName } from "./Arrow";
import { successColor } from "@/lib/colors";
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

// The station guide and the selected pair can be open at the same time.
// Both must use the same walking allowance as the tab's active warning.
function useWalkingPace() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const sync = () => setSlow(readSlow());
    sync();
    window.addEventListener("gp:pace", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("gp:pace", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  const pickPace = (value: boolean) => {
    writeSlow(value);
    window.dispatchEvent(new Event("gp:pace"));
    setSlow(value);
  };
  return [slow, pickPace] as const;
}

export function ChangeTrains({ lang, span }: { lang: Lang; span: string }) {
  const t = makeT(lang);
  const [file, setFile] = useState<PairFile | null>(null),
    [failed, setFailed] = useState(false);
  const [text, setText] = useState(""),
    [train, setTrain] = useState<string | null>(null);
  const [station, setStation] = useState<string | null>(null),
    [next, setNext] = useState<string | null>(null);
  const [dest, setDest] = useState<string | null>(null),
    [ready, setReady] = useState(false);
  const answerRef = useRef<HTMLDivElement>(null),
    inputRef = useRef<HTMLInputElement>(null);
  const warm = () => {
    setFailed(false);
    loadPairs().then(setFile, () => setFailed(true));
  };

  useEffect(() => {
    const q = new URLSearchParams(window.location.search),
      want = { t: q.get("t"), s: q.get("at"), n: q.get("n") };
    if (!want.t) {
      setReady(true);
      return;
    }
    let active = true;
    loadIncomingTrain(want.t).then(
      (f) => {
        if (!active) return;
        setFile(f);
        const key = exactTrain(f, want.t as string);
        if (key) {
          setTrain(key);
          setText(key);
          const only = stationsOf(f[key]),
            chosen = want.s ? stationKey(f[key], want.s) : only.length === 1 ? only[0] : null;
          setStation(chosen);
          if (chosen && want.n && f[key].s[chosen].b.some((b) => b[0] === want.n)) setNext(want.n);
        } else setText(want.t as string);
        setReady(true);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (ready) writeUrl(train, station, next);
  }, [ready, train, station, next]);

  const [slow, pickPace] = useWalkingPace();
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
    () => (rows.length > DEST_FILTER_ROWS ? destinationsOf(rows) : []),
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
    setNext(r.train);
    requestAnimationFrame(() => {
      answerRef.current?.focus({ preventScroll: true });
      answerRef.current?.scrollIntoView({ block: "start" });
    });
  };
  const reset = () => {
    setTrain(null);
    setStation(null);
    setNext(null);
    setDest(null);
  };

  const liveAt = station ? liveStation(station) : null;
  const live = useLiveChange(liveAt, train, st?.t ?? null, sel?.train ?? null, sel?.dep ?? null);
  const aNow = live.run?.a;
  const pairHref = train && station && sel
    ? route(lang, "change") + "?" + new URLSearchParams({ t: train, at: station, n: sel.train })
    : null;
  const pairItem = pairHref && train && sel && station ? {
    kind: "change" as const, href: pairHref, title: `${train} → ${sel.train}`,
    sub: t("cx.at", { station: shortStation(station) }),
  } : null;
  if (!ready) return failed ? (
    <p className="note" role="alert">
      {t("conn.failed")} <button className="tr-act" onClick={() => window.location.reload()}>{t("cx.retry")}</button>
    </p>
  ) : <p className="note" role="status">{t("conn.loading")}</p>;

  const paceControl = (
    <>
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
    </>
  );

  return (
    <section className="sec" aria-labelledby={sel ? "ct-q3" : "ct-q1"} style={{ marginTop: 8, paddingTop: 0, borderTop: 0 }}>
      {!train ? (
        <p className="sec-sub" style={{ marginTop: 0 }}>
          {t("cx.sub")}
        </p>
      ) : null}
      {sel ? null : train && tr ? (
        <div className="sum" id="ct-q1">
          <span className="tx">
            <b>{train}</b>{" "}
            <RouteName from={shortStation(tr.o)} to={shortStation(tr.d)} word={t("route.to")} />
          </span>
          <button
            type="button"
            onClick={() => {
              reset();
              setFile(null);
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
          {!sel ? <div className="sum" id="ct-q2">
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
          </div> : null}
          {sel && pairHref && pairItem ? (
            <div className="cx-answer" tabIndex={-1} ref={answerRef}>
              <div className="sum cx-pair" id="ct-q3">
                <span className="tx">
                  <b><RouteName from={train} to={sel.train} word={t("route.to")} /></b>
                  <small>{t("cx.at", { station: shortStation(station) })}</small>
                  <small>
                    {t(live.run?.a && live.run.b ? "check.plan" : "check.usual")}{" "}
                    {live.run?.a && live.run.b ? clockOf(live.run.a.pt) : clock(st.t)}
                    {" – "}{live.run?.a && live.run.b ? clockOf(live.run.b.pt) : clock(sel.dep)}
                  </small>
                </span>
                <button type="button" onClick={() => {
                  setNext(null);
                  requestAnimationFrame(() => document.getElementById("ct-q3")?.focus());
                }}>{t("cx.edit")}</button>
                <SaveButton key={pairHref} lang={lang} item={pairItem} />
                <ShareButton
                  lang={lang}
                  look="icon"
                  title={t("conn.title")}
                  label={t("check.share")}
                  url={absoluteUrl(pairHref)}
                  text={t("cx.res.where", { a: train, b: sel.train, station: shortStation(station), gap: sel.gap })}
                />
              </div>
              {live.loading ? <p className="note" role="status">{t("check.loading")}</p> : null}
              {live.unavailable ? <p className="note" role="status">{t("cx.live.unknown")}</p> : null}
              {live.run && (live.run.a || live.run.b) ? (
                <ConnectionToday run={live.run} train={train} row={sel} walk={walk} lang={lang} />
              ) : null}
              {paceControl}
              {liveAt && live.run && (
                <WatchControls key={pairHref} run={live.run} from={liveAt} station={station}
                  item={pairItem} ta={st.t} tb={sel.dep}
                  train={train} next={sel.train} walk={walk} lang={lang} />
              )}
              <section className="res cx-history" aria-labelledby="cx-history">
                <h2 className="ln-head" id="cx-history">{t("cx.history", { span })}</h2>
                <p className="lead">
                  <span className="big">{fmtShare(sel.pct, lang)}</span>
                  <span className="lt">
                    {t("cx.res.lead", { ok: fmtInt(sel.ok, lang), n: fmtInt(sel.n, lang) })}
                  </span>
                </p>
                <Tri ok={sel.ok} late={sel.late} canc={sel.cancelled} n={sel.n} className="full" />
                <ul className="parts">
                  <li>
                    <i className="m" />
                    {t("cx.leg.made")} <b>{fmtInt(sel.ok, lang)}</b>
                  </li>
                  <li>
                    <i className="l" />
                    {t("cx.leg.late")} <b>{fmtInt(sel.late, lang)}</b>
                  </li>
                  <li>
                    <i className="c" />
                    {t("cx.res.canc", { b: sel.train })} <b>{fmtInt(sel.cancelled, lang)}</b>
                  </li>
                </ul>
                {sel.cancelled > sel.late && sel.cancelled > 0 ? (
                  <p className="why">{t("cx.res.why", { b: sel.train })}</p>
                ) : null}
                <p className="fine">
                  {t("cx.res.where", {
                    a: train,
                    b: sel.train,
                    station: shortStation(station),
                    gap: sel.gap,
                  })}{" "}
                  {t("cx.res.assume", {
                    walk,
                    other: otherWalk,
                    ok2: fmtInt(other ? other.ok : sel.ok, lang),
                    n: fmtInt(sel.n, lang),
                    pct2: fmtShare(other ? other.pct : sel.pct, lang),
                  })}
                </p>
                <p className="fine">
                  {st.a[1] > 0
                    ? t("cx.a.late", {
                        a: train,
                        station: shortStation(station),
                        x: st.a[1],
                        pct: st.a[4],
                      })
                    : t("cx.a.ontime", {
                        a: train,
                        station: shortStation(station),
                        pct: st.a[4],
                      })}{" "}
                  {sel.leftMed > 0
                    ? t("cx.b.late", { b: sel.train, x: sel.leftMed })
                    : t("cx.b.ontime", { b: sel.train })}
                </p>
                {sel.n < ROUGH_DAYS ? (
                  <p className="fine">{t("cx.res.rough", { n: fmtInt(sel.n, lang) })}</p>
                ) : null}
              </section>
            </div>
          ) : (
            <>
              <p className="seglabel" id="ct-q3" tabIndex={-1}>
                {t("cx.q3")}
              </p>
              {!aNow || (!aNow.canc && !aNow.late) ? (
                <p className="basis" style={{ marginTop: 2 }}>
                  {t("cx.due", { a: train, time: aNow ? clockOf(aNow.pt) : clock(st.t) })}
                </p>
              ) : null}
              {live.loading ? <p className="note" role="status">{t("check.loading")}</p> : null}
              {aNow ? (
                <p className="cx-live">
                  <span className="ln-dot" aria-hidden="true" />
                  <b>{t("live.now.title")}</b>{" "}
                  {aNow.canc
                    ? t("cx.live.aCanc", { a: train })
                    : (aNow.late ?? 0) > 0
                      ? t("cx.live.aLate", { a: train, n: aNow.late ?? 0, time: clockOf(aNow.ct || aNow.pt) })
                      : t("cx.live.aOn", { a: train })}
                  {!aNow.canc && aNow.plat
                    ? ` · ${aNow.platChanged ? t("live.platNew", { p: aNow.plat }) : t("live.plat", { p: aNow.plat })}`
                    : ""}
                </p>
              ) : null}
              {paceControl}
              {dests.length >= 3 ? (
                <label className="cx-dest">
                  {t("cx.to")}
                  <select value={dest ?? ""} onChange={(e) => setDest(e.target.value || null)}>
                    <option value="">{t("cx.toAll")}</option>
                    {dests.map((d) => <option key={d} value={d}>{shortStation(d)}</option>)}
                  </select>
                </label>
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
                  {shown.map((r) => (
                    <tr key={r.train} className={`tap${r.n < 40 ? " few" : ""}`}>
                      <td className="tm">{clock(r.dep)}</td>
                      <td className="two">
                        <button
                          type="button"
                          className="rowbtn"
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
                  ))}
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
            </>
          )}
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
    uid = useId(),
    resultRef = useRef<HTMLDivElement>(null),
    revealResult = useRef(false);
  const [file, setFile] = useState<ConnFile | null>(null),
    [failed, setFailed] = useState(false),
    [name, setName] = useState<string | null>(null);
  const [gap, setGap] = useState<number | null>(null),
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
    // A comparison row covers the entire day. Don't apply or overwrite a saved daypart.
    const minutes = Number(q.get("gap"));
    const fromComparison = q.has("s") && LADDER.includes(minutes);
    revealResult.current = fromComparison;
    const remembered = fromComparison ? null : readPart();
    setPart(remembered);
    if (remembered) loadDayparts().then(setParts, () => setPartsFailed(true));
    setGap(fromComparison ? minutes : readGap());
    setName(q.get("s") ?? readStation());
    loadConnections().then(setFile, () => setFailed(true));
  }, []);

  const [slow, pickPace] = useWalkingPace();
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
  useEffect(() => {
    if (!revealResult.current || !row || !resultRef.current) return;
    revealResult.current = false;
    resultRef.current.scrollIntoView({ block: "center" });
  }, [row]);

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
            <div className={`seg ${styles.parts}`} role="group" aria-labelledby={`${uid}-qp`}>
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
            <div className={`seg ${styles.gaps}`} role="group" aria-labelledby={`${uid}-q2`}>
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
            <div ref={resultRef} className={styles.answer} aria-live="polite">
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
