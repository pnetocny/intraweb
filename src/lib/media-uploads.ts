import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { getMaxUploadBytes, getUploadDir, sha256Hex } from "@/lib/uploads";

export const ALLOWED_MEDIA_IMAGES = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
} as const;

export type AllowedMediaExtension = keyof typeof ALLOWED_MEDIA_IMAGES;

export type MediaValidationError = {
  field: string;
  issue: string;
};

const MAX_INLINE_IMAGE_MB_DEFAULT = 10;

export function getMaxMediaUploadBytes(): number {
  const globalMax = getMaxUploadBytes();
  const configuredRaw = Number(process.env.MAX_MEDIA_UPLOAD_MB ?? String(MAX_INLINE_IMAGE_MB_DEFAULT));
  const configuredBytes =
    Number.isFinite(configuredRaw) && configuredRaw > 0
      ? Math.floor(configuredRaw * 1024 * 1024)
      : MAX_INLINE_IMAGE_MB_DEFAULT * 1024 * 1024;
  return Math.min(globalMax, configuredBytes);
}

function extensionOf(fileName: string): string {
  const base = path.basename(fileName).toLowerCase();
  const index = base.lastIndexOf(".");
  if (index <= 0 || index === base.length - 1) {
    return "";
  }
  return base.slice(index);
}

export function isAllowedMediaExtension(extension: string): extension is AllowedMediaExtension {
  return extension in ALLOWED_MEDIA_IMAGES;
}

function looksLikeJpeg(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

function looksLikePng(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  );
}

function looksLikeWebp(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  );
}

export function validateMediaImage(input: {
  originalName: string;
  mimeType: string;
  bytes: Uint8Array;
  maxBytes?: number;
}): { ok: true; extension: AllowedMediaExtension; mimeType: string } | { ok: false; errors: MediaValidationError[] } {
  const errors: MediaValidationError[] = [];
  const extension = extensionOf(input.originalName);
  if (!isAllowedMediaExtension(extension)) {
    errors.push({ field: "file", issue: "unsupported_extension" });
  }

  const maxBytes = input.maxBytes ?? getMaxMediaUploadBytes();
  if (input.bytes.byteLength === 0) {
    errors.push({ field: "file", issue: "empty_file" });
  }
  if (input.bytes.byteLength > maxBytes) {
    errors.push({ field: "file", issue: "file_too_large" });
  }

  if (isAllowedMediaExtension(extension)) {
    const canonical = ALLOWED_MEDIA_IMAGES[extension];
    const mime = input.mimeType.trim().toLowerCase() || "application/octet-stream";
    const mimeOk = mime === canonical || (canonical === "image/jpeg" && mime === "image/jpg");
    if (!mimeOk) {
      errors.push({ field: "file", issue: "unsupported_mime" });
    }
    if ((extension === ".jpg" || extension === ".jpeg") && !looksLikeJpeg(input.bytes)) {
      errors.push({ field: "file", issue: "content_mismatch" });
    }
    if (extension === ".png" && !looksLikePng(input.bytes)) {
      errors.push({ field: "file", issue: "content_mismatch" });
    }
    if (extension === ".webp" && !looksLikeWebp(input.bytes)) {
      errors.push({ field: "file", issue: "content_mismatch" });
    }
  }

  if (errors.length > 0 || !isAllowedMediaExtension(extension)) {
    return { ok: false, errors };
  }

  return { ok: true, extension, mimeType: ALLOWED_MEDIA_IMAGES[extension] };
}

export function buildMediaStoragePath(extension: AllowedMediaExtension): string {
  const normalizedExt = extension === ".jpeg" ? ".jpg" : extension;
  return `media/${randomUUID()}${normalizedExt}`;
}

export function isPathInsidePublicDir(resolvedPath: string): boolean {
  const publicDir = path.resolve(process.cwd(), "public");
  const relative = path.relative(publicDir, resolvedPath);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

export function resolveMediaStoragePath(storagePath: string): string | null {
  if (!storagePath || storagePath.includes("\0")) {
    return null;
  }
  const normalized = storagePath.replace(/\\/g, "/");
  if (normalized.includes("..") || path.isAbsolute(normalized)) {
    return null;
  }
  if (!/^media\/[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(normalized)) {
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

export async function saveMediaBytes(storagePath: string, bytes: Uint8Array): Promise<string> {
  const resolved = resolveMediaStoragePath(storagePath);
  if (!resolved) {
    throw new Error("Neplatná cesta pro uložení obrázku.");
  }
  await mkdir(/* turbopackIgnore: true */ path.dirname(resolved), { recursive: true });
  await writeFile(/* turbopackIgnore: true */ resolved, bytes);
  return sha256Hex(bytes);
}

export async function readMediaBytes(storagePath: string): Promise<Buffer | null> {
  const resolved = resolveMediaStoragePath(storagePath);
  if (!resolved) {
    return null;
  }
  try {
    return await readFile(/* turbopackIgnore: true */ resolved);
  } catch {
    return null;
  }
}

export async function deleteMediaFile(storagePath: string): Promise<boolean> {
  const resolved = resolveMediaStoragePath(storagePath);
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
