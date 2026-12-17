"use client";

import type { Lang } from "@/lib/i18n";
import { makeT } from "@/lib/t";

export function BellIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M18 8a6 6 0 1 0-12 0c0 6-2.5 8-2.5 8h17S18 14 18 8Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M9.8 19a2.4 2.4 0 0 0 4.4 0"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function TrainBell({lang,train}:{lang:Lang;train:string}) {
  const label = makeT(lang)("alarm.bell",{train});
  return <a className="iconlink" href="#train-alert" data-testid="alert-jump" title={label} aria-label={label}
    onClick={e => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      window.dispatchEvent(new Event("zm:alarm"));
    }}>
    <BellIcon size={22} />
  </a>;
}
