import { apiError } from "@/lib/api-error";

export async function readJsonBody(req: Request): Promise<unknown | Response> {
  try {
    return await req.json();
  } catch {
    return apiError("VALIDATION_ERROR", {
      details: [{ field: "body", issue: "invalid_json" }],
    });
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
