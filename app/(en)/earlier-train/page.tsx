import { earlierMetadata } from "@/lib/seo";
import { ArrivePage } from "@/components/pages/ArrivePage";

export const metadata = earlierMetadata("en");

export default function Page() {
  return <ArrivePage lang="en" earlier />;
}
