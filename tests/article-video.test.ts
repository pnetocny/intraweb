import "dotenv/config";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import { deleteMediaFile, parseByteRange, resolveMediaStoragePath, statMediaFile } from "@/lib/media-uploads";
import { getUploadDir } from "@/lib/uploads";
import { formatVideoDuration } from "@/lib/video-format";
import { POST as mediaUploadRoute } from "@/app/api/v1/media/route";
import { GET as mediaDownloadRoute } from "@/app/api/v1/media/[id]/route";
import { POST as articlesPostRoute } from "@/app/api/v1/articles/route";
import { PATCH as articlesPatchRoute } from "@/app/api/v1/articles/[id]/route";
import { moveContentToTrash, permanentlyDeleteContent } from "@/features/admin/trash-service";

const authState = vi.hoisted(() => ({ user: null as CurrentUser | null }));

vi.mock("@/lib/current-user", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/current-user")>();
  return {
    ...actual,
    getCurrentUser: async () => authState.user,
  };
});

const createdMediaIds: string[] = [];
const createdArticleIds: string[] = [];

function mp4Box(type: string, payload: Buffer): Buffer {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(8 + payload.length, 0);
  header.write(type, 4, 4, "ascii");
  return Buffer.concat([header, payload]);
}

function buildSyntheticMp4(options: {
  timescale?: number;
  durationTicks: number;
  version?: 0 | 1;
  moovAtEnd?: boolean;
}): Buffer {
  const timescale = options.timescale ?? 1000;
  const version = options.version ?? 0;

  const ftypPayload = Buffer.alloc(12);
  ftypPayload.write("isom", 0, 4, "ascii");
  ftypPayload.writeUInt32BE(0, 4);
  ftypPayload.write("isom", 8, 4, "ascii");
  const ftyp = mp4Box("ftyp", ftypPayload);

  let mvhdPayload: Buffer;
  if (version === 0) {
    mvhdPayload = Buffer.alloc(100);
    mvhdPayload[0] = 0;
    mvhdPayload.writeUInt32BE(timescale, 12);
    mvhdPayload.writeUInt32BE(options.durationTicks, 16);
  } else {
    mvhdPayload = Buffer.alloc(112);
    mvhdPayload[0] = 1;
    mvhdPayload.writeUInt32BE(timescale, 20);
    mvhdPayload.writeBigUInt64BE(BigInt(options.durationTicks), 24);
  }
  const mvhd = mp4Box("mvhd", mvhdPayload);
  const moov = mp4Box("moov", mvhd);
  const mdat = mp4Box("mdat", Buffer.alloc(64, 0xaa));

  return options.moovAtEnd ? Buffer.concat([ftyp, mdat, moov]) : Buffer.concat([ftyp, moov, mdat]);
}

function ebmlVintSize(length: number): Buffer {
  if (length < 0x7f) {
    return Buffer.from([0x80 | length]);
  }
  if (length < 0x3fff) {
    return Buffer.from([0x40 | ((length >> 8) & 0x3f), length & 0xff]);
  }
  throw new Error("Synthetic test EBML length too large");
}

function buildSyntheticWebm(options: { durationSeconds: number; timecodeScale?: number }): Buffer {
  const scale = options.timecodeScale ?? 1_000_000;
  const ebmlBody = Buffer.from([0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d]); // DocType "webm"
  const ebml = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), ebmlVintSize(ebmlBody.length), ebmlBody]);

  const scaleBuf = Buffer.alloc(4);
  scaleBuf.writeUInt32BE(scale, 0);
  const scaleElem = Buffer.concat([Buffer.from([0x2a, 0xd7, 0xb1]), ebmlVintSize(4), scaleBuf]);

  const rawDuration = (options.durationSeconds * 1_000_000_000) / scale;
  const durBuf = Buffer.alloc(8);
  durBuf.writeDoubleBE(rawDuration, 0);
  const durElem = Buffer.concat([Buffer.from([0x44, 0x89]), ebmlVintSize(8), durBuf]);

  const infoBody = Buffer.concat([scaleElem, durElem]);
  const infoElem = Buffer.concat([Buffer.from([0x15, 0x49, 0xa9, 0x66]), ebmlVintSize(infoBody.length), infoBody]);

  const segment = Buffer.concat([Buffer.from([0x18, 0x53, 0x80, 0x67]), ebmlVintSize(infoElem.length), infoElem]);
  return Buffer.concat([ebml, segment]);
}

