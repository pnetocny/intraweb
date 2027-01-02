import type { Prisma } from "@/generated/prisma/client";

export const AUDIT_CATEGORIES = [
  { key: "mandatory", label: "Povinné čtení" },
  { key: "forms", label: "Formuláře" },
  { key: "merch", label: "Kredity a mzdy" },
  { key: "import", label: "Import obsahu" },
  { key: "users", label: "Uživatelé a práva" },
  { key: "content", label: "Obsah a média" },
  { key: "system", label: "Systém" },
] as const;

export type AuditCategoryKey = (typeof AUDIT_CATEGORIES)[number]["key"];

export function isAuditCategoryKey(value: unknown): value is AuditCategoryKey {
  return AUDIT_CATEGORIES.some((item) => item.key === value);
}

const AUDIT_CATEGORY_LABELS: Record<AuditCategoryKey, string> = {
  mandatory: "Povinné čtení",
  forms: "Formuláře",
  merch: "Kredity a mzdy",
  import: "Import obsahu",
  users: "Uživatelé a práva",
  content: "Obsah a média",
  system: "Systém",
};

const ACTION_LABELS: Record<string, string> = {
  // Povinné čtení
  READ_RECEIPT_CONFIRM: "Potvrzení povinného přečtení",
  READ_RECEIPT_EXPORT: "Export potvrzení o přečtení",
  NEWS_REMINDER_UPDATE: "Změna časování povinného čtení",

  // Formuláře
  FORM_SUBMISSION_CREATE: "Odeslání formuláře",
  FORM_SUBMISSION_WORKFLOW: "Změna stavu žádosti ve formuláři",
  FORM_SUBMISSION_EXPORT: "Export odpovědí formuláře",

  // Kredity, merch a mzdy
  MERCH_CREDIT_ADJUST: "Individuální úprava kreditů",
  MERCH_CREDIT_BULK_IMPORT: "Hromadný import kreditů",
  MERCH_CREDITS_EXPORT: "Export přehledu kreditů",
  MERCH_ORDER_CREATE: "Vytvoření merch objednávky",
  MERCH_ORDER_FULFILL: "Vyřízení merch objednávky",
  MERCH_ORDER_CANCEL: "Storno merch objednávky",
  MERCH_PAYROLL_EXPORT: "Export srážek pro mzdovou účtárnu",
  MERCH_RATE_UPDATE: "Změna kurzu kreditů",
  MERCH_PRODUCT_CREATE: "Vytvoření merch produktu",
  MERCH_PRODUCT_UPDATE: "Úprava merch produktu",
  MERCH_PRODUCT_TRASH: "Přesun merch produktu do koše",
  MERCH_PRODUCT_RESTORE: "Obnovení merch produktu z koše",
  MERCH_PRODUCT_DELETE: "Trvalé smazání merch produktu",
  MERCH_PRODUCT_REORDER: "Změna pořadí merch produktů",
  MERCH_PRODUCT_IMAGE_ADD: "Přidání obrázku merch produktu",
  MERCH_PRODUCT_IMAGE_UPDATE: "Úprava obrázku merch produktu",
  MERCH_PRODUCT_IMAGE_DELETE: "Smazání obrázku merch produktu",
  MERCH_PRODUCT_IMAGE_REORDER: "Změna pořadí obrázků produktu",
  MERCH_VARIANT_CREATE: "Vytvoření varianty produktu",
  MERCH_VARIANT_UPDATE: "Úprava varianty produktu",
  MERCH_VARIANT_DELETE: "Smazání varianty produktu",
  MERCH_VARIANT_DEACTIVATE: "Deaktivace varianty produktu",
  MERCH_VARIANT_IMAGE: "Změna obrázku varianty produktu",
  MERCH_VARIANT_MATRIX: "Hromadné vygenerování variant",

  // Import obsahu (zrušená funkce — zachováno pro čitelnost historických záznamů)
  CONTENT_IMPORT_COMMIT: "Hromadný import obsahu (zrušená funkce)",
  CONTENT_IMPORT_APPEND: "Doplnění obsahu z importu (zrušená funkce)",

  // Uživatelé a práva
  USER_UPDATE: "Úprava uživatele a oprávnění",
  ADMIN_BOOTSTRAP: "Inicializace prvního administrátora",
  ADFS_UNKNOWN_GROUP_IGNORED: "Ignorovaná neznámá ADFS skupina",

  // Obsah, stránky, ankety a média
  ARTICLE_CREATE: "Vytvoření aktuality",
  ARTICLE_UPDATE: "Úprava aktuality",
  ARTICLE_PUBLISH: "Publikování aktuality",
  ARTICLE_ARCHIVE: "Archivace aktuality",
  ARTICLE_EXPORT: "Export aktualit",
  ARTICLE_TAG_ADD: "Přidání štítku k aktualitě",
  ARTICLE_TAG_REMOVE: "Odebrání štítku z aktuality",
  DOCUMENT_UPLOAD: "Nahrání dokumentu",
  DOCUMENT_ARCHIVE: "Archivace dokumentu",
  DOCUMENT_EXPORT: "Export seznamu dokumentů",
  DOCUMENT_TAG_ADD: "Přidání štítku k dokumentu",
  DOCUMENT_TAG_REMOVE: "Odebrání štítku z dokumentu",
  PAGE_DRAFT: "Uložení konceptu stránky",
  PAGE_PUBLISH: "Publikování stránky",
  PAGE_ARCHIVE: "Archivace stránky",
  POLL_CREATE: "Vytvoření ankety",
  POLL_UPDATE: "Úprava ankety",
  POLL_PUBLISH: "Publikování ankety",
  POLL_ARCHIVE: "Ukončení / archivace ankety",
  POLL_DELETE: "Smazání ankety",
  POLL_EXPORT: "Export výsledků ankety",
  MEDIA_UPLOAD: "Nahrání média",
  CONTENT_BULK: "Hromadná operace s obsahem",
  CONTENT_TRASH: "Přesun obsahu do koše",
  CONTENT_RESTORE: "Obnovení obsahu z koše",
  CONTENT_PURGE: "Trvalé smazání obsahu z koše",
  CATEGORY_CREATE: "Vytvoření kategorie",
  CATEGORY_UPDATE: "Úprava kategorie",
  CATEGORY_DELETE: "Smazání kategorie",
  TAG_CREATE: "Vytvoření štítku",
  TAG_RENAME: "Přejmenování štítku",
  TAG_MERGE: "Sloučení štítků",
  TAG_DELETE: "Smazání štítku",

  // Systém, nastavení a audit
  HOME_SETTINGS_UPDATE: "Úprava nastavení domovské stránky",
  APPEARANCE_UPDATE: "Úprava vzhledu portálu",
  MODULE_CONFIG_UPDATE: "Změna konfigurace modulů",
  PEOPLE_DIRECTORY_VIEW_UPDATE: "Změna zobrazení adresáře lidí",
  QUICK_LINK_CREATE: "Přidání rychlého odkazu",
  QUICK_LINK_UPDATE: "Úprava rychlého odkazu",
  QUICK_LINK_DELETE: "Smazání rychlého odkazu",
  RAG_REINDEX: "Reindexace AI chatbota",
  RAG_CHAT_QUERY: "Dotaz na AI chatbota",
  CHATBOT_INSTRUCTIONS_UPDATE: "Úprava vlastních instrukcí AI chatbota",
  RAG_ARTICLE_REINDEX_FAILED: "Chyba indexace aktuality do AI",
  RAG_DOCUMENT_REINDEX_FAILED: "Chyba indexace dokumentu do AI",
  AUDIT_LOG_EXPORT: "Export auditních logů",
  AUDIT_ARCHIVE_DOWNLOAD: "Stažení archivního balíčku (.zip)",
  AUDIT_RETENTION_UPDATE: "Úprava retenční politiky logů",
};

