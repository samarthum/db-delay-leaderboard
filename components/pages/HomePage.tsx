import Link from "next/link";
import { getRoutes, getStats } from "@/lib/data";
import { fmtInt, spanLabel } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { homeMetadata } from "@/lib/seo";
import { makeT } from "@/lib/t";
import { Arrow } from "../Arrow";
import { RouteList } from "../RouteList";
import { YourTrains } from "../YourTrains";
import { Figure } from "../Figure";
import { Rich } from "../Rich";
import { Search } from "../search/Search";
import { PageLd, SiteLd } from "../PageLd";
import { AlertSignup } from "@/components/AlertSignup";
import { ALERTS_ACTION } from "@/lib/privacy";

export function HomePage({ lang }: { lang: Lang }) {
  const t = makeT(lang),
    {
      recap: { longDistance: ld },
      window: w,
    } = getStats(),
    data = getRoutes();
  const league = data.routes.filter((r) => r.rank !== null).sort((a, b) => b.avg - a.avg);
  const idle = (
    <div className="home-idle">
      <YourTrains lang={lang} month={w.lastMonth} />
      <Link href={route(lang,"work")} className="more home-alarm home-work" prefetch={false}>
        {t("work.link")} <Arrow />
      </Link>
      <Link href={route(lang,"alarm")} className="more home-alarm" prefetch={false}>
        {t("alarm.link")} <Arrow />
      </Link>
      <section className="sec home-net" aria-labelledby="home-net">
        <h2 id="home-net">{t("home.net.title")}</h2>
        <Figure
          avg={ld.avgDelayMin}
          pct={ld.latePct}
          pct6={ld.late6Pct}
          lang={lang}
          sentence={<Rich text={t("fig.home")} />}
          basis={t("home.basis", {
            trips: fmtInt(ld.measured, lang),
            span: spanLabel(w.firstMonth, w.lastMonth, lang),
          })}
        />
        {ALERTS_ACTION ? <AlertSignup action={ALERTS_ACTION} pageKey="home" variant="home" lang={lang} /> : null}
      </section>
      <section className="sec home-routes" aria-labelledby="top-routes">
        <h2 id="top-routes">{t("home.top.title")}</h2>
        <RouteList rows={league.slice(0, 10)} lang={lang} rank wideOnlyFrom={5} />
        <Link href={route(lang, "routes")} className="more" prefetch={false}>
          {t("home.top.all", { n: data.routes.length })} <Arrow />
        </Link>
      </section>
    </div>
  );
  return (
    <main id="main" className="container page">
      <SiteLd lang={lang} />
      <PageLd lang={lang} path={route(lang, "home")} meta={homeMetadata(lang)} name={t("home.title")} />
      <Search
        lang={lang}
        idle={idle}
        figure={<p className="home-lead">{t("home.lead")}</p>}
        title={t("home.title")}
      />
    </main>
  );
}
