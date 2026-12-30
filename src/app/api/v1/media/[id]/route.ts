import { apiError } from "@/lib/api-error";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { getAuthorizedMedia } from "@/features/media/media-service";

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }

  const { id } = await context.params;
  const media = await getAuthorizedMedia({ user, id });
  if (!media) {
    return apiError("NOT_FOUND");
  }

  const bodyBytes = new Uint8Array(media.bytes.buffer, media.bytes.byteOffset, media.bytes.byteLength);
  return new Response(bodyBytes.slice(), {
    status: 200,
    headers: {
      "Content-Type": media.asset.mimeType,
      "Content-Length": String(media.bytes.byteLength),
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "private, no-store",
    },
  });
}
