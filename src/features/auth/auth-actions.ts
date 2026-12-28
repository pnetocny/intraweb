"use server";

import { signIn, signOut } from "@/lib/auth";
import { isDevAuthEnabled } from "@/lib/auth-mode";
import { getDevIdentity } from "@/lib/dev-identities";

export async function switchDevIdentityAction(identityKey: string, redirectTo: string): Promise<void> {
  if (!isDevAuthEnabled()) {
    throw new Error("DEV přepínač identit není dostupný.");
  }
  const identity = getDevIdentity(identityKey);
  if (!identity) {
    throw new Error("Neznámá testovací identita.");
  }
  await signIn("dev-identity", {
    identity: identity.key,
    redirectTo,
  });
}

export async function signOutAction(): Promise<void> {
  await signOut({ redirectTo: "/prihlaseni" });
}
