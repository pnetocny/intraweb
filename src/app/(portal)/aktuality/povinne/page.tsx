import { redirect } from "next/navigation";

export const instant = false;

export default function MandatoryNewsRedirectPage() {
  redirect("/aktuality?povinne=1");
}
