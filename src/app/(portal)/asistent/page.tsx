export const instant = false;

import { ShellPage } from "@/components/shared/ShellPage";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";

export default async function AssistantPage() {
  await requirePortalUser();
  await requireEnabledModule("chatbot");
  return (
    <ShellPage
      title="AI Chatbot"
      description="Celostránkový asistent intrawebu."
      emptyTitle="Asistent je připraven"
      emptyDescription="Konverzace se zobrazí zde. Zatím nemáte žádnou historii chatu."
    />
  );
}
