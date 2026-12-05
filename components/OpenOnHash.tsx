"use client";

import { useEffect } from "react";

/** Opens the closed <details> with this id when the address ends in #id (on load and on a later hash change), so a
 *  link to a fold lands on it open; without JavaScript the fold stays closed and the link still scrolls to it. */
export function OpenOnHash({ id }: { id: string }) {
  useEffect(() => {
    const open = () => {
      if (window.location.hash !== `#${id}`) return;
      const el = document.getElementById(id);
      if (el instanceof HTMLDetailsElement) {
        el.open = true;
        el.scrollIntoView({ block: "start" });
      }
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, [id]);
  return null;
}
