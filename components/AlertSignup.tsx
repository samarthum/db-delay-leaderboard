import Link from "next/link";
import { route, type Lang } from "@/lib/i18n";
import { makeAlertT } from "@/lib/dict/alerts";
import s from "./AlertSignup.module.css";

export type AlertSignupProps = { action: string; slug: string; lang: Lang };

export function AlertSignup({ action, slug, lang }: AlertSignupProps) {
  const t = makeAlertT(lang);
  return (
    <section className={s.alerts} aria-labelledby="alert-signup-title" data-testid="alert-signup">
      <p id="alert-signup-title" className={s.lead}>{t("alert.lead")}</p>
      {/* A native post lets Buttondown show validation and bot checks when needed. */}
      <form className={s.form} method="post" action={action}>
        <label htmlFor="alert-signup-email" className="visually-hidden">{t("alert.label")}</label>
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
        <input type="hidden" name="metadata__train" value={slug} />
        <input type="hidden" name="metadata__language" value={lang} />
        <button type="submit" className={`btn ${s.button}`}>{t("alert.button")}</button>
      </form>
      <p id="alert-signup-consent" className={s.consent}>
        {t("alert.consent")}{" "}
        <Link href={route(lang, "privacy")} prefetch={false}>{t("alert.privacy")}</Link>
      </p>
    </section>
  );
}
