import { pageview } from "@vercel/analytics";
import { useEffect, useRef } from "react";

type Setup = "ready" | "install" | "unsupported" | "key-error";
export type AlertFailure = "blocked" | "dismissed" | "failed";

// Fixed paths only. Never include a train, stop, URL, token or browser identifier.
export function countAlert(action: Setup | AlertFailure | "open" | "attempt" | "activated" | "saved" | "return" | "push-open" | "push-focus") {
  const path = "/out/alerts/" + action;
  try { pageview({route:path, path}); } catch { /* Analytics must not block setup. */ }
}

// Count one setup state per eligible, open panel. A rerender, live refresh or
// editing a time field must not manufacture additional opportunities.
export function useAlertSetup(open: boolean, install: boolean, supported: boolean, key?: string | null) {
  const counted = useRef(false);
  useEffect(() => {
    if (!open) { counted.current = false; return; }
    if (counted.current || (!install && supported && key === undefined)) return;
    counted.current = true;
    countAlert(install ? "install" : !supported ? "unsupported" : key ? "ready" : "key-error");
  }, [open, install, supported, key]);
}
