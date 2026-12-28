import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { getMaxUploadBytes, getUploadDir } from "@/lib/uploads";

const IMAGE_TYPES = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
} as const;

export type MerchImageExtension = keyof typeof IMAGE_TYPES;

function extensionOf(fileName: string): string {
  const base = path.basename(fileName).toLowerCase();
  const index = base.lastIndexOf(".");
  if (index <= 0 || index === base.length - 1) {
    return "";
  }
  return base.slice(index);
}

export function isMerchImageExtension(extension: string): extension is MerchImageExtension {
  return extension in IMAGE_TYPES;
}

export function merchImageMimeType(storagePath: string): string | null {
  const extension = extensionOf(storagePath);
  return isMerchImageExtension(extension) ? IMAGE_TYPES[extension] : null;
}

export function resolveMerchImagePath(storagePath: string): string | null {
  if (!storagePath || storagePath.includes("\0")) {
    return null;
  }
  const normalized = storagePath.replace(/\\/g, "/");
  if (normalized.includes("..") || path.isAbsolute(normalized) || normalized.includes("/")) {
    return null;
  }
  if (!/^[0-9a-f-]{36}\.(png|jpe?g|webp|gif|svg)$/i.test(normalized)) {
    return null;
  }
  const uploadDir = getUploadDir();
  const resolved = path.resolve(uploadDir, normalized);
  const relative = path.relative(uploadDir, resolved);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    return null;
  }
  return resolved;
}

export function validateMerchImage(input: {
  originalName: string;
  mimeType: string;
  bytes: Uint8Array;
}): { ok: true; extension: MerchImageExtension; mimeType: string } | { ok: false; issue: string } {
  const extension = extensionOf(input.originalName);
  if (!isMerchImageExtension(extension)) {
    return { ok: false, issue: "unsupported_extension" };
  }
  if (input.bytes.byteLength === 0) {
    return { ok: false, issue: "empty_file" };
  }
  if (input.bytes.byteLength > getMaxUploadBytes()) {
    return { ok: false, issue: "file_too_large" };
  }
  const canonical = IMAGE_TYPES[extension];
  const mime = input.mimeType.trim().toLowerCase();
  if (mime && mime !== canonical && mime !== "application/octet-stream") {
    return { ok: false, issue: "unsupported_mime" };
  }
  return { ok: true, extension, mimeType: canonical };
}

export function buildMerchImageFileName(extension: MerchImageExtension): string {
  return `${randomUUID()}${extension === ".jpeg" ? ".jpg" : extension}`;
}

export async function saveMerchImage(storagePath: string, bytes: Uint8Array): Promise<void> {
  const resolved = resolveMerchImagePath(storagePath);
  if (!resolved) {
    throw new Error("Neplatná cesta obrázku merche.");
  }
  await mkdir(/* turbopackIgnore: true */ getUploadDir(), { recursive: true });
  await writeFile(/* turbopackIgnore: true */ resolved, bytes);
}

export async function readMerchImage(storagePath: string): Promise<Buffer | null> {
  const resolved = resolveMerchImagePath(storagePath);
  if (!resolved) {
    return null;
  }
  try {
    return await readFile(/* turbopackIgnore: true */ resolved);
  } catch {
    return null;
  }
}
