import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { route, type Lang } from "@/lib/i18n";
import { IMPRINT_DRAFT, IMPRINT_SHOWN, IMPRINT_PUBLISHED, PRIVACY_VERSION, shownController, shownImprint } from "@/lib/privacy";
import { imprintMetadata } from "@/lib/seo";
import { makePrivacyT } from "@/lib/dict/privacy";
import { PageLd } from "../PageLd";
import styles from "./Imprint.module.css";

const Line = ({ children }: { children: ReactNode }) => <span style={{ display: "block" }}>{children}</span>;

/** A dialable tel: target: "+31 (0)20 123 4567" -> "+31201234567" (the trunk 0 in brackets is not dialled abroad). */
const telHref = (phone: string) => `tel:${phone.replace(/\(0\)/g, "").replace(/[^\d+]/g, "")}`;

/**
 * Impressum (/imprint/, /de/impressum/): who runs the site and how to reach them (Art. 3:15d BW, § 5 DDG; see
 * docs/notes/legal.md). Published once the controller name, address and email are set, a draft with
 * bracketed placeholders on preview builds, otherwise not found and removed from out/ by scripts/postbuild.mjs.
 * The details are plain text, not folds: the law wants them easy to see (a deliberate exception to RULES.md).
 */
export function ImprintPage({ lang }: { lang: Lang }) {
  if (!IMPRINT_SHOWN) notFound();
  const t = makePrivacyT(lang),
    who = shownController(lang, IMPRINT_DRAFT),
    extra = shownImprint(lang),
    path = route(lang, "imprint"),
    lines = who.address
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
  const rows: { term: string; value: ReactNode }[] = [
    {
      term: t("imprint.provider"),
      value: [who.name, ...lines].map((line, i) => <Line key={i}>{line}</Line>),
    },
    {
      term: t("imprint.contact"),
      value: (
        <>
          <Line>
            {t("imprint.email", { email: "" })}
            {IMPRINT_DRAFT ? who.email : <a href={`mailto:${who.email}`}>{who.email}</a>}
          </Line>
          {extra.phone ? (
            <Line>
              {t("imprint.phone", { phone: "" })}
              {IMPRINT_DRAFT ? extra.phone : <a href={telHref(extra.phone)}>{extra.phone}</a>}
            </Line>
          ) : null}
        </>
      ),
    },
    ...(extra.kvk ? [{ term: t("imprint.register"), value: t("imprint.kvk", { kvk: extra.kvk }) }] : []),
    ...(extra.vat ? [{ term: t("imprint.vat"), value: extra.vat }] : []),
  ];
  return (
    <main id="main" className="container page">
      <PageLd
        lang={lang}
        path={path}
        meta={imprintMetadata(lang, IMPRINT_PUBLISHED)}
        name={t("imprint.h1")}
        trail={[]}
        dateModified={PRIVACY_VERSION}
      />
      <h1 className="h1" style={{ marginTop: 20 }}>
        {t("imprint.h1")}
      </h1>
      {IMPRINT_DRAFT ? (
        <p className="basis" style={{ marginTop: 10 }}>
          {t("legal.draft")}
        </p>
      ) : null}
      <dl className={styles.list}>
        {rows.map((r) => (
          <div key={r.term} className={styles.row}>
            <dt className={styles.term}>{r.term}</dt>
            <dd className={styles.value}>{r.value}</dd>
          </div>
        ))}
      </dl>
      <p className="note" style={{ marginTop: 18 }}>
        <Link href={route(lang, "privacy")} prefetch={false}>
          {t("nav.privacy")}
        </Link>
      </p>
    </main>
  );
}
