import Link from "next/link";
import {
  commuteGroups,
  getCommuteRoute,
  relatedRoutes,
  routePages,
  stationFacts,
  type CommuteRoute,
} from "@/lib/commute";
import {
  CT_CAP,
  CT_CHECKED,
  CT_DAYS,
  CT_FLAT,
  CT_GFB,
  CT_HOME_OFFICE,
  CT_RATE,
  CT_YEAR,
  commute,
  euro,
  perDay,
} from "@/lib/commuteTax";
import { getCompGuideById } from "@/lib/compGuides";
import { getStats } from "@/lib/data";
import { DT_PRICE } from "@/lib/dticket";
import { fmt1, fmtDate, fmtInt, spanLabel } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { commuteMetadata, commuteRouteMetadata } from "@/lib/seo";
import { makeT, type Key, type T } from "@/lib/t";
import { Arrow } from "../Arrow";
import { CommuteCalc } from "../CommuteCalc";
import s from "../Compensation.module.css";
import c from "../Commute.module.css";
import { PageLd } from "../PageLd";

const NBSP = " ";
/** What a Deutschlandticket costs for all of the tax year (the price in force that year). */
const DT_YEAR = DT_PRICE.now * 12;
const kmLabel = (km: number) => `${Math.floor(km)}${NBSP}km`;

const SRC: { key: Key; href: string }[] = [
  { key: "ct.src.estg9", href: "https://www.gesetze-im-internet.de/estg/__9.html" },
  { key: "ct.src.law", href: "https://www.recht.bund.de/bgbl/1/2025/363/VO.html" },
  { key: "ct.src.estg9a", href: "https://www.gesetze-im-internet.de/estg/__9a.html" },
  { key: "ct.src.estg32a", href: "https://www.gesetze-im-internet.de/estg/__32a.html" },
  { key: "ct.src.osm", href: "https://www.openstreetmap.org/copyright" },
];

function Sources({ t, lang }: { t: T; lang: Lang }) {
  return (
    <section className="sec" aria-labelledby="src">
      <h2 id="src">{t("comp.src.title")}</h2>
      <ul className="plain">
        {SRC.map((x) => (
          <li key={x.key}>
            <a href={x.href} className="tl" rel="noopener" target="_blank">
              {t(x.key)}
            </a>
          </li>
        ))}
      </ul>
      <p className="note" style={{ marginTop: 12 }}>
        {t("ct.checked", { date: fmtDate(CT_CHECKED, lang) })}
      </p>
    </section>
  );
}

function Rules({ t, lang, pair }: { t: T; lang: Lang; pair?: CommuteRoute }) {
  const y25 = pair ? commute(pair.km, CT_DAYS, 0, 2025) : null;
  return (
    <div className="folds" style={{ marginTop: 32 }}>
      <details className="fold">
        <summary>
          <span>{t("ct.fold.dist.title")}</span>
        </summary>
        <div className="body">
          <ul className="plain">
            {(["ct.fold.dist.1", "ct.fold.dist.2", "ct.fold.dist.3"] as const).map((k) => (
              <li key={k}>{t(k)}</li>
            ))}
          </ul>
        </div>
      </details>
      <details className="fold">
        <summary>
          <span>{t("ct.fold.rules.title", { year: CT_YEAR })}</span>
        </summary>
        <div className="body">
          <ul className="plain">
            <li>{t("ct.fold.rules.1")}</li>
            <li>
              {t("ct.fold.rules.2", {
                ho: euro(CT_HOME_OFFICE.day, lang),
                hoMax: euro(CT_HOME_OFFICE.max, lang),
              })}
            </li>
            <li>{t("ct.fold.rules.3", { cap: euro(CT_CAP, lang) })}</li>
            <li>{t("ct.fold.rules.4")}</li>
            <li>{t("ct.fold.rules.5", { flat: euro(CT_FLAT, lang) })}</li>
            <li>{t("ct.fold.rules.6")}</li>
            <li>{t("ct.fold.rules.7", { gfb: euro(CT_GFB, lang), year: CT_YEAR, flat: euro(CT_FLAT, lang) })}</li>
          </ul>
        </div>
      </details>
      <details className="fold">
        <summary>
          <span>{t("ct.fold.y25.title")}</span>
        </summary>
        <div className="body">
          <p style={{ marginTop: 0 }}>
            {pair && y25
              ? t("ct.fold.y25.pair", {
                  km: kmLabel(pair.km),
                  day: euro(perDay(pair.km, 2025), lang, 2),
                  amount: euro(y25.allowance, lang),
                  days: CT_DAYS,
                })
              : t("ct.fold.y25.hub", { flat: euro(CT_FLAT, lang), cap: euro(CT_CAP, lang) })}
          </p>
        </div>
      </details>
    </div>
  );
}

