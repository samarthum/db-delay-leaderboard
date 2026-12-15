import Link from "next/link";
import { getAllLongDistanceTrains } from "@/lib/data";
import { route, type Lang } from "@/lib/i18n";
import { fmtInt } from "@/lib/format";
import { alarmMetadata } from "@/lib/seo";
import { makeT } from "@/lib/t";
import { PageLd } from "../PageLd";
import { AlertSearch } from "../AlertSearch";
import { Arrow } from "../Arrow";

export function TrainAlertsPage({lang}:{lang:Lang}) {
  const t = makeT(lang);
  return (
    <main id="main" className="container page">
      <PageLd lang={lang} name={t("alarm.title")} path={route(lang,"alarm")} meta={alarmMetadata(lang)} />
      <div className="alarm-page">
        <h1 className="h1">{t("alarm.title")}</h1>
        <p className="lead">{t("alarm.summary")}</p>
        <AlertSearch lang={lang} trains={getAllLongDistanceTrains().map(({name,slug}) => [name,slug])} />
        <div className="folds">
          <details className="fold">
            <summary><span>{t("alarm.how")}</span></summary>
            <div className="body"><p>{t("alarm.when")}</p><p>{t("alarm.duration")}</p></div>
          </details>
          <details className="fold">
            <summary><span>{t("alarm.device")}</span></summary>
            <div className="body"><p>{t("alarm.background")}</p><p>{t("push.ios")}</p></div>
          </details>
          <Link className="rowlink" href={route(lang,"change")} prefetch={false}>
            <span>{t("alarm.transfer")}</span>
          </Link>
          <Link className="rowlink" href={route(lang,"work")} prefetch={false}>
            <span>{t("smart.title")}</span>
          </Link>
        </div>
        <Link className="more" href={route(lang,"trains")} prefetch={false}>{t("trains.link", {n:fmtInt(getAllLongDistanceTrains().length,lang)})} <Arrow /></Link>
      </div>
    </main>
  );
}
