const SECRET_ENV_KEYS = [
  "GIRITON_API_TOKEN",
  "SLACK_WEBHOOK_MANDATORY_NEWS",
  "SLACK_WEBHOOK_MERCH_ORDER",
  "SLACK_WEBHOOK_FORM_SUBMISSION",
  "CALENDAR_GOOGLE_PRIVATE_KEY",
  "CALENDAR_ICS_URL",
  "ADFS_CLIENT_SECRET",
  "AUTH_SECRET",
  "GEMINI_API_KEY",
] as const;

export function sanitizeIntegrationText(value: string): string {
  let sanitized = value;
  for (const key of SECRET_ENV_KEYS) {
    const secret = process.env[key];
    if (secret && secret.length >= 4) {
      sanitized = sanitized.split(secret).join("[skryto]");
    }
  }
  sanitized = sanitized.replace(/https?:\/\/hooks\.slack\.com\/\S+/gi, "[webhook]");
  sanitized = sanitized.replace(/Bearer\s+\S+/gi, "Bearer [skryto]");
  sanitized = sanitized.replace(/-----BEGIN [A-Z ]+-----[\s\S]*?-----END [A-Z ]+-----/g, "[klic]");
  return sanitized.slice(0, 500);
}

export function sanitizeIntegrationError(error: unknown): string {
  if (error instanceof Error && error.message) {
    return sanitizeIntegrationText(error.message);
  }
  if (typeof error === "string") {
    return sanitizeIntegrationText(error);
  }
  return "Neznámá chyba integrace.";
}
