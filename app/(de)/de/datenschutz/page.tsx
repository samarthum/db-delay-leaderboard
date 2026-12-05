import { privacyMetadata } from "@/lib/seo";
import { PrivacyPage } from "@/components/pages/PrivacyPage";
import { privacyMode } from "@/lib/privacy";

export const metadata = privacyMetadata("de", privacyMode() === "live");

export default function Page() {
  return <PrivacyPage lang="de" />;
}
