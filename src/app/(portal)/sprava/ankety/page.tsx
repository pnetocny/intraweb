export const instant = false;

import { redirect } from "next/navigation";
import { requireManagementAccess } from "@/lib/portal-access";

export default async function LegacyManagePollsPage() {
  await requireManagementAccess("news");
  redirect("/sprava/aktuality?ankety=1");
}
