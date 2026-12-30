function parseProtocol(raw: string | undefined): "https:" | "http:" | null {
  const value = raw?.trim();
  if (!value) {
    return null;
  }
  try {
    const protocol = new URL(value).protocol;
    return protocol === "https:" || protocol === "http:" ? protocol : null;
  } catch {
    return null;
  }
}

export function isHttpsRequest(req?: { url?: string; headers?: Headers }): boolean {
  const forwardedProto = req?.headers?.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (forwardedProto === "https") {
    return true;
  }
  if (req?.url) {
    try {
      if (new URL(req.url).protocol === "https:") {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

export function usesSecureSessionCookie(req?: { url?: string; headers?: Headers }): boolean {
  const authProto = parseProtocol(process.env.AUTH_URL);
  if (authProto === "https:") {
    return true;
  }
  if (isHttpsRequest(req)) {
    return true;
  }
  if (authProto === "http:") {
    return false;
  }
  const appProto = parseProtocol(process.env.APP_URL);
  if (appProto === "https:") {
    return true;
  }
  if (appProto === "http:") {
    return false;
  }
  return process.env.NODE_ENV === "production";
}

export function sessionCookieName(req?: { url?: string; headers?: Headers }): string {
  return usesSecureSessionCookie(req) ? "__Secure-authjs.session-token" : "authjs.session-token";
}
