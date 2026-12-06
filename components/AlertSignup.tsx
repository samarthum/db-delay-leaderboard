import Link from "next/link";
import { route, type Lang } from "@/lib/i18n";
import { makeAlertT } from "@/lib/dict/alerts";
import s from "./AlertSignup.module.css";

export type AlertSignupProps = {
  action: string;
  lang: Lang;
  slug?: string;
  routeSlug?: string;
  pageKey?: string;
  trainName?: string;
  from?: string;
  to?: string;
  variant?: "train" | "route" | "claim" | "home";
};

function BellIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M18 8a6 6 0 1 0-12 0c0 6-2.5 8-2.5 8h17S18 14 18 8Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M9.8 19a2.4 2.4 0 0 0 4.4 0"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function AlertJumpLink({ lang }: { lang: Lang }) {
  const label = makeAlertT(lang)("alert.jump");
  return (
    <a
      href="#alert-signup"
      className="iconlink"
      aria-label={label}
      title={label}
      data-testid="alert-jump"
    >
      <BellIcon size={22} />
    </a>
  );
}

export function AlertSignup({
  action,
  lang,
  slug,
  routeSlug,
  pageKey,
  trainName,
  from,
  to,
  variant,
}: AlertSignupProps) {
  const t = makeAlertT(lang);
  const lead =
    variant === "train" && trainName
      ? t("alert.lead.train", { name: trainName })
      : variant === "route" && from && to
        ? t("alert.lead.route", { from, to })
        : variant === "claim"
          ? t("alert.lead.claim")
          : t("alert.lead");
  return (
    <section
      id="alert-signup"
      className={s.alerts}
      aria-labelledby="alert-signup-title"
      data-testid="alert-signup"
    >
      <p id="alert-signup-title" className={s.lead}>
        <span className={s.icon}>
          <BellIcon size={18} />
        </span>
        <span>{lead}</span>
      </p>
      {/* A native post lets Buttondown show validation and bot checks when needed. */}
      <form className={s.form} method="post" action={action}>
        <label htmlFor="alert-signup-email" className="visually-hidden">
          {t("alert.label")}
        </label>
        <input
          id="alert-signup-email"
          className={s.input}
          type="email"
          name="email"
          autoComplete="email"
          maxLength={254}
          aria-describedby="alert-signup-consent"
          placeholder={t("alert.label")}
          required
        />
        <input type="hidden" name="embed" value="1" />
        {slug ? <input type="hidden" name="metadata__train" value={slug} /> : null}
        {routeSlug ? <input type="hidden" name="metadata__route" value={routeSlug} /> : null}
        {pageKey ? <input type="hidden" name="metadata__page" value={pageKey} /> : null}
        <input type="hidden" name="metadata__language" value={lang} />
        <button type="submit" className={`btn ${s.button}`}>
          {t("alert.button")}
        </button>
      </form>
      <p id="alert-signup-consent" className={s.consent}>
        {t("alert.consent")}{" "}
        <Link href={route(lang, "privacy")} prefetch={false}>
          {t("alert.privacy")}
        </Link>
      </p>
    </section>
  );
}
