export type AuthMode = "DEV" | "ADFS";

export function getAuthMode(): AuthMode {
  const mode = process.env.AUTH_MODE;
  if (mode === "DEV" || mode === "ADFS") {
    return mode;
  }
  throw new Error("AUTH_MODE musí být DEV nebo ADFS.");
}

export function isDevAuthEnabled(): boolean {
  if (process.env.NODE_ENV === "production") {
    return false;
  }
  return process.env.AUTH_MODE === "DEV";
}

export function assertDevAuthAllowed(): void {
  if (!isDevAuthEnabled()) {
    throw new Error("DEV přihlášení je dostupné jen při AUTH_MODE=DEV mimo produkci.");
  }
}
