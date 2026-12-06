import { commuteMetadata } from "@/lib/seo";
import { CommutePage } from "@/components/pages/CommutePage";

export const metadata = commuteMetadata("de");

export default function Page() {
  return <CommutePage lang="de" />;
}
