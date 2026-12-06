import { commuteMetadata } from "@/lib/seo";
import { CommutePage } from "@/components/pages/CommutePage";

export const metadata = commuteMetadata("en");

export default function Page() {
  return <CommutePage lang="en" />;
}
