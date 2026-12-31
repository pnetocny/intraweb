import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { extensionOf, getMaxUploadBytes, getUploadDir, isPathInsidePublicDir, sha256Hex } from "@/lib/uploads";

export { isPathInsidePublicDir };

export const ALLOWED_MEDIA_IMAGES = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
} as const;

export const ALLOWED_MEDIA_VIDEOS = {
  ".mp4": "video/mp4",
  ".webm": "video/webm",
} as const;

export type AllowedMediaExtension = keyof typeof ALLOWED_MEDIA_IMAGES;
export type AllowedVideoExtension = keyof typeof ALLOWED_MEDIA_VIDEOS;

export type MediaValidationError = {
  field: string;
  issue: string;
};

const MAX_INLINE_IMAGE_MB_DEFAULT = 10;
const MAX_VIDEO_UPLOAD_MB_DEFAULT = 50;

export function getMaxMediaUploadBytes(): number {
  const globalMax = getMaxUploadBytes();
  const configuredRaw = Number(process.env.MAX_MEDIA_UPLOAD_MB ?? String(MAX_INLINE_IMAGE_MB_DEFAULT));
  const configuredBytes =
    Number.isFinite(configuredRaw) && configuredRaw > 0
      ? Math.floor(configuredRaw * 1024 * 1024)
      : MAX_INLINE_IMAGE_MB_DEFAULT * 1024 * 1024;
  return Math.min(globalMax, configuredBytes);
}

export function getMaxMediaUploadMb(): number {
  const mb = getMaxMediaUploadBytes() / (1024 * 1024);
  return Math.max(1, Math.round(mb * 10) / 10);
}

export function getMaxVideoUploadBytes(): number {
  const configuredRaw = Number(process.env.MAX_VIDEO_UPLOAD_MB ?? String(MAX_VIDEO_UPLOAD_MB_DEFAULT));
  if (Number.isFinite(configuredRaw) && configuredRaw > 0) {
    return Math.floor(configuredRaw * 1024 * 1024);
  }
  return MAX_VIDEO_UPLOAD_MB_DEFAULT * 1024 * 1024;
}

export function getMaxVideoUploadMb(): number {
  const mb = getMaxVideoUploadBytes() / (1024 * 1024);
  return Math.max(1, Math.round(mb * 10) / 10);
}

export function isAllowedMediaExtension(extension: string): extension is AllowedMediaExtension {
  return extension in ALLOWED_MEDIA_IMAGES;
}

export function isAllowedVideoExtension(extension: string): extension is AllowedVideoExtension {
  return extension in ALLOWED_MEDIA_VIDEOS;
}

export function looksLikeMp4(bytes: Uint8Array): boolean {
  if (bytes.length < 12) {
    return false;
  }
  // ISO BMFF box: 4-byte size (0, 1 nebo >= 8) následovaný "ftyp" na offsetu 4
  const size =
    ((bytes[0] ?? 0) << 24) | ((bytes[1] ?? 0) << 16) | ((bytes[2] ?? 0) << 8) | (bytes[3] ?? 0);
  const validSize = size === 0 || size === 1 || (size >>> 0) >= 8;
  return (
    validSize &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  );
}

export function looksLikeWebm(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  );
}

