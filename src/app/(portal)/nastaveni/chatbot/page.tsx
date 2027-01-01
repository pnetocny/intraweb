export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { ChatbotSettingsForm } from "@/features/admin/ChatbotSettingsForm";
import { requireSettingsAdmin } from "@/lib/portal-access";
import { getChatbotSettings } from "@/lib/chatbot-settings";
import { CORE_SYSTEM_PROMPT } from "@/lib/rag/prompt";

export default async function ChatbotSettingsPage() {
  await requireSettingsAdmin();
  const initial = await getChatbotSettings();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="AI Chatbot"
        description="Správa vlastních instrukcí asistenta (skill). Neměnné bezpečnostní jádro, ABAC oprávnění a lokální PII filtr zůstávají vždy aktivní."
      />
      <ChatbotSettingsForm initial={initial} corePromptPreview={CORE_SYSTEM_PROMPT} />
    </div>
  );
}
