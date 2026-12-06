import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CommuteRoutePage } from "@/components/pages/CommutePage";
import { getCommuteRoute, getCommuteSlugs } from "@/lib/commute";
import { commuteRouteMetadata } from "@/lib/seo";

type Params = { slug: string };

export const dynamicParams = false;

export function generateStaticParams(): Params[] {
  return getCommuteSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const r = getCommuteRoute(slug);
  if (!r) notFound();
  return commuteRouteMetadata(r, "de");
}

export default async function Page({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  if (!getCommuteRoute(slug)) notFound();
  return <CommuteRoutePage slug={slug} lang="de" />;
}
