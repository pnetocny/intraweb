export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { requireContentImportAccess } from "@/lib/portal-access";
import { loadImportContext } from "@/features/import/import-analyzer";
import { ContentImportWizard } from "@/features/import/ContentImportWizard";
import { getGeminiMode } from "@/lib/adapters/gemini";

export default async function ManageImportPage() {
  const user = await requireContentImportAccess();
  const context = await loadImportContext(user);
  let geminiMode: "mock" | "live" = "mock";
  try {
    geminiMode = getGeminiMode();
  } catch {
    geminiMode = "mock";
  }

  return (
    <div>
      <PageHeader
        title="Import obsahu"
        description="Vložte text ze starého intranetu — AI navrhne rozdělení na stránky, podstránky a aktuality, prověří odkazy na Google Disk/Docs a vše bezpečně uloží jako koncepty."
      />
      <ContentImportWizard
        initialPages={context.pages}
        initialCategories={context.categories}
        initialCapabilities={context.capabilities}
        initialGeminiMode={geminiMode}
      />
    </div>
  );
}
