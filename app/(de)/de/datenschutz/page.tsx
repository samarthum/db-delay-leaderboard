import { privacyMetadata } from "@/lib/seo";
import { PrivacyPage } from "@/components/pages/PrivacyPage";
import { PRIVACY_PUBLISHED } from "@/lib/privacy";

export const metadata = privacyMetadata("de", PRIVACY_PUBLISHED);

export default function Page() {
  return <PrivacyPage lang="de" />;
}
