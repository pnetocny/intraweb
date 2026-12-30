function safeHttpsOrigin(raw: string | undefined): string | null {
  const value = raw?.trim();
  if (!value) {
    return null;
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" ? parsed.origin : null;
  } catch {
    return null;
  }
}

export const BASE_SECURITY_HEADERS: ReadonlyArray<{ key: string; value: string }> = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
];

export const HSTS_HEADER = {
  key: "Strict-Transport-Security",
  value: "max-age=31536000; includeSubDomains",
} as const;

export function isSandboxBinaryPath(pathname: string): boolean {
  return (
    pathname.startsWith("/api/v1/media/") ||
    /^\/api\/v1\/merch\/products\/[^/]+\/image$/.test(pathname) ||
    /^\/api\/v1\/merch\/products\/[^/]+\/images\/[^/]+$/.test(pathname)
  );
}

export function buildContentSecurityPolicy(): string {
  const isDev = process.env.NODE_ENV !== "production";
  const scriptSources = ["'self'", "'unsafe-inline'"];
  if (isDev) {
    scriptSources.push("'unsafe-eval'");
  }
  const connectSources = ["'self'"];
  if (isDev) {
    connectSources.push("ws:", "wss:");
  }
  const formActions = ["'self'"];
  const adfsOrigin = safeHttpsOrigin(process.env.ADFS_ISSUER);
  if (adfsOrigin) {
    formActions.push(adfsOrigin);
  }
  return [
    "default-src 'self'",
    `script-src ${scriptSources.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${connectSources.join(" ")}`,
    "media-src 'self' blob:",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    `form-action ${formActions.join(" ")}`,
    "frame-ancestors 'none'",
  ].join("; ");
}