const ENTITY_LABELS: Record<string, string> = {
  Article: "Aktualita",
  ARTICLE: "Aktualita",
  Document: "Dokument",
  DOCUMENT: "Dokument",
  DocumentChunk: "AI index dokumentů",
  Page: "Stránka",
  PAGE: "Stránka",
  FormDefinition: "Formulář",
  FORM: "Formulář",
  FormSubmission: "Odeslaný formulář",
  ReadReceipt: "Potvrzení o přečtení",
  MerchCreditLedger: "Kreditový účet",
  MerchOrder: "Objednávka merche",
  MerchProduct: "Produkt merche",
  MERCH_PRODUCT: "Produkt merche",
  MerchProductImage: "Obrázek merche",
  MerchProductVariant: "Varianta merche",
  Poll: "Anketa",
  POLL: "Anketa",
  MediaAsset: "Médium",
  Category: "Kategorie",
  Tag: "Štítek",
  QuickLink: "Rychlý odkaz",
  QUICK_LINK: "Rychlý odkaz",
  User: "Uživatel",
  ImportBatch: "Import obsahu (zrušená funkce)",
  SiteSettings: "Nastavení portálu",
  ModuleConfig: "Konfigurace modulů",
  DASHBOARD_WIDGET: "Widget nástěnky",
  AuditLog: "Auditní log",
  AuditArchive: "Archivní balíček",
};

