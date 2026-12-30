import path from "node:path";
import { describe, expect, it } from "vitest";
import { isSafeContentUrl, isSafeLinkUrl } from "@/lib/safe-url";
import {
  extractMediaIdsFromBody,
  sanitizeBlockNoteColors,
  validateBlockNoteContent,
  validateBlockNoteUrls,
  type BlockNoteBlock,
} from "@/lib/blocknote-content";
import {
  shouldPreferHtmlOverMarkdown,
  stripDisallowedInlineCss,
} from "@/features/editor/paste-normalize";
import { proseIndentClass } from "@/lib/prose-tokens";
import { extractArticleText } from "@/lib/rag/extract";
import {
  buildMediaStoragePath,
  isPathInsidePublicDir,
  resolveMediaStoragePath,
  validateMediaImage,
} from "@/lib/media-uploads";
import { canUserUploadMedia, evaluateMediaAccess } from "@/features/media/media-service";
import { POST as uploadMediaRoute } from "@/app/api/v1/media/route";
import { GET as downloadMediaRoute } from "@/app/api/v1/media/[id]/route";
import { TEST_CONTENT, TEST_USERS } from "@/lib/test-fixtures";

const VALID_PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const VALID_JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const VALID_WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);

describe("sanitizace URL a validace bloků editoru", () => {
  it("povolí bezpečné odkazy https, http, mailto a relativní /", () => {
    expect(isSafeLinkUrl("https://monetplus.cz/kontakt")).toBe(true);
    expect(isSafeLinkUrl("http://intranet.local/stranka")).toBe(true);
    expect(isSafeLinkUrl("mailto:podpora@monetplus.cz")).toBe(true);
    expect(isSafeLinkUrl("/aktuality/novinka")).toBe(true);
  });

  it("odmítne javascript:, data:, vbscript: a protokolově relativní //", () => {
    expect(isSafeLinkUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeLinkUrl("JAVASCRIPT:alert(1)")).toBe(false);
    expect(isSafeLinkUrl("data:text/html,<script>alert(1)</script>")).toBe(false);
    expect(isSafeLinkUrl("vbscript:msgbox(1)")).toBe(false);
    expect(isSafeLinkUrl("//evil.example/phish")).toBe(false);
    expect(isSafeLinkUrl("/\\evil")).toBe(false);
    expect(isSafeContentUrl("data:image/svg+xml,<svg/>")).toBe(false);
  });

  it("přijme kompletní platný dokument s H1–H4, indexy, sémantickými barvami, calloutem, tabulkou a obrázkem", () => {
    const mediaId = "11111111-1111-4111-8111-111111111111";
    const blocks: BlockNoteBlock[] = [
      { type: "heading", props: { level: 1, textAlignment: "left" }, content: [{ type: "text", text: "H1", styles: {} }] },
      { type: "heading", props: { level: 4, textAlignment: "center" }, content: [{ type: "text", text: "H4", styles: {} }] },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "x", styles: { bold: true, textColor: "primary", backgroundColor: "accent" } },
          { type: "text", text: "2", styles: { superscript: true } },
          { type: "text", text: "O", styles: { subscript: true, code: true } },
          {
            type: "link",
            href: "mailto:hr@monetplus.cz",
            content: [{ type: "text", text: "HR", styles: { linkTarget: "same" } }],
          },
        ],
      },
      {
        type: "callout",
        props: { variant: "warning", borderColor: "primary" },
        content: [{ type: "text", text: "Důležité upozornění", styles: {} }],
      },
      {
        type: "table",
        content: {
          type: "tableContent",
          headerRows: 1,
          rows: [
            { cells: [[{ type: "text", text: "Sloupec", styles: { bold: true } }]] },
            { cells: [[{ type: "text", text: "Hodnota", styles: { textColor: "success" } }]] },
          ],
        },
      },
      {
        type: "image",
        props: {
          url: `/api/v1/media/${mediaId}`,
          alt: "Ukázka pracoviště",
          caption: "Zlín 2026",
          alignment: "right",
          size: "medium",
        },
      },
    ];

    expect(validateBlockNoteUrls(blocks)).toEqual({ ok: true });
    expect(validateBlockNoteContent(blocks)).toEqual({ ok: true });
    expect(extractMediaIdsFromBody(blocks)).toEqual([mediaId]);
  });

  it("sanitizeBlockNoteColors odstraní cizí vložené barvy (rgb/hex/gray) na blocích, inline textu i v tabulkách a zachová povolené brand barvy", () => {
    const pasted: BlockNoteBlock[] = [
      {
        type: "paragraph",
        props: { textColor: "rgb(34, 34, 34)", backgroundColor: "#ffffff" },
        content: [
          {
            type: "text",
            text: "Vložený text",
            styles: { bold: true, textColor: "#000000", backgroundColor: "rgb(255, 255, 0)" },
          },
          {
            type: "text",
            text: "Brand zvýraznění",
            styles: { textColor: "primary", backgroundColor: "warning" },
          },
        ],
      },
      {
        type: "table",
        content: {
          type: "tableContent",
          rows: [
            {
              cells: [
                {
                  type: "tableCell",
                  props: { textColor: "gray", backgroundColor: "#eeeeee" },
                  content: [{ type: "text", text: "Buňka", styles: { textColor: "blue" } }],
                },
              ],
            },
          ],
        },
      },
    ];

    expect(validateBlockNoteContent(pasted).ok).toBe(false);
    const cleaned = sanitizeBlockNoteColors(pasted);
    expect(cleaned.changed).toBe(true);
    expect(validateBlockNoteContent(cleaned.blocks)).toEqual({ ok: true });

    const firstParagraph = cleaned.blocks[0];
    expect(firstParagraph?.props?.textColor).toBe("default");
    expect(firstParagraph?.props?.backgroundColor).toBe("default");
    const firstContent = Array.isArray(firstParagraph?.content) ? firstParagraph.content : [];
    expect(firstContent[0]).toMatchObject({ type: "text", text: "Vložený text", styles: { bold: true } });
    expect((firstContent[0] as { styles?: Record<string, unknown> })?.styles?.textColor).toBeUndefined();
    expect(firstContent[1]).toMatchObject({
      type: "text",
      text: "Brand zvýraznění",
      styles: { textColor: "primary", backgroundColor: "warning" },
    });
  });

  it("paste-normalize preferuje bohaté HTML (nadpisy, odkazy) před plain textem s odrážkami, ale čistý Markdown nechá jako Markdown", () => {
    // Word / Google Docs / web má H1/H2/odkaz v HTML a "- bod" v text/plain -> MUSÍ zvolit HTML!
    expect(
      shouldPreferHtmlOverMarkdown(
        '<h1 style="color:#000">Benefity</h1><h2>Stravenky</h2><p><a href="https://example.com">Odkaz</a></p><ul><li>Bod 1</li><li>Bod 2</li></ul>',
        "Benefity\nStravenky\nOdkaz\n- Bod 1\n- Bod 2",
      ),
    ).toBe(true);

    // Zkopírovaný čistý Markdown bez HTML -> nechá jako Markdown
    expect(
      shouldPreferHtmlOverMarkdown("", "# Benefity\n\n## Stravenky\n\n[Odkaz](https://example.com)"),
    ).toBe(false);

    // Markdown zkopírovaný z <pre>/<div> bez sémantických tagů -> nechá jako Markdown
    expect(
      shouldPreferHtmlOverMarkdown(
        "<div># Benefity</div><div>[Odkaz](https://example.com)</div>",
        "# Benefity\n[Odkaz](https://example.com)",
      ),
    ).toBe(false);

    // stripDisallowedInlineCss smaže barvy a fonty, zachová tučné/kurzívu/zarovnání
    expect(
      stripDisallowedInlineCss(
        "color: rgb(34, 34, 34); background-color: #ffffff; font-family: Arial; font-size: 14pt; font-weight: 700; font-style: italic; text-align: center;",
      ),
    ).toBe("font-weight: 700; font-style: italic; text-align: center");
  });

  it("validuje odsazení odstavce zleva (indent 0–4) a odmítne neplatnou úroveň", () => {
    const validBlocks: BlockNoteBlock[] = [
      {
        type: "paragraph",
        props: { indent: 2, textAlignment: "left" },
        content: [{ type: "text", text: "Odsazený odstavec", styles: {} }],
      },
    ];
    expect(validateBlockNoteContent(validBlocks)).toEqual({ ok: true });
    expect(proseIndentClass(0)).toBe("");
    expect(proseIndentClass(2)).toBe("intraweb-indent-2");
    expect(proseIndentClass(4)).toBe("intraweb-indent-4");
    expect(proseIndentClass(5)).toBe("");

    const invalidBlocks: BlockNoteBlock[] = [
      {
        type: "paragraph",
        props: { indent: 5 },
        content: [{ type: "text", text: "Moc odsazený", styles: {} }],
      },
    ];
    const invalid = validateBlockNoteContent(invalidBlocks);
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) {
      expect(invalid.issue).toBe("invalid_block");
    }
  });

  it("odmítne javascript: URL i v tabulce a v odkazu", () => {
    const blocks: BlockNoteBlock[] = [
      {
        type: "table",
        content: {
          type: "tableContent",
          rows: [
            {
              cells: [
                [
                  {
                    type: "link",
                    href: "javascript:alert(document.cookie)",
                    content: [{ type: "text", text: "Klik", styles: {} }],
                  },
                ],
              ],
            },
          ],
        },
      },
    ];

    const result = validateBlockNoteContent(blocks);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issue).toBe("unsafe_url");
    }
  });

  it("odmítne libovolnou hex nebo neznámou barvu mimo sémantický allowlist", () => {
    const hexInline: BlockNoteBlock[] = [
      {
        type: "paragraph",
        content: [{ type: "text", text: "Barevný", styles: { textColor: "#ff00ff" } }],
      },
    ];
    const hexResult = validateBlockNoteContent(hexInline);
    expect(hexResult.ok).toBe(false);
    if (!hexResult.ok) {
      expect(hexResult.issue).toBe("invalid_color");
    }

    const unknownCalloutBorder: BlockNoteBlock[] = [
      {
        type: "callout",
        props: { variant: "info", borderColor: "purple" },
        content: [{ type: "text", text: "Box", styles: {} }],
      },
    ];
    const borderResult = validateBlockNoteContent(unknownCalloutBorder);
    expect(borderResult.ok).toBe(false);
    if (!borderResult.ok) {
      expect(borderResult.issue).toBe("invalid_color");
    }
  });

  it("odmítne neplatnou úroveň nadpisu, variantu calloutu a zarovnání obrázku", () => {
    const badHeading = validateBlockNoteContent([
      { type: "heading", props: { level: 5 }, content: [{ type: "text", text: "H5", styles: {} }] },
    ]);
    expect(badHeading.ok).toBe(false);

    const badImage = validateBlockNoteContent([
      { type: "image", props: { url: "/api/v1/media/11111111-1111-4111-8111-111111111111", alignment: "float-evil" } },
    ]);
    expect(badImage.ok).toBe(false);
  });
});

