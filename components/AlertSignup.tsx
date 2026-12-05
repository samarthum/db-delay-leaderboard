"use client";

import Link from "next/link";
import { useEffect, useId, useState, type FormEvent } from "react";
import { route, type Lang } from "@/lib/i18n";
import { makeT } from "@/lib/t";
import { useTripParams } from "./TripEnds";
import s from "./AlertSignup.module.css";

// Waitlist for delay alerts (docs/notes/alerts.md). Rendered only when NEXT_PUBLIC_ALERTS_ENABLED=1 (lib/privacy.ts).
const KEY = "gp-alerts-v1";
// Lenient client check; api/alerts.js is the strict one.
const EMAIL_OK = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;
// Same stop-name rule as api/alerts.js; a hand-edited ?on=&off= that fails it is left out rather than failing the signup.
const STOP_OK = /^[\p{L}\p{M}\p{N} '(),./-]{1,80}$/u;

function signedUp(): string[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
function remember(slug: string) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify([slug, ...signedUp().filter((x) => x !== slug)].slice(0, 50)));
  } catch {}
}

type State = "idle" | "sending" | "done" | "error" | "invalid";

export function AlertSignup({ train, slug, lang }: { train: string; slug: string; lang: Lang }) {
  const t = makeT(lang),
    id = useId(),
    trip = useTripParams();
  const [state, setState] = useState<State>("idle"),
    [email, setEmail] = useState(""),
    [website, setWebsite] = useState("");

  useEffect(() => {
    if (signedUp().includes(slug)) setState("done");
  }, [slug]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (state === "sending") return;
    const value = email.trim();
    if (!EMAIL_OK.test(value) || value.length > 254) return setState("invalid");
    setState("sending");
    try {
      const r = await fetch("/api/alerts/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: value,
          train: slug,
          ...(trip && STOP_OK.test(trip.on) && STOP_OK.test(trip.off) ? { on: trip.on, off: trip.off } : {}),
          lang,
          website,
        }),
      });
      const j = (await r.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (r.ok && j?.ok) {
        remember(slug);
        setEmail("");
        setState("done");
      } else setState(j?.error === "email" ? "invalid" : "error");
    } catch {
      setState("error");
    }
  }

  const msg = state === "invalid" ? t("alert.invalid") : state === "error" ? t("alert.error") : "";
  return (
    <section className={s.alerts} aria-labelledby={`${id}-h`} data-testid="alert-signup">
      <p id={`${id}-h`} className={s.lead}>
        {t("alert.lead", { train })}
      </p>
      {state === "done" ? (
        <p className={s.done} role="status">
          {t("alert.done")}
        </p>
      ) : (
        <form className={s.form} onSubmit={submit} noValidate>
          <label htmlFor={`${id}-email`} className="visually-hidden">
            {t("alert.label")}
          </label>
          <input
            id={`${id}-email`}
            className={s.input}
            type="email"
            name="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={254}
            required
            placeholder={t("alert.placeholder")}
            value={email}
            aria-invalid={state === "invalid" || undefined}
            aria-describedby={`${id}-msg ${id}-consent`}
            onChange={(e) => {
              setEmail(e.target.value);
              if (state === "invalid" || state === "error") setState("idle");
            }}
          />
          <div className={s.trap} aria-hidden="true">
            <label htmlFor={`${id}-website`}>Website</label>
            <input
              id={`${id}-website`}
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
            />
          </div>
          <button
            type="submit"
            className={`btn ${s.button}`}
            disabled={state === "sending"}
            aria-busy={state === "sending"}
          >
            {t("alert.button")}
          </button>
        </form>
      )}
      <p id={`${id}-msg`} className={s.msg} role="alert">
        {msg}
      </p>
      <p id={`${id}-consent`} className={s.consent}>
        {t("alert.consent")}{" "}
        <Link href={route(lang, "privacy")} prefetch={false}>
          {t("alert.privacy")}
        </Link>
      </p>
    </section>
  );
}
