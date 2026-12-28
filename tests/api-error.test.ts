import { describe, expect, it } from "vitest";
import { apiError } from "@/lib/api-error";

describe("jednotný JSON error formát", () => {
  it("vrací code, message, details a requestId", async () => {
    const response = apiError("UNAUTHENTICATED");
    expect(response.status).toBe(401);
    const body = (await response.json()) as {
      error: { code: string; message: string; details: unknown[]; requestId: string };
    };
    expect(body.error.code).toBe("UNAUTHENTICATED");
    expect(body.error.message.length).toBeGreaterThan(0);
    expect(Array.isArray(body.error.details)).toBe(true);
    expect(body.error.requestId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });
});
