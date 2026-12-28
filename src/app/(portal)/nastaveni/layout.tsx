import type { ReactNode } from "react";
import { requireSettingsAdmin } from "@/lib/portal-access";

export const instant = false;

export default async function SettingsLayout({ children }: { children: ReactNode }) {
  await requireSettingsAdmin();
  return children;
}
