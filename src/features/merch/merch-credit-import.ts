import { randomUUID } from "node:crypto";
import * as XLSX from "xlsx";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import { toCsv } from "@/lib/csv";
import { isUuid } from "@/lib/uuid";
import type { CurrentUser } from "@/lib/current-user";
import {
  canManageMerchCredits,
  MAX_CREDIT_ADJUSTMENT_ABS,
  MAX_CREDIT_REASON_LENGTH,
} from "@/features/merch/merch-credits";

export const MAX_CREDIT_IMPORT_BYTES = 5 * 1024 * 1024;
export const MAX_CREDIT_IMPORT_ROWS = 2000;

export const CREDIT_IMPORT_MODES = ["DELTA", "SET_TARGET"] as const;
export type CreditImportMode = (typeof CREDIT_IMPORT_MODES)[number];

export type CreditImportRowStatus = "OK" | "ERROR" | "SKIPPED";

export type ParsedCreditImportRow = {
  rowNumber: number;
  email: string;
  nameHint: string;
  amountRaw: string;
  reason: string;
};

export type EvaluatedCreditImportRow = {
  rowNumber: number;
  email: string;
  userId: string | null;
  userName: string | null;
  status: CreditImportRowStatus;
  currentBalance: number | null;
  delta: number | null;
  newBalance: number | null;
  reason: string;
  message: string;
};

export type CreditImportSummary = {
  totalRows: number;
  validCount: number;
  errorCount: number;
  skippedCount: number;
  totalPositive: number;
  totalNegative: number;
  netDelta: number;
};

export type CreditImportPreviewResult = {
  importBatchId: string;
  mode: CreditImportMode;
  allowNegativeBalance: boolean;
  summary: CreditImportSummary;
  rows: EvaluatedCreditImportRow[];
  sourceRows: ParsedCreditImportRow[];
};

export type CreditImportCommitResult =
  | {
      ok: true;
      importBatchId: string;
      mode: CreditImportMode;
      allowNegativeBalance: boolean;
      summary: CreditImportSummary;
      appliedCount: number;
      rows: EvaluatedCreditImportRow[];
      protocolCsv: string;
    }
  | {
      ok: false;
      issue:
        | "forbidden"
        | "invalid_batch_id"
        | "invalid_mode"
        | "empty_rows"
        | "too_many_rows"
        | "no_valid_rows"
        | "duplicate_batch";
      message: string;
    };

export class CreditImportParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CreditImportParseError";
  }
}

export function isCreditImportMode(value: unknown): value is CreditImportMode {
  return value === "DELTA" || value === "SET_TARGET";
}

function normalizeHeaderName(raw: string): string {
  return raw
    .replace(/^\uFEFF/, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[\s_-]+/g, "")
    .trim();
}

function isZipMagicBytes(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

function detectCsvDelimiter(firstLine: string): ";" | "," {
  let semicolons = 0;
  let commas = 0;
  let inQuotes = false;
  for (let index = 0; index < firstLine.length; index += 1) {
    const ch = firstLine[index];
    if (ch === '"') {
      if (inQuotes && firstLine[index + 1] === '"') {
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (!inQuotes) {
      if (ch === ";") {
        semicolons += 1;
      } else if (ch === ",") {
        commas += 1;
      }
    }
  }
  return semicolons >= commas && semicolons > 0 ? ";" : ",";
}

function parseCsvMatrix(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, "");
  const firstBreak = cleaned.search(/\r?\n/);
  const firstLine = firstBreak === -1 ? cleaned : cleaned.slice(0, firstBreak);
  const delimiter = detectCsvDelimiter(firstLine);

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let index = 0; index < cleaned.length; index += 1) {
    const ch = cleaned[index];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      continue;
    }
    if (ch === delimiter) {
      row.push(cell);
      cell = "";
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && cleaned[index + 1] === "\n") {
        index += 1;
      }
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      if (rows.length > MAX_CREDIT_IMPORT_ROWS + 5) {
        throw new CreditImportParseError(
          `Soubor překračuje maximální povolený počet ${MAX_CREDIT_IMPORT_ROWS} řádků.`,
        );
      }
      continue;
    }
    cell += ch;
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function parseXlsxMatrix(bytes: Uint8Array): string[][] {
  if (!isZipMagicBytes(bytes)) {
    throw new CreditImportParseError(
      "Soubor .xlsx nemá platnou hlavičku XLSX (ZIP) nebo je poškozený.",
    );
  }
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(bytes, {
      type: "buffer",
      cellFormula: false,
      cellHTML: false,
      cellNF: false,
      cellStyles: false,
      bookVBA: false,
      raw: false,
      sheetRows: MAX_CREDIT_IMPORT_ROWS + 5,
    });
  } catch {
    throw new CreditImportParseError("Soubor .xlsx se nepodařilo bezpečně přečíst.");
  }

  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new CreditImportParseError("Sešit .xlsx neobsahuje žádný list.");
  }
  const sheet = workbook.Sheets[firstSheetName];
  if (!sheet) {
    throw new CreditImportParseError("Sešit .xlsx neobsahuje čitelná data.");
  }
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    defval: "",
  });
  return matrix.map((line) =>
    Array.isArray(line) ? line.map((cell) => (cell === null || cell === undefined ? "" : String(cell))) : [],
  );
}