async function loadIdentity(email: string): Promise<CurrentUser> {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { groups: { include: { group: true } }, editorPermissions: true },
  });
  if (!user) {
    throw new Error(`Chybí seed identita ${email}.`);
  }
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    isActive: user.isActive,
    groups: user.groups.map((membership) => ({
      category: membership.group.category,
      code: membership.group.code,
      isActive: membership.group.isActive,
    })),
    editorPermissions: user.editorPermissions,
  };
}

function videoFormData(bytes: Buffer, fileName: string, mimeType: string): FormData {
  const form = new FormData();
  form.append("file", new File([new Uint8Array(bytes)], fileName, { type: mimeType }));
  form.append("kind", "VIDEO");
  form.append("entityType", "ARTICLE");
  return form;
}

async function listMediaFilesOnDisk(): Promise<string[]> {
  try {
    return await readdir(path.join(getUploadDir(), "media"));
  } catch {
    return [];
  }
}

afterEach(async () => {
  authState.user = null;

  if (createdArticleIds.length > 0) {
    const ids = [...createdArticleIds];
    createdArticleIds.length = 0;
    await prisma.documentChunk.deleteMany({ where: { articleId: { in: ids } } });
    await prisma.articleTag.deleteMany({ where: { articleId: { in: ids } } });
    await prisma.readReceipt.deleteMany({ where: { articleId: { in: ids } } });
    await prisma.articleRead.deleteMany({ where: { articleId: { in: ids } } });
    await prisma.contentAudience.deleteMany({ where: { entityType: "ARTICLE", entityId: { in: ids } } });
    await prisma.article.deleteMany({ where: { id: { in: ids } } });
  }

  if (createdMediaIds.length > 0) {
    const ids = [...createdMediaIds];
    createdMediaIds.length = 0;
    const assets = await prisma.mediaAsset.findMany({
      where: { id: { in: ids } },
      select: { id: true, storagePath: true },
    });
    for (const asset of assets) {
      await deleteMediaFile(asset.storagePath);
    }
    await prisma.mediaAsset.deleteMany({ where: { id: { in: ids } } });
  }
});

describe("Pomocné funkce videa a HTTP Byte Range", () => {
  it("formátuje délku videa a parsuje Byte Range hlavičky včetně 416 případů", () => {
    expect(formatVideoDuration(42)).toBe("0:42");
    expect(formatVideoDuration(60)).toBe("1:00");
    expect(formatVideoDuration(5.4)).toBe("0:05");

    expect(parseByteRange("bytes=0-15", 100)).toEqual({ ok: true, start: 0, end: 15 });
    expect(parseByteRange("bytes=50-", 100)).toEqual({ ok: true, start: 50, end: 99 });
    expect(parseByteRange("bytes=-10", 100)).toEqual({ ok: true, start: 90, end: 99 });
    expect(parseByteRange("bytes=0-9999", 100)).toEqual({ ok: true, start: 0, end: 99 });
    expect(parseByteRange("bytes=100-120", 100)).toEqual({ ok: false });
    expect(parseByteRange("bytes=20-10", 100)).toEqual({ ok: false });
    expect(parseByteRange("bytes=0-1, 2-3", 100)).toEqual({ ok: false });
    expect(parseByteRange("items=0-5", 100)).toEqual({ ok: false });
  });
});

