import { randomBytes } from "node:crypto";
import alertsConfig from "./lib/alerts-config.cjs";

// One id per build, shared by the page bundles and /version.txt (lib/deploy.ts compares them to spot a newer deploy).
// Set on process.env so Next's build workers, which load this file again, see the same value.
process.env.GP_BUILD_ID ||= `${Date.now().toString(36)}-${randomBytes(4).toString("hex")}`;

// Delay-alert waitlist (docs/notes/alerts.md): the form flag without the privacy page's controller details or
// without double opt-in stops the build here, before anything is compiled.
const alertProblems = alertsConfig.buildProblems(process.env);
if (alertProblems.length) throw new Error(`Delay-alert waitlist: ${alertProblems.join(" ")} See docs/notes/alerts.md.`);
// Impressum (docs/notes/legal.md): an optional value (phone, KvK number, VAT ID) set to a placeholder stops the build,
// so a bracketed dummy can never go out on the page.
const legalProblems = alertsConfig.legalProblems(process.env);
if (legalProblems.length) throw new Error(`Impressum: ${legalProblems.join(" ")} See docs/notes/legal.md.`);
const alertsForm = process.env.NEXT_PUBLIC_ALERTS_ENABLED === "1";

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  env: { GP_BUILD_ID: process.env.GP_BUILD_ID },
  // One 404 for both languages: each language has its own root layout, so there is no shared layout to hang it on.
  experimental: { globalNotFound: true },
  // With the waitlist off, the form resolves to a stub that renders nothing, so its JS and CSS chunks are not in
  // the module graph and no train page loads them (a plain `flag ? <AlertSignup/> : null` still ships the chunk).
  turbopack: alertsForm ? {} : { resolveAlias: { "@/components/AlertSignup": "./components/AlertSignupOff.tsx" } },
};

export default nextConfig;
