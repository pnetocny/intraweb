export const instant = false;

import { redirect } from "next/navigation";
import { requireSettingsAdmin } from "@/lib/portal-access";

export default async function SettingsIndexPage() {
  await requireSettingsAdmin();
  redirect("/nastaveni/moduly");
}