export function validateVideoUploadHeader(input: {
  originalName: string;
  mimeType: string;
  headerBytes: Uint8Array;
  byteSize: number;
  maxBytes?: number;
}): { ok: true; extension: AllowedVideoExtension; mimeType: string } | { ok: false; errors: MediaValidationError[] } {
  const errors: MediaValidationError[] = [];
  const extension = extensionOf(input.originalName);
  if (!isAllowedVideoExtension(extension)) {
    errors.push({ field: "file", issue: "unsupported_extension" });
  }

  const maxBytes = input.maxBytes ?? getMaxVideoUploadBytes();
  if (input.byteSize <= 0) {
    errors.push({ field: "file", issue: "empty_file" });
  }
  if (input.byteSize > maxBytes) {
    errors.push({ field: "file", issue: "file_too_large" });
  }

  if (isAllowedVideoExtension(extension)) {
    const canonical = ALLOWED_MEDIA_VIDEOS[extension];
    const mime = input.mimeType.trim().toLowerCase() || "application/octet-stream";
    if (mime !== canonical) {
      errors.push({ field: "file", issue: "unsupported_mime" });
    }
    if (extension === ".mp4" && !looksLikeMp4(input.headerBytes)) {
      errors.push({ field: "file", issue: "content_mismatch" });
    }
    if (extension === ".webm" && !looksLikeWebm(input.headerBytes)) {
      errors.push({ field: "file", issue: "content_mismatch" });
    }
  }

  if (errors.length > 0 || !isAllowedVideoExtension(extension)) {
    return { ok: false, errors };
  }
  return { ok: true, extension, mimeType: ALLOWED_MEDIA_VIDEOS[extension] };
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

export function buildMediaStoragePath(extension: AllowedMediaExtension | AllowedVideoExtension): string {
  const normalizedExt = extension === ".jpeg" ? ".jpg" : extension;
  return `media/${randomUUID()}${normalizedExt}`;
}

export function resolveMediaStoragePath(storagePath: string): string | null {
  if (!storagePath || storagePath.includes("\0")) {
    return null;
  }
  const normalized = storagePath.replace(/\\/g, "/");
  if (normalized.includes("..") || path.isAbsolute(normalized)) {
    return null;
  }
  if (!/^media\/[0-9a-f-]{36}\.(jpg|png|webp|mp4|webm)$/i.test(normalized)) {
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

export async function saveMediaStreamToDisk(input: {
  storagePath: string;
  stream: ReadableStream<Uint8Array>;
  maxBytes: number;
}): Promise<
  | { ok: true; byteSize: number; checksumSha256: string; headerBytes: Uint8Array; resolvedPath: string }
  | { ok: false; issue: "file_too_large" | "empty_file" | "io_error" }
> {
  const resolved = resolveMediaStoragePath(input.storagePath);
  if (!resolved) {
    return { ok: false, issue: "io_error" };
  }
  await mkdir(/* turbopackIgnore: true */ path.dirname(resolved), { recursive: true });
  const hash = createHash("sha256");
  const headerChunks: Buffer[] = [];
  let headerLength = 0;
  let totalBytes = 0;
  const writer = createWriteStream(/* turbopackIgnore: true */ resolved);
  const reader = input.stream.getReader();

  const cleanup = async () => {
    await reader.cancel().catch(() => undefined);
    writer.destroy();
    await unlink(/* turbopackIgnore: true */ resolved).catch(() => undefined);
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value || value.byteLength === 0) {
        continue;
      }
      totalBytes += value.byteLength;
      if (totalBytes > input.maxBytes) {
        await cleanup();
        return { ok: false, issue: "file_too_large" };
      }
      const chunk = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
      hash.update(chunk);
      if (headerLength < 32) {
        const take = chunk.subarray(0, 32 - headerLength);
        headerChunks.push(take);
        headerLength += take.byteLength;
      }
      if (!writer.write(chunk)) {
        await new Promise<void>((resolve, reject) => {
          writer.once("drain", resolve);
          writer.once("error", reject);
        });
      }
    }
    await new Promise<void>((resolve, reject) => {
      writer.once("error", reject);
      writer.end(() => resolve());
    });
    if (totalBytes === 0) {
      await unlink(/* turbopackIgnore: true */ resolved).catch(() => undefined);
      return { ok: false, issue: "empty_file" };
    }
    const headerBytes = Buffer.concat(headerChunks);
    return {
      ok: true,
      byteSize: totalBytes,
      checksumSha256: hash.digest("hex"),
      headerBytes: new Uint8Array(headerBytes.buffer, headerBytes.byteOffset, headerBytes.byteLength),
      resolvedPath: resolved,
    };
  } catch {
    await cleanup();
    return { ok: false, issue: "io_error" };
  }
}

export async function statMediaFile(storagePath: string): Promise<{ resolvedPath: string; size: number } | null> {
  const resolved = resolveMediaStoragePath(storagePath);
  if (!resolved) {
    return null;
  }
  try {
    const info = await stat(/* turbopackIgnore: true */ resolved);
    if (!info.isFile()) {
      return null;
    }
    return { resolvedPath: resolved, size: info.size };
  } catch {
    return null;
  }
}

export function parseByteRange(
  rangeHeader: string,
  fileSize: number,
): { ok: true; start: number; end: number } | { ok: false } {
  if (fileSize <= 0) {
    return { ok: false };
  }
  const trimmed = rangeHeader.trim();
  const match = /^bytes=(\d*)-(\d*)$/i.exec(trimmed);
  if (!match) {
    return { ok: false };
  }
  const startRaw = match[1] ?? "";
  const endRaw = match[2] ?? "";
  if (!startRaw && !endRaw) {
    return { ok: false };
  }

  if (!startRaw) {
    const suffix = Number(endRaw);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) {
      return { ok: false };
    }
    const start = Math.max(0, fileSize - suffix);
    return { ok: true, start, end: fileSize - 1 };
  }

  const start = Number(startRaw);
  if (!Number.isSafeInteger(start) || start < 0 || start >= fileSize) {
    return { ok: false };
  }
  if (!endRaw) {
    return { ok: true, start, end: fileSize - 1 };
  }
  const end = Number(endRaw);
  if (!Number.isSafeInteger(end) || end < start) {
    return { ok: false };
  }
  return { ok: true, start, end: Math.min(end, fileSize - 1) };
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
