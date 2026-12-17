import { Moderation } from "@/components/templates/Moderation/Moderation";
import { NotFoundPage } from "@/pages/NotFoundPage";

export function ModerationPage() {
  return <Moderation notFound={<NotFoundPage seoNoIndex />} />;
}
