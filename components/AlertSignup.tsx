import { makeT } from "@/lib/t";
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
    <details
      id="alert-signup"
      className={s.alerts}
      data-testid="alert-signup"
    >
      <summary>{makeT(lang)("alarm.email")}</summary>
      <p className={s.lead}>{lead}</p>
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
    </details>
  );
}
