import { apiError, apiSuccess, NO_STORE_CACHE } from "@/lib/api-error";
import { readJsonBody } from "@/lib/json-body";
import { isErrorResponse, requireUser } from "@/lib/require-user";
import { isModuleEnabled } from "@/lib/modules";
import { canAccessContentImport } from "@/lib/permissions";
import { getMaxUploadBytes } from "@/lib/uploads";
import { CommitImportRequestSchema } from "@/features/import/import-schema";
import {
  commitImportBatch,
  type ImportAttachmentUpload,
} from "@/features/import/import-commit";

const MAX_ATTACHMENTS_PER_BATCH = 10;

async function parseCommitRequest(
  req: Request,
): Promise<
  | { ok: true; rawPayload: unknown; attachments: ImportAttachmentUpload[] }
  | { ok: false; response: Response }
> {
  const contentType = req.headers.get("content-type")?.toLowerCase() ?? "";
  if (contentType.includes("multipart/form-data")) {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return {
        ok: false,
        response: apiError("VALIDATION_ERROR", {
          details: [{ field: "body", issue: "invalid_form_data" }],
        }),
      };
    }

    const rawPayloadField = form.get("payload");
    if (typeof rawPayloadField !== "string" || !rawPayloadField.trim()) {
      return {
        ok: false,
        response: apiError("VALIDATION_ERROR", {
          details: [{ field: "payload", issue: "required" }],
        }),
      };
    }

    let rawPayload: unknown;
    try {
      rawPayload = JSON.parse(rawPayloadField);
    } catch {
      return {
        ok: false,
        response: apiError("VALIDATION_ERROR", {
          details: [{ field: "payload", issue: "invalid_json" }],
        }),
      };
    }

    const rawFiles = form.getAll("attachments");
    const files = rawFiles.filter((entry): entry is File => entry instanceof File);
    if (files.length > MAX_ATTACHMENTS_PER_BATCH) {
      return {
        ok: false,
        response: apiError("VALIDATION_ERROR", {
          message: `Najednou lze nahrát nejvýše ${MAX_ATTACHMENTS_PER_BATCH} příloh.`,
          details: [{ field: "attachments", issue: "too_many_files" }],
        }),
      };
    }

    const maxBytes = getMaxUploadBytes();
    const attachments: ImportAttachmentUpload[] = [];
    for (let index = 0; index < files.length; index += 1) {
      const file = files[index]!;
      if (file.size > maxBytes) {
        return {
          ok: false,
          response: apiError("VALIDATION_ERROR", {
            message: `Příloha „${file.name}“ překračuje maximální povolenou velikost.`,
            details: [{ field: `attachments.${index}`, issue: "file_too_large" }],
          }),
        };
      }
      attachments.push({
        fileName: file.name,
        mimeType: file.type,
        bytes: new Uint8Array(await file.arrayBuffer()),
      });
    }

    return { ok: true, rawPayload, attachments };
  }

  const jsonBody = await readJsonBody(req);
  if (jsonBody instanceof Response) {
    return { ok: false, response: jsonBody };
  }
  return { ok: true, rawPayload: jsonBody, attachments: [] };
}

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (isErrorResponse(user)) {
    return user;
  }

  const newsEnabled = await isModuleEnabled("news");
  if (!canAccessContentImport(user, newsEnabled)) {
    return apiError("FORBIDDEN");
  }

  const parsedInput = await parseCommitRequest(req);
  if (!parsedInput.ok) {
    return parsedInput.response;
  }

  const validated = CommitImportRequestSchema.safeParse(parsedInput.rawPayload);
  if (!validated.success) {
    return apiError("VALIDATION_ERROR", {
      message: validated.error.issues[0]?.message ?? "Neplatná data pro uložení importu.",
      details: validated.error.issues.map((issue) => ({
        field: issue.path.join(".") || "body",
        issue: issue.code,
      })),
    });
  }

  const outcome = await commitImportBatch({
    user,
    request: validated.data,
    attachments: parsedInput.attachments,
  });

  if (!outcome.ok) {
    return apiError(outcome.error.code, {
      message: outcome.error.message,
      details: outcome.error.details,
    });
  }

  return apiSuccess({ data: outcome.data }, { status: 201, cacheControl: NO_STORE_CACHE });
}
