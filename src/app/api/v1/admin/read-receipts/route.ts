import { apiSuccess } from "@/lib/api-error";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { requireAdmin } from "@/lib/require-editor";
import { loadMandatoryReadReport } from "@/features/admin/read-receipt-report";

export async function GET(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }
  const admin = requireAdmin(user);
  if (isErrorResponse(admin)) {
    return admin;
  }

  const url = new URL(req.url);
  const articleId = url.searchParams.get("articleId") ?? undefined;
  const group = url.searchParams.get("group") ?? "";
  const report = await loadMandatoryReadReport(articleId);
  const users = group
    ? report.users.filter((item) =>
        item.groups.some((membership) => `${membership.group.category}:${membership.group.code}` === group),
      )
    : report.users;

  return apiSuccess({
    data: {
      articles: report.articles,
      users: users.map((item) => ({
        id: item.id,
        name: item.name,
        email: item.email,
        groups: item.groups.map((membership) => membership.group),
      })),
      receipts: report.receipts,
    },
  });
}
