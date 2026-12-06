"use client";

import { pageview } from "@vercel/analytics";
import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import {
  delayMinutes,
  fillClaimForm,
  ibanOk,
  MAX,
  MIN_PAYOUT,
  plannedArrivalDate,
  shareFor,
  type ClaimInput,
  type Happened,
  type PayKind,
  type TicketKind,
} from "@/lib/claimForm";
import { makeClaimT, type ClaimKey } from "@/lib/dict/claim";
import { FLIX_RIGHTS_ID, isFlixTrain } from "@/lib/flixtrain";
import { route, type Lang } from "@/lib/i18n";
import { loadTrainWeek } from "@/lib/last7";
import { shortStation } from "@/lib/routeSlug";
import { loadStops } from "@/lib/searchClient";
import { makeT } from "@/lib/t";
import s from "./ClaimForm.module.css";

// The claim form page's form: the rider's trip, ticket, payment and address, filled into DB's own PDF in the browser
// (lib/claimForm.ts). Personal details never leave the browser (unless the rider ticks "remember", they are not even
// stored). Requests: the site's static stop index and last-7-days files, and for a trip that ran today the live
// function with only the train, its two stations, date and planned times. Prefill: ?train=&on=&off=&date=&act=&asof=.

const TRAIN_RE = /^(ICE|IC|EC|ECE|RJ|RJX|TGV|NJ|EN|FLX)\s*(\d{1,5})$/i;
type Stop = { name: string; dep: number | null; arr: number | null };
/** Select value for a station that is not on this train (the rider changed trains). */
const OTHER = "__other__";

const hhmm = (m: number) =>
  `${String(Math.floor((((m % 1440) + 1440) % 1440) / 60)).padStart(2, "0")}:${String((((m % 1440) + 1440) % 1440) % 60).padStart(2, "0")}`;
