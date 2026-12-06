import type { Metadata } from "next";
import { ClaimFormPage } from "@/components/pages/ClaimFormPage";
import { claimFormMetadata } from "@/lib/seo";

export const metadata: Metadata = claimFormMetadata("en");

export default function Page() {
  return <ClaimFormPage lang="en" />;
}
