import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { toCsv } from "@/lib/csv";
import { writeAuditLog } from "@/lib/audit";
import { formatDirectoryName } from "@/lib/people-directory";
import {
  formatPragueDateTime,
  PRAGUE_TIME_ZONE,
  zonedLocalToUtc,
} from "@/lib/prague-time";
import { buildZipArchive, sha256Hex } from "@/lib/zip-builder";
import { emptyFormBody, parseFormBody } from "@/lib/blocknote-content";
import {
  FORM_WORKFLOW_STATUS_LABELS,
  formatPayloadValue,
  parseWorkflowConfig,
} from "@/features/forms/form-schema";
import { MERCH_ORDER_STATUS_LABELS } from "@/features/merch/merch-status";
import {
  findMatchingActionCodes,
  findMatchingEntityTypes,
  getAuditCategoryForLog,
  getAuditCategoryLabel,
  getAuditCategoryWhereClause,
  isAuditCategoryKey,
  translateAuditAction,
  translateAuditEntityType,
  type AuditCategoryKey,
} from "@/features/audit/audit-catalog";
import type { CurrentUser } from "@/lib/current-user";

export const DEFAULT_AUDIT_RETENTION = {
  readReceiptMonths: 60,
  formSubmissionMonths: 60,
  merchMonths: 120,
  auditLogMonths: 36,
} as const;

export const MIN_RETENTION_MONTHS = 1;
export const MAX_RETENTION_MONTHS = 600;
export const MAX_EXPORT_RECORDS_PER_DATASET = 25_000;

export type AuditRetentionSettings = {
  readReceiptMonths: number;
  formSubmissionMonths: number;
  merchMonths: number;
  auditLogMonths: number;
};

export type AuditLogFilterParams = {
  from?: string | null;
  to?: string | null;
  category?: string | null;
  actor?: string | null;
  entityId?: string | null;
  q?: string | null;
  page?: number;
  pageSize?: number;
};

export type AuditLogListItem = {
  id: string;
  createdAt: string;
  createdAtPrague: string;
  action: string;
  actionLabel: string;
  entityType: string;
  entityTypeLabel: string;
  category: AuditCategoryKey;
  categoryLabel: string;
  entityId: string | null;
  actorId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  ipHash: string | null;
  payload: Record<string, unknown>;
};