const DISALLOWED_MIME_PREFIXES = ["image/", "video/", "audio/"];

export function parseCreditImportFile(input: {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
}): ParsedCreditImportRow[] {
  if (input.bytes.byteLength === 0) {
    throw new CreditImportParseError("Nahraný soubor je prázdný.");
  }
  if (input.bytes.byteLength > MAX_CREDIT_IMPORT_BYTES) {
    throw new CreditImportParseError("Soubor překračuje maximální povolenou velikost 5 MB.");
  }

  const lowerName = input.fileName.trim().toLowerCase();
  const lowerMime = input.mimeType.trim().toLowerCase();
  if (
    lowerMime.includes("svg") ||
    lowerMime.includes("html") ||
    DISALLOWED_MIME_PREFIXES.some((prefix) => lowerMime.startsWith(prefix))
  ) {
    throw new CreditImportParseError("Nepodporovaný typ souboru. Nahrajte tabulku .xlsx nebo .csv.");
  }

  const isXlsx = lowerName.endsWith(".xlsx");
  const isCsv = lowerName.endsWith(".csv");
  if (!isXlsx && !isCsv) {
    throw new CreditImportParseError("Podporovány jsou pouze soubory .xlsx a .csv.");
  }

  const matrix = isXlsx
    ? parseXlsxMatrix(input.bytes)
    : parseCsvMatrix(new TextDecoder("utf-8", { fatal: false }).decode(input.bytes));

  const headerRowIndex = matrix.findIndex((line) => line.some((cell) => cell.trim().length > 0));
  if (headerRowIndex === -1) {
    throw new CreditImportParseError("Soubor neobsahuje žádnou hlavičku ani řádky.");
  }

  const headers = matrix[headerRowIndex]!.map(normalizeHeaderName);
  const emailCol = headers.findIndex((header) =>
    ["email", "mail", "emailovaadresa"].includes(header),
  );
  const nameCol = headers.findIndex((header) =>
    ["jmeno", "zamestnanec", "name"].includes(header),
  );
  const amountCol = headers.findIndex((header) =>
    ["castka", "kredity", "zmena", "delta", "cil", "amount"].includes(header),
  );
  const reasonCol = headers.findIndex((header) =>
    ["duvod", "poznamka", "reason"].includes(header),
  );

  if (emailCol === -1 || amountCol === -1 || reasonCol === -1) {
    throw new CreditImportParseError(
      "Chybí povinné sloupce hlavičky. Očekávané sloupce jsou: email, jmeno, castka, duvod.",
    );
  }

  const parsedRows: ParsedCreditImportRow[] = [];
  for (let index = headerRowIndex + 1; index < matrix.length; index += 1) {
    const line = matrix[index] ?? [];
    const email = (line[emailCol] ?? "").trim();
    const nameHint = nameCol >= 0 ? (line[nameCol] ?? "").trim() : "";
    const amountRaw = (line[amountCol] ?? "").trim();
    const reason = (line[reasonCol] ?? "").trim();

    if (!email && !nameHint && !amountRaw && !reason) {
      continue;
    }

    parsedRows.push({
      rowNumber: index + 1,
      email,
      nameHint,
      amountRaw,
      reason,
    });

    if (parsedRows.length > MAX_CREDIT_IMPORT_ROWS) {
      throw new CreditImportParseError(
        `Soubor překračuje maximální povolený počet ${MAX_CREDIT_IMPORT_ROWS} datových řádků.`,
      );
    }
  }

  if (parsedRows.length === 0) {
    throw new CreditImportParseError("Soubor neobsahuje žádné datové řádky k importu.");
  }

  return parsedRows;
}