const CATEGORY_ACTIONS: Record<AuditCategoryKey, string[]> = {
  mandatory: ["READ_RECEIPT_CONFIRM", "READ_RECEIPT_EXPORT", "NEWS_REMINDER_UPDATE"],
  forms: ["FORM_SUBMISSION_CREATE", "FORM_SUBMISSION_WORKFLOW", "FORM_SUBMISSION_EXPORT"],
  merch: [
    "MERCH_CREDIT_ADJUST",
    "MERCH_CREDIT_BULK_IMPORT",
    "MERCH_CREDITS_EXPORT",
    "MERCH_ORDER_CREATE",
    "MERCH_ORDER_FULFILL",
    "MERCH_ORDER_CANCEL",
    "MERCH_PAYROLL_EXPORT",
    "MERCH_RATE_UPDATE",
    "MERCH_PRODUCT_CREATE",
    "MERCH_PRODUCT_UPDATE",
    "MERCH_PRODUCT_TRASH",
    "MERCH_PRODUCT_RESTORE",
    "MERCH_PRODUCT_DELETE",
    "MERCH_PRODUCT_REORDER",
    "MERCH_PRODUCT_IMAGE_ADD",
    "MERCH_PRODUCT_IMAGE_UPDATE",
    "MERCH_PRODUCT_IMAGE_DELETE",
    "MERCH_PRODUCT_IMAGE_REORDER",
    "MERCH_VARIANT_CREATE",
    "MERCH_VARIANT_UPDATE",
    "MERCH_VARIANT_DELETE",
    "MERCH_VARIANT_DEACTIVATE",
    "MERCH_VARIANT_IMAGE",
    "MERCH_VARIANT_MATRIX",
  ],
  import: ["CONTENT_IMPORT_COMMIT", "CONTENT_IMPORT_APPEND"],
  users: ["USER_UPDATE", "ADMIN_BOOTSTRAP", "ADFS_UNKNOWN_GROUP_IGNORED"],
  content: [
    "ARTICLE_CREATE",
    "ARTICLE_UPDATE",
    "ARTICLE_PUBLISH",
    "ARTICLE_ARCHIVE",
    "ARTICLE_EXPORT",
    "ARTICLE_TAG_ADD",
    "ARTICLE_TAG_REMOVE",
    "DOCUMENT_UPLOAD",
    "DOCUMENT_ARCHIVE",
    "DOCUMENT_EXPORT",
    "DOCUMENT_TAG_ADD",
    "DOCUMENT_TAG_REMOVE",
    "PAGE_DRAFT",
    "PAGE_PUBLISH",
    "PAGE_ARCHIVE",
    "POLL_CREATE",
    "POLL_UPDATE",
    "POLL_PUBLISH",
    "POLL_ARCHIVE",
    "POLL_DELETE",
    "POLL_EXPORT",
    "MEDIA_UPLOAD",
    "CONTENT_BULK",
    "CONTENT_TRASH",
    "CONTENT_RESTORE",
    "CONTENT_PURGE",
    "CATEGORY_CREATE",
    "CATEGORY_UPDATE",
    "CATEGORY_DELETE",
    "TAG_CREATE",
    "TAG_RENAME",
    "TAG_MERGE",
    "TAG_DELETE",
  ],
  system: [
    "HOME_SETTINGS_UPDATE",
    "APPEARANCE_UPDATE",
    "MODULE_CONFIG_UPDATE",
    "PEOPLE_DIRECTORY_VIEW_UPDATE",
    "QUICK_LINK_CREATE",
    "QUICK_LINK_UPDATE",
    "QUICK_LINK_DELETE",
    "RAG_REINDEX",
    "RAG_CHAT_QUERY",
    "CHATBOT_INSTRUCTIONS_UPDATE",
    "RAG_ARTICLE_REINDEX_FAILED",
    "RAG_DOCUMENT_REINDEX_FAILED",
    "AUDIT_LOG_EXPORT",
    "AUDIT_ARCHIVE_DOWNLOAD",
    "AUDIT_RETENTION_UPDATE",
  ],
};

