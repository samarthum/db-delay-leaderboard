import { getArrivals, getRoutes } from "@/lib/data";
import { arrivalData } from "@/lib/arrivalData";
import { supportsCommute } from "@/lib/commuteRoutes";
import { spanLabel } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { arriveMetadata } from "@/lib/seo";
import { makeT } from "@/lib/t";
import { PageLd } from "../PageLd";
import { ArrivalPlanner } from "../ArrivalPlanner";

export function ArrivePage({ lang }: { lang: Lang }) {
  const t = makeT(lang);
  const file = getArrivals();
  const routes = getRoutes().routes
    .filter(r => file.routes[r.slug])
    .map(({ slug, from, to }) => ({ slug, from, to, commute:supportsCommute({slug,from,to}) }))
    .sort((a, b) => a.from.localeCompare(b.from, "de") || a.to.localeCompare(b.to, "de"));
  const initial = routes.find(r => r.slug === "hamburg-hbf-berlin-hbf") ?? routes[0];
  return (
    <main id="main" className="container page">
      <PageLd lang={lang} path={route(lang, "arrive")} meta={arriveMetadata(lang)} name={t("by.title")}
        trail={[{ name: t("routes.title"), path: route(lang, "routes") }]} />
      <div style={{ maxWidth: 700, marginTop: 20 }}>
        <h1 className="h1">{t("by.title")}</h1>
        <p className="basis">{t("by.caption", { span: spanLabel(file.window.firstMonth, file.window.lastMonth, lang) })}</p>
        <ArrivalPlanner routes={routes} initial={arrivalData(initial.slug)} lang={lang} />
      </div>
    </main>
  );
}
