import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { crc32 } from "node:zlib";
import * as XLSX from "xlsx";
import type { GroupCategory, Prisma, PrismaClient } from "../src/generated/prisma/client";
import { validateAndAttachBodyMedia } from "../src/features/media/media-service";
import { validateMediaImage } from "../src/lib/media-uploads";
import type { BlockNoteBlock } from "../src/lib/blocknote-content";
import type { CurrentUser } from "../src/lib/current-user";

const MIN_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

type SeedPrisma = PrismaClient;

function text(value: string, styles: Record<string, unknown> = {}): { type: "text"; text: string; styles: Record<string, unknown> } {
  return { type: "text", text: value, styles };
}

function heading(level: 2 | 3, value: string): BlockNoteBlock {
  return { type: "heading", props: { level, textAlignment: "left" }, content: [text(value)] };
}

function paragraph(value: string, styles: Record<string, unknown> = {}): BlockNoteBlock {
  return { type: "paragraph", content: [text(value, styles)] };
}

function quote(value: string): BlockNoteBlock {
  return { type: "quote", content: [text(value)] };
}

function callout(value: string, variant: "info" | "warning" | "tip" | "important" = "info"): BlockNoteBlock {
  return { type: "callout", props: { variant, borderColor: "primary" }, content: [text(value)] };
}

function linkParagraph(label: string, href: string, prefix = "", suffix = ""): BlockNoteBlock {
  return {
    type: "paragraph",
    content: [
      ...(prefix ? [text(prefix)] : []),
      { type: "link", href, content: [text(label)] },
      ...(suffix ? [text(suffix)] : []),
    ],
  };
}

function imageBlock(mediaId: string, caption: string): BlockNoteBlock {
  return {
    type: "image",
    props: {
      url: `/api/v1/media/${mediaId}`,
      caption,
      alt: caption,
      alignment: "center",
      size: "large",
    },
  };
}

function tableBlock(headers: string[], rows: string[][]): BlockNoteBlock {
  return {
    type: "table",
    content: {
      type: "tableContent",
      headerRows: 1,
      rows: [
        { cells: headers.map((header) => [text(header, { bold: true })]) },
        ...rows.map((row) => ({ cells: row.map((cell) => [text(cell)]) })),
      ],
    },
  };
}

async function loadBrandImage(fileName: string): Promise<{ bytes: Buffer; extension: ".jpg" | ".png"; mimeType: string; originalName: string }> {
  try {
    const bytes = await readFile(path.resolve(process.cwd(), "brand", fileName));
    const validated = validateMediaImage({
      originalName: fileName,
      mimeType: "image/jpeg",
      bytes,
    });
    if (validated.ok) {
      return { bytes, extension: ".jpg", mimeType: validated.mimeType, originalName: fileName };
    }
  } catch {
    // Když fotku nelze bezpečně načíst, použije se vygenerovaný PNG.
  }
  return { bytes: MIN_PNG, extension: ".png", mimeType: "image/png", originalName: "ukazka.png" };
}

async function upsertMedia(input: {
  prisma: SeedPrisma;
  uploadDir: string;
  id: string;
  brandFile: string;
  uploadedById: string;
}): Promise<string> {
  const existing = await input.prisma.mediaAsset.findUnique({ where: { id: input.id } });
  if (existing?.deletedAt) {
    return input.id;
  }
  const image = await loadBrandImage(input.brandFile);
  const storagePath = `media/${input.id}${image.extension}`;
  const { mkdir, writeFile } = await import("node:fs/promises");
  await mkdir(path.join(input.uploadDir, "media"), { recursive: true });
  await writeFile(path.join(input.uploadDir, storagePath), image.bytes);
  if (existing) {
    await input.prisma.mediaAsset.update({
      where: { id: input.id },
      data: {
        fileName: image.originalName,
        mimeType: image.mimeType,
        byteSize: image.bytes.byteLength,
        storagePath,
        checksumSha256: createHash("sha256").update(image.bytes).digest("hex"),
        uploadedById: input.uploadedById,
      },
    });
  } else {
    await input.prisma.mediaAsset.create({
      data: {
        id: input.id,
        fileName: image.originalName,
        mimeType: image.mimeType,
        byteSize: image.bytes.byteLength,
        storagePath,
        checksumSha256: createHash("sha256").update(image.bytes).digest("hex"),
        uploadedById: input.uploadedById,
      },
    });
  }
  return input.id;
}