export type AuditLogPageResult = {
  items: AuditLogListItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type AuditExportDataset =
  | "read-receipts"
  | "form-submissions"
  | "merch"
  | "audit-log";

export type AuditExportFormat = "csv" | "jsonl";

export type RecentAuditExportRow = {
  id: string;
  createdAt: string;
  createdAtPrague: string;
  action: string;
  actionLabel: string;
  actorName: string;
  actorEmail: string | null;
  periodLabel: string;
  packageLabel: string;
  recordSummary: string;
};

export type ArchiveManifestFileEntry = {
  fileName: string;
  dataset: string;
  description: string;
  recordCount: number;
  byteSize: number;
  sha256: string;
};

export type AuditArchiveManifest = {
  schemaVersion: 1;
  exportedAtPrague: string;
  exportedAtIso: string;
  timezone: string;
  period: {
    from: string | null;
    to: string | null;
  };
  exportedBy: {
    id: string;
    name: string;
    email: string;
  };
  retentionPolicyMonths: AuditRetentionSettings;
  files: ArchiveManifestFileEntry[];
};

export function isAuditExportDataset(value: unknown): value is AuditExportDataset {
  return (
    value === "read-receipts" ||
    value === "form-submissions" ||
    value === "merch" ||
    value === "audit-log"
  );
}

export function isAuditExportFormat(value: unknown): value is AuditExportFormat {
  return value === "csv" || value === "jsonl";
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  return value as Record<string, unknown>;
}

export function parseDateBoundary(
  raw: string | null | undefined,
  boundary: "start" | "end",
): Date | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnly) {
    const year = Number.parseInt(dateOnly[1]!, 10);
    const month = Number.parseInt(dateOnly[2]!, 10);
    const day = Number.parseInt(dateOnly[3]!, 10);
    if (month < 1 || month > 12 || day < 1 || day > 31) {
      return null;
    }
    const base = zonedLocalToUtc(
      year,
      month,
      day,
      boundary === "start" ? 0 : 23,
      boundary === "start" ? 0 : 59,
      boundary === "start" ? 0 : 59,
      PRAGUE_TIME_ZONE,
    );
    return boundary === "end" ? new Date(base.getTime() + 999) : base;
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function buildDateRangeFilter(fromRaw?: string | null, toRaw?: string | null): Prisma.DateTimeFilter | undefined {
  const from = parseDateBoundary(fromRaw, "start");
  const to = parseDateBoundary(toRaw, "end");
  if (!from && !to) {
    return undefined;
  }
  return {
    ...(from ? { gte: from } : {}),
    ...(to ? { lte: to } : {}),
  };
}

export async function getAuditRetentionSettings(): Promise<AuditRetentionSettings> {
  const settings = await prisma.siteSettings.findUnique({
    where: { id: 1 },
    select: {
      retentionReadReceiptMonths: true,
      retentionFormSubmissionMonths: true,
      retentionMerchMonths: true,
      retentionAuditLogMonths: true,
    },
  });
  if (!settings) {
    return { ...DEFAULT_AUDIT_RETENTION };
  }
  return {
    readReceiptMonths: settings.retentionReadReceiptMonths,
    formSubmissionMonths: settings.retentionFormSubmissionMonths,
    merchMonths: settings.retentionMerchMonths,
    auditLogMonths: settings.retentionAuditLogMonths,
  };
}

export async function updateAuditRetentionSettings(
  actor: CurrentUser,
  input: AuditRetentionSettings,
): Promise<{ ok: true; data: AuditRetentionSettings } | { ok: false; issue: "forbidden" }> {
  if (actor.role !== "ADMIN") {
    return { ok: false, issue: "forbidden" };
  }

  const updated = await prisma.siteSettings.upsert({
    where: { id: 1 },
    create: {
      id: 1,
      siteName: "Firemní intraweb",
      retentionReadReceiptMonths: input.readReceiptMonths,
      retentionFormSubmissionMonths: input.formSubmissionMonths,
      retentionMerchMonths: input.merchMonths,
      retentionAuditLogMonths: input.auditLogMonths,
      updatedById: actor.id,
    },
    update: {
      retentionReadReceiptMonths: input.readReceiptMonths,
      retentionFormSubmissionMonths: input.formSubmissionMonths,
      retentionMerchMonths: input.merchMonths,
      retentionAuditLogMonths: input.auditLogMonths,
      updatedById: actor.id,
    },
    select: {
      retentionReadReceiptMonths: true,
      retentionFormSubmissionMonths: true,
      retentionMerchMonths: true,
      retentionAuditLogMonths: true,
    },
  });

  const data: AuditRetentionSettings = {
    readReceiptMonths: updated.retentionReadReceiptMonths,
    formSubmissionMonths: updated.retentionFormSubmissionMonths,
    merchMonths: updated.retentionMerchMonths,
    auditLogMonths: updated.retentionAuditLogMonths,
  };

  await writeAuditLog({
    actorId: actor.id,
    action: "AUDIT_RETENTION_UPDATE",
    entityType: "SiteSettings",
    entityId: "1",
    payload: data,
  });

  return { ok: true, data };
}

function buildAuditLogWhere(filters: AuditLogFilterParams): Prisma.AuditLogWhereInput {
  const conditions: Prisma.AuditLogWhereInput[] = [];

  const createdAtFilter = buildDateRangeFilter(filters.from, filters.to);
  if (createdAtFilter) {
    conditions.push({ createdAt: createdAtFilter });
  }

  if (filters.category && isAuditCategoryKey(filters.category)) {
    conditions.push(getAuditCategoryWhereClause(filters.category));
  }

  const actorQuery = filters.actor?.trim();
  if (actorQuery) {
    conditions.push({
      actor: {
        is: {
          OR: [
            { name: { contains: actorQuery, mode: "insensitive" } },
            { email: { contains: actorQuery, mode: "insensitive" } },
          ],
        },
      },
    });
  }

  const entityId = filters.entityId?.trim();
  if (entityId) {
    conditions.push({
      entityId: { contains: entityId, mode: "insensitive" },
    });
  }

  const q = filters.q?.trim();
  if (q) {
    const matchedActions = findMatchingActionCodes(q);
    const matchedEntities = findMatchingEntityTypes(q);
    conditions.push({
      OR: [
        { action: { contains: q, mode: "insensitive" } },
        { entityType: { contains: q, mode: "insensitive" } },
        { entityId: { contains: q, mode: "insensitive" } },
        ...(matchedActions.length > 0 ? [{ action: { in: matchedActions } }] : []),
        ...(matchedEntities.length > 0 ? [{ entityType: { in: matchedEntities } }] : []),
        {
          actor: {
            is: {
              OR: [
                { name: { contains: q, mode: "insensitive" } },
                { email: { contains: q, mode: "insensitive" } },
              ],
            },
          },
        },
      ],
    });
  }

  return conditions.length > 0 ? { AND: conditions } : {};
}

function mapAuditRow(row: {
  id: string;
  createdAt: Date;
  action: string;
  entityType: string;
  entityId: string | null;
  actorId: string | null;
  ipHash: string | null;
  payload: Prisma.JsonValue;
  actor: { name: string; email: string } | null;
}): AuditLogListItem {
  const category = getAuditCategoryForLog(row.action, row.entityType);
  return {
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    createdAtPrague: formatPragueDateTime(row.createdAt),
    action: row.action,
    actionLabel: translateAuditAction(row.action),
    entityType: row.entityType,
    entityTypeLabel: translateAuditEntityType(row.entityType),
    category,
    categoryLabel: getAuditCategoryLabel(category),
    entityId: row.entityId,
    actorId: row.actorId,
    actorName: row.actor?.name ?? null,
    actorEmail: row.actor?.email ?? null,
    ipHash: row.ipHash,
    payload: asRecord(row.payload),
  };
}

export async function queryAuditLogs(filters: AuditLogFilterParams): Promise<AuditLogPageResult> {
  const pageSize = Math.min(100, Math.max(10, Math.floor(filters.pageSize ?? 25)));
  const requestedPage = Math.max(1, Math.floor(filters.page ?? 1));
  const where = buildAuditLogWhere(filters);

  const total = await prisma.auditLog.count({ where });
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requestedPage, totalPages);

  const rows = await prisma.auditLog.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * pageSize,
    take: pageSize,
    include: {
      actor: { select: { name: true, email: true } },
    },
  });

  return {
    items: rows.map(mapAuditRow),
    total,
    page,
    pageSize,
    totalPages,
  };
}

