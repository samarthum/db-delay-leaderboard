"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { route, type Lang } from "@/lib/i18n";
import { makeAlertT } from "@/lib/dict/alerts";
import { useTripParams } from "./TripEnds";
import s from "./AlertSignup.module.css";

// Waitlist for delay alerts (docs/notes/alerts.md). Rendered only when ALERTS_UI (lib/privacy.ts) is on; otherwise
// next.config.mjs points "@/components/AlertSignup" at AlertSignupOff.tsx and this file is not built at all.
const KEY = "gp-alerts-v1";
// Same local-part rule as the API (lib/alerts-config.cjs normaliseEmail: dot-atom of ASCII atext plus Unicode
// letters, marks and digits); the domain is checked loosely here (Unicode labels allowed) and converted to ASCII and
// checked strictly by the API.
const ATOM = "[a-z0-9!#$%&'*+/=?^_`{|}~\\p{L}\\p{M}\\p{N}-]+";
const EMAIL_OK = new RegExp(`^${ATOM}(?:\\.${ATOM})*@(?:[\\p{L}\\p{M}\\p{N}](?:[\\p{L}\\p{M}\\p{N}-]*[\\p{L}\\p{M}\\p{N}])?\\.)+[\\p{L}\\p{M}\\p{N}-]{2,}$`, "iu");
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

// "known": signed up on an earlier visit (shown quietly, not announced); "done": just signed up (announced).
type State = "idle" | "sending" | "done" | "known" | "error" | "invalid";
export type AlertSignupProps = { train: string; slug: string; lang: Lang };

export function AlertSignup({ train, slug, lang }: AlertSignupProps) {
  const t = makeAlertT(lang),
    id = useId(),
    trip = useTripParams(),
    msgRef = useRef<HTMLParagraphElement>(null),
    inputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<State>("idle"),
    // The button stays disabled until React has hydrated, so a press can never fall back to a native submit.
    [ready, setReady] = useState(false),
    [email, setEmail] = useState(""),
    [trap, setTrap] = useState("");

  useEffect(() => {
    setReady(true);
    if (signedUp().includes(slug)) setState("known");
  }, [slug]);

  // Move focus where the result is: the thanks line after success, the field after an invalid address.
  useEffect(() => {
    if (state === "done") msgRef.current?.focus();
    else if (state === "invalid") inputRef.current?.focus();
  }, [state]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready || state === "sending") return;
    const value = email.trim();
    const local = value.slice(0, value.lastIndexOf("@"));
    if (!EMAIL_OK.test(value) || value.length > 254 || new TextEncoder().encode(local).length > 64)
      return setState("invalid");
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
          website: trap,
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

  const finished = state === "done" || state === "known";
  // One live region, mounted from the start, so screen readers announce each new message.
  const msg =
    state === "done"
      ? t("alert.done")
      : state === "invalid"
        ? t("alert.invalid")
        : state === "error"
          ? t("alert.error")
          : "";
  return (
    <section className={s.alerts} aria-labelledby={`${id}-h`} data-testid="alert-signup">
      <p id={`${id}-h`} className={s.lead}>
        {t("alert.lead", { train })}
      </p>
      {state === "known" ? <p className={s.done}>{t("alert.known")}</p> : null}
      {!finished ? (
        // method="post" with the API as action: even a native submit could never put the address in a URL.
        <form className={s.form} method="post" action="/api/alerts/" onSubmit={submit} noValidate>
          <label htmlFor={`${id}-email`} className="visually-hidden">
            {t("alert.label")}
          </label>
          <input
            ref={inputRef}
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
          {/* Trap for form-filling bots: off screen, inert (no focus, not in the accessibility tree), and named so
              that browsers and password managers do not autofill it (a filled trap quietly drops the signup). */}
          <div className={s.trap} aria-hidden="true" inert>
            <label htmlFor={`${id}-hp`}>Leave this field empty</label>
            <input
              id={`${id}-hp`}
              type="text"
              name="gp_hp"
              tabIndex={-1}
              autoComplete="off"
              data-1p-ignore=""
              data-lpignore="true"
              data-bwignore=""
              data-form-type="other"
              value={trap}
              onChange={(e) => setTrap(e.target.value)}
            />
          </div>
          <button
            type="submit"
            className={`btn ${s.button}`}
            disabled={!ready || state === "sending"}
            aria-busy={state === "sending"}
          >
            {t("alert.button")}
          </button>
        </form>
      ) : null}
      <p
        id={`${id}-msg`}
        ref={msgRef}
        className={state === "done" ? s.done : s.msg}
        role="status"
        tabIndex={-1}
      >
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