function berlinToday(): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}`;
}
const nextDayOf = (iso: string, by = 1) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + by)).toISOString().slice(0, 10);
};
const same = (a: string, b: string) => a === b || shortStation(a) === shortStation(b);
const euro = (n: number, lang: Lang) =>
  new Intl.NumberFormat(lang === "de" ? "de-DE" : "en-IE", { style: "currency", currency: "EUR" }).format(n);

const EMPTY: ClaimInput = {
  happened: "late",
  stopAt: "",
  date: "",
  returnTrip: false,
  from: "",
  dep: "",
  to: "",
  arr: "",
  actDate: "",
  act: "",
  extraTicket: false,
  extraTransport: false,
  extraHotel: false,
  extraOther: false,
  noSeat: false,
  noBike: false,
  ticket: "digital",
  ticketNo: "",
  birth: "",
  pay: "money",
  holder: "",
  iban: "",
  bic: "",
  first: "",
  last: "",
  street: "",
  house: "",
  postcode: "",
  city: "",
  country: "",
  phone: "",
  email: "",
  englishReply: true,
  signed: "",
};

/** Opt-in "remember my details": kept in this browser only (localStorage), never sent anywhere. */
const KEEP = "zm-claim-details";
const KEPT = ["pay", "holder", "iban", "bic", "first", "last", "street", "house", "postcode", "city", "country", "phone", "email", "englishReply", "ticket", "ticketNo", "birth"] as const;
function keptOf(v: ClaimInput): Partial<ClaimInput> {
  const out: Record<string, unknown> = {};
  for (const k of KEPT) out[k] = v[k];
  // An order number belongs to one trip; a BahnCard or season ticket number is worth keeping.
  if (v.ticket !== "bc100" && v.ticket !== "season") delete out.ticketNo;
  if (v.ticket !== "bc100") delete out.birth;
  return out as Partial<ClaimInput>;
}
function readKept(): Partial<ClaimInput> | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEEP) ?? "null");
    if (!raw || typeof raw !== "object") return null;
    const out: Record<string, unknown> = {};
    for (const k of KEPT) if (typeof raw[k] === typeof EMPTY[k]) out[k] = raw[k];
    if (out.pay !== undefined && out.pay !== "money" && out.pay !== "voucher") delete out.pay;
    if (out.ticket !== undefined && !["digital", "paper", "bc100", "season"].includes(out.ticket as string)) delete out.ticket;
    return out as Partial<ClaimInput>;
  } catch {
    return null;
  }
}

function Field({
  label,
  hint,
  children,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`${s.field}${className ? ` ${className}` : ""}`}>
      <span className={s.label}>{label}</span>
      {children}
      {hint ? <small className={s.hint}>{hint}</small> : null}
    </label>
  );
}

export function ClaimForm({ lang }: { lang: Lang }) {
  const c = makeClaimT(lang),
    t = makeT(lang),
    id = useId();
  const [v, setV] = useState<ClaimInput>(EMPTY),
    [train, setTrain] = useState(""),
    [stops, setStops] = useState<Stop[] | null>(null),
    [unknownTrain, setUnknownTrain] = useState(false),
    [freeFrom, setFreeFrom] = useState(false),
    [freeTo, setFreeTo] = useState(false),
    [nextDay, setNextDay] = useState(false),
    [actSrc, setActSrc] = useState<{ kind: "live" | "week" | "today"; time?: string } | null>(null),
    [fare, setFare] = useState(""),
    [retFare, setRetFare] = useState(false),
    [state, setState] = useState<"idle" | "busy" | "error" | "need">("idle"),
    [remember, setRemember] = useState(false);
  const want = useRef<{ on?: string; off?: string; act?: string; asof?: string } | null>(null),
    needRef = useRef<HTMLParagraphElement>(null);
  const set = <K extends keyof ClaimInput>(k: K, x: ClaimInput[K]) => setV((o) => ({ ...o, [k]: x }));
  const text = (k: keyof ClaimInput, max?: number) => ({
    value: v[k] as string,
    maxLength: max,
    onChange: (e: { target: { value: string } }) => set(k, e.target.value as never),
  });

  // Prefill from the URL once, after hydration (the page is static).
  useEffect(() => {
    const q = new URLSearchParams(window.location.search),
      date = q.get("date") ?? "";
    const kept = readKept();
    setV((o) => ({
      ...o,
      ...kept,
      date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : berlinToday(),
      signed: berlinToday(),
    }));
    if (kept) setRemember(true);
    const tr = (q.get("train") ?? "").trim();
    if (TRAIN_RE.test(tr)) setTrain(tr.toUpperCase().replace(TRAIN_RE, "$1 $2"));
    want.current = {
      on: q.get("on") ?? undefined,
      off: q.get("off") ?? undefined,
      act: /^\d{2}:\d{2}$/.test(q.get("act") ?? "") ? q.get("act")! : undefined,
      asof: /^\d{2}:\d{2}$/.test(q.get("asof") ?? "") ? q.get("asof")! : undefined,
    };
  }, []);

  const keptJson = remember ? JSON.stringify(keptOf(v)) : "";
  useEffect(() => {
    try {
      if (keptJson) localStorage.setItem(KEEP, keptJson);
    } catch {}
  }, [keptJson]);

  // A known train: its stops (longest variant) from the site's stop index.
  const trainKey = TRAIN_RE.test(train.trim()) ? train.trim().toUpperCase().replace(TRAIN_RE, "$1 $2") : "";
  useEffect(() => {
    setStops(null);
    setUnknownTrain(false);
    setFreeFrom(false);
    setFreeTo(false);
    if (!trainKey) return;
    let alive = true;
    const [type, num] = trainKey.split(" ");
    loadStops().then(
      (idx) => {
        if (!alive) return;
        const run = idx.raw.trains
          .filter((x) => x[0] === type && x[1] === num)
          .sort((a, b) => b[2].length - a[2].length)[0];
        if (!run) return setUnknownTrain(true);
        const list = run[2].map((st) => ({ name: idx.raw.stations[st[0]], dep: st[1], arr: st[2] }));
        setStops(list);
        const w = want.current;
        if (w) {
          const a = w.on ? list.findIndex((x) => x.dep !== null && same(x.name, w.on!)) : -1,
            b = w.off ? list.findIndex((x, i) => i > a && x.arr !== null && same(x.name, w.off!)) : -1;
          if (a >= 0 && b > a)
            setV((o) => ({
              ...o,
              from: list[a].name,
              dep: hhmm(list[a].dep!),
              to: list[b].name,
              arr: hhmm(list[b].arr!),
              act: w.act ?? o.act,
            }));
          // From the last-7-days strip: only where the train ends is known.
          else if (!w.on && b > 0) setV((o) => ({ ...o, to: list[b].name, arr: hhmm(list[b].arr!) }));
          if (w.act && w.asof) setActSrc({ kind: "live", time: w.asof });
          want.current = null;
        }
      },
      () => alive && setUnknownTrain(true),
    );
    return () => {
      alive = false;
    };
  }, [trainKey]);

  // Actual arrival for a day the last-7-days file covers, when the rider got off at the train's last stop.
  useEffect(() => {
    if (!trainKey || !stops || freeTo || !v.to || !v.arr || v.act || !v.date) return;
    let alive = true;
    loadTrainWeek(trainKey).then((r) => {
      if (!alive || !r?.week) return;
      const i = r.index.days.indexOf(v.date),
        cell = i >= 0 ? r.week.c[i] : null,
        last = stops[stops.length - 1];
      if (!Array.isArray(cell) || typeof cell[1] !== "number" || (cell.length > 2 && cell[3] != null)) return;
      if (!r.week.d || !same(r.week.d, v.to) || !same(last.name, v.to) || last.arr === null) return;
      const m = last.arr + Math.max(0, cell[1]);
      setV((o) => (o.act ? o : { ...o, act: hhmm(m) }));
      setNextDay(Math.floor(m / 1440) > Math.floor(last.arr / 1440));
      setActSrc({ kind: "week" });
    });
    return () => {
      alive = false;
    };
  }, [trainKey, stops, freeTo, v.to, v.arr, v.act, v.date]);

  // Actual arrival of a trip that ran today, at any of its stops, from live data (api/live.js ?claim=). Replaces a
  // forecast carried in from the train page, never a time the rider typed.
  const liveSrc = actSrc?.kind === "live";
  useEffect(() => {
    if (!trainKey || !stops || freeFrom || freeTo || !v.from || !v.to || !v.dep || !v.arr || !v.date) return;
    if ((v.act && !liveSrc) || v.date < nextDayOf(berlinToday(), -1) || v.date > berlinToday()) return;
    let alive = true;
    const q = new URLSearchParams({ claim: trainKey, from: v.from, to: v.to, date: v.date, dep: v.dep, arr: v.arr });
    fetch(`/api/live/?${q}`)
      .then((r) => r.json())
      .then((j: { ok: boolean; aa?: string | null; pa?: string }) => {
        if (!alive || !j?.ok || !j.aa || !j.pa) return;
        const aa = j.aa,
          act = `${aa.slice(6, 8)}:${aa.slice(8, 10)}`;
        setV((o) => (o.act && o.act !== v.act ? o : { ...o, act }));
        setNextDay(aa.slice(0, 6) > j.pa.slice(0, 6));
        setActSrc({ kind: "today" });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [trainKey, stops, freeFrom, freeTo, v.from, v.to, v.dep, v.arr, v.act, v.date, liveSrc]);

  const arrDate = v.date && v.dep && v.arr ? plannedArrivalDate(v) : v.date;
  const input: ClaimInput = useMemo(
    () => ({ ...v, actDate: nextDay && arrDate ? nextDayOf(arrDate) : arrDate }),
    [v, nextDay, arrDate],
  );
  const late = v.happened === "late" || v.happened === "cutShort" ? delayMinutes(input) : null;
  const needsAct = v.happened === "late" || v.happened === "cutShort";
  const tripDone = Boolean(v.date && v.from.trim() && v.to.trim() && v.dep && v.arr && (!needsAct || v.act));
  const fromIdx = stops && !freeFrom ? stops.findIndex((x) => x.name === v.from) : -1;
  const ibanBad = v.pay === "money" && v.iban.trim().length >= 15 && !ibanOk(v.iban);

  const price = Math.max(0, Number(fare.replace(",", ".")) || 0),
    base = retFare ? price / 2 : price,
    share = shareFor(late),
    amount = Math.round(base * share * 100) / 100;

  async function download() {
    if (!tripDone) {
      setState("need");
      requestAnimationFrame(() => needRef.current?.focus());
      return;
    }
    setState("busy");
    try {
      const res = await fetch(`/forms/fahrgastrechte-formular-${lang}.pdf`);
      if (!res.ok) throw new Error(String(res.status));
      const bytes = await fillClaimForm(await res.arrayBuffer(), input, lang);
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" })),
        a = document.createElement("a");
      a.href = url;
      a.download = `${lang === "de" ? "Fahrgastrechte-Formular" : "DB-claim-form"}-${v.date}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setState("idle");
      pageview({ route: "/out/claimform/[page]", path: `/out/claimform${location.pathname.replace(/\/$/, "")}` });
    } catch {
      setState("error");
    }
  }

  const radio = <T extends string>(name: string, value: T, cur: T, on: (x: T) => void, label: ReactNode, sub?: ReactNode) => (
    <label className={s.choice} key={value}>
      <input type="radio" name={`${id}-${name}`} value={value} checked={cur === value} onChange={() => on(value)} />
      <span>
        {label}
        {sub ? <small>{sub}</small> : null}
      </span>
    </label>
  );
  const box = (k: keyof ClaimInput, label: ReactNode) => (
    <label className={s.choice} key={k}>
      <input type="checkbox" checked={v[k] as boolean} onChange={(e) => set(k, e.target.checked as never)} />
      <span>{label}</span>
    </label>
  );
  const opt = (label: string) => <span className={s.opt}> ({label})</span>;
  const optional = c("claim.optional");

  return (
    <form
      className={s.form}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void download();
      }}
    >
      <section className={s.sec} aria-labelledby={`${id}-trip`}>
        <h2 id={`${id}-trip`} className={s.h2}>
          {c("claim.trip")}
        </h2>
        <div className={s.row2}>
          <Field label={c("claim.train")}>
            <input
              className={s.input}
              value={train}
              onChange={(e) => setTrain(e.target.value.slice(0, 12))}
              placeholder="ICE 1541"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
            />
          </Field>
          <Field label={c("claim.date")}>
            <input
              className={s.input}
              type="date"
              required
              value={v.date}
              onChange={(e) => {
                const date = e.target.value;
                // A looked-up arrival belongs to the old date.
                if (actSrc && actSrc.kind !== "live") {
                  setActSrc(null);
                  setNextDay(false);
                  return setV((o) => ({ ...o, date, act: "" }));
                }
                set("date", date);
              }}
            />
          </Field>
        </div>
        <p className={s.hint} role="status">
          {unknownTrain ? c("claim.trainUnknown") : stops ? null : c("claim.trainHint")}
        </p>
        {isFlixTrain(trainKey) ? (
          <p className={s.warn}>
            <Link href={`${route(lang, "flixtrain")}#${FLIX_RIGHTS_ID}`} prefetch={false}>
              {c("claim.flx")}
            </Link>
          </p>
        ) : null}
        <div className={s.row2}>
          <Field label={c("claim.from")}>
            {stops && !freeFrom ? (
              <select
                className={s.input}
                value={v.from}
                onChange={(e) => {
                  if (e.target.value === OTHER) {
                    setFreeFrom(true);
                    return setV((o) => ({ ...o, from: "", dep: "" }));
                  }
                  const i = stops.findIndex((x) => x.name === e.target.value),
                    st = stops[i];
                  setV((o) => ({
                    ...o,
                    from: e.target.value,
                    dep: st?.dep != null ? hhmm(st.dep) : "",
                    ...(freeTo || stops.findIndex((x) => x.name === o.to) > i ? {} : { to: "", arr: "" }),
                  }));
                }}
              >
                <option value="">{c("claim.pick")}</option>
                {stops.map((x, i) =>
                  x.dep !== null && i < stops.length - 1 ? (
                    <option key={`${x.name}${i}`} value={x.name}>
                      {x.name}
                    </option>
                  ) : null,
                )}
                <option value={OTHER}>{c("claim.other")}</option>
              </select>
            ) : (
              <input className={s.input} {...text("from", MAX.planStation)} autoComplete="off" />
            )}
          </Field>
          <Field label={c("claim.to")}>
            {stops && !freeTo ? (
              <select
                className={s.input}
                value={v.to}
                onChange={(e) => {
                  setActSrc(null);
                  setNextDay(false);
                  if (e.target.value === OTHER) {
                    setFreeTo(true);
                    return setV((o) => ({ ...o, to: "", arr: "", act: "" }));
                  }
                  const st = stops.find((x) => x.name === e.target.value);
                  setV((o) => ({ ...o, to: e.target.value, arr: st?.arr != null ? hhmm(st.arr) : "", act: "" }));
                }}
              >
                <option value="">{c("claim.pick")}</option>
                {stops.map((x, i) =>
                  x.arr !== null && i > Math.max(0, fromIdx) ? (
                    <option key={`${x.name}${i}`} value={x.name}>
                      {x.name}
                    </option>
                  ) : null,
                )}
                <option value={OTHER}>{c("claim.other")}</option>
              </select>
            ) : (
              <input className={s.input} {...text("to", MAX.planStation)} autoComplete="off" />
            )}
          </Field>
        </div>
        <p className={s.hint}>{c("claim.toHint")}</p>
        <div className={s.row2}>
          <Field label={c("claim.dep")}>
            <input className={s.input} type="time" {...text("dep")} />
          </Field>
          <Field label={c("claim.arr")}>
            <input className={s.input} type="time" {...text("arr")} />
          </Field>
        </div>
        <p className={s.hint}>{c("claim.timetable")}</p>

        <fieldset className={s.group}>
          <legend className={s.legend}>{c("claim.what")}</legend>
          {(["late", "notTravelled", "brokeOff", "cutShort"] as Happened[]).map((h) =>
            radio("what", h, v.happened, (x) => set("happened", x), c(`claim.what.${h}` as ClaimKey)),
          )}
        </fieldset>
        {v.happened === "brokeOff" || v.happened === "cutShort" ? (
          <Field label={c("claim.stopAt")}>
            <input className={s.input} {...text("stopAt", MAX.station)} />
          </Field>
        ) : null}
        {needsAct ? (
          <>
            <div className={s.row2}>
              <Field label={c("claim.act")}>
                <input
                  className={s.input}
                  type="time"
                  value={v.act}
                  onChange={(e) => {
                    set("act", e.target.value);
                    setActSrc(null);
                  }}
                />
              </Field>
              <label className={`${s.choice} ${s.inline}`}>
                <input type="checkbox" checked={nextDay} onChange={(e) => setNextDay(e.target.checked)} />
                <span>{c("claim.nextDay")}</span>
              </label>
            </div>
            {actSrc ? (
              <p className={s.hint}>
                {actSrc.kind === "live"
                  ? c("claim.src.live", { time: actSrc.time ?? "" })
                  : actSrc.kind === "today"
                    ? c("claim.src.today", { to: v.to })
                    : c("claim.src.week", { to: v.to })}
              </p>
            ) : null}
            {late !== null ? (
              <div className={s.result} data-zone={share === 0.5 ? "120" : share ? "60" : "0"} role="status">
                <p className={s.lateLine}>{late > 0 ? c("claim.late", { n: late }) : c("claim.onTime")}</p>
                {v.ticket === "digital" || v.ticket === "paper" ? (
                  <>
                    <div className={s.row2}>
                      <Field label={c("claim.fare")}>
                        <span className={s.money}>
                          <span aria-hidden="true">€</span>
                          <input
                            inputMode="decimal"
                            value={fare}
                            onChange={(e) => setFare(e.target.value.replace(/[^\d.,]/g, "").slice(0, 7))}
                          />
                        </span>
                      </Field>
                      <label className={`${s.choice} ${s.inline}`}>
                        <input type="checkbox" checked={retFare} onChange={(e) => setRetFare(e.target.checked)} />
                        <span>{t("comp2.calc.return")}</span>
                      </label>
                    </div>
                    {share === 0 ? (
                      v.happened === "late" ? <p className={s.est}>{t("comp2.calc.none")}</p> : null
                    ) : price > 0 ? (
                      amount < MIN_PAYOUT ? (
                        <p className={s.est}>{t("comp2.calc.small", { amount: euro(amount, lang) })}</p>
                      ) : (
                        <p className={s.est}>
                          {t("comp2.calc.get")} <b>{euro(amount, lang)}</b> (
                          {t("comp2.calc.pct", { pct: share === 0.5 ? "50" : "25", base: euro(base, lang) })})
                        </p>
                      )
                    ) : (
                      <p className={s.hint}>{c("claim.fareHint")}</p>
                    )}
                  </>
                ) : v.ticket === "bc100" && share === 0 && v.happened === "late" ? (
                  <p className={s.est}>{t("comp2.calc.none")}</p>
                ) : null}
              </div>
            ) : null}
          </>
        ) : null}

        <fieldset className={`${s.group} ${s.pair}`}>
          <legend className={s.legend}>{c("claim.dir")}</legend>
          {radio("dir", "out", v.returnTrip ? "ret" : "out", () => set("returnTrip", false), c("claim.dir.out"))}
          {radio("dir", "ret", v.returnTrip ? "ret" : "out", () => set("returnTrip", true), c("claim.dir.ret"))}
        </fieldset>
        <details className={`fold ${s.fold}`}>
          <summary>
            <span>{c("claim.more")}</span>
          </summary>
          <div className="body">
            {box("extraTicket", c("claim.x.ticket"))}
            {box("extraTransport", c("claim.x.transport"))}
            {box("extraHotel", c("claim.x.hotel"))}
            {box("extraOther", c("claim.x.other"))}
            <p className={s.hint}>{c("claim.x.note")}</p>
            {box("noSeat", c("claim.x.seat"))}
            {box("noBike", c("claim.x.bike"))}
          </div>
        </details>
      </section>

      <section className={s.sec} aria-labelledby={`${id}-tk`}>
        <h2 id={`${id}-tk`} className={s.h2}>
          {c("claim.ticket")}
        </h2>
        <fieldset className={s.group}>
          <legend className="visually-hidden">{c("claim.ticket")}</legend>
          {radio("tk", "digital", v.ticket, (x: TicketKind) => set("ticket", x), c("claim.tk.digital"))}
          {radio("tk", "paper", v.ticket, (x: TicketKind) => set("ticket", x), c("claim.tk.paper"), c("claim.tk.paperHint"))}
          {radio("tk", "season", v.ticket, (x: TicketKind) => set("ticket", x), c("claim.tk.season"))}
          {radio("tk", "bc100", v.ticket, (x: TicketKind) => set("ticket", x), c("claim.tk.bc100"))}
        </fieldset>
        {v.ticket !== "paper" ? (
          <div className={s.row2}>
            <Field
              label={
                <>
                  {c(v.ticket === "digital" ? "claim.tk.order" : v.ticket === "bc100" ? "claim.tk.bcNumber" : "claim.tk.number")}
                  {opt(optional)}
                </>
              }
            >
              <input className={s.input} {...text("ticketNo", 24)} autoComplete="off" spellCheck={false} />
            </Field>
            {v.ticket === "bc100" ? (
              <Field label={c("claim.tk.birth")}>
                <input className={s.input} type="date" {...text("birth")} autoComplete="bday" />
              </Field>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className={s.sec} aria-labelledby={`${id}-pay`}>
        <h2 id={`${id}-pay`} className={s.h2}>
          {c("claim.pay")}
        </h2>
        <fieldset className={`${s.group} ${s.pair}`}>
          <legend className="visually-hidden">{c("claim.pay")}</legend>
          {radio("pay", "money", v.pay, (x: PayKind) => set("pay", x), c("claim.pay.money"))}
          {radio("pay", "voucher", v.pay, (x: PayKind) => set("pay", x), c("claim.pay.voucher"))}
        </fieldset>
        {v.pay === "money" ? (
          <>
            <Field label={c("claim.iban")}>
              <input
                className={s.input}
                {...text("iban", 42)}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                aria-invalid={ibanBad || undefined}
              />
            </Field>
            {ibanBad ? <p className={s.bad}>{c("claim.ibanBad")}</p> : null}
            <div className={s.row2}>
              <Field label={c("claim.bic")}>
                <input className={s.input} {...text("bic", MAX.bic)} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
              </Field>
              <Field label={<>{c("claim.holder")}{opt(c("claim.holderHint"))}</>}>
                <input className={s.input} {...text("holder", MAX.holder)} autoComplete="off" />
              </Field>
            </div>
          </>
        ) : null}
      </section>

      <section className={s.sec} aria-labelledby={`${id}-you`}>
        <h2 id={`${id}-you`} className={s.h2}>
          {c("claim.you")}
        </h2>
        <p className={s.hint}>{c("claim.youHint")}</p>
        <div className={s.row2}>
          <Field label={c("claim.first")}>
            <input className={s.input} {...text("first", MAX.name)} autoComplete="given-name" />
          </Field>
          <Field label={c("claim.last")}>
            <input className={s.input} {...text("last", MAX.name)} autoComplete="family-name" />
          </Field>
        </div>
        <div className={`${s.row2} ${s.street}`}>
          <Field label={c("claim.street")}>
            <input className={s.input} {...text("street", MAX.street)} autoComplete="address-line1" />
          </Field>
          <Field label={c("claim.house")}>
            <input className={s.input} {...text("house", MAX.house)} autoComplete="off" />
          </Field>
        </div>
        <div className={`${s.row2} ${s.town}`}>
          <Field label={c("claim.postcode")}>
            <input className={s.input} {...text("postcode", 10)} autoComplete="postal-code" />
          </Field>
          <Field label={c("claim.city")}>
            <input className={s.input} {...text("city", MAX.city)} autoComplete="address-level2" />
          </Field>
        </div>
        <Field label={c("claim.country")}>
          <input className={`${s.input} ${s.short}`} {...text("country", MAX.country)} autoComplete="off" autoCapitalize="characters" />
        </Field>
        <Field label={<>{c("claim.email")}{opt(optional)}</>}>
          <input className={s.input} type="email" {...text("email", MAX.email)} autoComplete="email" />
        </Field>
        <Field label={<>{c("claim.phone")}{opt(optional)}</>}>
          <input className={s.input} type="tel" {...text("phone", MAX.phone)} autoComplete="tel" />
        </Field>
        {lang === "en" ? box("englishReply", c("claim.english")) : null}
        <label className={`${s.choice} ${s.keep}`}>
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => {
              setRemember(e.target.checked);
              if (!e.target.checked)
                try {
                  localStorage.removeItem(KEEP);
                } catch {}
            }}
          />
          <span>
            {c("claim.remember")}
            <small>{c("claim.rememberHint")}</small>
          </span>
        </label>
      </section>

      <div className={s.go}>
        <button type="submit" className={`btn ${s.dl}`} disabled={state === "busy"}>
          {state === "busy" ? c("claim.busy") : c("claim.download")}
        </button>
        {state === "need" ? (
          <p className={s.bad} ref={needRef} tabIndex={-1} role="alert">
            {c("claim.needTrip")}
          </p>
        ) : state === "error" ? (
          <p className={s.bad} role="alert">
            {c("claim.error")}
          </p>
        ) : null}
      </div>
    </form>
  );
}