describe("Upload videa — magic bytes, délka <= 60 s a úklid při odmítnutí", () => {
  it("odmítne .svg a podvržený .mp4 bez ponechání souboru na disku", async () => {
    const admin = await loadIdentity("t5@intraweb.local");
    authState.user = admin;

    const filesBefore = await listMediaFilesOnDisk();

    const svgRes = await mediaUploadRoute(
      new Request("http://localhost:3001/api/v1/media", {
        method: "POST",
        body: videoFormData(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"), "evil.svg", "image/svg+xml"),
      }),
    );
    expect(svgRes.status).toBe(422);

    const fakeMp4Res = await mediaUploadRoute(
      new Request("http://localhost:3001/api/v1/media", {
        method: "POST",
        body: videoFormData(Buffer.from("NOT_AN_MP4_FILE_PAYLOAD_123456"), "spoofed.mp4", "video/mp4"),
      }),
    );
    expect(fakeMp4Res.status).toBe(422);

    const filesAfter = await listMediaFilesOnDisk();
    expect(filesAfter).toEqual(filesBefore);
  });

  it("přijme MP4 v0/v1 (včetně moov na konci) a WebM <= 60 s, odmítne > 60 s i nečitelný soubor (422)", async () => {
    const admin = await loadIdentity("t5@intraweb.local");
    authState.user = admin;

    // MP4 v0 = 42 s
    const mp4Valid = buildSyntheticMp4({ timescale: 1000, durationTicks: 42_000, version: 0, moovAtEnd: false });
    const res1 = await mediaUploadRoute(
      new Request("http://localhost:3001/api/v1/media", {
        method: "POST",
        body: videoFormData(mp4Valid, "zprava-42s.mp4", "video/mp4"),
      }),
    );
    expect(res1.status).toBe(201);
    const body1 = (await res1.json()) as { data: { id: string; kind: string; durationSeconds: number } };
    createdMediaIds.push(body1.data.id);
    expect(body1.data.kind).toBe("VIDEO");
    expect(body1.data.durationSeconds).toBeCloseTo(42, 1);

    // MP4 v1 s moov na konci = 60 s
    const mp4End = buildSyntheticMp4({ timescale: 1000, durationTicks: 60_000, version: 1, moovAtEnd: true });
    const res2 = await mediaUploadRoute(
      new Request("http://localhost:3001/api/v1/media", {
        method: "POST",
        body: videoFormData(mp4End, "zprava-60s.mp4", "video/mp4"),
      }),
    );
    expect(res2.status).toBe(201);
    const body2 = (await res2.json()) as { data: { id: string; durationSeconds: number } };
    createdMediaIds.push(body2.data.id);
    expect(body2.data.durationSeconds).toBeCloseTo(60, 1);

    // WebM = 15 s
    const webmValid = buildSyntheticWebm({ durationSeconds: 15 });
    const res3 = await mediaUploadRoute(
      new Request("http://localhost:3001/api/v1/media", {
        method: "POST",
        body: videoFormData(webmValid, "zprava-15s.webm", "video/webm"),
      }),
    );
    expect(res3.status).toBe(201);
    const body3 = (await res3.json()) as { data: { id: string; durationSeconds: number } };
    createdMediaIds.push(body3.data.id);
    expect(body3.data.durationSeconds).toBeCloseTo(15, 1);

    const filesBeforeReject = await listMediaFilesOnDisk();

    // MP4 > 60 s (61 s) -> 422 + smazaný dočasný soubor
    const mp4TooLong = buildSyntheticMp4({ timescale: 1000, durationTicks: 61_000, version: 0 });
    const resLong = await mediaUploadRoute(
      new Request("http://localhost:3001/api/v1/media", {
        method: "POST",
        body: videoFormData(mp4TooLong, "dlouhe.mp4", "video/mp4"),
      }),
    );
    expect(resLong.status).toBe(422);
    const longBody = (await resLong.json()) as { error: { message: string } };
    expect(longBody.error.message).toContain("60 sekund");

    // Nečitelný MP4 (jen ftyp bez moov/mvhd) -> fail-closed 422 + smazaný soubor
    const ftypOnly = mp4Box("ftyp", Buffer.from("isom\x00\x00\x00\x00isom", "latin1"));
    const resCorrupt = await mediaUploadRoute(
      new Request("http://localhost:3001/api/v1/media", {
        method: "POST",
        body: videoFormData(ftypOnly, "rozbite.mp4", "video/mp4"),
      }),
    );
    expect(resCorrupt.status).toBe(422);

    const filesAfterReject = await listMediaFilesOnDisk();
    expect(filesAfterReject).toEqual(filesBeforeReject);
  });
});

describe("Streamování Range/206, ABAC izolace a trvalé smazání videa v koši", () => {
  it("vrací 206 Partial Content s Content-Range, hlídá ABAC (401/404) a smaže soubor při purge článku", async () => {
    const admin = await loadIdentity("t5@intraweb.local");
    const t1 = await loadIdentity("t1@intraweb.local");
    const t3 = await loadIdentity("t3@intraweb.local");
    const category = await prisma.category.findFirst({ where: { isActive: true }, orderBy: { sortOrder: "asc" } });
    const didGroup = await prisma.groupDefinition.findUnique({
      where: { category_code: { category: "division", code: "DID" } },
    });
    const zlinGroup = await prisma.groupDefinition.findUnique({
      where: { category_code: { category: "location", code: "ZLIN_ZA_DVOREM" } },
    });
    if (!category || !didGroup || !zlinGroup) {
      throw new Error("Chybí seed kategorie nebo skupiny DID/ZLIN_ZA_DVOREM.");
    }

    authState.user = admin;
    const mp4Bytes = buildSyntheticMp4({ timescale: 1000, durationTicks: 25_000, version: 0 });
    const uploadRes = await mediaUploadRoute(
      new Request("http://localhost:3001/api/v1/media", {
        method: "POST",
        body: videoFormData(mp4Bytes, "c4-video.mp4", "video/mp4"),
      }),
    );
    expect(uploadRes.status).toBe(201);
    const uploaded = (await uploadRes.json()) as { data: { id: string } };
    createdMediaIds.push(uploaded.data.id);

    const storedAsset = await prisma.mediaAsset.findUnique({
      where: { id: uploaded.data.id },
      select: { storagePath: true },
    });
    expect(storedAsset?.storagePath).toMatch(/^media\/[0-9a-f-]{36}\.mp4$/);
    expect(resolveMediaStoragePath(storedAsset?.storagePath ?? "")).not.toBeNull();

    // Založ DRAFT článek s coverVideoMediaId cílený na DID + Zlín (jako C4)
    const createRes = await articlesPostRoute(
      new Request("http://localhost:3001/api/v1/articles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `QA video C4 ${Date.now()}`,
          perex: "Krátká video zpráva",
          body: [{ type: "paragraph", content: [{ type: "text", text: "Popis videa", styles: {} }] }],
          categoryId: category.id,
          tags: [],
          groupIds: [didGroup.id, zlinGroup.id],
          isMandatory: false,
          coverVideoMediaId: uploaded.data.id,
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    const createdArticle = (await createRes.json()) as { data: { id: string } };
    createdArticleIds.push(createdArticle.data.id);

    // Dokud je článek DRAFT, ani T1 (v audience) video nedostane -> 404
    authState.user = t1;
    const draftBlocked = await mediaDownloadRoute(
      new Request(`http://localhost:3001/api/v1/media/${uploaded.data.id}`),
      { params: Promise.resolve({ id: uploaded.data.id }) },
    );
    expect(draftBlocked.status).toBe(404);

    // Publikace článku
    authState.user = admin;
    const pubRes = await articlesPatchRoute(
      new Request(`http://localhost:3001/api/v1/articles/${createdArticle.data.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "PUBLISHED" }),
      }),
      { params: Promise.resolve({ id: createdArticle.data.id }) },
    );
    expect(pubRes.status).toBe(200);

    // Bez session -> 401
    authState.user = null;
    const unauthRes = await mediaDownloadRoute(
      new Request(`http://localhost:3001/api/v1/media/${uploaded.data.id}`, {
        headers: { Range: "bytes=0-15" },
      }),
      { params: Promise.resolve({ id: uploaded.data.id }) },
    );
    expect(unauthRes.status).toBe(401);

    // T3 (Brno — mimo audience) -> 404
    authState.user = t3;
    const t3Res = await mediaDownloadRoute(
      new Request(`http://localhost:3001/api/v1/media/${uploaded.data.id}`, {
        headers: { Range: "bytes=0-15" },
      }),
      { params: Promise.resolve({ id: uploaded.data.id }) },
    );
    expect(t3Res.status).toBe(404);

    // T1 (DID Zlín) s Range: bytes=0-15 -> 206 Partial Content + Content-Range + bezpečnostní hlavičky
    authState.user = t1;
    const rangeRes = await mediaDownloadRoute(
      new Request(`http://localhost:3001/api/v1/media/${uploaded.data.id}`, {
        headers: { Range: "bytes=0-15" },
      }),
      { params: Promise.resolve({ id: uploaded.data.id }) },
    );
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers.get("Content-Range")).toBe(`bytes 0-15/${mp4Bytes.byteLength}`);
    expect(rangeRes.headers.get("Content-Length")).toBe("16");
    expect(rangeRes.headers.get("Accept-Ranges")).toBe("bytes");
    expect(rangeRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(rangeRes.headers.get("Content-Security-Policy")).toBe("default-src 'none'; sandbox");
    expect(rangeRes.headers.get("Cache-Control")).toBe("private, no-store");
    const slice = Buffer.from(await rangeRes.arrayBuffer());
    expect(slice.equals(mp4Bytes.subarray(0, 16))).toBe(true);

    // Neplatný Range -> 416
    const badRangeRes = await mediaDownloadRoute(
      new Request(`http://localhost:3001/api/v1/media/${uploaded.data.id}`, {
        headers: { Range: "bytes=99999-100000" },
      }),
      { params: Promise.resolve({ id: uploaded.data.id }) },
    );
    expect(badRangeRes.status).toBe(416);

    // Přesun do koše a trvalé smazání -> smaže článek, MediaAsset i fyzický .mp4 soubor z UPLOAD_DIR
    const trashed = await moveContentToTrash({ user: admin, entityType: "ARTICLE", id: createdArticle.data.id });
    expect(trashed.ok).toBe(true);
    const purged = await permanentlyDeleteContent({ user: admin, entityType: "ARTICLE", id: createdArticle.data.id });
    expect(purged.ok).toBe(true);

    expect(await prisma.mediaAsset.findUnique({ where: { id: uploaded.data.id } })).toBeNull();
    expect(await statMediaFile(storedAsset?.storagePath ?? "")).toBeNull();
  });
});
