import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { route, type Lang } from "@/lib/i18n";
import {
  IMPRINT,
  LEGAL_DRAFT,
  LEGAL_SHOWN,
  PRIVACY_PUBLISHED,
  shownController,
} from "@/lib/privacy";
import { imprintMetadata } from "@/lib/seo";
import { makePrivacyT } from "@/lib/dict/privacy";
import { PageLd } from "../PageLd";
import styles from "./Imprint.module.css";

/**
 * Impressum (/imprint/, /de/impressum/): who runs the site and how to reach them (Art. 3:15d BW, § 5 DDG; see
 * docs/notes/legal.md). Same gate as the privacy page: published once the controller details are set, a draft with
 * bracketed placeholders on preview builds, otherwise not found and removed from out/ by scripts/postbuild.mjs.
 * The details are plain text, not folds: the law wants them easy to see.
 */
export function ImprintPage({ lang }: { lang: Lang }) {
  if (!LEGAL_SHOWN) notFound();
  const t = makePrivacyT(lang),
    who = shownController(lang),
    path = route(lang, "imprint");
  const rows: { term: string; value: ReactNode }[] = [
    {
      term: t("imprint.provider"),
      value: [who.name, ...who.address.split("\n")].map((line, i) => (
        <span key={i} style={{ display: "block" }}>
          {line}
        </span>
      )),
    },
    {
      term: t("imprint.contact"),
      value: (
        <>
          <span style={{ display: "block" }}>
            {LEGAL_DRAFT ? (
              t("imprint.email", { email: who.email })
            ) : (
              <>
                {t("imprint.email", { email: "" })}
                <a href={`mailto:${who.email}`}>{who.email}</a>
              </>
            )}
          </span>
          {IMPRINT.phone ? (
            <span style={{ display: "block" }}>
              {t("imprint.phone", { phone: "" })}
              <a href={`tel:${IMPRINT.phone.replace(/[^\d+]/g, "")}`}>
                {IMPRINT.phone}
              </a>
            </span>
          ) : null}
        </>
      ),
    },
    ...(IMPRINT.kvk
      ? [
          {
            term: t("imprint.register"),
            value: t("imprint.kvk", { kvk: IMPRINT.kvk }),
          },
        ]
      : []),
    ...(IMPRINT.vat ? [{ term: t("imprint.vat"), value: IMPRINT.vat }] : []),
  ];
  return (
    <main id="main" className="container page">
      <PageLd
        lang={lang}
        path={path}
        meta={imprintMetadata(lang, PRIVACY_PUBLISHED)}
        name={t("imprint.h1")}
        trail={[]}
      />
      <h1 className="h1" style={{ marginTop: 20 }}>
        {t("imprint.h1")}
      </h1>
      {LEGAL_DRAFT ? (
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
