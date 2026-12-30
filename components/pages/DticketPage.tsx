import Link from "next/link";
import { getCompGuideById } from "@/lib/compGuides";
import {
  DT_ABROAD,
  DT_ENDED,
  DT_PRICE,
  activeSections,
  dtNextPrice,
  dtPriceNow,
  dtToday,
  expiredSections,
  fmtEuro,
  sectionLabel,
  trainsOnSection,
  untilKey,
  type DtSection,
} from "@/lib/dticket";
import { getStats } from "@/lib/data";
import { fmtDate, spanLabel } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { dticketIcMetadata, dticketMetadata } from "@/lib/seo";
import { unitHref } from "@/lib/site";
import { makeT, type Key, type T } from "@/lib/t";
import { Arrow } from "../Arrow";
import s from "../Compensation.module.css";
import d from "../Dticket.module.css";
import { PageLd } from "../PageLd";

export const DT_IC_SLUG = "ice-ic";
const SRC: { key: Key; href: string }[] = [
  {
    key: "dt.src.tariff",
    href: "https://www.deutschlandticket.de/legal/tariff",
  },
  { key: "dt.src.dbValid", href: "https://www.bahn.de/faq/deutschlandticket-verkehrsmittel-deutschland" },
  { key: "dt.src.dbIc", href: "https://www.bahn.de/service/informationen-buchung/nahverkehrsfreigabe" },
  { key: "dt.src.bund", href: "https://www.bundesregierung.de/breg-de/aktuelles/deutschlandticket-2134074" },
  {
    key: "dt.src.dbBike",
    href: "https://www.bahn.de/service/individuelle-reise/fahrrad/fahrradmitnahme-nahverkehrsfreigabe",
  },
];
const HUB_SRC: Key[] = ["dt.src.tariff", "dt.src.dbValid", "dt.src.dbIc", "dt.src.bund"];
const IC_SRC: Key[] = ["dt.src.tariff", "dt.src.dbIc", "dt.src.dbBike"];

/** "IC and ICE · confirmed until 31 Dec 2027". `listed`: the trains are listed right below, so a section that
 * covers only named trains skips naming them again. */
export function sectionMeta(sec: DtSection, lang: Lang, t: T): string {
  const until = t(untilKey(sec), { date: fmtDate(sec.until, lang) });
  const what = sec.trains
    ? t("dt.types.only", { list: sec.trains.join(lang === "de" ? " und " : " and ") })
    : t(sec.types?.includes("ICE") ? "dt.types.icIce" : "dt.types.ic");
  return `${what} · ${until}`;
}

/** "Bremen Hbf – Norddeich Mole", breaking only at the dash. */
const SectionName = ({ sec }: { sec: DtSection }) => {
  const [a, b] = sectionLabel(sec).split(" – ");
  return (
    <>
      <span className="nobr">{a}</span> – <span className="nobr">{b}</span>
    </>
  );
};

function Sources({ t, keys }: { t: T; keys: Key[] }) {
  return (
    <section className="sec" aria-labelledby="src">
      <h2 id="src">{t("comp.src.title")}</h2>
      <ul className="plain">
        {SRC.filter((x) => keys.includes(x.key)).map((x) => (
          <li key={x.key}>
            <a href={x.href} className="tl" rel="noopener" target="_blank">
              {t(x.key)}
            </a>
          </li>
        ))}
      </ul>
      <p className="note" style={{ marginTop: 12 }}>
        {t("dt.checked")}
      </p>
    </section>
  );
}