export async function buildCreditImportTemplateCsv(options: {
  prefilled: boolean;
}): Promise<string> {
  const headers = ["email", "jmeno", "castka", "duvod"];
  if (!options.prefilled) {
    return toCsv(headers, []);
  }
  const users = await prisma.user.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
    select: { email: true, name: true },
  });
  return toCsv(
    headers,
    users.map((user) => [user.email, user.name, "", ""]),
  );
}

export async function buildCreditImportTemplateXlsx(options: {
  prefilled: boolean;
}): Promise<Buffer> {
  const headers = ["email", "jmeno", "castka", "duvod"];
  const rows: string[][] = [headers];
  if (options.prefilled) {
    const users = await prisma.user.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { email: true, name: true },
    });
    for (const user of users) {
      rows.push([user.email, user.name, "", ""]);
    }
  }
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet["!cols"] = [{ wch: 32 }, { wch: 26 }, { wch: 14 }, { wch: 36 }];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Kredity");
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
  return buffer;
}

type UserLookupEntry = {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  balance: number;
};

function parseStrictIntegerAmount(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^[+-]?\d+$/.test(trimmed)) {
    return null;
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || Math.abs(parsed) > MAX_CREDIT_ADJUSTMENT_ABS) {
    return null;
  }
  return parsed;
}

function summarizeRows(rows: EvaluatedCreditImportRow[]): CreditImportSummary {
  let validCount = 0;
  let errorCount = 0;
  let skippedCount = 0;
  let totalPositive = 0;
  let totalNegative = 0;

  for (const row of rows) {
    if (row.status === "OK") {
      validCount += 1;
      const delta = row.delta ?? 0;
      if (delta > 0) {
        totalPositive += delta;
      } else if (delta < 0) {
        totalNegative += delta;
      }
    } else if (row.status === "ERROR") {
      errorCount += 1;
    } else {
      skippedCount += 1;
    }
  }

  return {
    totalRows: rows.length,
    validCount,
    errorCount,
    skippedCount,
    totalPositive,
    totalNegative,
    netDelta: totalPositive + totalNegative,
  };
}

