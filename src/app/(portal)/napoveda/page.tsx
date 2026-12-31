export const instant = false;

import { PageHeader } from "@/components/shared/PageHeader";
import { SectionHeroBanner } from "@/components/shared/SectionHeroBanner";
import { HelpCenter, type EditorPermissionSummary } from "@/features/help/HelpCenter";
import { buildHelpSectionsForUser } from "@/features/help/help-content";
import { requirePortalUser } from "@/lib/portal-access";
import { listEnabledModules } from "@/lib/modules";
import { getMaxUploadMb } from "@/lib/uploads";

const EDITOR_MODULE_LABELS: Record<string, string> = {
  news: "Aktuality a ankety",
  pages: "Stránky",
  documents: "Dokumenty",
  forms: "Formuláře",
  people: "Lidé",
  attendance: "Docházka",
  calendar: "Kalendář",
  merch: "Merch",
  dashboard: "Rychlé odkazy",
};

function summarizeEditorPermissions(
  permissions: Array<{
    moduleKey: string;
    canView: boolean;
    canCreate: boolean;
    canEdit: boolean;
    canPublish: boolean;
    canDelete: boolean;
    canManage: boolean;
    canMarkMandatory?: boolean;
    canViewReceipts?: boolean;
  }>,
): EditorPermissionSummary[] {
  const summaries: EditorPermissionSummary[] = [];
  for (const row of permissions) {
    const actions: string[] = [];
    if (row.canView) actions.push("zobrazit");
    if (row.canCreate) actions.push("vytvořit");
    if (row.canEdit) actions.push("upravit");
    if (row.canPublish) actions.push("publikovat");
    if (row.canDelete) actions.push("smazat");
    if (row.canManage) actions.push("spravovat");
    if (row.canMarkMandatory) actions.push("povinné čtení");
    if (row.canViewReceipts) actions.push("přehled potvrzení");
    if (actions.length === 0) {
      continue;
    }
    summaries.push({
      moduleLabel: EDITOR_MODULE_LABELS[row.moduleKey] ?? row.moduleKey,
      actions,
    });
  }
  return summaries;
}

export default async function HelpPage() {
  const user = await requirePortalUser();
  const enabledModules = await listEnabledModules();
  const maxUploadMb = getMaxUploadMb();
  const { sections, faq } = buildHelpSectionsForUser({
    role: user.role,
    enabledModules,
    maxUploadMb,
  });
  const editorSummaries =
    user.role === "EDITOR" ? summarizeEditorPermissions(user.editorPermissions ?? []) : [];

  return (
    <div className="min-w-0">
      <SectionHeroBanner sectionKey="help" />
      <PageHeader
        title="Nápověda"
        description="Průvodce používáním intranetu přizpůsobený vaší roli a zapnutým modulům."
      />
      <HelpCenter role={user.role} sections={sections} faq={faq} editorSummaries={editorSummaries} />
    </div>
  );
}
