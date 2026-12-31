import { apiError, NO_STORE_CACHE } from "@/lib/api-error";
import { isErrorResponse, requireModule, requireUser } from "@/lib/require-user";
import { buildPollResultsCsv, getManagedPollResults } from "@/features/polls/poll-service";
import { slugifyTitle } from "@/lib/slug";

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const moduleCheck = await requireModule("news");
  if (isErrorResponse(moduleCheck)) {
    return moduleCheck;
  }

  const { id } = await context.params;
  const result = await getManagedPollResults(user, id);
  if (!result.ok) {
    return apiError(result.code);
  }

  const csv = buildPollResultsCsv(result.results);
  const fileSlug = slugifyTitle(result.results.title).slice(0, 60) || "anketa";
  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="anketa-${fileSlug}.csv"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": NO_STORE_CACHE,
    },
  });
}
