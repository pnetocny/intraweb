import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { apiError } from "@/lib/api-error";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { getAuthorizedMediaFile } from "@/features/media/media-service";
import { parseByteRange } from "@/lib/media-uploads";

function streamFileWeb(resolvedPath: string, options?: { start: number; end: number }): ReadableStream<Uint8Array> {
  const nodeStream = createReadStream(/* turbopackIgnore: true */ resolvedPath, options);
  return Readable.toWeb(nodeStream) as unknown as ReadableStream<Uint8Array>;
}

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }

  const { id } = await context.params;
  const media = await getAuthorizedMediaFile({ user, id });
  if (!media) {
    return apiError("NOT_FOUND");
  }

  const baseHeaders: Record<string, string> = {
    "Content-Type": media.asset.mimeType,
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Cache-Control": "private, no-store",
  };

  if (media.asset.kind === "VIDEO") {
    baseHeaders["Accept-Ranges"] = "bytes";
    const rangeHeader = req.headers.get("range");
    if (rangeHeader) {
      const parsed = parseByteRange(rangeHeader, media.fileSize);
      if (!parsed.ok) {
        return new Response(null, {
          status: 416,
          headers: {
            "Content-Range": `bytes */${media.fileSize}`,
            "Accept-Ranges": "bytes",
            "Content-Security-Policy": "default-src 'none'; sandbox",
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
          },
        });
      }
      const chunkLength = parsed.end - parsed.start + 1;
      return new Response(streamFileWeb(media.resolvedPath, { start: parsed.start, end: parsed.end }), {
        status: 206,
        headers: {
          ...baseHeaders,
          "Content-Range": `bytes ${parsed.start}-${parsed.end}/${media.fileSize}`,
          "Content-Length": String(chunkLength),
        },
      });
    }
  }

  return new Response(streamFileWeb(media.resolvedPath), {
    status: 200,
    headers: {
      ...baseHeaders,
      "Content-Length": String(media.fileSize),
    },
  });
}
