import Link from "next/link";
import type { ReactNode } from "react";
import { Analytics } from "@vercel/analytics/next";
import { fontClasses } from "@/lib/fonts";
import { route, type Lang } from "@/lib/i18n";
import { makeT } from "@/lib/t";
import { IMPRINT_SHOWN, PRIVACY_SHOWN } from "@/lib/privacy";
import { makePrivacyT } from "@/lib/dict/privacy";
import { WatchBanner } from "../WatchBanner";
import { BrandMark } from "@/components/brand/BrandMark";
import { FOOTER_LINKS } from "./nav";
import { DeployGuard, DesktopNav, HideOn, LangSwitch, PagesMenu, SearchSheet, TabBar } from "./ShellClient";
import styles from "./Shell.module.css";
import "@/app/globals.css";

export function RootShell({ lang, children }: { lang: Lang; children: ReactNode }) {
  const t = makeT(lang);
  return (
    <html lang={lang} className={fontClasses} data-build={process.env.GP_BUILD_ID}>
      <body>
        <a href="#main" className="skip">
          {t("skip")}
        </a>
        <div className={styles.headerWrap}>
          <header className={`container ${styles.header}`}>
            <Link href={route(lang, "home")} className={styles.brand}>
              <BrandMark className={styles.mark} />
              <span className={styles.brandName}>{t("brand")}</span>
            </Link>
            <DesktopNav lang={lang} />
            <div className={styles.headerEnd}>
              <SearchSheet lang={lang} />
              <PagesMenu lang={lang} />
              <LangSwitch lang={lang} />
            </div>
          </header>
        </div>
        <WatchBanner lang={lang} />
        {children}
        <HideOn paths={["/change/", "/de/umsteigen/"]}>
          <nav className={styles.footer} aria-label={t("nav.other")}>
            <ul className={`container ${styles.footerList}`}>
              {/* One list, so unpublished legal pages leave no empty child in any page's payload. */}
              {[
                ...FOOTER_LINKS.map((item) => ({ key: item.key, href: item.href(lang), label: t(item.label) })),
                ...(PRIVACY_SHOWN ? [{ key: "privacy", href: route(lang, "privacy"), label: makePrivacyT(lang)("nav.privacy") }] : []),
                ...(IMPRINT_SHOWN ? [{ key: "imprint", href: route(lang, "imprint"), label: makePrivacyT(lang)("nav.imprint") }] : []),
              ].map((l) => (
                <li key={l.key}>
                  <Link href={l.href} prefetch={false}>
                    {l.label}
                  </Link>
                </li>
              ))}
              <li>
                <LangSwitch lang={lang} />
              </li>
            </ul>
          </nav>
        </HideOn>
        <TabBar lang={lang} />
        <DeployGuard />
        <Analytics />
      </body>
    </html>
  );
}
