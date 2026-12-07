"use client";

import { useEffect, useState } from "react";
import { Arrow } from "./Arrow";
import styles from "@/app/not-found.module.css";

/**
 * A search box for the 404, filled from the address when it parses ("/route/koeln-berlin/" -> "koeln berlin"). A plain form
 * to the home page, so it works without JavaScript too; the home page reads ?q= (and r=1 for "A to B").
 */
export function NotFoundSearch({
  action,
  label,
  placeholder,
  initial,
  href,
}: {
  action: string;
  label: string;
  placeholder: string;
  /** Fills the box instead of the address (retired pages pass the train's or route's two stations). */
  initial?: string;
  /** Where pressing the button lands while the box still holds `initial` (a retired train's live route page). */
  href?: string | null;
}) {
  const [value, setValue] = useState(initial ?? "");
  useEffect(() => {
    if (initial !== undefined) return;
    const last = window.location.pathname.split("/").filter(Boolean).pop() ?? "";
    setValue(/^[a-z0-9-]{3,}$/i.test(last) ? last.replace(/-/g, " ") : "");
  }, [initial]);
  return (
    <form
      className={styles.form}
      action={action}
      method="get"
      role="search"
      onSubmit={(e) => {
        if (href && value.trim() === initial?.trim()) {
          e.preventDefault();
          window.location.assign(href);
        }
      }}
    >
      <label className="visually-hidden" htmlFor={`nf-${action}`}>
        {label}
      </label>
      <input id={`nf-${action}`} name="q" value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} autoComplete="off" autoCapitalize="none" spellCheck={false} />
      {/* "A to B" / "A nach B": the home page lists the trains between them (as its own box does on Enter). */}
      {/\s(to|nach)\s/i.test(value) ? <input type="hidden" name="r" value="1" /> : null}
      <button type="submit" aria-label={label}>
        <Arrow />
      </button>
    </form>
  );
}
