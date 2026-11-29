import type { Metadata } from "next";
import { getMonthReport, getMonthSlugs } from "@/lib/months";
import { monthMetadata } from "@/lib/seo";
import { MonthPage } from "@/components/pages/MonthPage";

type Params = { slug: string };

export const dynamicParams = false;

export function generateStaticParams(): Params[] {
  return getMonthSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  return monthMetadata(getMonthReport(slug), "en");
}

export default async function Page({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  return <MonthPage report={getMonthReport(slug)} lang="en" />;
}
