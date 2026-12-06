"use client";

import { useId, useState } from "react";
import type { Lang } from "@/lib/i18n";
import { CT_DAYS, CT_FLAT, CT_RATE, CT_YEAR, CT_CAP, commute, euro, taxBack } from "@/lib/commuteTax";
import { makeT } from "@/lib/t";
import s from "./Compensation.module.css";
import c from "./Commute.module.css";

const num = (v: string) => Math.max(0, Number(v.replace(",", ".")) || 0);
const decimal = (v: string, max: number) => v.replace(/[^\d.,]/g, "").slice(0, max);
const digits = (v: string, max: number) => v.replace(/\D/g, "").slice(0, max);

/** Commuter allowance for a distance, days and ticket costs, against the €1,230 lump sum, with the tax it saves.
 * `km`: one-way distance to start from; `tickets`: yearly ticket cost to start from (a Deutschlandticket). */
export function CommuteCalc({ lang, km, tickets }: { lang: Lang; km: number; tickets: number }) {
  const t = makeT(lang),
    id = useId();
  const [kmIn, setKm] = useState(String(Math.floor(km))),
    [daysIn, setDays] = useState(String(CT_DAYS)),
    [ticketsIn, setTickets] = useState(String(tickets).replace(".", lang === "de" ? "," : ".")),
    [incomeIn, setIncome] = useState("40000");
  const r = commute(num(kmIn), num(daysIn), num(ticketsIn)),
    saved = taxBack(num(incomeIn), r.overFlat);
  const field = (
    key: string,
    label: string,
    hint: string,
    value: string,
    set: (v: string) => void,
    unit: string,
    unitFirst = false,
    wide = false,
  ) => (
    <label className={c.field} htmlFor={`${id}-${key}`}>
      <span>
        {label}
        <small>{hint}</small>
      </span>
      <span className={c.input}>
        {unitFirst && unit ? <span aria-hidden="true">{unit}</span> : null}
        <input
          id={`${id}-${key}`}
          inputMode={key === "income" || key === "days" ? "numeric" : "decimal"}
          value={value}
          className={wide ? c.wide : undefined}
          onChange={(e) => set(e.target.value)}
          onFocus={(e) => e.target.select()}
        />
        {!unitFirst && unit ? <span aria-hidden="true">{unit}</span> : null}
      </span>
    </label>
  );
  return (
    <section className={s.calc} aria-labelledby={`${id}-h`} data-testid="ct-calc">
      <h2 id={`${id}-h`} className={s.h2}>
        {t("ct.calc.title")}
      </h2>
      {field("km", t("ct.calc.km"), t("ct.calc.kmHint"), kmIn, (v) => setKm(decimal(v, 5)), "km")}
      {field("days", t("ct.calc.days"), t("ct.calc.daysHint"), daysIn, (v) => setDays(digits(v, 3)), "")}
      {field(
        "tickets",
        t("ct.calc.tickets"),
        t("ct.calc.ticketsHint", { year: CT_YEAR, dt: euro(tickets, lang, Number.isInteger(tickets) ? 0 : 2) }),
        ticketsIn,
        (v) => setTickets(decimal(v, 8)),
        "€",
        lang !== "de",
        true,
      )}
      {field(
        "income",
        t("ct.calc.income"),
        t("ct.calc.incomeHint"),
        incomeIn,
        (v) => setIncome(digits(v, 7)),
        "€",
        lang !== "de",
        true,
      )}
      <div className={s.result} role="status" aria-live="polite" data-testid="ct-result">
        <p className={s.resLabel}>{t(r.usesTickets ? "ct.calc.claimTickets" : "ct.calc.claim")}</p>
        <p className={s.resBig}>{euro(r.claim, lang)}</p>
        <p className={s.resSub}>
          {r.usesTickets
            ? r.allowance > 0
              ? t("ct.calc.mathTickets", { allowance: euro(r.allowance, lang) })
              : t("ct.calc.mathTickets0")
            : t(r.days === 1 ? "ct.calc.mathOne" : "ct.calc.math", { km: r.km, rate: euro(CT_RATE, lang, 2), days: r.days })}
        </p>
        {r.capped && !r.usesTickets ? (
          <p className={s.resSub}>{t("ct.calc.capped", { cap: euro(CT_CAP, lang) })}</p>
        ) : null}
        <p className={c.vs}>
          {r.overFlat > 0
            ? t("ct.calc.over", { amount: euro(r.overFlat, lang), flat: euro(CT_FLAT, lang) })
            : r.overFlat < 0
              ? t("ct.calc.under", { amount: euro(-r.overFlat, lang), flat: euro(CT_FLAT, lang) })
              : t("ct.calc.equal", { flat: euro(CT_FLAT, lang) })}
        </p>
        {saved > 0 ? <p className={c.tax}>{t("ct.calc.tax", { amount: euro(saved, lang) })}</p> : null}
      </div>
      <p className={s.fine}>{t("ct.calc.note", { year: CT_YEAR })}</p>
    </section>
  );
}