async function upsertTag(prisma: SeedPrisma, slug: string, name: string) {
  return prisma.tag.upsert({
    where: { slug },
    update: { name },
    create: { slug, name },
  });
}

async function replaceTags(
  prisma: SeedPrisma,
  kind: "article" | "document",
  entityId: string,
  tagIds: string[],
) {
  if (kind === "article") {
    await prisma.articleTag.deleteMany({ where: { articleId: entityId } });
    if (tagIds.length > 0) {
      await prisma.articleTag.createMany({ data: tagIds.map((tagId) => ({ articleId: entityId, tagId })) });
    }
    return;
  }
  await prisma.documentTag.deleteMany({ where: { documentId: entityId } });
  if (tagIds.length > 0) {
    await prisma.documentTag.createMany({ data: tagIds.map((tagId) => ({ documentId: entityId, tagId })) });
  }
}

async function replaceAudience(
  prisma: SeedPrisma,
  entityType: "ARTICLE" | "DOCUMENT" | "PAGE",
  entityId: string,
  groups: Map<string, string>,
  targets: Array<{ category: GroupCategory; code: string }>,
) {
  await prisma.contentAudience.deleteMany({ where: { entityType, entityId } });
  for (const target of targets) {
    const groupId = groups.get(`${target.category}:${target.code}`);
    if (!groupId) {
      throw new Error(`Chybí skupina ${target.category}:${target.code}`);
    }
    await prisma.contentAudience.create({
      data: { entityType, entityId, groupId },
    });
  }
}

function zipStore(files: Array<{ name: string; content: string }>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, "utf8");
    const data = Buffer.from(file.content, "utf8");
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc >>> 0, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    const localFull = Buffer.concat([local, name, data]);
    locals.push(localFull);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc >>> 0, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(Buffer.concat([central, name]));
    offset += localFull.length;
  }
  const centralDir = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, centralDir, eocd]);
}

function buildDemoPdf(text: string): Buffer {
  const escaped = text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const stream = `BT /F1 12 Tf 72 720 Td (${escaped}) Tj ET`;
  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
    `4 0 obj << /Length ${Buffer.byteLength(stream, "utf8")} >> stream\n${stream}\nendstream endobj\n`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const object of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += object;
  }
  const xrefStart = Buffer.byteLength(pdf, "utf8");
  pdf += "xref\n0 6\n0000000000 65535 f \n";
  for (let index = 1; index <= 5; index += 1) {
    pdf += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size 6 /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(pdf, "utf8");
}

function buildDemoDocx(text: string): Buffer {
  const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return zipStore([
    {
      name: "[Content_Types].xml",
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        "</Types>",
    },
    {
      name: "_rels/.rels",
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
        "</Relationships>",
    },
    {
      name: "word/document.xml",
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
        `<w:body><w:p><w:r><w:t>${escaped}</w:t></w:r></w:p></w:body></w:document>`,
    },
  ]);
}

