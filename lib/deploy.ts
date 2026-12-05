const BUILD = process.env.GP_BUILD_ID ?? "";
export const WATCHDOG_MS = 8_000;

let stale = false,
  lastCheck = typeof window === "undefined" ? 0 : Date.now(),
  inflight: Promise<boolean> | null = null,
  watch: number | undefined;

export const isStale = () => stale;
export const pendingCheck = () => inflight;

export function checkDeploy(force = false): Promise<boolean> {
  if (stale) return Promise.resolve(true);
  if (!BUILD) return Promise.resolve(false);
  if (inflight) return inflight;
  if (!force && Date.now() - lastCheck < 60_000) return Promise.resolve(false);
  lastCheck = Date.now();
  return (inflight = fetch("/version.txt", { cache: "no-store" })
    .then((r) => (r.ok ? r.text() : ""))
    .then((text) => {
      const id = text.trim();
      if (/^[\w-]{6,64}$/.test(id) && id !== BUILD) stale = true;
      return stale;
    })
    .catch(() => false)
    .finally(() => {
      inflight = null;
    }));
}

const trim = (p: string) => (p.length > 1 ? p.replace(/\/+$/, "") : p);
export const cancelWatch = () => {
  window.clearTimeout(watch);
  watch = undefined;
};

export function watchSoftNav(href: string) {
  const target = new URL(href, window.location.href);
  if (target.origin !== window.location.origin) return;
  const here = () => trim(window.location.pathname) + window.location.search,
    from = here();
  if (trim(target.pathname) + target.search === from) return;
  cancelWatch();
  watch = window.setTimeout(() => {
    watch = undefined;
    if (here() === from) window.location.assign(target.href);
  }, WATCHDOG_MS);
}

export function softGo(
  router: { push(href: string): void; replace(href: string): void },
  href: string,
  mode: "push" | "replace" = "push",
) {
  const go = () => {
    if (stale) mode === "replace" ? window.location.replace(href) : window.location.assign(href);
    else {
      watchSoftNav(href);
      router[mode](href);
    }
  };
  if (inflight) inflight.then(go);
  else go();
}