function AlsoLinks({ t, lang }: { t: T; lang: Lang }) {
  const g = getCompGuideById("deutschlandticket");
  const items = [
    { href: route(lang, "dticket"), title: t("dt.nav"), sub: t("dt.nav.sub") },
    { href: route(lang, "compensation", g.slug[lang]), title: t("cg.dt.navTitle"), sub: t("cg.dt.navSub") },
  ];
  return (
    <section className={s.block} aria-labelledby="ct-also">
      <h2 id="ct-also" className={s.h2}>
        {t("ct.more.title")}
      </h2>
      <ul className={s.guideList}>
        {items.map((x) => (
          <li key={x.href}>
            <Link href={x.href} prefetch={false}>
              <b>{x.title}</b>
              <span>{x.sub}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function CommutePage({ lang }: { lang: Lang }) {
  const t = makeT(lang),
    path = route(lang, "commute"),
    groups = commuteGroups();
  const tiles: [string, string][] = [
    [euro(CT_RATE, lang, 2), t("ct.f.rate")],
    [euro(CT_FLAT, lang), t("ct.f.flat")],
    [euro(CT_CAP, lang), t("ct.f.cap")],
  ];
  return (
    <main id="main" className="container page">
      <PageLd lang={lang} path={path} meta={commuteMetadata(lang)} name={t("ct.nav")} />
      <div className={s.page}>
        <h1 className={s.h1}>{t("ct.h1")}</h1>
        <p className={s.sub}>{t("ct.lead")}</p>
        <div className={s.factsStrip} data-testid="ct-facts">
          {tiles.map(([v, l]) => (
            <div key={l}>
              <b>{v}</b>
              <small>{l}</small>
            </div>
          ))}
        </div>
        <CommuteCalc lang={lang} km={20} tickets={DT_YEAR} />
        <section className={s.block} aria-labelledby="ct-routes" data-testid="ct-routes">
          <h2 id="ct-routes" className={s.h2}>
            {t("ct.list.title")}
          </h2>
          <p className={s.lead}>{t("ct.list.sub", { days: CT_DAYS })}</p>
          {groups.map((g) => (
            <div key={g.work} className={c.group}>
              <h3>{t("ct.list.to", { town: g.work })}</h3>
              <ul className={c.rows}>
                {g.routes.map((r) => (
                  <li key={r.slug}>
                    <Link href={route(lang, "commute", r.slug)} prefetch={false}>
                      <b>{r.home}</b>
                      <span>
                        {t("ct.list.row", {
                          km: kmLabel(r.km),
                          amount: euro(commute(r.km, CT_DAYS).allowance, lang),
                        })}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
        <Rules t={t} lang={lang} />
        <AlsoLinks t={t} lang={lang} />
        <Sources t={t} lang={lang} />
      </div>
    </main>
  );
}

export function CommuteRoutePage({ slug, lang }: { slug: string; lang: Lang }) {
  const r = getCommuteRoute(slug)!;
  const t = makeT(lang),
    path = route(lang, "commute", slug),
    hub = route(lang, "commute"),
    res = commute(r.km, CT_DAYS),
    from = stationFacts(r.from),
    to = stationFacts(r.to),
    w = getStats().window,
    pages = routePages(r),
    related = relatedRoutes(r);
  const tiles: [string, string][] = [
    [kmLabel(r.km), t("ct.p.f.km")],
    [euro(res.allowance, lang), t("ct.p.f.year", { days: CT_DAYS })],
    [
      euro(Math.abs(res.allowance - CT_FLAT), lang),
      t(res.allowance >= CT_FLAT ? "ct.p.f.over" : "ct.p.f.under", { flat: euro(CT_FLAT, lang) }),
    ],
  ];
  const stationLinks = [from, to].filter((x): x is NonNullable<typeof x> => Boolean(x?.page));
  return (
    <main id="main" className="container page">
      <PageLd
        lang={lang}
        path={path}
        meta={commuteRouteMetadata(r, lang)}
        name={t("ct.p.h1", { home: r.home, work: r.work })}
        trail={[{ name: t("ct.nav"), path: hub }]}
      />
      <div className={s.page}>
        <Link href={hub} className={s.crumbBack} prefetch={false}>
          <Arrow back /> {t("ct.nav")}
        </Link>
        <h1 className={s.h1}>{t("ct.p.h1", { home: r.home, work: r.work })}</h1>
        <p className={s.sub}>
          {t("ct.p.lead", {
            km: kmLabel(r.km),
            from: r.from,
            to: r.to,
            day: euro(perDay(r.km), lang, 2),
          })}
        </p>
        <div className={s.factsStrip} data-testid="ct-facts">
          {tiles.map(([v, l]) => (
            <div key={l}>
              <b>{v}</b>
              <small>{l}</small>
            </div>
          ))}
        </div>
        <p className={c.dtLine} data-testid="ct-dt">
          {t(res.allowance >= DT_YEAR ? "ct.p.dt.more" : "ct.p.dt.less", {
            year: CT_YEAR,
            dt: euro(DT_YEAR, lang),
            flat: euro(CT_FLAT, lang),
          })}
        </p>
        <CommuteCalc lang={lang} km={r.km} tickets={DT_YEAR} />
        {from && to ? (
          <section className={s.block} aria-labelledby="ct-train" data-testid="ct-train">
            <h2 id="ct-train" className={s.h2}>
              {t("ct.p.train.title")}
            </h2>
            <div className={s.factsStrip} style={{ gridTemplateColumns: "1fr 1fr" }}>
              {[to, from].map((x) => (
                <div key={x.name}>
                  <b>
                    {fmt1(x.avg, lang)}
                    {NBSP}
                    {lang === "de" ? "Min." : "min"}
                  </b>
                  <small>{t("ct.p.train.avg", { station: x.name })}</small>
                </div>
              ))}
            </div>
            <p className="note" style={{ marginTop: 10 }}>
              {t("ct.p.train.note", {
                span: spanLabel(w.firstMonth, w.lastMonth, lang),
                n1: fmtInt(to.n, lang),
                n2: fmtInt(from.n, lang),
              })}
            </p>
            {stationLinks.length || pages.length ? (
              <ul className={c.links}>
                {pages.map((p) => (
                  <li key={p.slug}>
                    <Link href={route(lang, "route", p.slug)} className="tl" prefetch={false}>
                      {t("ct.p.train.route", p.toWork ? { from: r.home, to: r.work } : { from: r.work, to: r.home })}
                    </Link>
                  </li>
                ))}
                {stationLinks.map((x) => (
                  <li key={x.page}>
                    <Link href={route(lang, "station", x.page!)} className="tl" prefetch={false}>
                      {t("ct.p.train.station", { station: x.name })}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ) : null}
        <Rules t={t} lang={lang} pair={r} />
        {related.length ? (
          <section className={s.block} aria-labelledby="ct-more" data-testid="ct-more">
            <h2 id="ct-more" className={s.h2}>
              {t("ct.p.more.title")}
            </h2>
            <ul className={c.rows}>
              {related.map((x) => (
                <li key={x.slug}>
                  <Link href={route(lang, "commute", x.slug)} prefetch={false}>
                    <b>
                      {x.home}–{x.work}
                    </b>
                    <span>
                      {t("ct.p.more.row", { km: kmLabel(x.km), amount: euro(commute(x.km, CT_DAYS).allowance, lang) })}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <p>
              <Link href={hub} className={s.calcCta} prefetch={false}>
                {t("ct.p.all")} <Arrow />
              </Link>
            </p>
          </section>
        ) : null}
        <AlsoLinks t={t} lang={lang} />
        <Sources t={t} lang={lang} />
      </div>
    </main>
  );
}
