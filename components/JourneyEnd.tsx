import { LATE, liveColor } from "@/lib/colors";
import type { T } from "@/lib/t";
import { clockAfter, clockOf } from "@/lib/liveClock";

type Props = {
  t: T;
  end: "on" | "off";
  station: string;
  planned: string | null;
  usualTime?: string;
  late?: number | null;
  cancelled?: boolean;
  platform?: string | null;
  changed?: boolean;
  nextDay?: boolean;
  // A known planned time can have no live reading, or DB can report no delay.
  unavailable?: string;
  cancelText?: string;
  live?: boolean;
};

export function JourneyEnd({
  t, end, station, planned, usualTime, late, cancelled, platform, changed, nextDay,
  unavailable, cancelText, live = true,
}: Props) {
  const scheduled = planned ? clockOf(planned) : usualTime;
  const expected = !cancelled && !unavailable && planned && late != null && late > 0
    ? clockAfter(planned, late) : null;
  const status = cancelled ? cancelText ?? t("live.canc")
    : unavailable ?? (expected && late != null ? t("live.late", { n: late }) : t("live.onTime"));
  return (
    <div className="ln-leg journey-end" data-end={end} data-cancelled={cancelled || undefined}>
      <div className="journey-station">
        <span className="ln-lab">{t(end === "on" ? "live.dep" : "live.arr")}</span>
        {platform && !cancelled && !changed ? <span className="ln-plat"> · {t("live.plat", { p: platform })}</span> : null}
        <p className="ln-where">{station}</p>
        {changed && platform && !cancelled ? <p className="ln-platnew">{t("live.platChanged", { p: platform })}</p> : null}
        {live ? (
          <p className={unavailable && !cancelled ? "ln-status ln-unknown" : "ln-status"}
             style={{ ["--c" as string]: cancelled ? LATE : liveColor(late) }}>
            {status}
          </p>
        ) : null}
      </div>
      {scheduled ? (
        <div className="journey-clock num">
          {live ? <span className="journey-caption">{t(expected ? "check.expected" : "check.plan")}</span> : null}
          <b>{expected ?? scheduled}</b>
          {expected ? <small>{t("check.plan")} {scheduled}</small> : null}
          {nextDay || (expected && expected < scheduled) ?
            <small>{t("check.nextDay")}</small> : null}
        </div>
      ) : null}
    </div>
  );
}