describe("RAG extrakce nových bloků i starších článků", () => {
  it("vyextrahuje H1–H4, citaci, callout, tabulku a popisek obrázku", () => {
    const extracted = extractArticleText({
      title: "Bezpečnost práce",
      perex: "Nová pravidla od ledna.",
      body: [
        { type: "heading", props: { level: 1 }, content: [{ type: "text", text: "Úvodní část", styles: {} }] },
        { type: "heading", props: { level: 4 }, content: [{ type: "text", text: "Detailní postup", styles: {} }] },
        { type: "quote", content: [{ type: "text", text: "Bezpečnost má přednost.", styles: {} }] },
        {
          type: "callout",
          props: { variant: "important", borderColor: "primary" },
          content: [{ type: "text", text: "Potvrďte školení do pátku.", styles: {} }],
        },
        {
          type: "table",
          content: {
            type: "tableContent",
            headerRows: 1,
            rows: [
              { cells: [[{ type: "text", text: "Pobočka", styles: {} }], [{ type: "text", text: "Termín", styles: {} }]] },
              { cells: [[{ type: "text", text: "Zlín", styles: {} }], [{ type: "text", text: "15. 1.", styles: {} }]] },
            ],
          },
        },
        {
          type: "image",
          props: {
            url: "/api/v1/media/11111111-1111-4111-8111-111111111111",
            alt: "Únikový východ",
            caption: "Plánek evakuace budovy A",
            alignment: "center",
            size: "large",
          },
        },
        { type: "divider" },
      ],
    });

    expect(extracted).toContain("# Úvodní část");
    expect(extracted).toContain("#### Detailní postup");
    expect(extracted).toContain("> Bezpečnost má přednost.");
    expect(extracted).toContain("[Důležité] Potvrďte školení do pátku.");
    expect(extracted).toContain("Pobočka | Termín");
    expect(extracted).toContain("Zlín | 15. 1.");
    expect(extracted).toContain("[Obrázek: Plánek evakuace budovy A — Únikový východ]");
  });

  it("zvládne zpětně starší formát článků i prázdné nebo neplatné body bez pádu", () => {
    const legacy = extractArticleText({
      title: "Starší článek",
      perex: "Krátký úvod",
      body: [{ type: "paragraph", content: "Prostý řetězec ze starší verze" }],
    });
    expect(legacy).toContain("Starší článek");
    expect(legacy).toContain("Prostý řetězec ze starší verze");

    const empty = extractArticleText({ title: "Bez těla", perex: "", body: null });
    expect(empty).toBe("Bez těla");
  });
});

