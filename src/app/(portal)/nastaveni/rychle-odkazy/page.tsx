export const instant = false;

import { redirect } from "next/navigation";

export default function LegacyQuickLinksSettingsPage() {
  redirect("/sprava/rychle-odkazy");
}
