"use client";

import { pageview } from "@vercel/analytics";
import type { ReactNode } from "react";

// Outbound link that counts its clicks. Vercel Hobby has no custom events, so a click is logged as a virtual
// pageview at /out/<name>/<current path>; read it in Web Analytics under Pages, filtered to /out/.
export function OutLink({ href, name, className, children }: { href: string; name: string; className?: string; children: ReactNode }) {
  return (
    <a
      className={className}
      href={href}
      rel="nofollow noopener"
      target="_blank"
      onClick={() => {
        const path = `/out/${name}${location.pathname.replace(/\/$/, "")}`;
        pageview({ route: `/out/${name}/[page]`, path });
      }}
    >
      {children}
    </a>
  );
}
