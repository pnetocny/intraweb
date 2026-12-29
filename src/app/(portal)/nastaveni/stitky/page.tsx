import { redirect } from "next/navigation";
import { requireSettingsAdmin } from "@/lib/portal-access";

export const instant = false;

export default async function TagsSettingsRedirectPage() {
  await requireSettingsAdmin();
  redirect("/sprava/stitky");
}
