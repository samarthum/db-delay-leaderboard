import type { Metadata } from "next";
import { monthsIndexMetadata } from "@/lib/seo";
import { MonthsPage } from "@/components/pages/MonthsPage";

export const metadata: Metadata = monthsIndexMetadata("de");

export default function Page() {
  return <MonthsPage lang="de" />;
}
