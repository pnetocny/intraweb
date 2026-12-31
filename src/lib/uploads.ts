import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export const ALLOWED_UPLOADS = {
  ".pdf": ["application/pdf"],
  ".docx": ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  ".xlsx": ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  ".txt": ["text/plain"],
} as const;

export type AllowedExtension = keyof typeof ALLOWED_UPLOADS;

export type UploadValidationError = {
  field: string;
  issue: string;
};

export function getUploadDir(): string {
  const configured = process.env.UPLOAD_DIR?.trim() || "./uploads";
  return path.resolve(/* turbopackIgnore: true */ configured);
}

export function getMaxUploadBytes(): number {
  const raw = Number(process.env.MAX_UPLOAD_MB ?? "25");
  const megabytes = Number.isFinite(raw) && raw > 0 ? raw : 25;
  return Math.floor(megabytes * 1024 * 1024);
}

export function getMaxUploadMb(): number {
  const mb = getMaxUploadBytes() / (1024 * 1024);
  return Math.max(1, Math.round(mb * 10) / 10);
}

export function extensionOf(fileName: string): string {
  const base = path.basename(fileName).toLowerCase();
  const index = base.lastIndexOf(".");
  if (index <= 0 || index === base.length - 1) {
    return "";
  }
  return base.slice(index);
}

export function isAllowedExtension(extension: string): extension is AllowedExtension {
  return extension in ALLOWED_UPLOADS;
}

function looksLikePdf(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
}

function looksLikeZip(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

function looksLikeText(bytes: Uint8Array): boolean {
  const sample = bytes.subarray(0, Math.min(bytes.length, 512));
  return !sample.includes(0);
}

export function validateUploadFile(input: {
  originalName: string;
  mimeType: string;
  bytes: Uint8Array;
}): { ok: true; extension: AllowedExtension; mimeType: string } | { ok: false; errors: UploadValidationError[] } {
  const errors: UploadValidationError[] = [];
  const extension = extensionOf(input.originalName);
  if (!isAllowedExtension(extension)) {
    errors.push({ field: "file", issue: "unsupported_extension" });
  }

  const maxBytes = getMaxUploadBytes();
  if (input.bytes.byteLength === 0) {
    errors.push({ field: "file", issue: "empty_file" });
  }
  if (input.bytes.byteLength > maxBytes) {
    errors.push({ field: "file", issue: "file_too_large" });
  }

  if (isAllowedExtension(extension)) {
    const allowedMimes: readonly string[] = ALLOWED_UPLOADS[extension];
    const mime = input.mimeType.trim().toLowerCase() || "application/octet-stream";
    const mimeOk =
      allowedMimes.includes(mime) ||
      (extension === ".txt" && (mime === "application/octet-stream" || mime === "text/plain; charset=utf-8"));
    if (!mimeOk) {
      errors.push({ field: "file", issue: "unsupported_mime" });
    }

    if (extension === ".pdf" && !looksLikePdf(input.bytes)) {
      errors.push({ field: "file", issue: "content_mismatch" });
    }
    if ((extension === ".docx" || extension === ".xlsx") && !looksLikeZip(input.bytes)) {
      errors.push({ field: "file", issue: "content_mismatch" });
    }
    if (extension === ".txt" && !looksLikeText(input.bytes)) {
      errors.push({ field: "file", issue: "content_mismatch" });
    }
  }

  if (errors.length > 0 || !isAllowedExtension(extension)) {
    return { ok: false, errors };
  }

  const canonicalMime = ALLOWED_UPLOADS[extension][0];
  return { ok: true, extension, mimeType: canonicalMime };
}

export function buildStorageFileName(extension: AllowedExtension): string {
  return `${randomUUID()}${extension}`;
}

export function isPathInsidePublicDir(resolvedPath: string): boolean {
  const publicDir = path.resolve(process.cwd(), "public");
  const relative = path.relative(publicDir, resolvedPath);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

export function resolveStoredFilePath(storagePath: string): string | null {
  if (!storagePath || storagePath.includes("\0")) {
    return null;
  }
  const normalized = storagePath.replace(/\\/g, "/");
  if (normalized.includes("..") || path.isAbsolute(normalized) || normalized.includes("/")) {
    return null;
  }
  if (!/^[0-9a-f-]{36}\.(pdf|docx|xlsx|txt)$/i.test(normalized)) {
    return null;
  }

  const uploadDir = getUploadDir();
  const resolved = path.resolve(uploadDir, normalized);
  const relative = path.relative(uploadDir, resolved);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    return null;
  }
  if (isPathInsidePublicDir(resolved)) {
    return null;
  }
  return resolved;
}

export async function saveUploadBytes(storagePath: string, bytes: Uint8Array): Promise<void> {
  const resolved = resolveStoredFilePath(storagePath);
  if (!resolved) {
    throw new Error("Neplatná cesta úložiště.");
  }
  await mkdir(/* turbopackIgnore: true */ getUploadDir(), { recursive: true });
  await writeFile(/* turbopackIgnore: true */ resolved, bytes);
}

export async function readStoredFile(storagePath: string): Promise<Buffer | null> {
  const resolved = resolveStoredFilePath(storagePath);
  if (!resolved) {
    return null;
  }
  try {
    return await readFile(/* turbopackIgnore: true */ resolved);
  } catch {
    return null;
  }
}

export async function deleteStoredFile(storagePath: string): Promise<boolean> {
  const resolved = resolveStoredFilePath(storagePath);
  if (!resolved) {
    return false;
  }
  try {
    await unlink(/* turbopackIgnore: true */ resolved);
    return true;
  } catch {
    return false;
  }
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}