function buildDemoXlsx(rows: string[][]): Buffer {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(workbook, sheet, "Prehled");
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

async function writeBinaryDocument(input: {
  prisma: SeedPrisma;
  uploadDir: string;
  storagePath: string;
  fileName: string;
  mimeType: string;
  title: string;
  description: string;
  bytes: Buffer;
  categoryId: string;
  uploadedById: string;
  tagIds: string[];
  groups: Map<string, string>;
  audience: Array<{ category: GroupCategory; code: string }>;
  isQuickLink?: boolean;
}) {
  const existing = await input.prisma.document.findFirst({
    where: { OR: [{ storagePath: input.storagePath }, { fileName: input.fileName }] },
  });
  if (existing?.deletedAt) {
    return existing;
  }
  const { writeFile } = await import("node:fs/promises");
  await writeFile(path.join(input.uploadDir, input.storagePath), input.bytes);
  const document = existing
    ? await input.prisma.document.update({
        where: { id: existing.id },
        data: {
          title: input.title,
          description: input.description,
          fileName: input.fileName,
          mimeType: input.mimeType,
          byteSize: input.bytes.byteLength,
          checksumSha256: createHash("sha256").update(input.bytes).digest("hex"),
          storagePath: input.storagePath,
          status: "PUBLISHED",
          publishedAt: existing.publishedAt ?? new Date("2026-12-01T08:00:00.000Z"),
          archivedAt: null,
          categoryId: input.categoryId,
          uploadedById: input.uploadedById,
          isQuickLink: input.isQuickLink ?? false,
        },
      })
    : await input.prisma.document.create({
        data: {
          title: input.title,
          description: input.description,
          categoryId: input.categoryId,
          fileName: input.fileName,
          mimeType: input.mimeType,
          byteSize: input.bytes.byteLength,
          storagePath: input.storagePath,
          checksumSha256: createHash("sha256").update(input.bytes).digest("hex"),
          status: "PUBLISHED",
          publishedAt: new Date("2026-12-01T08:00:00.000Z"),
          uploadedById: input.uploadedById,
          isQuickLink: input.isQuickLink ?? false,
        },
      });
  await replaceTags(input.prisma, "document", document.id, input.tagIds);
  await replaceAudience(input.prisma, "DOCUMENT", document.id, input.groups, input.audience);
  return document;
}

async function writeTextDocument(input: {
  prisma: SeedPrisma;
  uploadDir: string;
  storagePath: string;
  fileName: string;
  title: string;
  description: string;
  body: string;
  categoryId: string;
  uploadedById: string;
  tagIds: string[];
  groups: Map<string, string>;
  audience: Array<{ category: GroupCategory; code: string }>;
  isQuickLink?: boolean;
}) {
  return writeBinaryDocument({
    ...input,
    mimeType: "text/plain",
    bytes: Buffer.from(input.body, "utf8"),
  });
}

export async function seedDemoContent(input: {
  prisma: SeedPrisma;
  authorId: string;
  groups: Map<string, string>;
  uploadDir: string;
}) {
  const { prisma, authorId, groups, uploadDir } = input;
  const admin: CurrentUser = {
    id: authorId,
    email: "t5@intraweb.local",
    name: "T5 Admin GS Zlín, TIC",
    role: "ADMIN",
    isActive: true,
    groups: [],
    editorPermissions: [],
  };

  const [hr, akce, metodika, novinky, bozp] = await Promise.all([
    prisma.category.findUniqueOrThrow({ where: { slug: "hr" } }),
    prisma.category.findUniqueOrThrow({ where: { slug: "akce" } }),
    prisma.category.findUniqueOrThrow({ where: { slug: "metodika" } }),
    prisma.category.findUniqueOrThrow({ where: { slug: "novinky" } }),
    prisma.category.findUniqueOrThrow({ where: { slug: "bozp" } }),
  ]);

  const tags = {
    novacci: await upsertTag(prisma, "novacci", "Nováčci"),
    hr: await upsertTag(prisma, "hr", "HR"),
    eventy: await upsertTag(prisma, "eventy", "Eventy"),
    fotogalerie: await upsertTag(prisma, "fotogalerie", "Fotogalerie"),
    smernice: await upsertTag(prisma, "smernice", "Směrnice"),
    logomanual: await upsertTag(prisma, "logomanual", "Logomanuál"),
    benefity: await upsertTag(prisma, "benefity", "Benefity"),
    provoz: await upsertTag(prisma, "provoz", "Provoz"),
  };

  const mediaNovacci = await upsertMedia({
    prisma,
    uploadDir,
    id: "22222222-2222-4222-8222-000000000001",
    brandFile: "00_Handshake_01.jpg",
    uploadedById: authorId,
  });
  const mediaEvent1 = await upsertMedia({
    prisma,
    uploadDir,
    id: "22222222-2222-4222-8222-000000000002",
    brandFile: "11_Identity_Concert.jpg",
    uploadedById: authorId,
  });
  const mediaEvent2 = await upsertMedia({
    prisma,
    uploadDir,
    id: "22222222-2222-4222-8222-000000000003",
    brandFile: "12_Identity_Stadium.jpg",
    uploadedById: authorId,
  });
  const mediaEvent3 = await upsertMedia({
    prisma,
    uploadDir,
    id: "22222222-2222-4222-8222-000000000004",
    brandFile: "06_Identity_forest-bicycle.jpg",
    uploadedById: authorId,
  });
  const mediaC4 = await upsertMedia({
    prisma,
    uploadDir,
    id: "22222222-2222-4222-8222-000000000005",
    brandFile: "02_Identity_Workforce_01.jpg",
    uploadedById: authorId,
  });
  const mediaPobocka = await upsertMedia({
    prisma,
    uploadDir,
    id: "22222222-2222-4222-8222-000000000006",
    brandFile: "00_City_Detail.jpg",
    uploadedById: authorId,
  });

  const articleNovacciBody: BlockNoteBlock[] = [
    heading(2, "Vítáme nové kolegy"),
    paragraph("V lednu k nám nastoupili tři noví kolegové do divizí DID a EPA."),
    paragraph("Těšíme se na spolupráci a přejeme hladký start.", { bold: true }),
    imageBlock(mediaNovacci, "Přivítání nových kolegů"),
    quote("Každý nováček má svého buddyho z týmu TL."),
    callout("Onboarding checklist najdete v Dokumentech u kategorie HR.", "tip"),
    linkParagraph("adresář lidí", "/lide", "Kontakty najdete v "),
  ];

  const articleEventBody: BlockNoteBlock[] = [
    heading(2, "Reportáž z firemní akce"),
    paragraph("V prosinci jsme se sešli na firemním večeru. Níže je krátká fotogalerie."),
    heading(3, "Fotografie z místa"),
    imageBlock(mediaEvent1, "Společný program na firemním večeru"),
    imageBlock(mediaEvent2, "Setkání týmů ve sportovní hale"),
    imageBlock(mediaEvent3, "Odpolední program v přírodě"),
    callout("Další fotky doplníme do archivu firemních akcí.", "info"),
    linkParagraph("Archiv firemních akcí", "/stranky/archiv-firemnich-akci"),
  ];

  const articleTeamBody: BlockNoteBlock[] = [
    heading(2, "Pozvánka na teambuilding"),
    paragraph("Teambuilding proběhne za dva týdny v lokalitě Zlín, Za Dvorem."),
    heading(3, "Pokyny"),
    paragraph("Sraz je v 9:00 u recepce. Dopravu si každý zajistí sám, parkování je na dvoře."),
    callout("Účast potvrďte svému TL do konce týdne.", "important"),
    linkParagraph("pobočku Zlín, Za Dvorem", "/stranky/pobocka-zlin-za-dvorem", "Praktické informace jsou na stránce "),
  ];

  const articleDirectiveBody: BlockNoteBlock[] = [
    heading(2, "Aktualizace směrnice BOZP"),
    paragraph("Od 1. února platí aktualizovaná směrnice k práci na dálku a školení BOZP."),
    callout("Tuto zprávu je nutné potvrdit. Podrobnosti jsou v dokumentu Vnitřní předpis — práce na dálku.", "warning"),
    linkParagraph("knihovnu dokumentů", "/dokumenty", "Dokument stáhnete z "),
  ];

  const articles: Array<{
    slug: string;
    title: string;
    perex: string;
    categoryId: string;
    body: BlockNoteBlock[];
    tagIds: string[];
    coverPath: string;
    mandatory?: boolean;
    audience?: Array<{ category: GroupCategory; code: string }>;
  }> = [
    {
      slug: "predstaveni-novych-kolegu",
      title: "Představení nových kolegů",
      perex: "V lednu k nám nastoupili noví kolegové. Seznamte se s nimi a s tím, kam v týmech patří.",
      categoryId: hr.id,
      body: articleNovacciBody,
      tagIds: [tags.novacci.id, tags.hr.id],
      coverPath: mediaNovacci,
    },
    {
      slug: "reportaz-firemni-akce",
      title: "Reportáž z firemní akce",
      perex: "Fotogalerie a shrnutí prosincového firemního večera, včetně poděkování organizátorům.",
      categoryId: akce.id,
      body: articleEventBody,
      tagIds: [tags.eventy.id, tags.fotogalerie.id],
      coverPath: mediaEvent1,
    },
    {
      slug: "pozvanka-teambuilding",
      title: "Pozvánka na teambuilding",
      perex: "Pokyny k dopravě, srazu a programu nadcházejícího teambuildingu. Účast potvrďte svému TL.",
      categoryId: akce.id,
      body: articleTeamBody,
      tagIds: [tags.eventy.id],
      coverPath: mediaEvent3,
    },
    {
      slug: "aktualizace-smernice-bozp",
      title: "Aktualizace směrnice BOZP",
      perex: "Povinná zpráva k nové směrnici práce na dálku a odkaz na vnitřní předpis v knihovně dokumentů.",
      categoryId: bozp.id,
      body: articleDirectiveBody,
      tagIds: [tags.smernice.id],
      coverPath: mediaC4,
      mandatory: true,
    },
  ];

  for (const item of articles) {
    const existing = await prisma.article.findUnique({ where: { slug: item.slug } });
    if (existing?.deletedAt) {
      continue;
    }
    const article = existing
      ? await prisma.article.update({
          where: { id: existing.id },
          data: {
            title: item.title,
            perex: item.perex,
            body: item.body as Prisma.InputJsonValue,
            status: "PUBLISHED",
            categoryId: item.categoryId,
            isMandatory: item.mandatory ?? false,
            coverPath: item.coverPath,
            publishedAt: new Date("2026-12-20T08:00:00.000Z"),
          },
        })
      : await prisma.article.create({
          data: {
            title: item.title,
            slug: item.slug,
            perex: item.perex,
            body: item.body as Prisma.InputJsonValue,
            status: "PUBLISHED",
            categoryId: item.categoryId,
            authorId,
            coverPath: item.coverPath,
            isMandatory: item.mandatory ?? false,
            version: 1,
            publishedAt: new Date("2026-12-20T08:00:00.000Z"),
          },
        });
    await replaceTags(prisma, "article", article.id, item.tagIds);
    await replaceAudience(prisma, "ARTICLE", article.id, groups, item.audience ?? []);
    const mediaResult = await validateAndAttachBodyMedia({
      user: admin,
      entityType: "ARTICLE",
      entityId: article.id,
      body: item.body,
    });
    if (!mediaResult.ok) {
      throw new Error(`Média článku ${item.slug} se nepodařilo připojit: ${mediaResult.issue}`);
    }
  }

  const c4 = await prisma.article.findUnique({ where: { slug: "c4-did-zlin" } });
  if (c4 && !c4.deletedAt) {
    const c4Body: BlockNoteBlock[] = [
      heading(2, "C4 — DID a Zlín, Za Dvorem"),
      paragraph("Tento testovací článek je cílený na divizi DID a lokaci Zlín, Za Dvorem."),
      imageBlock(mediaC4, "Interní fotografie pro audience C4"),
    ];
    await prisma.article.update({
      where: { id: c4.id },
      data: {
        body: c4Body as Prisma.InputJsonValue,
        perex: "Povinná ukázková zpráva pro divizi DID a lokaci Zlín, Za Dvorem.",
        coverPath: mediaC4,
      },
    });
    const mediaResult = await validateAndAttachBodyMedia({
      user: admin,
      entityType: "ARTICLE",
      entityId: c4.id,
      body: c4Body,
    });
    if (!mediaResult.ok) {
      throw new Error(`Média článku C4 se nepodařilo připojit: ${mediaResult.issue}`);
    }
  }

  const pages: Array<{ slug: string; title: string; sortOrder: number; body: BlockNoteBlock[] }> = [
    {
      slug: "benefity-pro-zamestnance",
      title: "Benefity pro zaměstnance",
      sortOrder: 20,
      body: [
        heading(2, "Přehled benefitů"),
        paragraph("Rozcestník firemních benefitů. Podrobnosti jsou v tabulce níže."),
        tableBlock(
          ["Benefit", "Pro koho", "Kde zjistit víc"],
          [
            ["Stravenky", "všichni zaměstnanci", "HR"],
            ["MultiSport", "všichni zaměstnanci", "recepce"],
            ["Home office", "dle vnitřního předpisu", "Dokumenty"],
            ["Merch kredity", "všichni zaměstnanci", "Merch"],
          ],
        ),
        callout("Aktuální zůstatek merch kreditů vidíte na nástěnce Domů.", "tip"),
        linkParagraph("přehled benefitů v dokumentech", "/dokumenty", "Textový přehled je také v "),
      ],
    },
    {
      slug: "brand-logomanual-sablony",
      title: "Brand, logomanuál a šablony",
      sortOrder: 40,
      body: [
        heading(2, "Pravidla značky"),
        paragraph("Logo používejte v černé variantě na světlém pozadí a v bílé na tmavém."),
        callout("Neupravujte proporce loga ani firemní barvy mimo schválené šablony.", "warning"),
        linkParagraph("Logomanuál a šablona prezentace", "/dokumenty", "Vzory ke stažení jsou v "),
      ],
    },
    {
      slug: "pobocka-zlin-za-dvorem",
      title: "Pobočka Zlín, Za Dvorem",
      sortOrder: 10,
      body: [
        heading(2, "Adresa a provoz"),
        paragraph("Za Dvorem 12, 760 01 Zlín. Recepce je otevřená v pracovní dny 7:00–17:00."),
        imageBlock(mediaPobocka, "Pobočka Zlín, Za Dvorem"),
        heading(3, "Parkování a zasedačky"),
        paragraph("Parkování je na dvoře. Zasedačky A a B rezervujte přes kalendář."),
        linkParagraph("Provozní řád — Zlín, Za Dvorem", "/dokumenty", "Provozní řád je v "),
      ],
    },
    {
      slug: "pobocka-praha-flow",
      title: "Pobočka Praha, Flow",
      sortOrder: 20,
      body: [
        heading(2, "Adresa a provoz"),
        paragraph("Flow Building, Praha 4. Recepce je v 8. patře."),
        heading(3, "Parkování a zasedačky"),
        paragraph("Parkování je v garážích objektu. Zasedačka Flow 1 má kapacitu 8 osob."),
        callout("Návštěvy hlaste den předem na recepci.", "info"),
      ],
    },
    {
      slug: "archiv-firemnich-akci",
      title: "Archiv firemních akcí",
      sortOrder: 50,
      body: [
        heading(2, "Proběhlé akce"),
        linkParagraph("Reportáž z firemní akce", "/aktuality/reportaz-firemni-akce"),
        linkParagraph("Pozvánka na teambuilding", "/aktuality/pozvanka-teambuilding"),
      ],
    },
  ];

  for (const item of pages) {
    const existing = await prisma.page.findUnique({ where: { slug: item.slug } });
    if (existing?.deletedAt) {
      continue;
    }
    const page = existing
      ? await prisma.page.update({
          where: { id: existing.id },
          data: {
            title: item.title,
            body: item.body as Prisma.InputJsonValue,
            status: "PUBLISHED",
            publishedAt: new Date("2026-12-01T08:00:00.000Z"),
            sortOrder: item.sortOrder,
          },
        })
      : await prisma.page.create({
          data: {
            title: item.title,
            slug: item.slug,
            body: item.body as Prisma.InputJsonValue,
            status: "PUBLISHED",
            authorId,
            publishedAt: new Date("2026-12-01T08:00:00.000Z"),
            sortOrder: item.sortOrder,
          },
        });
    await replaceAudience(prisma, "PAGE", page.id, groups, []);
    const mediaResult = await validateAndAttachBodyMedia({
      user: admin,
      entityType: "PAGE",
      entityId: page.id,
      body: item.body,
    });
    if (!mediaResult.ok) {
      throw new Error(`Média stránky ${item.slug} se nepodařilo připojit: ${mediaResult.issue}`);
    }
  }

  await seedPobockyHub(prisma, authorId);

  await writeTextDocument({
    prisma,
    uploadDir,
    storagePath: "33333333-3333-4333-8333-000000000001.txt",
    fileName: "vnitrni-predpis-prace-na-dalku.txt",
    title: "Vnitřní předpis — práce na dálku",
    description: "Pravidla home office a evidence docházky.",
    body: "Vnitřní předpis — práce na dálku\n\nZaměstnanec může pracovat na dálku po dohodě s TL. Docházku eviduje v Giritonu. Pracovní doba zůstává stejná jako na pracovišti.\n",
    categoryId: hr.id,
    uploadedById: authorId,
    tagIds: [tags.hr.id, tags.smernice.id],
    groups,
    audience: [],
    isQuickLink: true,
  });
  await writeTextDocument({
    prisma,
    uploadDir,
    storagePath: "33333333-3333-4333-8333-000000000002.txt",
    fileName: "logomanual-sablona-prezentace.txt",
    title: "Logomanuál a šablona prezentace (ukázka)",
    description: "Kde najdete logomanuál a pravidla použití loga.",
    body: "Logomanuál a šablona prezentace\n\nLogomanuál Monet+ popisuje ochrannou zónu loga, černou a bílou variantu a zakázané úpravy. Šablona prezentace je v knihovně Dokumenty. Kde najdu logomanuál? V Dokumentech pod názvem Logomanuál a šablona prezentace.\n",
    categoryId: metodika.id,
    uploadedById: authorId,
    tagIds: [tags.logomanual.id],
    groups,
    audience: [],
    isQuickLink: true,
  });
  await writeTextDocument({
    prisma,
    uploadDir,
    storagePath: "33333333-3333-4333-8333-000000000003.txt",
    fileName: "pracovni-napln-tl.txt",
    title: "Pracovní náplň — ukázka pro TL",
    description: "Ukázková náplň práce team leadera. Vidí jen TL a TopManagement.",
    body: "Pracovní náplň — ukázka pro TL\n\nTeam leader vede tým, schvaluje docházku a předává informace z porad vedení. Tento dokument je určený jen rolím TL a TopManagement.\n",
    categoryId: hr.id,
    uploadedById: authorId,
    tagIds: [tags.hr.id],
    groups,
    audience: [
      { category: "position", code: "TEAM_LEADER" },
      { category: "position", code: "TOP_MANAGEMENT" },
    ],
  });
  await writeTextDocument({
    prisma,
    uploadDir,
    storagePath: "33333333-3333-4333-8333-000000000004.txt",
    fileName: "vyrocni-zprava-2025.txt",
    title: "Výroční zpráva 2025 (shrnutí)",
    description: "Stručné shrnutí výsledků za rok 2025.",
    body: "Výroční zpráva 2025 (shrnutí)\n\nV roce 2025 firma posílila provoz poboček ve Zlíně, Praze, Brně a Ostravě. Shrnutí slouží jako interní ukázka pro intraweb.\n",
    categoryId: novinky.id,
    uploadedById: authorId,
    tagIds: [tags.provoz.id],
    groups,
    audience: [],
  });
  await writeTextDocument({
    prisma,
    uploadDir,
    storagePath: "33333333-3333-4333-8333-000000000005.txt",
    fileName: "provozni-rad-zlin-za-dvorem.txt",
    title: "Provozní řád — Zlín, Za Dvorem",
    description: "Provozní řád pobočky Zlín, Za Dvorem.",
    body: "Provozní řád — Zlín, Za Dvorem\n\nBudova se otevírá v 6:30. Parkování je na dvoře. Návštěvy se hlásí na recepci. Jaký je provozní řád na Za Dvorem? Tento dokument platí jen pro lokaci Zlín, Za Dvorem.\n",
    categoryId: metodika.id,
    uploadedById: authorId,
    tagIds: [tags.provoz.id],
    groups,
    audience: [{ category: "location", code: "ZLIN_ZA_DVOREM" }],
  });
  await writeTextDocument({
    prisma,
    uploadDir,
    storagePath: "33333333-3333-4333-8333-000000000006.txt",
    fileName: "prehled-benefitu.txt",
    title: "Přehled benefitů pro zaměstnance",
    description: "Jaké máme benefity: stravenky, MultiSport, home office a merch kredity.",
    body: "Přehled benefitů pro zaměstnance\n\nJaké máme benefity? Zaměstnanci mají stravenky, MultiSport kartu, možnost home office podle vnitřního předpisu a merch kredity. Podrobnosti jsou na stránce Benefity pro zaměstnance.\n",
    categoryId: hr.id,
    uploadedById: authorId,
    tagIds: [tags.benefity.id, tags.hr.id],
    groups,
    audience: [],
    isQuickLink: true,
  });

  await writeBinaryDocument({
    prisma,
    uploadDir,
    storagePath: "33333333-3333-4333-8333-000000000011.pdf",
    fileName: "vnitrni-sdeleni-pdf.pdf",
    mimeType: "application/pdf",
    title: "Vnitřní sdělení PDF",
    description: "Ukázkový publikovaný PDF dokument pro knihovnu a RAG.",
    bytes: buildDemoPdf("Vnitrni sdeleni PDF. Tento dokument slouzi jako ukazka knihovny intrawebu."),
    categoryId: metodika.id,
    uploadedById: authorId,
    tagIds: [tags.provoz.id],
    groups,
    audience: [],
  });
  await writeBinaryDocument({
    prisma,
    uploadDir,
    storagePath: "33333333-3333-4333-8333-000000000012.docx",
    fileName: "pokyny-docx.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    title: "Pokyny DOCX",
    description: "Ukázkový publikovaný DOCX dokument pro knihovnu a RAG.",
    bytes: buildDemoDocx("Pokyny DOCX. Tento dokument slouzi jako ukazka knihovny intrawebu."),
    categoryId: hr.id,
    uploadedById: authorId,
    tagIds: [tags.hr.id],
    groups,
    audience: [],
  });
  await writeBinaryDocument({
    prisma,
    uploadDir,
    storagePath: "33333333-3333-4333-8333-000000000013.xlsx",
    fileName: "prehled-xlsx.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    title: "Přehled XLSX",
    description: "Ukázkový publikovaný XLSX dokument pro knihovnu a RAG.",
    bytes: buildDemoXlsx([
      ["Polozka", "Hodnota"],
      ["Ukazka", "Prehled XLSX pro knihovnu intrawebu"],
    ]),
    categoryId: novinky.id,
    uploadedById: authorId,
    tagIds: [tags.provoz.id],
    groups,
    audience: [],
  });
}

async function seedPobockyHub(prisma: SeedPrisma, authorId: string): Promise<void> {
  const existingHub = await prisma.page.findUnique({ where: { slug: "pobocky" } });
  if (existingHub?.deletedAt) {
    return;
  }
  const hub =
    existingHub ??
    (await prisma.page.create({
      data: {
        title: "Pobočky",
        slug: "pobocky",
        body: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Rozcestník firemních poboček. Vyberte lokalitu.", styles: {} }],
          },
        ],
        status: "PUBLISHED",
        isHub: true,
        sortOrder: 30,
        authorId,
        publishedAt: new Date("2026-12-01T08:00:00.000Z"),
      },
    }));
  if (existingHub) {
    await prisma.page.update({
      where: { id: existingHub.id },
      data: {
        isHub: true,
        sortOrder: 30,
      },
    });
  }

  const children = [
    { slug: "pobocka-zlin-za-dvorem", sortOrder: 10 },
    { slug: "pobocka-praha-flow", sortOrder: 20 },
  ];
  for (const child of children) {
    const page = await prisma.page.findUnique({ where: { slug: child.slug } });
    if (!page || page.deletedAt) {
      continue;
    }
    await prisma.page.update({
      where: { id: page.id },
      data: {
        parentId: page.parentId ?? hub.id,
        sortOrder: child.sortOrder,
      },
    });
  }
}