const DATASET_LABELS: Record<string, string> = {
  "read-receipts": "Potvrzení o přečtení",
  "form-submissions": "Formuláře a žádosti",
  merch: "Kredity, objednávky a mzdové souhlasy",
  "audit-log": "Auditní logy",
  archive: "Kompletní archivní balíček (.zip)",
};

export async function listRecentAuditExports(limit = 20): Promise<RecentAuditExportRow[]> {
  const exportActions = [
    "AUDIT_ARCHIVE_DOWNLOAD",
    "AUDIT_LOG_EXPORT",
    "READ_RECEIPT_EXPORT",
    "FORM_SUBMISSION_EXPORT",
    "MERCH_PAYROLL_EXPORT",
    "MERCH_CREDITS_EXPORT",
  ];
  const rows = await prisma.auditLog.findMany({
    where: { action: { in: exportActions } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit,
    include: { actor: { select: { name: true, email: true } } },
  });

  return rows.map((row) => {
    const payload = asRecord(row.payload);
    const from = typeof payload.from === "string" && payload.from ? payload.from : null;
    const to = typeof payload.to === "string" && payload.to ? payload.to : null;
    const periodLabel =
      from && to
        ? `${from} – ${to}`
        : from
          ? `Od ${from}`
          : to
            ? `Do ${to}`
            : "Celé období";

    const datasetKey =
      row.action === "AUDIT_ARCHIVE_DOWNLOAD"
        ? "archive"
        : typeof payload.dataset === "string"
          ? payload.dataset
          : null;
    const format = typeof payload.format === "string" ? payload.format.toUpperCase() : null;
    const baseLabel = datasetKey
      ? DATASET_LABELS[datasetKey] ?? translateAuditAction(row.action)
      : translateAuditAction(row.action);
    const packageLabel =
      format && row.action !== "AUDIT_ARCHIVE_DOWNLOAD" ? `${baseLabel} (${format})` : baseLabel;

    let recordSummary = "—";
    if (Array.isArray(payload.files)) {
      const totalFiles = payload.files.length;
      const totalRecords = payload.files.reduce((sum, item) => {
        const rec = asRecord(item);
        return sum + (typeof rec.recordCount === "number" ? rec.recordCount : 0);
      }, 0);
      recordSummary = `${totalFiles} souborů · ${totalRecords} záznamů`;
    } else if (typeof payload.recordCount === "number") {
      recordSummary = `${payload.recordCount} záznamů`;
    } else if (typeof payload.rowCount === "number") {
      recordSummary = `${payload.rowCount} záznamů`;
    } else if (typeof payload.count === "number") {
      recordSummary = `${payload.count} záznamů`;
    }

    return {
      id: row.id,
      createdAt: row.createdAt.toISOString(),
      createdAtPrague: formatPragueDateTime(row.createdAt),
      action: row.action,
      actionLabel: translateAuditAction(row.action),
      actorName: row.actor?.name ?? "Systém",
      actorEmail: row.actor?.email ?? null,
      periodLabel,
      packageLabel,
      recordSummary,
    };
  });
}

function toJsonl(records: Record<string, unknown>[]): string {
  if (records.length === 0) {
    return "";
  }
  return `${records.map((item) => JSON.stringify(item)).join("\n")}\n`;
}

async function exportReadReceiptsData(options: { from?: string | null; to?: string | null }) {
  const readAtFilter = buildDateRangeFilter(options.from, options.to);
  const receipts = await prisma.readReceipt.findMany({
    where: readAtFilter ? { readAt: readAtFilter } : undefined,
    orderBy: [{ readAt: "asc" }, { id: "asc" }],
    take: MAX_EXPORT_RECORDS_PER_DATASET,
    include: {
      article: { select: { id: true, title: true, slug: true } },
      user: {
        select: {
          name: true,
          email: true,
          firstName: true,
          lastName: true,
          groups: {
            include: { group: { select: { category: true, name: true, isActive: true } } },
          },
        },
      },
    },
  });

  const headers = [
    "ID potvrzení",
    "ID článku",
    "Název článku",
    "Verze článku",
    "Jméno",
    "E-mail",
    "Divize",
    "Lokace",
    "Čas potvrzení (Europe/Prague)",
    "Hash IP",
    "Prohlížeč (User-Agent)",
  ];

  const csvRows: string[][] = [];
  const jsonRecords: Record<string, unknown>[] = [];

  for (const receipt of receipts) {
    const division =
      receipt.user.groups.find((item) => item.group.isActive && item.group.category === "division")
        ?.group.name ?? "—";
    const location =
      receipt.user.groups.find((item) => item.group.isActive && item.group.category === "location")
        ?.group.name ?? "—";
    const userName = formatDirectoryName(receipt.user);
    const readAtPrague = formatPragueDateTime(receipt.readAt);

    csvRows.push([
      receipt.id,
      receipt.articleId,
      receipt.article.title,
      String(receipt.articleVersion),
      userName,
      receipt.user.email,
      division,
      location,
      readAtPrague,
      receipt.ipHash ?? "",
      receipt.userAgent ?? "",
    ]);

    jsonRecords.push({
      id: receipt.id,
      articleId: receipt.articleId,
      articleTitle: receipt.article.title,
      articleSlug: receipt.article.slug,
      articleVersion: receipt.articleVersion,
      userName,
      userEmail: receipt.user.email,
      division,
      location,
      readAtPrague,
      readAtIso: receipt.readAt.toISOString(),
      ipHash: receipt.ipHash,
      userAgent: receipt.userAgent,
    });
  }

  return {
    recordCount: receipts.length,
    csv: toCsv(headers, csvRows),
    jsonl: toJsonl(jsonRecords),
  };
}

async function exportFormSubmissionsData(options: { from?: string | null; to?: string | null }) {
  const createdAtFilter = buildDateRangeFilter(options.from, options.to);
  const submissions = await prisma.formSubmission.findMany({
    where: createdAtFilter ? { createdAt: createdAtFilter } : undefined,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: MAX_EXPORT_RECORDS_PER_DATASET,
    include: {
      form: { select: { id: true, title: true, slug: true, body: true, workflowConfig: true } },
      user: { select: { id: true, name: true, email: true, firstName: true, lastName: true } },
      assignedTo: { select: { name: true, firstName: true, lastName: true } },
    },
  });

  const headers = [
    "ID odeslání",
    "Formulář",
    "Anonymní",
    "Stav workflow",
    "Řešitel",
    "Čas odeslání (Europe/Prague)",
    "Respondent",
    "E-mail respondenta",
    "Strukturovaná odpověď",
    "Interní poznámka",
  ];

  const csvRows: string[][] = [];
  const jsonRecords: Record<string, unknown>[] = [];

  for (const submission of submissions) {
    const workflow = parseWorkflowConfig(submission.form.workflowConfig);
    const body = parseFormBody(submission.form.body) ?? emptyFormBody();
    const payload = asRecord(submission.payload);

    const structuredAnswers: Record<string, string> = {};
    for (const field of body.fields) {
      structuredAnswers[field.label] = formatPayloadValue(field, payload[field.id]);
    }
    const structuredText =
      body.fields.length > 0
        ? body.fields
            .map((field) => `${field.label}: ${formatPayloadValue(field, payload[field.id])}`)
            .join(" | ")
        : JSON.stringify(payload);

    const isAnonymous = workflow.isAnonymous;
    const respondentName = isAnonymous
      ? "Anonymní respondent"
      : formatDirectoryName(submission.user);
    const respondentEmail = isAnonymous ? "" : submission.user.email;
    const assignedToName = submission.assignedTo
      ? formatDirectoryName(submission.assignedTo)
      : "";
    const createdAtPrague = formatPragueDateTime(submission.createdAt);
    const statusLabel = FORM_WORKFLOW_STATUS_LABELS[submission.workflowStatus];

    csvRows.push([
      submission.id,
      submission.form.title,
      isAnonymous ? "ANO" : "NE",
      statusLabel,
      assignedToName,
      createdAtPrague,
      respondentName,
      respondentEmail,
      structuredText,
      submission.internalNote ?? "",
    ]);

    const jsonRecord: Record<string, unknown> = {
      id: submission.id,
      formId: submission.form.id,
      formTitle: submission.form.title,
      formSlug: submission.form.slug,
      isAnonymous,
      workflowStatus: submission.workflowStatus,
      workflowStatusLabel: statusLabel,
      assignedToName: assignedToName || null,
      createdAtPrague,
      createdAtIso: submission.createdAt.toISOString(),
      respondent: isAnonymous
        ? { label: "Anonymní respondent" }
        : {
            userId: submission.user.id,
            name: respondentName,
            email: submission.user.email,
          },
      answers: body.fields.length > 0 ? structuredAnswers : payload,
      internalNote: submission.internalNote,
    };
    jsonRecords.push(jsonRecord);
  }

  return {
    recordCount: submissions.length,
    csv: toCsv(headers, csvRows),
    jsonl: toJsonl(jsonRecords),
  };
}

async function exportMerchData(options: { from?: string | null; to?: string | null }) {
  const createdAtFilter = buildDateRangeFilter(options.from, options.to);
  const [orders, ledger] = await Promise.all([
    prisma.merchOrder.findMany({
      where: createdAtFilter ? { createdAt: createdAtFilter } : undefined,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: MAX_EXPORT_RECORDS_PER_DATASET,
      include: {
        user: { select: { name: true, email: true } },
        items: { include: { product: { select: { name: true } } } },
      },
    }),
    prisma.merchCreditLedger.findMany({
      where: createdAtFilter ? { createdAt: createdAtFilter } : undefined,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: MAX_EXPORT_RECORDS_PER_DATASET,
      include: {
        user: { select: { name: true, email: true } },
        createdBy: { select: { name: true, email: true } },
      },
    }),
  ]);

  const orderHeaders = [
    "ID objednávky",
    "Čas objednávky (Europe/Prague)",
    "Zaměstnanec",
    "E-mail",
    "Stav",
    "Položky",
    "Použité kredity",
    "Doplatek Kč",
    "Kurz Kč/kredit",
    "Souhlas se srážkou ze mzdy",
    "Čas souhlasu (Europe/Prague)",
    "Verze textu souhlasu",
    "Stornováno (Europe/Prague)",
    "Důvod storna",
  ];
  const orderCsvRows: string[][] = [];
  const orderJsonRecords: Record<string, unknown>[] = [];

  for (const order of orders) {
    const itemsText = order.items
      .map((item) => {
        const variant = [item.selectedColor, item.selectedSize].filter(Boolean).join(" / ");
        return `${item.product.name}${variant ? ` (${variant})` : ""} × ${item.quantity}`;
      })
      .join(", ");
    const createdAtPrague = formatPragueDateTime(order.createdAt);
    const consentAtPrague = order.payrollDeductionConsentAt
      ? formatPragueDateTime(order.payrollDeductionConsentAt)
      : "";
    const cancelledAtPrague = order.cancelledAt ? formatPragueDateTime(order.cancelledAt) : "";
    const statusLabel = MERCH_ORDER_STATUS_LABELS[order.status] ?? order.status;

    orderCsvRows.push([
      order.id,
      createdAtPrague,
      order.user.name,
      order.user.email,
      statusLabel,
      itemsText,
      String(order.creditsSpent),
      String(order.cashTopUpCzk),
      String(order.creditToCzkRateSnapshot),
      order.payrollDeductionConsent ? "ANO" : "NE",
      consentAtPrague,
      order.payrollDeductionConsentTextVersion ?? "",
      cancelledAtPrague,
      order.cancelledReason ?? "",
    ]);

    orderJsonRecords.push({
      recordType: "MERCH_ORDER",
      id: order.id,
      createdAtPrague,
      createdAtIso: order.createdAt.toISOString(),
      userName: order.user.name,
      userEmail: order.user.email,
      status: order.status,
      statusLabel,
      items: itemsText,
      creditsSpent: order.creditsSpent,
      cashTopUpCzk: order.cashTopUpCzk,
      creditToCzkRateSnapshot: order.creditToCzkRateSnapshot,
      payrollDeductionConsent: order.payrollDeductionConsent,
      payrollDeductionConsentAtPrague: consentAtPrague || null,
      payrollDeductionConsentTextVersion: order.payrollDeductionConsentTextVersion,
      cancelledAtPrague: cancelledAtPrague || null,
      cancelledReason: order.cancelledReason,
    });
  }

  const ledgerHeaders = [
    "ID pohybu",
    "Čas pohybu (Europe/Prague)",
    "Zaměstnanec",
    "E-mail",
    "Změna kreditů",
    "Důvod",
    "ID objednávky",
    "ID dávky importu",
    "Zadal",
    "E-mail zadavatele",
  ];
  const ledgerCsvRows: string[][] = [];
  const ledgerJsonRecords: Record<string, unknown>[] = [];

  for (const entry of ledger) {
    const createdAtPrague = formatPragueDateTime(entry.createdAt);
    ledgerCsvRows.push([
      entry.id,
      createdAtPrague,
      entry.user.name,
      entry.user.email,
      String(entry.delta),
      entry.reason,
      entry.orderId ?? "",
      entry.importBatchId ?? "",
      entry.createdBy.name,
      entry.createdBy.email,
    ]);
    ledgerJsonRecords.push({
      recordType: "MERCH_CREDIT_LEDGER",
      id: entry.id,
      createdAtPrague,
      createdAtIso: entry.createdAt.toISOString(),
      userName: entry.user.name,
      userEmail: entry.user.email,
      delta: entry.delta,
      reason: entry.reason,
      orderId: entry.orderId,
      importBatchId: entry.importBatchId,
      createdByName: entry.createdBy.name,
      createdByEmail: entry.createdBy.email,
    });
  }

  // Combined CSV for standalone single-file download of merch orders + credit ledger
  const combinedHeaders = [
    "Typ záznamu",
    "ID záznamu",
    "Čas (Europe/Prague)",
    "Zaměstnanec",
    "E-mail",
    "Stav / Důvod",
    "Kredity",
    "Doplatek Kč",
    "Souhlas se srážkou",
    "Čas souhlasu (Europe/Prague)",
    "Verze textu souhlasu",
    "Detail / Vazba",
  ];
  const combinedRows: string[][] = [
    ...orders.map((order, index) => {
      const row = orderCsvRows[index]!;
      return [
        "Objednávka",
        row[0]!,
        row[1]!,
        row[2]!,
        row[3]!,
        row[4]!,
        `-${row[6]!}`,
        row[7]!,
        row[9]!,
        row[10]!,
        row[11]!,
        row[5]!,
      ];
    }),
    ...ledger.map((entry, index) => {
      const row = ledgerCsvRows[index]!;
      return [
        "Pohyb kreditů",
        row[0]!,
        row[1]!,
        row[2]!,
        row[3]!,
        row[5]!,
        row[4]!,
        "0",
        "",
        "",
        "",
        entry.orderId
          ? `Objednávka ${entry.orderId} · Zadal: ${entry.createdBy.name}`
          : entry.importBatchId
            ? `Hromadný import ${entry.importBatchId} · Zadal: ${entry.createdBy.name}`
            : `Zadal: ${entry.createdBy.name}`,
      ];
    }),
  ];

  return {
    orderCount: orders.length,
    ledgerCount: ledger.length,
    totalCount: orders.length + ledger.length,
    ordersCsv: toCsv(orderHeaders, orderCsvRows),
    ledgerCsv: toCsv(ledgerHeaders, ledgerCsvRows),
    combinedCsv: toCsv(combinedHeaders, combinedRows),
    jsonl: toJsonl([...orderJsonRecords, ...ledgerJsonRecords]),
  };
}

async function exportAuditLogsData(filters: AuditLogFilterParams) {
  const where = buildAuditLogWhere(filters);
  const rows = await prisma.auditLog.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: MAX_EXPORT_RECORDS_PER_DATASET,
    include: { actor: { select: { name: true, email: true } } },
  });

  const headers = [
    "ID záznamu",
    "Čas (Europe/Prague)",
    "Oblast",
    "Akce",
    "Kód akce",
    "Entita",
    "Kód entity",
    "ID entity",
    "Aktér",
    "E-mail aktéra",
    "Hash IP",
    "Detail (JSON)",
  ];
  const csvRows: string[][] = [];
  const jsonRecords: Record<string, unknown>[] = [];

  for (const row of rows) {
    const mapped = mapAuditRow(row);
    csvRows.push([
      mapped.id,
      mapped.createdAtPrague,
      mapped.categoryLabel,
      mapped.actionLabel,
      mapped.action,
      mapped.entityTypeLabel,
      mapped.entityType,
      mapped.entityId ?? "",
      mapped.actorName ?? "Systém",
      mapped.actorEmail ?? "",
      mapped.ipHash ?? "",
      JSON.stringify(mapped.payload),
    ]);
    jsonRecords.push({
      id: mapped.id,
      createdAtPrague: mapped.createdAtPrague,
      createdAtIso: mapped.createdAt,
      category: mapped.category,
      categoryLabel: mapped.categoryLabel,
      action: mapped.action,
      actionLabel: mapped.actionLabel,
      entityType: mapped.entityType,
      entityTypeLabel: mapped.entityTypeLabel,
      entityId: mapped.entityId,
      actorName: mapped.actorName ?? "Systém",
      actorEmail: mapped.actorEmail,
      ipHash: mapped.ipHash,
      payload: mapped.payload,
    });
  }

  return {
    recordCount: rows.length,
    csv: toCsv(headers, csvRows),
    jsonl: toJsonl(jsonRecords),
  };
}

