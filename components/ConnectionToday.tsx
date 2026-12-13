import { clockOf } from "@/lib/liveClock";
import { daysLike, type LiveChange, type LiveSide } from "@/lib/liveChange";
import { fmtInt } from "@/lib/format";
import type { Lang } from "@/lib/i18n";
import { makeT } from "@/lib/t";
import type { PairRow } from "@/lib/changeTrains";
import { WALK_SLOW } from "@/lib/connections";

function TransferTime({ side, train, arrival, lang }: {
  side: LiveSide; train: string; arrival: boolean; lang: Lang;
}) {
  const t = makeT(lang);
  return (
    <div className="cx-time">
      <span>
        <small>{t(arrival ? "live.arr" : "live.dep")}</small>
        <b>{train}</b>
      </span>
      <span>
        {side.plat ? <strong>{t(side.platChanged ? "live.platNew" : "live.plat", { p: side.plat })}</strong> : null}
        <small>{side.late && side.late > 0 ? t("live.late", { n: side.late }) : t("live.onTime")}</small>
      </span>
      <span className="num">
        {side.ct && side.ct !== side.pt ? <s>{clockOf(side.pt)}</s> : null}
        <b>{clockOf(side.ct || side.pt)}</b>
      </span>
    </div>
  );
}

export function changeHeadline(run: LiveChange, train: string, next: string, walk: number, lang: Lang) {
  const { a, b, spare } = run, t = makeT(lang), names = { a: train, b: next };
  if (a?.canc) return t("cx.live.aCanc", names);
  if (b?.canc) return t("cx.live.bCanc", names);
  if (!a) return t("cx.live.noArrival", names);
  if (!b) return t("cx.live.missing", names);
  if (spare === null) return t("cx.live.unknown");
  if (spare < 0) return t("cx.live.spareNone", names);
  if (spare === 0) return t("cx.live.same", names);
  return t(spare < walk ? "cx.live.spareShort" : "cx.live.spare", { n: spare });
}

export function ConnectionToday({ run, train, row, walk, lang }: {
  run: LiveChange; train: string; row: PairRow; walk: number; lang: Lang;
}) {
  const t = makeT(lang), { a, b } = run;
  const like = a && b && !a.canc && !b.canc && a.late !== null
    ? daysLike(row.bins, a.late, walk === WALK_SLOW) : null;
  return (
    <section className="cx-today" aria-labelledby="cx-today">
      <p className="ln-head" id="cx-today">
        <span className="ln-dot" aria-hidden="true" />{t("cx.live.title")}
      </p>
      <p className="cx-today-l" role="status">{changeHeadline(run, train, row.train, walk, lang)}</p>
      {a && !a.canc ? <TransferTime side={a} train={train} arrival lang={lang} /> : null}
      {b && !b.canc ? <TransferTime side={b} train={row.train} arrival={false} lang={lang} /> : null}
      <p className="ln-src">{t("cx.live.source", { time: clockOf(run.asOf) })}</p>
      {like ? (
        <p className="cx-today-like">
          {t("cx.live.like", {
            a: train,
            range: like.hi === null ? t("cx.live.rangeOpen", { lo: like.lo })
              : t("cx.live.range", { lo: like.lo, hi: like.hi }),
            ok: fmtInt(like.ok, lang), n: fmtInt(like.n, lang),
          })}
        </p>
      ) : null}
    </section>
  );
}