function evaluateRowsAgainstUsers(input: {
  rows: ParsedCreditImportRow[];
  mode: CreditImportMode;
  allowNegativeBalance: boolean;
  userByEmail: Map<string, UserLookupEntry>;
}): EvaluatedCreditImportRow[] {
  const seenEmails = new Map<string, number>();

  return input.rows.map((row) => {
    const emailTrimmed = row.email.trim();
    const emailKey = emailTrimmed.toLowerCase();
    const reasonTrimmed = row.reason.trim();
    const amountTrimmed = row.amountRaw.trim();

    if (!emailKey) {
      return {
        rowNumber: row.rowNumber,
        email: emailTrimmed,
        userId: null,
        userName: null,
        status: "ERROR",
        currentBalance: null,
        delta: null,
        newBalance: null,
        reason: reasonTrimmed,
        message: "Chybí e-mail zaměstnance.",
      };
    }

    const firstSeenRow = seenEmails.get(emailKey);
    if (firstSeenRow !== undefined) {
      return {
        rowNumber: row.rowNumber,
        email: emailTrimmed,
        userId: null,
        userName: null,
        status: "ERROR",
        currentBalance: null,
        delta: null,
        newBalance: null,
        reason: reasonTrimmed,
        message: `Duplicitní e-mail v souboru (první výskyt na řádku ${firstSeenRow}).`,
      };
    }
    seenEmails.set(emailKey, row.rowNumber);

    const matchedUser = input.userByEmail.get(emailKey);
    if (!matchedUser) {
      return {
        rowNumber: row.rowNumber,
        email: emailTrimmed,
        userId: null,
        userName: null,
        status: "ERROR",
        currentBalance: null,
        delta: null,
        newBalance: null,
        reason: reasonTrimmed,
        message: "Zaměstnanec s tímto e-mailem nebyl nalezen.",
      };
    }

    if (!matchedUser.isActive) {
      return {
        rowNumber: row.rowNumber,
        email: matchedUser.email,
        userId: matchedUser.id,
        userName: matchedUser.name,
        status: "ERROR",
        currentBalance: matchedUser.balance,
        delta: null,
        newBalance: null,
        reason: reasonTrimmed,
        message: "Účet zaměstnance je neaktivní.",
      };
    }

    if (!amountTrimmed && !reasonTrimmed) {
      return {
        rowNumber: row.rowNumber,
        email: matchedUser.email,
        userId: matchedUser.id,
        userName: matchedUser.name,
        status: "SKIPPED",
        currentBalance: matchedUser.balance,
        delta: 0,
        newBalance: matchedUser.balance,
        reason: "",
        message: "Prázdná částka i důvod — řádek přeskočen.",
      };
    }

    const parsedAmount = parseStrictIntegerAmount(amountTrimmed);
    if (parsedAmount === null) {
      return {
        rowNumber: row.rowNumber,
        email: matchedUser.email,
        userId: matchedUser.id,
        userName: matchedUser.name,
        status: "ERROR",
        currentBalance: matchedUser.balance,
        delta: null,
        newBalance: null,
        reason: reasonTrimmed,
        message: "Neplatná částka — zadejte celé číslo bez desetinných míst.",
      };
    }

    let delta: number;
    let newBalance: number;
    if (input.mode === "DELTA") {
      if (parsedAmount === 0) {
        return {
          rowNumber: row.rowNumber,
          email: matchedUser.email,
          userId: matchedUser.id,
          userName: matchedUser.name,
          status: "ERROR",
          currentBalance: matchedUser.balance,
          delta: 0,
          newBalance: matchedUser.balance,
          reason: reasonTrimmed,
          message: "Částka v režimu přičtení/odečtení nesmí být 0.",
        };
      }
      delta = parsedAmount;
      newBalance = matchedUser.balance + delta;
    } else {
      delta = parsedAmount - matchedUser.balance;
      newBalance = parsedAmount;
      if (delta === 0) {
        return {
          rowNumber: row.rowNumber,
          email: matchedUser.email,
          userId: matchedUser.id,
          userName: matchedUser.name,
          status: "SKIPPED",
          currentBalance: matchedUser.balance,
          delta: 0,
          newBalance,
          reason: reasonTrimmed,
          message: "Zůstatek již odpovídá cílové hodnotě.",
        };
      }
    }

    if (!reasonTrimmed) {
      return {
        rowNumber: row.rowNumber,
        email: matchedUser.email,
        userId: matchedUser.id,
        userName: matchedUser.name,
        status: "ERROR",
        currentBalance: matchedUser.balance,
        delta,
        newBalance,
        reason: "",
        message: "Chybí důvod úpravy kreditů.",
      };
    }

    if (reasonTrimmed.length > MAX_CREDIT_REASON_LENGTH) {
      return {
        rowNumber: row.rowNumber,
        email: matchedUser.email,
        userId: matchedUser.id,
        userName: matchedUser.name,
        status: "ERROR",
        currentBalance: matchedUser.balance,
        delta,
        newBalance,
        reason: reasonTrimmed,
        message: `Důvod je delší než ${MAX_CREDIT_REASON_LENGTH} znaků.`,
      };
    }

    if (!input.allowNegativeBalance && newBalance < 0) {
      return {
        rowNumber: row.rowNumber,
        email: matchedUser.email,
        userId: matchedUser.id,
        userName: matchedUser.name,
        status: "ERROR",
        currentBalance: matchedUser.balance,
        delta,
        newBalance,
        reason: reasonTrimmed,
        message: `Výsledný zůstatek by byl záporný (${newBalance} kreditů).`,
      };
    }

    return {
      rowNumber: row.rowNumber,
      email: matchedUser.email,
      userId: matchedUser.id,
      userName: matchedUser.name,
      status: "OK",
      currentBalance: matchedUser.balance,
      delta,
      newBalance,
      reason: reasonTrimmed,
      message: "Připraveno k uložení.",
    };
  });
}

