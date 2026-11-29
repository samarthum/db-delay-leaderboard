import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StationPage } from "@/components/pages/StationPage";
import { stationMetadata } from "@/lib/seo";
import { getAllStationSlugs, getStationBySlug } from "@/lib/stations";

export const dynamicParams = false;

export function generateStaticParams() {
  return getAllStationSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const st = getStationBySlug((await params).slug);
  return st ? stationMetadata(st, "en") : {};
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const st = getStationBySlug((await params).slug);
  if (!st) notFound();
  return <StationPage st={st} lang="en" />;
}