const CATEGORY_ENTITIES: Record<AuditCategoryKey, string[]> = {
  mandatory: ["ReadReceipt"],
  forms: ["FormDefinition", "FormSubmission", "FORM"],
  merch: [
    "MerchCreditLedger",
    "MerchOrder",
    "MerchProduct",
    "MERCH_PRODUCT",
    "MerchProductImage",
    "MerchProductVariant",
  ],
  import: ["ImportBatch"],
  users: ["User"],
  content: ["Article", "ARTICLE", "Document", "DOCUMENT", "Page", "PAGE", "Poll", "POLL", "MediaAsset", "Category", "Tag"],
  system: ["SiteSettings", "ModuleConfig", "QuickLink", "QUICK_LINK", "DocumentChunk", "DASHBOARD_WIDGET", "AuditLog", "AuditArchive"],
};

export function translateAuditAction(action: string): string {
  return ACTION_LABELS[action] ?? `Událost (${action})`;
}

export function translateAuditEntityType(entityType: string): string {
  return ENTITY_LABELS[entityType] ?? entityType;
}

export function getAuditCategoryLabel(category: AuditCategoryKey): string {
  return AUDIT_CATEGORY_LABELS[category];
}

export function getAuditCategoryForLog(action: string, entityType: string): AuditCategoryKey {
  for (const category of AUDIT_CATEGORIES) {
    if (CATEGORY_ACTIONS[category.key].includes(action)) {
      return category.key;
    }
  }
  for (const category of AUDIT_CATEGORIES) {
    if (CATEGORY_ENTITIES[category.key].includes(entityType)) {
      return category.key;
    }
  }
  return "system";
}

export function getAuditCategoryWhereClause(category: AuditCategoryKey): Prisma.AuditLogWhereInput {
  if (category === "system") {
    const nonSystemActions = (["mandatory", "forms", "merch", "import", "users", "content"] as AuditCategoryKey[])
      .flatMap((key) => CATEGORY_ACTIONS[key]);
    const nonSystemEntities = (["mandatory", "forms", "merch", "import", "users", "content"] as AuditCategoryKey[])
      .flatMap((key) => CATEGORY_ENTITIES[key]);
    return {
      OR: [
        { action: { in: CATEGORY_ACTIONS.system } },
        {
          AND: [
            { action: { notIn: nonSystemActions } },
            { entityType: { notIn: nonSystemEntities } },
          ],
        },
      ],
    };
  }
  return {
    OR: [
      { action: { in: CATEGORY_ACTIONS[category] } },
      { entityType: { in: CATEGORY_ENTITIES[category] } },
    ],
  };
}

export function findMatchingActionCodes(czechOrCodeQuery: string): string[] {
  const needle = czechOrCodeQuery.trim().toLocaleLowerCase("cs-CZ");
  if (!needle) {
    return [];
  }
  return Object.entries(ACTION_LABELS)
    .filter(
      ([code, label]) =>
        code.toLocaleLowerCase("cs-CZ").includes(needle) ||
        label.toLocaleLowerCase("cs-CZ").includes(needle),
    )
    .map(([code]) => code);
}

export function findMatchingEntityTypes(czechOrCodeQuery: string): string[] {
  const needle = czechOrCodeQuery.trim().toLocaleLowerCase("cs-CZ");
  if (!needle) {
    return [];
  }
  return Object.entries(ENTITY_LABELS)
    .filter(
      ([code, label]) =>
        code.toLocaleLowerCase("cs-CZ").includes(needle) ||
        label.toLocaleLowerCase("cs-CZ").includes(needle),
    )
    .map(([code]) => code);
}
