"use client";

import { useEffect, useId, useRef, useState } from "react";
import { clock } from "@/lib/routeSearch";

function ClockIcon() {
  return (
    <svg
      className="rt-clock"
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="square"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2.5" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

/** Departure minutes grouped by hour, like the hour/minute columns of a printed station timetable. */
function byHour(times: number[]): [number, number[]][] {
  const hours = new Map<number, Set<number>>();
  for (const raw of times) {
    const m = ((raw % 1440) + 1440) % 1440;
    const h = Math.floor(m / 60);
    if (!hours.has(h)) hours.set(h, new Set());
    hours.get(h)!.add(m);
  }
  return [...hours.entries()].sort((a, b) => a[0] - b[0]).map(([h, s]) => [h, [...s].sort((a, b) => a - b)]);
}

/**
 * Departure-time control: a field that opens the route's real departure times, grouped by hour.
 * A popover under the field on wide screens, a bottom sheet on phones (CSS decides which).
 */
export function TimeControl({
  id,
  label,
  closeLabel,
  times,
  value,
  nowMin,
  onPick,
  actionLabel,
  actionClassName,
  onAction,
}: {
  id?: string;
  label: string;
  closeLabel: string;
  times: number[];
  value: number | null;
  nowMin: () => number;
  onPick: (min: number) => void;
  actionLabel?: string;
  actionClassName?: string;
  onAction?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const rows = byHour(times);

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) trigger.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const el = panel.current;
    if (!el) return;
    // Start at the chosen time, else at the current hour.
    const target =
      el.querySelector<HTMLButtonElement>('.tp-min[aria-pressed="true"]') ??
      (() => {
        const now = nowMin();
        const list = [...el.querySelectorAll<HTMLButtonElement>(".tp-min")];
        return list.find((b) => Number(b.dataset.min) >= now) ?? list[0] ?? null;
      })();
    const body = el.querySelector<HTMLElement>(".tp-body");
    const row = target?.closest<HTMLElement>(".tp-row");
    if (body && row) body.scrollTop = Math.max(0, row.offsetTop - body.offsetTop - 6);
    target?.focus({ preventScroll: true });
    const phone = window.matchMedia("(max-width: 599px)").matches;
    const prev = document.body.style.overflow;
    if (phone) document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <div className="rt-timewrap">
      <div className="rt-time">
        <button
          ref={trigger}
          id={id}
          type="button"
          className="rt-time-field"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          <ClockIcon />
          <span className="rt-time-lbl">{label}</span>
          {value !== null ? <span className="rt-time-val num">{clock(value)}</span> : null}
        </button>
        {actionLabel ? (
          <button
            type="button"
            className={`rt-time-act${actionClassName ? ` ${actionClassName}` : ""}`}
            onClick={onAction}
          >
            {actionLabel}
          </button>
        ) : null}
      </div>
      {open ? (
        <>
          <div className="tp-scrim" onClick={() => close(false)} aria-hidden="true" />
          <div ref={panel} className="tp" role="dialog" aria-modal="true" aria-labelledby={titleId}>
            <div className="tp-head">
              <span id={titleId} className="tp-title">
                {label}
              </span>
              <button type="button" className="tp-x" aria-label={closeLabel} onClick={() => close()}>
                <CloseIcon />
              </button>
            </div>
            <div className="tp-body">
              {rows.map(([h, mins]) => (
                <div className="tp-row" key={h}>
                  <span className="tp-h num">{String(h).padStart(2, "0")}</span>
                  <span className="tp-mins">
                    {mins.map((m) => (
                      <button
                        key={m}
                        type="button"
                        className="tp-min num"
                        data-min={m}
                        aria-label={clock(m)}
                        aria-pressed={value === m}
                        onClick={() => {
                          onPick(m);
                          close();
                        }}
                      >
                        {String(m % 60).padStart(2, "0")}
                      </button>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
