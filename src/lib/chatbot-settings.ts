import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import { writeAuditLog } from "@/lib/audit";
import {
  CHATBOT_INSTRUCTIONS_MAX_CHARS,
  DEFAULT_COMPANY_INSTRUCTIONS,
  sanitizeCompanyInstructions,
} from "@/lib/rag/prompt";
import { revalidateChatbotSettingsSurfaces } from "@/lib/revalidate-portal";

export type ChatbotSettingsState = {
  instructions: string;
  defaultInstructions: string;
  maxLength: number;
  isDefault: boolean;
};

function settingsRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return { ...(value as Record<string, unknown>) };
  }
  return {};
}

function normalizeForComparison(value: string): string {
  return value.replace(/\r\n?/g, "\n").trim();
}

export async function getChatbotSettings(): Promise<ChatbotSettingsState> {
  const row = await prisma.moduleConfig.findUnique({
    where: { moduleKey: "chatbot" },
    select: { settings: true },
  });
  const settings = settingsRecord(row?.settings);
  const rawStored = settings.customInstructions;

  const instructions =
    typeof rawStored === "string"
      ? sanitizeCompanyInstructions(rawStored)
      : sanitizeCompanyInstructions(DEFAULT_COMPANY_INSTRUCTIONS);

  return {
    instructions,
    defaultInstructions: DEFAULT_COMPANY_INSTRUCTIONS,
    maxLength: CHATBOT_INSTRUCTIONS_MAX_CHARS,
    isDefault:
      normalizeForComparison(instructions) ===
      normalizeForComparison(DEFAULT_COMPANY_INSTRUCTIONS),
  };
}

export async function setChatbotInstructions(
  user: CurrentUser,
  rawInstructions: unknown,
  options?: { resetToDefault?: boolean },
): Promise<
  | { ok: true; data: ChatbotSettingsState }
  | { ok: false; code: "FORBIDDEN" | "VALIDATION_ERROR"; message?: string }
> {
  if (user.role !== "ADMIN" || user.isActive !== true) {
    return { ok: false, code: "FORBIDDEN" };
  }

  let candidate: string;
  if (options?.resetToDefault === true) {
    candidate = DEFAULT_COMPANY_INSTRUCTIONS;
  } else {
    if (typeof rawInstructions !== "string") {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        message: "Instrukce musí být textový řetězec.",
      };
    }
    const normalizedLength = rawInstructions.replace(/\r\n?/g, "\n").trim().length;
    if (normalizedLength > CHATBOT_INSTRUCTIONS_MAX_CHARS) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        message: `Vlastní instrukce mohou mít nejvýše ${CHATBOT_INSTRUCTIONS_MAX_CHARS} znaků.`,
      };
    }
    candidate = rawInstructions;
  }

  const sanitized = sanitizeCompanyInstructions(candidate);
  const current = await prisma.moduleConfig.findUnique({
    where: { moduleKey: "chatbot" },
    select: { id: true, settings: true },
  });
  const previousSettings = settingsRecord(current?.settings);
  const previousInstructions =
    typeof previousSettings.customInstructions === "string"
      ? sanitizeCompanyInstructions(previousSettings.customInstructions)
      : sanitizeCompanyInstructions(DEFAULT_COMPANY_INSTRUCTIONS);

  const nextSettings = {
    ...previousSettings,
    customInstructions: sanitized,
  };

  const saved = current
    ? await prisma.moduleConfig.update({
        where: { moduleKey: "chatbot" },
        data: {
          settings: nextSettings as Prisma.InputJsonValue,
          updatedById: user.id,
        },
        select: { id: true },
      })
    : await prisma.moduleConfig.create({
        data: {
          moduleKey: "chatbot",
          enabled: true,
          sortOrder: 8,
          settings: nextSettings as Prisma.InputJsonValue,
          updatedById: user.id,
        },
        select: { id: true },
      });

  const isDefault =
    normalizeForComparison(sanitized) ===
    normalizeForComparison(DEFAULT_COMPANY_INSTRUCTIONS);

  await writeAuditLog({
    actorId: user.id,
    action: "CHATBOT_INSTRUCTIONS_UPDATE",
    entityType: "ModuleConfig",
    entityId: saved.id,
    payload: {
      moduleKey: "chatbot",
      resetToDefault: options?.resetToDefault === true,
      isDefault,
      previousLength: previousInstructions.length,
      nextLength: sanitized.length,
      changed: previousInstructions !== sanitized,
    },
  });

  revalidateChatbotSettingsSurfaces();

  return {
    ok: true,
    data: {
      instructions: sanitized,
      defaultInstructions: DEFAULT_COMPANY_INSTRUCTIONS,
      maxLength: CHATBOT_INSTRUCTIONS_MAX_CHARS,
      isDefault,
    },
  };
}
