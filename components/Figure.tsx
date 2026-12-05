import type { ReactNode } from "react";
import { fmtShare, fmtShare1 } from "@/lib/format";
import type { Lang } from "@/lib/i18n";
import { makeT } from "@/lib/t";

const RuleBar = ({
  label,
  small,
  value,
  text,
  db = false,
}: {
  label: string;
  small?: string;
  value: number;
  text: string;
  db?: boolean;
}) => (
  <div className="rb">
    <span className="rb-l">
      {label}
      {small ? <> <small>{small}</small></> : null}
    </span>
    <span className="rb-t" aria-hidden="true">
      <i className={db ? "db" : ""} style={{ width: `${Math.max(0.8, Math.min(100, value))}%` }} />
    </span>
    <span className="rb-v">{text}</span>
  </div>
);

export function Figure({
  avg,
  pct,
  pct6,
  sentence,
  basis,
  lang,
  decimals = false,
  flix = false,
}: {
  avg: number;
  pct: number;
  pct6: number | null;
  sentence: ReactNode;
  basis: string;
  lang: Lang;
  decimals?: boolean;
  /** FlixTrain: the 6-minute bar is only our count at DB's threshold, so it is labelled "6+ min late" alone, never
   *  "DB's own rule" (that would read as if DB rated FlixTrain). */
  flix?: boolean;
}) {
  const t = makeT(lang),
    show = (v: number) => (decimals ? fmtShare1(v, lang) : fmtShare(v, lang));
  return (
    <div className="fig">
      <div className="figrow">
        <span className="big num">
          {Math.max(0, Math.round(avg))}
          <span className="u">{t("unit.min")}</span>
        </span>
        <p className="figtext">{sentence}</p>
      </div>
      <div className="rules">
        <RuleBar label={t("rule.ours")} small={t("rule.ours15")} value={pct} text={show(pct)} />
        {pct6 !== null ? (
          flix ? (
            <RuleBar label={t("rule.db6")} value={pct6} text={show(pct6)} db />
          ) : (
            <RuleBar label={t("rule.db")} small={t("rule.db6")} value={pct6} text={show(pct6)} db />
          )
        ) : null}
      </div>
      <p className="basis" style={{ marginTop: 10 }}>
        {basis}
      </p>
    </div>
  );
}
