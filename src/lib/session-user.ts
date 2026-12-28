import { headers } from "next/headers";
import { getCurrentUser, type CurrentUser } from "@/lib/current-user";

export async function getCurrentUserFromCookies(): Promise<CurrentUser | null> {
  const headerStore = await headers();
  const cookieHeader = headerStore.get("cookie") ?? "";
  const authorization = headerStore.get("authorization");

  const requestHeaders = new Headers();
  if (cookieHeader) {
    requestHeaders.set("cookie", cookieHeader);
  }
  if (authorization) {
    requestHeaders.set("authorization", authorization);
  }

  const req = new Request("http://intraweb.local/internal-session", {
    headers: requestHeaders,
  });
  return getCurrentUser(req);
}
