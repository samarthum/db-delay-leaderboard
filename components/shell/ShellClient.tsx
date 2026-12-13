"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { cancelWatch, checkDeploy, isStale, pendingCheck, watchSoftNav } from "@/lib/deploy";
import { fmt1 } from "@/lib/format";
import { otherLangPath, type Lang } from "@/lib/i18n";
import { isHome, readRecent, type Recent } from "@/lib/recent";
import { readSaved } from "@/lib/saved";
import { makeT } from "@/lib/t";
import { Search } from "../search/Search";
import { DESKTOP, FOOTER_LINKS, TABS, isActive, type NavItem } from "./nav";
import styles from "./Shell.module.css";

export function DesktopNav({ lang }: { lang: Lang }) {
  const pathname = usePathname() ?? "/",
    t = makeT(lang);
  return (
    <nav className={styles.desktopNav} aria-label={t("nav.label")}>
      {DESKTOP.map((item) => (
        <Link
          key={item.key}
          href={item.href(lang)}
          className={styles.desktopLink}
          aria-current={isActive(item, pathname) ? "page" : undefined}
          prefetch={false}
        >
          {t(item.label)}
        </Link>
      ))}
    </nav>
  );
}

export function HideOn({ paths, children }: { paths: string[]; children: ReactNode }) {
  const p = usePathname() ?? "/",
    path = p.endsWith("/") ? p : `${p}/`;
  return paths.includes(path) ? null : <>{children}</>;
}

export function LangSwitch({ lang }: { lang: Lang }) {
  const pathname = usePathname() ?? "/",
    t = makeT(lang),
    other = otherLangPath(pathname),
    to: Lang = other.lang;
  return (
    <a
      href={other.path}
      hrefLang={to}
      lang={to}
      className={styles.langLink}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        window.location.assign(`${other.path}${window.location.search}${window.location.hash}`);
      }}
    >
      {to === "de" ? t("lang.de") : t("lang.en")}
    </a>
  );
}