export async function generateSingleAuditExport(input: {
  actor: CurrentUser;
  dataset: AuditExportDataset;
  format: AuditExportFormat;
  filters: AuditLogFilterParams;
}): Promise<{
  content: string;
  fileName: string;
  contentType: string;
  recordCount: number;
  sha256: string;
}> {
  const stamp = formatPragueDateTime(new Date()).replace(/[^0-9]/g, "").slice(0, 12);
  let content: string;
  let recordCount: number;
  let prefix: string;

  if (input.dataset === "read-receipts") {
    const data = await exportReadReceiptsData({ from: input.filters.from, to: input.filters.to });
    content = input.format === "csv" ? data.csv : data.jsonl;
    recordCount = data.recordCount;
    prefix = "povinne-cteni-potvrzeni";
  } else if (input.dataset === "form-submissions") {
    const data = await exportFormSubmissionsData({ from: input.filters.from, to: input.filters.to });
    content = input.format === "csv" ? data.csv : data.jsonl;
    recordCount = data.recordCount;
    prefix = "formulare-zadosti";
  } else if (input.dataset === "merch") {
    const data = await exportMerchData({ from: input.filters.from, to: input.filters.to });
    content = input.format === "csv" ? data.combinedCsv : data.jsonl;
    recordCount = data.totalCount;
    prefix = "merch-kredity-souhlasy";
  } else {
    const data = await exportAuditLogsData(input.filters);
    content = input.format === "csv" ? data.csv : data.jsonl;
    recordCount = data.recordCount;
    prefix = "audit-logy";
  }

  const sha256 = sha256Hex(content);
  const fileName = `${prefix}-${stamp}.${input.format}`;
  const contentType =
    input.format === "csv"
      ? "text/csv; charset=utf-8"
      : "application/x-ndjson; charset=utf-8";

  await writeAuditLog({
    actorId: input.actor.id,
    action: "AUDIT_LOG_EXPORT",
    entityType: "AuditLog",
    payload: {
      dataset: input.dataset,
      format: input.format,
      from: input.filters.from ?? null,
      to: input.filters.to ?? null,
      category: input.filters.category ?? null,
      recordCount,
      sha256,
    },
  });

  return { content, fileName, contentType, recordCount, sha256 };
}