export async function previewCreditImport(input: {
  actor: CurrentUser;
  mode: CreditImportMode;
  allowNegativeBalance?: boolean;
  rows: ParsedCreditImportRow[];
}): Promise<{ ok: true; data: CreditImportPreviewResult } | { ok: false; issue: "forbidden" }> {
  if (!canManageMerchCredits(input.actor)) {
    return { ok: false, issue: "forbidden" };
  }

  const allowNegativeBalance = Boolean(input.allowNegativeBalance);
  const users = await prisma.user.findMany({
    select: { id: true, name: true, email: true, isActive: true },
  });
  const sums = await prisma.merchCreditLedger.groupBy({
    by: ["userId"],
    _sum: { delta: true },
  });
  const balanceByUser = new Map(sums.map((row) => [row.userId, row._sum.delta ?? 0]));
  const userByEmail = new Map<string, UserLookupEntry>();
  for (const user of users) {
    userByEmail.set(user.email.trim().toLowerCase(), {
      id: user.id,
      name: user.name,
      email: user.email,
      isActive: user.isActive,
      balance: balanceByUser.get(user.id) ?? 0,
    });
  }

  const evaluatedRows = evaluateRowsAgainstUsers({
    rows: input.rows,
    mode: input.mode,
    allowNegativeBalance,
    userByEmail,
  });

  return {
    ok: true,
    data: {
      importBatchId: randomUUID(),
      mode: input.mode,
      allowNegativeBalance,
      summary: summarizeRows(evaluatedRows),
      rows: evaluatedRows,
      sourceRows: input.rows,
    },
  };
}

export function buildCreditImportProtocolCsv(rows: EvaluatedCreditImportRow[]): string {
  const statusLabels: Record<CreditImportRowStatus, string> = {
    OK: "Zapsáno",
    ERROR: "Chyba",
    SKIPPED: "Přeskočeno",
  };
  const headers = [
    "Řádek",
    "E-mail",
    "Zaměstnanec",
    "Stav",
    "Původní zůstatek",
    "Změna",
    "Nový zůstatek",
    "Důvod",
    "Poznámka",
  ];
  const body = rows.map((row) => [
    String(row.rowNumber),
    row.email,
    row.userName ?? "",
    statusLabels[row.status],
    row.currentBalance === null ? "" : String(row.currentBalance),
    row.delta === null ? "" : String(row.delta),
    row.newBalance === null ? "" : String(row.newBalance),
    row.reason,
    row.message,
  ]);
  return toCsv(headers, body);
}

