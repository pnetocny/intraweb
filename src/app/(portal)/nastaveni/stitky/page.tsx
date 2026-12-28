export const instant = false;

import { ShellPage } from "@/components/shared/ShellPage";
import { requireSettingsAdmin } from "@/lib/portal-access";

export default async function TagsSettingsPage() {
  await requireSettingsAdmin();
  return (
    <ShellPage
      title="Štítky"
      description="Globální štítky a jejich slučování."
      emptyTitle="Žádné štítky"
      emptyDescription="Zatím nejsou založené žádné globální štítky."
    />
  );
}
