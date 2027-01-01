export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { SectionHeroBanner } from "@/components/shared/SectionHeroBanner";
import { ErrorState } from "@/components/shared/ErrorState";
import { ChatConversation } from "@/features/chatbot/ChatConversation";
import { requireEnabledModule, requirePortalUser } from "@/lib/portal-access";
import { formatGeminiErrorCzech, GEMINI_MOCK_LABEL, isGeminiMockMode } from "@/lib/adapters/gemini";
import { Badge } from "@/components/ui/badge";

export default async function AssistantPage() {
  const user = await requirePortalUser();
  await requireEnabledModule("chatbot");

  let mock = false;
  let configError: string | null = null;
  try {
    mock = isGeminiMockMode();
  } catch (error) {
    configError = formatGeminiErrorCzech(error);
  }

  return (
    <div className="min-w-0">
      <SectionHeroBanner sectionKey="chatbot" />
      <PageHeader
        title="AI Chatbot"
        description="Odpovídá z publikovaných aktualit, dokumentů a statických stránek ve vaší audienci. Formuláře do RAG nepatří."
        actions={
          mock ? (
            <Badge variant="outline" className="border-[var(--status-warning)] text-[var(--status-warning)]">
              {GEMINI_MOCK_LABEL}
            </Badge>
          ) : undefined
        }
      />
      {configError ? <ErrorState message={configError} /> : <ChatConversation userId={user.id} />}
    </div>
  );
}
