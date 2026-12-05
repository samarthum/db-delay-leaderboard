import type { Metadata } from "next";
import { flixtrainMetadata } from "@/lib/seo";
import { FlixTrainPage } from "@/components/pages/FlixTrainPage";

export const metadata: Metadata = flixtrainMetadata("en");

export default function Page() {
  return <FlixTrainPage lang="en" />;
}