describe("bezpečnost uploadu a downloadu obrázků (/api/v1/media)", () => {
  it("přijme platné JPEG, PNG a WebP a odmítne SVG, špatný MIME, falešný obsah a překročení limitu", () => {
    expect(validateMediaImage({ originalName: "foto.png", mimeType: "image/png", bytes: VALID_PNG }).ok).toBe(true);
    expect(validateMediaImage({ originalName: "foto.jpg", mimeType: "image/jpeg", bytes: VALID_JPEG }).ok).toBe(true);
    expect(validateMediaImage({ originalName: "foto.webp", mimeType: "image/webp", bytes: VALID_WEBP }).ok).toBe(true);

    const svg = validateMediaImage({
      originalName: "xss.svg",
      mimeType: "image/svg+xml",
      bytes: new TextEncoder().encode("<svg onload=alert(1)/>"),
    });
    expect(svg.ok).toBe(false);

    const fakePng = validateMediaImage({
      originalName: "fake.png",
      mimeType: "image/png",
      bytes: new TextEncoder().encode("not a png"),
    });
    expect(fakePng.ok).toBe(false);

    const badMime = validateMediaImage({
      originalName: "foto.png",
      mimeType: "text/html",
      bytes: VALID_PNG,
    });
    expect(badMime.ok).toBe(false);

    const tooLarge = validateMediaImage({
      originalName: "velky.png",
      mimeType: "image/png",
      bytes: VALID_PNG,
      maxBytes: 4,
    });
    expect(tooLarge.ok).toBe(false);
  });

  it("ukládá obrázky výhradně mimo public/ a odmítne path traversal", () => {
    const storagePath = buildMediaStoragePath(".png");
    const resolved = resolveMediaStoragePath(storagePath);
    expect(resolved).not.toBeNull();
    expect(resolved ? isPathInsidePublicDir(resolved) : true).toBe(false);
    expect(isPathInsidePublicDir(path.resolve(process.cwd(), "public", "icons", "test.png"))).toBe(true);

    expect(resolveMediaStoragePath("../public/secret.png")).toBeNull();
    expect(resolveMediaStoragePath("media/../../secret.png")).toBeNull();
    expect(resolveMediaStoragePath("secret.png")).toBeNull();
    expect(resolveMediaStoragePath("media/not-a-uuid.png")).toBeNull();
  });

  it("uplatní fail-closed oprávnění pro upload i ABAC download (C4: T1 povoleno, T3 odepřeno)", () => {
    expect(canUserUploadMedia(null)).toBe(false);
    expect(canUserUploadMedia(TEST_USERS.T2, "ARTICLE")).toBe(false);
    expect(canUserUploadMedia(TEST_USERS.T4, "ARTICLE")).toBe(true);
    expect(canUserUploadMedia(TEST_USERS.T5, "ARTICLE")).toBe(true);

    const c4Asset = {
      entityType: "ARTICLE",
      entityId: "11111111-1111-4111-8111-111111111111",
      uploadedById: TEST_USERS.T4.id,
    };
    const c4Entity = {
      status: "PUBLISHED" as const,
      targetGroups: TEST_CONTENT.C4,
      moduleEnabled: true,
      moduleKey: "news",
    };

    expect(evaluateMediaAccess({ user: null, asset: c4Asset, entity: c4Entity })).toBe(false);
    expect(evaluateMediaAccess({ user: TEST_USERS.T1, asset: c4Asset, entity: c4Entity })).toBe(true);
    expect(evaluateMediaAccess({ user: TEST_USERS.T3, asset: c4Asset, entity: c4Entity })).toBe(false);
    expect(
      evaluateMediaAccess({
        user: TEST_USERS.T1,
        asset: c4Asset,
        entity: { ...c4Entity, moduleEnabled: false },
      }),
    ).toBe(false);

    // Nepřipojený rozpracovaný obrázek z editoru: vidí jen uploader (editor) a ADMIN, nikdy cizí uživatel
    const draftUpload = {
      entityType: "ARTICLE",
      entityId: null,
      uploadedById: TEST_USERS.T4.id,
    };
    expect(evaluateMediaAccess({ user: TEST_USERS.T4, asset: draftUpload })).toBe(true);
    expect(evaluateMediaAccess({ user: TEST_USERS.T5, asset: draftUpload })).toBe(true);
    expect(evaluateMediaAccess({ user: TEST_USERS.T1, asset: draftUpload })).toBe(false);
    expect(evaluateMediaAccess({ user: TEST_USERS.T3, asset: draftUpload })).toBe(false);
  });

  it("bez session vrátí POST /api/v1/media i GET /api/v1/media/[id] HTTP 401 UNAUTHENTICATED", async () => {
    const uploadRes = await uploadMediaRoute(new Request("http://localhost:3000/api/v1/media", { method: "POST" }));
    expect(uploadRes.status).toBe(401);
    const uploadJson = (await uploadRes.json()) as { error?: { code?: string } };
    expect(uploadJson.error?.code).toBe("UNAUTHENTICATED");

    const downloadRes = await downloadMediaRoute(
      new Request("http://localhost:3000/api/v1/media/11111111-1111-4111-8111-111111111111"),
      { params: Promise.resolve({ id: "11111111-1111-4111-8111-111111111111" }) },
    );
    expect(downloadRes.status).toBe(401);
    const downloadJson = (await downloadRes.json()) as { error?: { code?: string } };
    expect(downloadJson.error?.code).toBe("UNAUTHENTICATED");
  });
});
