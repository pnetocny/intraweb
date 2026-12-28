export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { ChatConversation } from "@/features/chatbot/ChatConversation";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { isGeminiMockMode } from "@/lib/adapters/gemini";
import { Badge } from "@/components/ui/badge";
import { GEMINI_MOCK_LABEL } from "@/lib/adapters/gemini";

export default async function AssistantPage() {
  await requirePortalUser();
  await requireEnabledModule("chatbot");
  const mock = isGeminiMockMode();
  return (
    <div>
      <PageHeader
        title="AI Chatbot"
        description="Celostránkový asistent odpovídá jen z publikovaného obsahu ve vaší audience."
      />
      {mock ? (
        <div className="mb-4">
          <Badge variant="outline" className="border-[var(--status-warning)] text-[var(--status-warning)]">
            {GEMINI_MOCK_LABEL}
          </Badge>
        </div>
      ) : null}
      <p className="mb-4 text-[length:14px] leading-5 text-[var(--text-muted)]">
        Statické stránky a formuláře do indexu RAG v této fázi nepatří.
      </p>
      <ChatConversation />
    </div>
  );
}