export async function commitCreditImport(input: {
  actor: CurrentUser;
  importBatchId: string;
  mode: CreditImportMode;
  allowNegativeBalance?: boolean;
  rows: ParsedCreditImportRow[];
}): Promise<CreditImportCommitResult> {
  if (!canManageMerchCredits(input.actor)) {
    return {
      ok: false,
      issue: "forbidden",
      message: "Nemáte oprávnění provádět hromadný import kreditů.",
    };
  }
  if (!isUuid(input.importBatchId)) {
    return {
      ok: false,
      issue: "invalid_batch_id",
      message: "Identifikátor dávky importu není platné UUID.",
    };
  }
  if (!isCreditImportMode(input.mode)) {
    return {
      ok: false,
      issue: "invalid_mode",
      message: "Neplatný režim importu kreditů.",
    };
  }
  if (input.rows.length === 0) {
    return {
      ok: false,
      issue: "empty_rows",
      message: "Import neobsahuje žádné řádky.",
    };
  }
  if (input.rows.length > MAX_CREDIT_IMPORT_ROWS) {
    return {
      ok: false,
      issue: "too_many_rows",
      message: `Import překračuje limit ${MAX_CREDIT_IMPORT_ROWS} řádků.`,
    };
  }

  const allowNegativeBalance = Boolean(input.allowNegativeBalance);

  try {
    const txOutcome = await prisma.$transaction(async (tx) => {
      const existingLedgerRow = await tx.merchCreditLedger.findFirst({
        where: { importBatchId: input.importBatchId },
        select: { id: true },
      });
      if (existingLedgerRow) {
        return {
          ok: false as const,
          issue: "duplicate_batch" as const,
          message: "Tato dávka importu už byla zpracována. Kredity nebyly připsány znovu.",
        };
      }

      const existingAudit = await tx.auditLog.findFirst({
        where: {
          action: "MERCH_CREDIT_BULK_IMPORT",
          entityId: input.importBatchId,
        },
        select: { id: true },
      });
      if (existingAudit) {
        return {
          ok: false as const,
          issue: "duplicate_batch" as const,
          message: "Tato dávka importu už byla zpracována. Kredity nebyly připsány znovu.",
        };
      }

      const allUsers = await tx.user.findMany({
        select: { id: true, name: true, email: true, isActive: true },
      });
      const emailToUser = new Map(
        allUsers.map((user) => [user.email.trim().toLowerCase(), user]),
      );

      const matchedUserIds = Array.from(
        new Set(
          input.rows
            .map((row) => emailToUser.get(row.email.trim().toLowerCase())?.id)
            .filter((id): id is string => Boolean(id)),
        ),
      ).sort();

      if (matchedUserIds.length > 0) {
        await tx.$queryRaw`
          SELECT id FROM "User"
          WHERE id IN (${Prisma.join(matchedUserIds.map((id) => Prisma.sql`${id}::uuid`))})
          ORDER BY id
          FOR UPDATE
        `;
      }

      const sums =
        matchedUserIds.length > 0
          ? await tx.merchCreditLedger.groupBy({
              by: ["userId"],
              where: { userId: { in: matchedUserIds } },
              _sum: { delta: true },
            })
          : [];
      const balanceByUser = new Map(sums.map((row) => [row.userId, row._sum.delta ?? 0]));

      const userByEmail = new Map<string, UserLookupEntry>();
      for (const user of allUsers) {
        userByEmail.set(user.email.trim().toLowerCase(), {
          id: user.id,
          name: user.name,
          email: user.email,
          isActive: user.isActive,
          balance: balanceByUser.get(user.id) ?? 0,
        });
      }

      const evaluatedRows = evaluateRowsAgainstUsers({
        rows: input.rows,
        mode: input.mode,
        allowNegativeBalance,
        userByEmail,
      });

      const validRows = evaluatedRows.filter(
        (row): row is EvaluatedCreditImportRow & { userId: string; delta: number } =>
          row.status === "OK" && row.userId !== null && row.delta !== null && row.delta !== 0,
      );

      if (validRows.length === 0) {
        return {
          ok: false as const,
          issue: "no_valid_rows" as const,
          message: "Žádný řádek není platný k zápisu do kreditového účtu.",
        };
      }

      await tx.merchCreditLedger.createMany({
        data: validRows.map((row) => ({
          userId: row.userId,
          delta: row.delta,
          reason: row.reason,
          importBatchId: input.importBatchId,
          createdById: input.actor.id,
        })),
      });

      const committedRows: EvaluatedCreditImportRow[] = evaluatedRows.map((row) =>
        row.status === "OK" ? { ...row, message: "Kredity úspěšně zapsány." } : row,
      );
      const summary = summarizeRows(committedRows);

      return {
        ok: true as const,
        summary,
        appliedCount: validRows.length,
        rows: committedRows,
      };
    });

    if (!txOutcome.ok) {
      return txOutcome;
    }

    await writeAuditLog({
      actorId: input.actor.id,
      action: "MERCH_CREDIT_BULK_IMPORT",
      entityType: "MerchCreditLedger",
      entityId: input.importBatchId,
      payload: {
        batchId: input.importBatchId,
        mode: input.mode,
        allowNegativeBalance,
        rowCount: txOutcome.appliedCount,
        totalRows: txOutcome.summary.totalRows,
        totalPositive: txOutcome.summary.totalPositive,
        totalNegative: txOutcome.summary.totalNegative,
        skippedCount: txOutcome.summary.skippedCount,
        errorCount: txOutcome.summary.errorCount,
      },
    });

    return {
      ok: true,
      importBatchId: input.importBatchId,
      mode: input.mode,
      allowNegativeBalance,
      summary: txOutcome.summary,
      appliedCount: txOutcome.appliedCount,
      rows: txOutcome.rows,
      protocolCsv: buildCreditImportProtocolCsv(txOutcome.rows),
    };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return {
        ok: false,
        issue: "duplicate_batch",
        message: "Tato dávka importu už byla zpracována. Kredity nebyly připsány znovu.",
      };
    }
    throw error;
  }
}