function MoreLinks({ items, t }: { items: { href: string; title: string; sub: string }[]; t: T }) {
  return (
    <section className={s.block} aria-labelledby="dt-more">
      <h2 id="dt-more" className={s.h2}>
        {t("dt.more.title")}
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

const delayGuide = (lang: Lang, t: T) => {
  const g = getCompGuideById("deutschlandticket");
  return {
    href: route(lang, "compensation", g.slug[lang]),
    title: t("cg.dt.navTitle"),
    sub: t("cg.dt.navSub"),
  };
};

export function DticketPage({ lang }: { lang: Lang }) {
  const t = makeT(lang),
    today = dtToday(),
    path = route(lang, "dticket"),
    icPath = route(lang, "dticket", DT_IC_SLUG),
    secs = activeSections(today),
    n = secs.length,
    now = dtPriceNow(today),
    next = dtNextPrice(today);
  const tiles: [string, string][] = next
    ? [
        [fmtEuro(now, lang), t("dt.f.now")],
        [fmtEuro(next, lang), t("dt.f.next")],
        [t("dt.f.cancel.v"), t("dt.f.cancel.l")],
      ]
    : [
        [fmtEuro(now, lang), t("dt.f.month")],
        [t("dt.f.cancel.v"), t("dt.f.cancel.l")],
        [t("dt.f.class.v"), t("dt.f.class.l")],
      ];
  const yes: [string, string][] = [
    [t("dt.y1.t"), t("dt.y1.b")],
    [t("dt.y2.t"), t("dt.y2.b")],
    [t("dt.y4.t"), t("dt.y4.b")],
  ];
  const no: [string, string][] = [1, 2, 3, 4].map((i) => [t(`dt.n${i}.t` as Key), t(`dt.n${i}.b` as Key)]);
  const cancel: Key[] = ["dt.cancel.1", "dt.cancel.2", "dt.cancel.3", "dt.cancel.4"];
  if (today <= "2026-12-31") cancel.push("dt.cancel.5");
  return (
    <main id="main" className="container page">
      <PageLd lang={lang} path={path} meta={dticketMetadata(lang)} name={t("dt.nav")} />
      <div className={s.page}>
        <h1 className={s.h1}>{t("dt.h1")}</h1>
        <p className={s.sub}>{n > 0 ? t("dt.lead", { n }) : t("dt.lead0", { year: today.slice(0, 4) })}</p>
        <div className={s.factsStrip} data-testid="dt-facts">
          {tiles.map(([v, l]) => (
            <div key={l}>
              <b>{v}</b>
              <small>{l}</small>
            </div>
          ))}
        </div>
        <section className={s.block} aria-label={`${t("dt.yesHead")} / ${t("dt.noHead")}`}>
          <div className={s.split2}>
            {(
              [
                ["✓", t("dt.yesHead"), yes],
                ["✕", t("dt.noHead"), no],
              ] as const
            ).map(([mark, head, rows]) => (
              <div key={head}>
                <p className={s.colHead2}>
                  <span aria-hidden="true">{mark}</span> {head}
                </p>
                <ul className={s.facts}>
                  {rows.map(([title, body]) => (
                    <li key={title}>
                      <b>{title}</b>
                      {body}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
        {n > 0 ? (
          <section className={s.block} aria-labelledby="dt-sections" data-testid="dt-sections">
            <h2 id="dt-sections" className={s.h2}>
              {t("dt.sec.title")}
            </h2>
            <ul className={s.guideList}>
              {secs.map((sec) => (
                <li key={sec.id}>
                  <Link href={`${icPath}#${sec.id}`} prefetch={false}>
                    <b className={d.secName}>
                      <SectionName sec={sec} />
                    </b>
                    <span>{sectionMeta(sec, lang, t)}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <p>
              <Link href={icPath} className={s.calcCta} prefetch={false}>
                {t("dt.sec.all")} <Arrow />
              </Link>
            </p>
          </section>
        ) : null}
        <div className="folds" style={{ marginTop: 32 }}>
          <details className="fold">
            <summary>
              <span>{t("dt.cancel.title")}</span>
            </summary>
            <div className="body">
              <ul className="plain">
                {cancel.map((k) => (
                  <li key={k}>{t(k)}</li>
                ))}
              </ul>
            </div>
          </details>
          <details className="fold">
            <summary>
              <span>{t("dt.price.title")}</span>
            </summary>
            <div className="body">
              <ul className="plain">
                {next ? null : <li>{t("dt.price.1b", { now: fmtEuro(now, lang), old: fmtEuro(DT_PRICE.now, lang) })}</li>}
                <li>{t("dt.price.2")}</li>
                <li>{t("dt.price.3")}</li>
                <li>{t("dt.price.4")}</li>
              </ul>
            </div>
          </details>
          <details className="fold">
            <summary>
              <span>{t("dt.abroad.title")}</span>
            </summary>
            <div className="body">
              <p style={{ marginTop: 0 }}>{t("dt.abroad.lead")}</p>
              <ul className="plain">
                {DT_ABROAD.map((a) => (
                  <li key={a.cc}>
                    <b>{t(`dt.cc.${a.cc}` as Key)}:</b> {a.stations.join(", ")}
                    {a.cc === "AT" ? ` ${t("dt.abroad.atNote")}` : null}
                  </li>
                ))}
              </ul>
              <p>{t("dt.abroad.no")}</p>
              <p>{t("dt.abroad.local")}</p>
            </div>
          </details>
        </div>
        <MoreLinks t={t} items={[delayGuide(lang, t)]} />
        <Sources t={t} keys={HUB_SRC} />
      </div>
    </main>
  );
}

/** Trains grouped by type ("IC", "ICE"), numbers ascending, so each list prints the type once. */
function byType(rows: { name: string; slug: string }[]): [string, { name: string; slug: string }[]][] {
  const m = new Map<string, { name: string; slug: string }[]>();
  for (const r of rows) {
    const type = r.name.split(" ")[0];
    m.set(type, [...(m.get(type) ?? []), r]);
  }
  const num = (r: { name: string }) => Number(r.name.split(" ")[1]) || 0;
  return [...m.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([type, list]) => [type, list.sort((a, b) => num(a) - num(b))]);
}

export function DticketIcPage({ lang }: { lang: Lang }) {
  const t = makeT(lang),
    today = dtToday(),
    path = route(lang, "dticket", DT_IC_SLUG),
    hub = route(lang, "dticket"),
    secs = activeSections(today),
    // A `timetable` section drops on our own cut-off, not an announced end, so it is not listed as ended.
    gone = expiredSections(today).filter((x) => !x.timetable),
    n = secs.length,
    w = getStats().window,
    confirmed = secs.filter((x) => !x.ends && !x.timetable).reduce<string | null>((m, x) => (!m || x.until > m ? x.until : m), null);
  return (
    <main id="main" className="container page">
      <PageLd
        lang={lang}
        path={path}
        meta={dticketIcMetadata(lang)}
        name={t("dt.ic.nav")}
        trail={[{ name: t("dt.nav"), path: hub }]}
      />
      <div className={s.page}>
        <Link href={hub} className={s.crumbBack} prefetch={false}>
          <Arrow back /> {t("dt.nav")}
        </Link>
        <h1 className={s.h1}>{t("dt.ic.h1")}</h1>
        <p className={s.sub}>
          {n > 0 ? t("dt.ic.lead", { n }) : t("dt.ic.lead0", { year: today.slice(0, 4) })}
          {confirmed ? ` ${t("dt.ic.next", { date: fmtDate(confirmed, lang) })}` : ""}
        </p>
        {n > 0 ? (
          <p className="note" style={{ marginTop: 12 }}>
            {t("dt.ic.cover", { span: spanLabel(w.firstMonth, w.lastMonth, lang) })}
            {secs.some((x) => x.trains)
              ? ` ${t("dt.ic.coverTrains", { list: secs.filter((x) => x.trains).map((x) => sectionLabel(x)).join(", ") })}`
              : null}
          </p>
        ) : null}
        {secs.map((sec) => {
          const rows = trainsOnSection(sec);
          return (
            <section key={sec.id} id={sec.id} className={`${s.block} ${d.sec}`} data-testid="dt-section">
              <h2 className={s.h2}>
                <SectionName sec={sec} />
              </h2>
              <p className={d.meta}>{sectionMeta(sec, lang, t)}</p>
              {byType(rows).map(([type, list]) => (
                <div key={type}>
                  <p className={d.type} aria-hidden="true">
                    {type}
                  </p>
                  <ul className={d.trains} aria-label={t("dt.ic.trains", { n: list.length })}>
                    {list.map((r) => (
                      <li key={r.slug}>
                        <Link href={unitHref({ category: "longDistance", slug: r.slug }, lang)} prefetch={false}>
                          <span className="visually-hidden">{type} </span>
                          {r.name.slice(type.length + 1)}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          );
        })}
        <div className="folds" style={{ marginTop: 28 }}>
          {n > 0 ? (
            <details className="fold">
              <summary>
                <span>{t("dt.ic.extra.title")}</span>
              </summary>
              <div className="body">
                <ul className="plain">
                  {(["dt.ic.extra.bike", "dt.ic.extra.first", "dt.ic.extra.people", "dt.ic.extra.dog"] as const).map((k) => (
                    <li key={k}>{t(k)}</li>
                  ))}
                </ul>
              </div>
            </details>
          ) : null}
          <details className="fold">
            <summary>
              <span>{t("dt.ic.ended.title")}</span>
            </summary>
            <div className="body">
              <ul className="plain">
                {gone.map((sec) => (
                  <li key={sec.id}>
                    <b>{sectionLabel(sec)}</b>:{" "}
                    {t(sec.ends ? "dt.ic.wasUntil" : "dt.untilConf", { date: fmtDate(sec.until, lang) })}
                  </li>
                ))}
                {DT_ENDED.map((e) => (
                  <li key={`${e.from}-${e.to}`}>
                    <b>
                      {e.from} – {e.to}
                    </b>
                    :{" "}
                    {e.until
                      ? t("dt.ic.wasUntil", { date: fmtDate(e.until, lang) })
                      : t(e.why === "noTrains" ? "dt.ic.noTrains" : "dt.ic.dropped")}
                  </li>
                ))}
              </ul>
            </div>
          </details>
        </div>
        <MoreLinks t={t} items={[delayGuide(lang, t)]} />
        <Sources t={t} keys={IC_SRC} />
      </div>
    </main>
  );
}

