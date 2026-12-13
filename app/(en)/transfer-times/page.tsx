import { transferMetadata } from "@/lib/seo";
import { TransferPage } from "@/components/pages/TransferPage";

export const metadata = transferMetadata("en");

export default function Page() {
  return <TransferPage lang="en" />;
}
