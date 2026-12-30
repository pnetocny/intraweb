import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { extensionOf, getMaxUploadBytes, getUploadDir, isPathInsidePublicDir } from "@/lib/uploads";
import { validateMediaImage } from "@/lib/media-uploads";

const IMAGE_TYPES = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
} as const;

export type MerchImageExtension = keyof typeof IMAGE_TYPES;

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
  if (!/^[0-9a-f-]{36}\.(png|jpe?g|webp)$/i.test(normalized)) {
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

export function validateMerchImage(input: {
  originalName: string;
  mimeType: string;
  bytes: Uint8Array;
}): { ok: true; extension: MerchImageExtension; mimeType: string } | { ok: false; issue: string } {
  const validated = validateMediaImage({
    originalName: input.originalName,
    mimeType: input.mimeType,
    bytes: input.bytes,
    maxBytes: getMaxUploadBytes(),
  });
  if (!validated.ok) {
    return { ok: false, issue: validated.errors[0]?.issue ?? "invalid_file" };
  }
  return { ok: true, extension: validated.extension, mimeType: validated.mimeType };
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

export function getMaxMerchImageUploadMb(): number {
  const mb = getMaxUploadBytes() / (1024 * 1024);
  return Math.max(1, Math.round(mb * 10) / 10);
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

export async function deleteMerchImage(storagePath: string): Promise<boolean> {
  const resolved = resolveMerchImagePath(storagePath);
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
