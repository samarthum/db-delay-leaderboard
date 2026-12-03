import { getCompGuideById } from "@/lib/compGuides";
import { getStats, getTrainCompensation } from "@/lib/data";
import { fmtInt, fmtShare1, spanLabel } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { makeT, type Key } from "@/lib/t";
import { TrackedLink } from "./WhatNow";
import s from "./WhatNow.module.css";

/** Fewer measured runs than this and a share of 60+ min delays says little: show nothing. */
const MIN_RUNS = 100;

/**
 * Static, indexable line on a train page: how often THIS train reached its last stop 60+ and 120+ minutes late (the two
 * compensation steps), as one closed fold. The numbers are the visible line; the rule and the guide links sit inside.
 * Trains that end abroad are measured at their last German stop and say so.
 * Nothing for FlixTrain/WESTbahn (other conditions), for trains with few measured runs, or with fewer than two 60+ runs.
 */
export function TrainRights({ train, endsAbroad, lang }: { train: string; endsAbroad: boolean; lang: Lang }) {
  if (/^(FLX|WB)\s/i.test(train)) return null;
  const c = getTrainCompensation(train);
  if (!c) return null;
  const [measured, n60, n120] = c;
  // At least two 60+ runs: one late run is an anecdote (and keeps the German plural verb right).
  if (measured < MIN_RUNS || n60 < 2) return null;
  const t = makeT(lang);
  const w = getStats().window;
  const pct = (n: number) => fmtShare1((100 * n) / measured, lang);
  const links = (["cancelled", "zugbindung"] as const).map((id) => getCompGuideById(id));
  return (
    <div className={`folds ${s.rights}`} data-testid="train-rights">
      <details className="fold">
        <summary>
          <span>{t("tr.sum", { p60: pct(n60) })}</span>
        </summary>
        <div className="body">
          <p>
            {t(n120 > 0 ? "tr.body" : "tr.body0", {
              n: fmtInt(measured, lang),
              n60: fmtInt(n60, lang),
              n120: fmtInt(n120, lang),
              p120: pct(n120),
              where: t(endsAbroad ? "tr.whereDe" : "tr.where"),
              span: spanLabel(w.firstMonth, w.lastMonth, lang),
            })}
          </p>
          <p>{t("tr.rule")}</p>
          <p className={s.links}>
            <TrackedLink name="static-comp" href={route(lang, "compensation")}>
              {t("wn.calc")}
            </TrackedLink>
            {links.map((g) => (
              <TrackedLink key={g.id} name={`static-guide-${g.id}`} href={route(lang, "compensation", g.slug[lang])}>
                {t(`${g.prefix}.navTitle` as Key)}
              </TrackedLink>
            ))}
          </p>
        </div>
      </details>
    </div>
  );
}