export async function generateAuditArchiveZip(input: {
  actor: CurrentUser;
  from?: string | null;
  to?: string | null;
}): Promise<{
  zipBuffer: Buffer;
  fileName: string;
  manifest: AuditArchiveManifest;
  archiveSha256: string;
}> {
  const exportedAt = new Date();
  const [readReceipts, formSubmissions, merch, auditLogs, retentionPolicy] = await Promise.all([
    exportReadReceiptsData({ from: input.from, to: input.to }),
    exportFormSubmissionsData({ from: input.from, to: input.to }),
    exportMerchData({ from: input.from, to: input.to }),
    exportAuditLogsData({ from: input.from, to: input.to }),
    getAuditRetentionSettings(),
  ]);

  const dataFiles: Array<{
    fileName: string;
    dataset: string;
    description: string;
    recordCount: number;
    content: Buffer;
  }> = [
    {
      fileName: "01-povinne-cteni-potvrzeni.csv",
      dataset: "read-receipts",
      description: "Potvrzení o přečtení povinných aktualit",
      recordCount: readReceipts.recordCount,
      content: Buffer.from(readReceipts.csv, "utf8"),
    },
    {
      fileName: "02-formulare-zadosti.csv",
      dataset: "form-submissions",
      description: "Vyplněné žádosti a formuláře (anonymní bez identity respondenta)",
      recordCount: formSubmissions.recordCount,
      content: Buffer.from(formSubmissions.csv, "utf8"),
    },
    {
      fileName: "03-merch-objednavky-souhlasy.csv",
      dataset: "merch-orders",
      description: "Objednávky merche včetně souhlasů se srážkou ze mzdy",
      recordCount: merch.orderCount,
      content: Buffer.from(merch.ordersCsv, "utf8"),
    },
    {
      fileName: "04-merch-kreditovy-ledger.csv",
      dataset: "merch-credit-ledger",
      description: "Kompletní kreditový ledger zaměstnanců",
      recordCount: merch.ledgerCount,
      content: Buffer.from(merch.ledgerCsv, "utf8"),
    },
    {
      fileName: "05-audit-log.csv",
      dataset: "audit-log",
      description: "Kompletní aplikační auditní log",
      recordCount: auditLogs.recordCount,
      content: Buffer.from(auditLogs.csv, "utf8"),
    },
  ];

  const manifestFiles: ArchiveManifestFileEntry[] = dataFiles.map((file) => ({
    fileName: file.fileName,
    dataset: file.dataset,
    description: file.description,
    recordCount: file.recordCount,
    byteSize: file.content.byteLength,
    sha256: sha256Hex(file.content),
  }));

  const manifest: AuditArchiveManifest = {
    schemaVersion: 1,
    exportedAtPrague: formatPragueDateTime(exportedAt),
    exportedAtIso: exportedAt.toISOString(),
    timezone: PRAGUE_TIME_ZONE,
    period: {
      from: input.from?.trim() || null,
      to: input.to?.trim() || null,
    },
    exportedBy: {
      id: input.actor.id,
      name: input.actor.name,
      email: input.actor.email,
    },
    retentionPolicyMonths: retentionPolicy,
    files: manifestFiles,
  };

  const manifestBuffer = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  const zipBuffer = buildZipArchive(
    [
      ...dataFiles.map((file) => ({ name: file.fileName, content: file.content })),
      { name: "manifest.json", content: manifestBuffer },
    ],
    exportedAt,
  );
  const archiveSha256 = sha256Hex(zipBuffer);
  const stamp = formatPragueDateTime(exportedAt).replace(/[^0-9]/g, "").slice(0, 12);
  const fileName = `intraweb-audit-archiv-${stamp}.zip`;

  await writeAuditLog({
    actorId: input.actor.id,
    action: "AUDIT_ARCHIVE_DOWNLOAD",
    entityType: "AuditArchive",
    payload: {
      from: manifest.period.from,
      to: manifest.period.to,
      fileName,
      archiveSha256,
      manifestSha256: sha256Hex(manifestBuffer),
      files: manifestFiles.map((file) => ({
        fileName: file.fileName,
        dataset: file.dataset,
        recordCount: file.recordCount,
        sha256: file.sha256,
      })),
    },
  });

  return { zipBuffer, fileName, manifest, archiveSha256 };
}