export function PagesMenu({ lang }: { lang: Lang }) {
  const t = makeT(lang),
    pathname = usePathname() ?? "/",
    [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null),
    btn = useRef<HTMLButtonElement>(null),
    id = useId();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (wrap.current && e.target instanceof Node && !wrap.current.contains(e.target)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btn.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div ref={wrap} className={styles.menuWrap}>
      <button
        ref={btn}
        type="button"
        className={styles.menuBtn}
        data-here={FOOTER_LINKS.some((i) => isActive(i, pathname)) || undefined}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
      >
        {t("nav.pages")}
        <svg
          width="12"
          height="12"
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
          focusable="false"
          className={styles.chev}
        >
          <path d="M2 4.5l4 4 4-4" />
        </svg>
      </button>
      <nav id={id} className={styles.menu} aria-label={t("nav.pages")} hidden={!open}>
        <ul>
          {FOOTER_LINKS.map((item) => (
            <li key={item.key}>
              <Link
                href={item.href(lang)}
                prefetch={false}
                aria-current={isActive(item, pathname) ? "page" : undefined}
                onClick={() => setOpen(false)}
              >
                <b>{t(item.label)}</b>
                {item.sub && <small>{t(item.sub)}</small>}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

export function SearchSheet({ lang }: { lang: Lang }) {
  const t = makeT(lang),
    pathname = usePathname() ?? "/",
    [open, setOpen] = useState(false),
    [recent, setRecent] = useState<Recent[]>([]),
    [initial, setInitial] = useState<string | undefined>(undefined);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    const go = (e: Event) => {
      const detail = (e as CustomEvent<string | undefined>).detail;
      flushSync(() => {
        setInitial(typeof detail === "string" ? detail : undefined);
        setOpen(true);
      });
      document.querySelector<HTMLInputElement>(`.${styles.sheet} input[type=search]`)?.focus();
    };
    const close = () => setOpen(false);
    window.addEventListener("gp:search", go);
    window.addEventListener("gp:url", close);
    return () => {
      window.removeEventListener("gp:search", go);
      window.removeEventListener("gp:url", close);
    };
  }, []);
  useEffect(() => {
    if (!open) return;
    const saved: Recent[] = readSaved(lang).map((s) => ({
      href: s.href,
      title: s.title,
      sub: s.sub,
      value: s.avg == null || s.href.includes("?on=") ? undefined : t("list.avg", { x: fmt1(Math.max(0, s.avg), lang) }),
    }));
    const seen = new Set(saved.map((s) => s.href));
    setRecent(
      [...saved, ...readRecent(lang).filter((r) => !seen.has(r.href))]
        .filter((r) => r.href !== pathname)
        .slice(0, 8),
    );
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const id = window.setTimeout(
      () => document.querySelector<HTMLInputElement>(`.${styles.sheet} input[type=search]`)?.focus(),
      30,
    );
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => {
      document.body.style.overflow = prev;
      window.clearTimeout(id);
      window.removeEventListener("keydown", esc);
    };
  }, [open, lang, pathname]);
  return (
    <>
      {isHome(pathname) ? null : (
        <button
          type="button"
          className={styles.iconBtn}
          aria-label={t("nav.search")}
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="square"
            aria-hidden="true"
          >
            <circle cx="10.5" cy="10.5" r="6" />
            <path d="M15 15l5.5 5.5" />
          </svg>
        </button>
      )}
      {open ? (
        <div className={styles.sheet} role="dialog" aria-modal="true" aria-label={t("nav.search")}>
          <div className={`container ${styles.sheetTop}`}>
            <span className={styles.sheetTitle}>{t("nav.search")}</span>
            <button type="button" className={styles.sheetClose} onClick={() => setOpen(false)}>
              {t("search.close")}
            </button>
          </div>
          <div className={`container ${styles.sheetBody}`}>
            <Search
              lang={lang}
              variant="sheet"
              initial={initial}
              shortcuts={
                recent.length > 0 ? (
                  <div className={styles.recent}>
                    <p className={styles.recentTitle}>{t("search.recent")}</p>
                    <ul>
                      {recent.map((r) => (
                        <li key={r.href}>
                          <Link href={r.href} prefetch={false} onClick={(event) => {
                            setOpen(false);
                            // Same-page shortcuts change only the query. Re-read it even when
                            // Next would retain the mounted picker and its previous selection.
                            if (r.href.split("?")[0] === window.location.pathname &&
                                !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                              event.preventDefault();
                              window.location.assign(r.href);
                            }
                          }}>
                            <span>
                              <b>{r.title}</b>
                              {r.sub ? <small>{r.sub}</small> : null}
                            </span>
                            {r.value ? <em>{r.value}</em> : null}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null
              }
            />
          </div>
        </div>
      ) : null}
    </>
  );
}

function TabIcon({ name, on }: { name: NonNullable<NavItem["icon"]>; on: boolean }) {
  const c = {
    width: 24,
    height: 24,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: on ? 2.4 : 1.8,
    strokeLinecap: "square",
    strokeLinejoin: "miter",
    "aria-hidden": true,
    focusable: false,
  } as const;
  if (name === "search")
    return (
      <svg {...c}>
        <circle cx="10.5" cy="10.5" r="6" />
        <path d="M15 15l5.5 5.5" />
      </svg>
    );
  if (name === "change")
    return (
      <svg {...c}>
        <path d="M3.5 8h16M15.5 4l4 4-4 4M20.5 16h-16M8.5 12l-4 4 4 4" />
      </svg>
    );
  if (name === "ranking")
    return (
      <svg {...c}>
        <path d="M6 20v-8M12 20V4M18 20v-5" strokeWidth={on ? 3.4 : 2.8} />
      </svg>
    );
  return (
    <svg {...c}>
      <path d="M5 18L12 6l7 12" />
      <circle cx="5" cy="18" r="2.3" fill="var(--paper)" />
      <circle cx="12" cy="6" r="2.3" fill="var(--paper)" />
      <circle cx="19" cy="18" r="2.3" fill="var(--paper)" />
    </svg>
  );
}

export function TabBar({ lang }: { lang: Lang }) {
  const pathname = usePathname() ?? "/",
    t = makeT(lang);
  return (
    <nav className={styles.tabbar} aria-label={t("nav.label")}>
      <ul className={styles.tabs}>
        {TABS.map((item) => {
          const on = isActive(item, pathname);
          return (
            <li key={item.key} className={styles.tabItem}>
              <Link
                href={item.href(lang)}
                className={styles.tab}
                aria-current={on ? "page" : undefined}
                prefetch={false}
              >
                {item.icon && <TabIcon name={item.icon} on={on} />}
                <span>{t(item.label)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function DeployGuard() {
  const router = useRouter();
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "visible") void checkDeploy();
    };
    const onFocus = () => void checkDeploy();
    const onShow = (e: PageTransitionEvent) => {
      cancelWatch();
      if (e.persisted) void checkDeploy(true);
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest("a[href]") : null;
      if (
        !(a instanceof HTMLAnchorElement) ||
        (a.target && a.target !== "_self") ||
        a.hasAttribute("download")
      )
        return;
      const url = new URL(a.href, window.location.href);
      if (
        url.origin !== window.location.origin ||
        (url.pathname === window.location.pathname && url.search === window.location.search)
      )
        return;
      if (isStale()) {
        e.preventDefault();
        e.stopPropagation();
        window.location.assign(url.href);
        return;
      }
      const check = pendingCheck();
      if (check) {
        e.preventDefault();
        e.stopPropagation();
        check.then((newer) => {
          if (newer) window.location.assign(url.href);
          else {
            watchSoftNav(url.href);
            router.push(url.pathname + url.search + url.hash);
          }
        });
        return;
      }
      watchSoftNav(url.href);
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onFocus);
    window.addEventListener("pageshow", onShow);
    window.addEventListener("pagehide", cancelWatch);
    window.addEventListener("popstate", cancelWatch);
    window.addEventListener("click", onClick, true);
    document.documentElement.dataset.guard = "on";
    return () => {
      delete document.documentElement.dataset.guard;
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pageshow", onShow);
      window.removeEventListener("pagehide", cancelWatch);
      window.removeEventListener("popstate", cancelWatch);
      window.removeEventListener("click", onClick, true);
    };
  }, [router]);
  return null;
}
