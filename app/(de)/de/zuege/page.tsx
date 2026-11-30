import type { Metadata } from "next";
import { getAllTrainSlugs } from "@/lib/data";
import { trainsIndexMetadata } from "@/lib/seo";
import { TrainsPage } from "@/components/pages/TrainsPage";

export const metadata: Metadata = trainsIndexMetadata(getAllTrainSlugs().length, "de");

export default function Page() {
  return <TrainsPage lang="de" />;
}
