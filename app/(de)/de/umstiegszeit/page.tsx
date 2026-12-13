import { transferMetadata } from "@/lib/seo";
import { TransferPage } from "@/components/pages/TransferPage";

export const metadata = transferMetadata("de");

export default function Page() {
  return <TransferPage lang="de" />;
}
