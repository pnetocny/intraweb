import { z } from "zod";
import { UNCATEGORIZED_CATEGORY_VALUE } from "@/lib/content-query";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { loadAudienceMap, replaceAudience } from "@/lib/audience";
import { canPreviewContent, canReadPublishedContent } from "@/lib/content-access";
import { canAccessContent, hasEditorPermission, type AccessGroup } from "@/lib/permissions";
import { isModuleEnabled } from "@/lib/modules";
import { lifecycleDatesForStatus } from "@/lib/content-lifecycle";
import { validateAndAttachMediaIds } from "@/features/media/media-service";
import { writeAuditLog } from "@/lib/audit";
import { toCsv } from "@/lib/csv";
import { formatPragueDateTime } from "@/lib/prague-time";
import type { CurrentUser } from "@/lib/current-user";
import { isUuid } from "@/lib/uuid";
import type {
  ManagedPollResults,
  PollResultsPolicy,
  PollStatus,
  ReaderPoll,
} from "@/features/polls/poll-types";

const MAX_POLL_OPTIONS = 20;

const optionInputSchema = z.object({
  id: z.string().optional(),
  label: z.string().trim().min(1).max(200),
});

const createPollSchema = z.object({
  title: z.string().trim().min(1).max(240),
  description: z.string().trim().max(1000).nullable().optional(),
  isMultipleChoice: z.boolean().optional(),
  isAnonymous: z.boolean().optional(),
  allowChangeVote: z.boolean().optional(),
  showResultsPolicy: z.enum(["ALWAYS", "AFTER_VOTE", "AFTER_CLOSE"]).optional(),
  closesAt: z.string().datetime().nullable().optional(),
  categoryId: z.string().nullable().optional(),
  articleId: z.string().nullable().optional(),
  coverMediaId: z.string().nullable().optional(),
  groupIds: z.array(z.string()).optional(),
  status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]).optional(),
  options: z.array(z.union([z.string().trim().min(1).max(200), optionInputSchema])).min(2).max(MAX_POLL_OPTIONS),
});

const updatePollSchema = z.object({
  title: z.string().trim().min(1).max(240).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  isMultipleChoice: z.boolean().optional(),
  isAnonymous: z.boolean().optional(),
  allowChangeVote: z.boolean().optional(),
  showResultsPolicy: z.enum(["ALWAYS", "AFTER_VOTE", "AFTER_CLOSE"]).optional(),
  closesAt: z.string().datetime().nullable().optional(),
  closeNow: z.boolean().optional(),
  categoryId: z.string().nullable().optional(),
  articleId: z.string().nullable().optional(),
  coverMediaId: z.string().nullable().optional(),
  groupIds: z.array(z.string()).optional(),
  status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]).optional(),
  options: z
    .array(z.union([z.string().trim().min(1).max(200), optionInputSchema]))
    .min(2)
    .max(MAX_POLL_OPTIONS)
    .optional(),
});

export function isPollClosed(poll: { status: PollStatus; closesAt: Date | null }, now = new Date()): boolean {
  if (poll.status === "ARCHIVED") {
    return true;
  }
  return poll.closesAt !== null && poll.closesAt.getTime() <= now.getTime();
}

export function canReaderSeePollResults(input: {
  policy: PollResultsPolicy;
  hasVoted: boolean;
  isClosed: boolean;
}): boolean {
  if (input.policy === "ALWAYS") {
    return true;
  }
  if (input.policy === "AFTER_VOTE") {
    return input.hasVoted || input.isClosed;
  }
  return input.isClosed;
}

export function canViewPollResultsReport(user: CurrentUser, poll: { authorId: string }): boolean {
  if (!user.isActive) {
    return false;
  }
  if (user.role === "ADMIN") {
    return true;
  }
  if (poll.authorId === user.id) {
    return true;
  }
  return hasEditorPermission(user, "news", "canManage");
}

function normalizeOptionsInput(
  raw: Array<string | { id?: string; label: string }>,
): Array<{ id?: string; label: string }> {
  return raw.map((item) =>
    typeof item === "string" ? { label: item.trim() } : { id: item.id, label: item.label.trim() },
  );
}

function buildReaderPollDto(input: {
  poll: {
    id: string;
    title: string;
    description: string | null;
    status: PollStatus;
    isMultipleChoice: boolean;
    isAnonymous: boolean;
    allowChangeVote: boolean;
    showResultsPolicy: PollResultsPolicy;
    closesAt: Date | null;
    publishedAt: Date | null;
    updatedAt: Date;
    articleId: string | null;
    coverMediaId: string | null;
    category: { name: string; slug: string } | null;
    options: Array<{ id: string; label: string; sortOrder: number }>;
  };
  votes: Array<{ optionId: string; userId: string }>;
  userId: string;
  now?: Date;
}): ReaderPoll {
  const now = input.now ?? new Date();
  const closed = isPollClosed(input.poll, now);
  const userVotes = input.votes.filter((vote) => vote.userId === input.userId);
  const selectedOptionIds = userVotes.map((vote) => vote.optionId);
  const hasVoted = selectedOptionIds.length > 0;
  const canVote = input.poll.status === "PUBLISHED" && !closed && (!hasVoted || input.poll.allowChangeVote);
  const resultsVisible = canReaderSeePollResults({
    policy: input.poll.showResultsPolicy,
    hasVoted,
    isClosed: closed,
  });

  const sortedOptions = [...input.poll.options].sort((a, b) => a.sortOrder - b.sortOrder);

  if (!resultsVisible) {
    return {
      id: input.poll.id,
      title: input.poll.title,
      description: input.poll.description,
      status: input.poll.status,
      isMultipleChoice: input.poll.isMultipleChoice,
      isAnonymous: input.poll.isAnonymous,
      allowChangeVote: input.poll.allowChangeVote,
      showResultsPolicy: input.poll.showResultsPolicy,
      closesAt: input.poll.closesAt ? input.poll.closesAt.toISOString() : null,
      publishedAt: input.poll.publishedAt ? input.poll.publishedAt.toISOString() : null,
      updatedAt: input.poll.updatedAt.toISOString(),
      categoryName: input.poll.category?.name ?? null,
      categorySlug: input.poll.category?.slug ?? null,
      articleId: input.poll.articleId,
      coverMediaId: input.poll.coverMediaId,
      coverSrc: input.poll.coverMediaId ? `/api/v1/media/${input.poll.coverMediaId}` : null,
      isClosed: closed,
      hasVoted,
      canVote,
      resultsVisible: false,
      selectedOptionIds,
      options: sortedOptions.map((option) => ({
        id: option.id,
        label: option.label,
        sortOrder: option.sortOrder,
      })),
    };
  }

  const distinctVoters = new Set(input.votes.map((vote) => vote.userId));
  const totalVoters = distinctVoters.size;
  const totalVotes = input.votes.length;
  const countByOption = new Map<string, number>();
  for (const vote of input.votes) {
    countByOption.set(vote.optionId, (countByOption.get(vote.optionId) ?? 0) + 1);
  }
  const denominator = totalVoters > 0 ? totalVoters : 0;

  return {
    id: input.poll.id,
    title: input.poll.title,
    description: input.poll.description,
    status: input.poll.status,
    isMultipleChoice: input.poll.isMultipleChoice,
    isAnonymous: input.poll.isAnonymous,
    allowChangeVote: input.poll.allowChangeVote,
    showResultsPolicy: input.poll.showResultsPolicy,
    closesAt: input.poll.closesAt ? input.poll.closesAt.toISOString() : null,
    publishedAt: input.poll.publishedAt ? input.poll.publishedAt.toISOString() : null,
    updatedAt: input.poll.updatedAt.toISOString(),
    categoryName: input.poll.category?.name ?? null,
    categorySlug: input.poll.category?.slug ?? null,
    articleId: input.poll.articleId,
    coverMediaId: input.poll.coverMediaId,
    coverSrc: input.poll.coverMediaId ? `/api/v1/media/${input.poll.coverMediaId}` : null,
    isClosed: closed,
    hasVoted,
    canVote,
    resultsVisible: true,
    selectedOptionIds,
    totalVoters,
    totalVotes,
    options: sortedOptions.map((option) => {
      const voteCount = countByOption.get(option.id) ?? 0;
      const percent = denominator > 0 ? Math.round((voteCount / denominator) * 100) : 0;
      return {
        id: option.id,
        label: option.label,
        sortOrder: option.sortOrder,
        voteCount,
        percent,
      };
    }),
  };
}

export async function listReaderPolls(
  user: CurrentUser,
  options?: { activeOnly?: boolean; categorySlug?: string; articleId?: string },
): Promise<ReaderPoll[]> {
  const moduleEnabled = await isModuleEnabled("news");
  if (!moduleEnabled) {
    return [];
  }
  const now = new Date();
  const polls = await prisma.poll.findMany({
    where: {
      deletedAt: null,
      status: "PUBLISHED",
      ...(options?.articleId ? { articleId: options.articleId } : {}),
      ...(options?.categorySlug === UNCATEGORIZED_CATEGORY_VALUE
        ? { categoryId: null }
        : options?.categorySlug
          ? { category: { slug: options.categorySlug } }
          : {}),
      ...(options?.activeOnly ? { OR: [{ closesAt: null }, { closesAt: { gt: now } }] } : {}),
    },
    orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
    include: {
      category: { select: { name: true, slug: true } },
      options: { orderBy: { sortOrder: "asc" } },
      votes: { select: { optionId: true, userId: true } },
    },
  });
  const audiences = await loadAudienceMap(
    "POLL",
    polls.map((poll) => poll.id),
  );
  return polls
    .filter((poll) =>
      canReadPublishedContent({
        user,
        targetGroups: audiences.get(poll.id) ?? [],
        moduleEnabled: true,
        status: poll.status,
        moduleKey: "news",
      }),
    )
    .map((poll) => buildReaderPollDto({ poll, votes: poll.votes, userId: user.id, now }));
}

export async function getFeaturedHomePoll(user: CurrentUser): Promise<ReaderPoll | null> {
  const active = await listReaderPolls(user, { activeOnly: true });
  if (active.length === 0) {
    return null;
  }
  // Upřednostni nejnovější aktivní anketu, ve které uživatel ještě nehlasoval
  const unvoted = active.find((poll) => !poll.hasVoted);
  return unvoted ?? active[0] ?? null;
}

export async function getReaderPollById(user: CurrentUser, id: string): Promise<ReaderPoll | null> {
  if (!isUuid(id)) {
    return null;
  }
  const moduleEnabled = await isModuleEnabled("news");
  if (!moduleEnabled) {
    return null;
  }
  const poll = await prisma.poll.findFirst({
    where: { id, deletedAt: null },
    include: {
      category: { select: { name: true, slug: true } },
      options: { orderBy: { sortOrder: "asc" } },
      votes: { select: { optionId: true, userId: true } },
    },
  });
  if (!poll) {
    return null;
  }
  const audiences = await loadAudienceMap("POLL", [poll.id]);
  if (
    !canReadPublishedContent({
      user,
      targetGroups: audiences.get(poll.id) ?? [],
      moduleEnabled: true,
      status: poll.status,
      moduleKey: "news",
    })
  ) {
    return null;
  }
  return buildReaderPollDto({ poll, votes: poll.votes, userId: user.id });
}

export async function listManagedPolls(user: CurrentUser, options?: { trash?: boolean }) {
  const polls = await prisma.poll.findMany({
    where: options?.trash ? { deletedAt: { not: null } } : { deletedAt: null },
    orderBy: [{ updatedAt: "desc" }],
    include: {
      category: { select: { id: true, name: true, slug: true } },
      author: { select: { id: true, name: true } },
      options: { orderBy: { sortOrder: "asc" } },
      votes: { select: { userId: true } },
    },
  });
  const audiences = await loadAudienceMap(
    "POLL",
    polls.map((poll) => poll.id),
  );
  return polls
    .filter((poll) =>
      canPreviewContent({
        user,
        targetGroups: audiences.get(poll.id) ?? [],
        moduleEnabled: true,
        status: poll.status,
        moduleKey: "news",
      }),
    )
    .map((poll) => ({
      ...poll,
      totalVoters: new Set(poll.votes.map((vote) => vote.userId)).size,
      totalVotes: poll.votes.length,
      isClosed: isPollClosed(poll),
      canViewResults: canViewPollResultsReport(user, poll),
    }));
}

export async function getManagedPoll(user: CurrentUser, id: string) {
  if (!isUuid(id)) {
    return null;
  }
  const poll = await prisma.poll.findFirst({
    where: { id, deletedAt: null },
    include: {
      category: { select: { id: true, name: true, slug: true } },
      author: { select: { id: true, name: true } },
      article: { select: { id: true, title: true, slug: true } },
      options: { orderBy: { sortOrder: "asc" } },
    },
  });
  if (!poll) {
    return null;
  }
  const [audiences, audienceRows] = await Promise.all([
    loadAudienceMap("POLL", [poll.id]),
    prisma.contentAudience.findMany({
      where: { entityType: "POLL", entityId: poll.id },
      select: { groupId: true },
    }),
  ]);
  if (
    !canPreviewContent({
      user,
      targetGroups: audiences.get(poll.id) ?? [],
      moduleEnabled: true,
      status: poll.status,
      moduleKey: "news",
    })
  ) {
    return null;
  }
  return {
    ...poll,
    groupIds: audienceRows.map((row) => row.groupId),
    isClosed: isPollClosed(poll),
    canViewResults: canViewPollResultsReport(user, poll),
  };
}

export async function createPoll(input: {
  user: CurrentUser;
  raw: unknown;
}): Promise<
  | { ok: true; poll: Awaited<ReturnType<typeof getManagedPoll>> }
  | { ok: false; code: "FORBIDDEN" | "VALIDATION_ERROR"; message?: string; field?: string }
> {
  const parsed = createPollSchema.safeParse(input.raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const field = first?.path.map(String).join(".") || "poll";
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      field,
      message:
        field === "options"
          ? "Zadejte alespoň 2 neprázdné možnosti ankety (maximálně 20)."
          : field === "title"
            ? "Vyplňte otázku ankety."
            : "Zadané údaje ankety nejsou platné.",
    };
  }
  const data = parsed.data;
  const targetStatus: PollStatus = data.status ?? "DRAFT";
  if (
    targetStatus === "PUBLISHED" &&
    input.user.role !== "ADMIN" &&
    !hasEditorPermission(input.user, "news", "canPublish")
  ) {
    return { ok: false, code: "FORBIDDEN" };
  }

  if (data.categoryId) {
    if (!isUuid(data.categoryId)) {
      return { ok: false, code: "VALIDATION_ERROR", field: "categoryId", message: "Vybraná kategorie neexistuje." };
    }
    const cat = await prisma.category.findUnique({ where: { id: data.categoryId }, select: { id: true } });
    if (!cat) {
      return { ok: false, code: "VALIDATION_ERROR", field: "categoryId", message: "Vybraná kategorie neexistuje." };
    }
  }

  if (data.articleId) {
    if (!isUuid(data.articleId)) {
      return { ok: false, code: "VALIDATION_ERROR", field: "articleId", message: "Vybraný článek neexistuje." };
    }
    const article = await prisma.article.findFirst({
      where: { id: data.articleId, deletedAt: null },
      select: { id: true, poll: { select: { id: true } } },
    });
    if (!article) {
      return { ok: false, code: "VALIDATION_ERROR", field: "articleId", message: "Vybraný článek neexistuje." };
    }
    if (article.poll) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        field: "articleId",
        message: "Vybraný článek už má připojenou jinou anketu.",
      };
    }
  }

  if (data.coverMediaId && !isUuid(data.coverMediaId)) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      field: "coverMediaId",
      message: "Vybraný náhledový obrázek ankety nebyl nalezen.",
    };
  }

  const normalizedOptions = normalizeOptionsInput(data.options);
  const dates = lifecycleDatesForStatus({
    nextStatus: targetStatus,
    previousStatus: "DRAFT",
    publishedAt: null,
    archivedAt: null,
  });

  const created = await prisma.poll.create({
    data: {
      title: data.title,
      description: data.description || null,
      status: targetStatus,
      isMultipleChoice: data.isMultipleChoice === true,
      isAnonymous: data.isAnonymous === true,
      allowChangeVote: data.allowChangeVote === true,
      showResultsPolicy: data.showResultsPolicy ?? "AFTER_VOTE",
      closesAt: data.closesAt ? new Date(data.closesAt) : null,
      authorId: input.user.id,
      categoryId: data.categoryId || null,
      articleId: data.articleId || null,
      coverMediaId: data.coverMediaId || null,
      publishedAt: dates.publishedAt,
      archivedAt: dates.archivedAt,
      options: {
        create: normalizedOptions.map((option, index) => ({
          label: option.label,
          sortOrder: index + 1,
        })),
      },
    },
  });

  if (data.coverMediaId) {
    const coverResult = await validateAndAttachMediaIds({
      user: input.user,
      entityType: "POLL",
      entityId: created.id,
      mediaIds: [data.coverMediaId],
      expectedKind: "IMAGE",
    });
    if (!coverResult.ok) {
      await prisma.poll.delete({ where: { id: created.id } });
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        field: "coverMediaId",
        message: "Vybraný náhledový obrázek ankety nebyl nalezen nebo k němu nemáte oprávnění.",
      };
    }
  }

  await replaceAudience("POLL", created.id, (data.groupIds ?? []).filter((id) => isUuid(id)));
  await writeAuditLog({
    actorId: input.user.id,
    action: targetStatus === "PUBLISHED" ? "POLL_PUBLISH" : "POLL_CREATE",
    entityType: "Poll",
    entityId: created.id,
    payload: {
      status: targetStatus,
      isAnonymous: created.isAnonymous,
      isMultipleChoice: created.isMultipleChoice,
      optionCount: normalizedOptions.length,
    },
  });

  return { ok: true, poll: await getManagedPoll(input.user, created.id) };
}

export async function updatePoll(input: {
  user: CurrentUser;
  id: string;
  raw: unknown;
}): Promise<
  | { ok: true; poll: Awaited<ReturnType<typeof getManagedPoll>> }
  | { ok: false; code: "NOT_FOUND" | "FORBIDDEN" | "VALIDATION_ERROR"; message?: string; field?: string }
> {
  const existing = await getManagedPoll(input.user, input.id);
  if (!existing) {
    return { ok: false, code: "NOT_FOUND" };
  }
  const parsed = updatePollSchema.safeParse(input.raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const field = first?.path.map(String).join(".") || "poll";
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      field,
      message:
        field === "options"
          ? "Anketa musí mít alespoň 2 neprázdné možnosti (maximálně 20)."
          : "Zadané údaje ankety nejsou platné.",
    };
  }
  const data = parsed.data;
  if (
    data.status === "PUBLISHED" &&
    existing.status !== "PUBLISHED" &&
    input.user.role !== "ADMIN" &&
    !hasEditorPermission(input.user, "news", "canPublish")
  ) {
    return { ok: false, code: "FORBIDDEN" };
  }

  if (data.categoryId) {
    if (!isUuid(data.categoryId)) {
      return { ok: false, code: "VALIDATION_ERROR", field: "categoryId", message: "Vybraná kategorie neexistuje." };
    }
    const cat = await prisma.category.findUnique({ where: { id: data.categoryId }, select: { id: true } });
    if (!cat) {
      return { ok: false, code: "VALIDATION_ERROR", field: "categoryId", message: "Vybraná kategorie neexistuje." };
    }
  }

  if (data.articleId && data.articleId !== existing.articleId) {
    if (!isUuid(data.articleId)) {
      return { ok: false, code: "VALIDATION_ERROR", field: "articleId", message: "Vybraný článek neexistuje." };
    }
    const article = await prisma.article.findFirst({
      where: { id: data.articleId, deletedAt: null },
      select: { id: true, poll: { select: { id: true } } },
    });
    if (!article) {
      return { ok: false, code: "VALIDATION_ERROR", field: "articleId", message: "Vybraný článek neexistuje." };
    }
    if (article.poll && article.poll.id !== existing.id) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        field: "articleId",
        message: "Vybraný článek už má připojenou jinou anketu.",
      };
    }
  }

  if (data.coverMediaId !== undefined && data.coverMediaId !== null && data.coverMediaId !== "") {
    if (!isUuid(data.coverMediaId)) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        field: "coverMediaId",
        message: "Vybraný náhledový obrázek ankety nebyl nalezen.",
      };
    }
    const coverResult = await validateAndAttachMediaIds({
      user: input.user,
      entityType: "POLL",
      entityId: existing.id,
      mediaIds: [data.coverMediaId],
      expectedKind: "IMAGE",
    });
    if (!coverResult.ok) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        field: "coverMediaId",
        message: "Vybraný náhledový obrázek ankety nebyl nalezen nebo k němu nemáte oprávnění.",
      };
    }
  }

  const nextStatus = data.status ?? existing.status;
  const dates = lifecycleDatesForStatus({
    nextStatus,
    previousStatus: existing.status,
    publishedAt: existing.publishedAt,
    archivedAt: existing.archivedAt,
  });

  const nextClosesAt =
    data.closeNow === true
      ? new Date()
      : data.closesAt !== undefined
        ? data.closesAt
          ? new Date(data.closesAt)
          : null
        : existing.closesAt;

  await prisma.$transaction(async (tx) => {
    await tx.poll.update({
      where: { id: existing.id },
      data: {
        title: data.title ?? existing.title,
        description: data.description !== undefined ? data.description || null : existing.description,
        status: nextStatus,
        isMultipleChoice: data.isMultipleChoice ?? existing.isMultipleChoice,
        isAnonymous: data.isAnonymous ?? existing.isAnonymous,
        allowChangeVote: data.allowChangeVote ?? existing.allowChangeVote,
        showResultsPolicy: data.showResultsPolicy ?? existing.showResultsPolicy,
        closesAt: nextClosesAt,
        categoryId: data.categoryId !== undefined ? data.categoryId || null : existing.categoryId,
        articleId: data.articleId !== undefined ? data.articleId || null : existing.articleId,
        coverMediaId: data.coverMediaId !== undefined ? data.coverMediaId || null : existing.coverMediaId,
        publishedAt: dates.publishedAt,
        archivedAt: dates.archivedAt,
      },
    });

    if (data.options) {
      const normalized = normalizeOptionsInput(data.options);
      const existingById = new Map(existing.options.map((opt) => [opt.id, opt]));
      const keepIds = new Set<string>();

      for (let index = 0; index < normalized.length; index += 1) {
        const option = normalized[index];
        if (!option) {
          continue;
        }
        if (option.id && existingById.has(option.id)) {
          keepIds.add(option.id);
          await tx.pollOption.update({
            where: { id: option.id },
            data: { label: option.label, sortOrder: index + 1 },
          });
        } else {
          const createdOpt = await tx.pollOption.create({
            data: { pollId: existing.id, label: option.label, sortOrder: index + 1 },
          });
          keepIds.add(createdOpt.id);
        }
      }

      const toRemove = existing.options.filter((opt) => !keepIds.has(opt.id)).map((opt) => opt.id);
      if (toRemove.length > 0) {
        await tx.pollOption.deleteMany({
          where: { id: { in: toRemove }, pollId: existing.id },
        });
      }
    }
  });

  if (data.groupIds !== undefined) {
    await replaceAudience("POLL", existing.id, data.groupIds.filter((id) => isUuid(id)));
  }

  await writeAuditLog({
    actorId: input.user.id,
    action: data.closeNow ? "POLL_CLOSE" : nextStatus === "PUBLISHED" && existing.status !== "PUBLISHED" ? "POLL_PUBLISH" : "POLL_UPDATE",
    entityType: "Poll",
    entityId: existing.id,
    payload: { status: nextStatus, closeNow: data.closeNow === true },
  });

  return { ok: true, poll: await getManagedPoll(input.user, existing.id) };
}

export async function softDeletePoll(user: CurrentUser, id: string): Promise<boolean> {
  const existing = await getManagedPoll(user, id);
  if (!existing) {
    return false;
  }
  await prisma.poll.update({
    where: { id: existing.id },
    data: { deletedAt: new Date() },
  });
  await writeAuditLog({
    actorId: user.id,
    action: "POLL_DELETE",
    entityType: "Poll",
    entityId: existing.id,
    payload: { status: existing.status },
  });
  return true;
}

export async function castPollVote(input: {
  user: CurrentUser;
  pollId: string;
  optionIds: unknown;
}): Promise<
  | { ok: true; poll: ReaderPoll }
  | { ok: false; code: "NOT_FOUND" | "CONFLICT" | "VALIDATION_ERROR"; message: string }
> {
  if (!isUuid(input.pollId)) {
    return { ok: false, code: "NOT_FOUND", message: "Anketa nebyla nalezena." };
  }
  const moduleEnabled = await isModuleEnabled("news");
  if (!moduleEnabled) {
    return { ok: false, code: "NOT_FOUND", message: "Anketa nebyla nalezena." };
  }

  const poll = await prisma.poll.findFirst({
    where: { id: input.pollId, deletedAt: null },
    include: {
      category: { select: { name: true, slug: true } },
      options: { orderBy: { sortOrder: "asc" } },
    },
  });
  if (!poll) {
    return { ok: false, code: "NOT_FOUND", message: "Anketa nebyla nalezena." };
  }

  const audiences = await loadAudienceMap("POLL", [poll.id]);
  if (
    !canReadPublishedContent({
      user: input.user,
      targetGroups: audiences.get(poll.id) ?? [],
      moduleEnabled: true,
      status: poll.status,
      moduleKey: "news",
    })
  ) {
    return { ok: false, code: "NOT_FOUND", message: "Anketa nebyla nalezena." };
  }

  if (isPollClosed(poll)) {
    return { ok: false, code: "CONFLICT", message: "Anketa je již uzavřená a nelze v ní hlasovat." };
  }

  if (!Array.isArray(input.optionIds)) {
    return { ok: false, code: "VALIDATION_ERROR", message: "Vyberte alespoň jednu možnost." };
  }
  const uniqueIds = [
    ...new Set(input.optionIds.filter((value): value is string => typeof value === "string" && isUuid(value))),
  ];
  if (uniqueIds.length === 0 || uniqueIds.length !== input.optionIds.length) {
    return { ok: false, code: "VALIDATION_ERROR", message: "Vybrané možnosti nejsou platné." };
  }
  if (!poll.isMultipleChoice && uniqueIds.length > 1) {
    return { ok: false, code: "VALIDATION_ERROR", message: "V této anketě lze vybrat pouze jednu možnost." };
  }

  const validOptionSet = new Set(poll.options.map((opt) => opt.id));
  if (!uniqueIds.every((id) => validOptionSet.has(id))) {
    return { ok: false, code: "VALIDATION_ERROR", message: "Vybraná možnost nepatří k této anketě." };
  }

  try {
    const votesAfter = await prisma.$transaction(async (tx) => {
      const existing = await tx.pollVote.findMany({
        where: { pollId: poll.id, userId: input.user.id },
        select: { id: true },
      });
      if (existing.length > 0 && !poll.allowChangeVote) {
        return null;
      }
      if (existing.length > 0) {
        await tx.pollVote.deleteMany({
          where: { pollId: poll.id, userId: input.user.id },
        });
      }
      await tx.pollVote.createMany({
        data: uniqueIds.map((optionId) => ({
          pollId: poll.id,
          optionId,
          userId: input.user.id,
        })),
      });
      return tx.pollVote.findMany({
        where: { pollId: poll.id },
        select: { optionId: true, userId: true },
      });
    });

    if (votesAfter === null) {
      return {
        ok: false,
        code: "CONFLICT",
        message: "V této anketě jste již hlasovali a změna hlasu není povolena.",
      };
    }

    return {
      ok: true,
      poll: buildReaderPollDto({ poll, votes: votesAfter, userId: input.user.id }),
    };
  } catch (error) {
    const prismaError = error as Prisma.PrismaClientKnownRequestError | undefined;
    if (prismaError?.code === "P2002") {
      return {
        ok: false,
        code: "CONFLICT",
        message: "V této anketě jste již hlasovali.",
      };
    }
    throw error;
  }
}

async function countTargetAudienceUsers(targetGroups: AccessGroup[]): Promise<number> {
  const users = await prisma.user.findMany({
    where: { isActive: true },
    include: { groups: { include: { group: true } } },
  });
  return users.filter(
    (user) =>
      canAccessContent({
        user: {
          id: user.id,
          role: user.role,
          isActive: user.isActive,
          groups: user.groups
            .filter((membership) => membership.group.isActive)
            .map((membership) => ({
              category: membership.group.category,
              code: membership.group.code,
              isActive: membership.group.isActive,
            })),
        },
        targetGroups,
        moduleEnabled: true,
        status: "PUBLISHED",
        view: "reader",
        moduleKey: "news",
      }) === "ALLOW",
  ).length;
}

export async function getManagedPollResults(
  user: CurrentUser,
  pollId: string,
): Promise<
  | { ok: true; results: ManagedPollResults }
  | { ok: false; code: "NOT_FOUND" | "FORBIDDEN" }
> {
  if (!isUuid(pollId)) {
    return { ok: false, code: "NOT_FOUND" };
  }
  const poll = await prisma.poll.findFirst({
    where: { id: pollId, deletedAt: null },
    include: {
      options: { orderBy: { sortOrder: "asc" } },
      votes: {
        orderBy: { createdAt: "asc" },
        select: {
          optionId: true,
          userId: true,
          createdAt: true,
          user: { select: { name: true, email: true } },
        },
      },
    },
  });
  if (!poll) {
    return { ok: false, code: "NOT_FOUND" };
  }
  if (!canViewPollResultsReport(user, poll)) {
    return { ok: false, code: "FORBIDDEN" };
  }

  const audiences = await loadAudienceMap("POLL", [poll.id]);
  const targetGroups = audiences.get(poll.id) ?? [];
  const targetAudienceCount = await countTargetAudienceUsers(targetGroups);

  const distinctVoters = new Set(poll.votes.map((vote) => vote.userId));
  const totalVoters = distinctVoters.size;
  const totalVotes = poll.votes.length;
  const participationPercent =
    targetAudienceCount > 0 ? Math.min(100, Math.round((totalVoters / targetAudienceCount) * 100)) : 0;

  const votesByOption = new Map<string, typeof poll.votes>();
  for (const vote of poll.votes) {
    const list = votesByOption.get(vote.optionId) ?? [];
    list.push(vote);
    votesByOption.set(vote.optionId, list);
  }

  return {
    ok: true,
    results: {
      pollId: poll.id,
      title: poll.title,
      description: poll.description,
      status: poll.status,
      isMultipleChoice: poll.isMultipleChoice,
      isAnonymous: poll.isAnonymous,
      allowChangeVote: poll.allowChangeVote,
      showResultsPolicy: poll.showResultsPolicy,
      closesAt: poll.closesAt ? poll.closesAt.toISOString() : null,
      isClosed: isPollClosed(poll),
      totalVoters,
      totalVotes,
      targetAudienceCount,
      participationPercent,
      options: poll.options.map((option) => {
        const optionVotes = votesByOption.get(option.id) ?? [];
        const voteCount = optionVotes.length;
        const percent = totalVoters > 0 ? Math.round((voteCount / totalVoters) * 100) : 0;
        if (poll.isAnonymous) {
          // U anonymní ankety nikdy nevracet userId, jméno ani e-mail.
          return {
            id: option.id,
            label: option.label,
            sortOrder: option.sortOrder,
            voteCount,
            percent,
          };
        }
        return {
          id: option.id,
          label: option.label,
          sortOrder: option.sortOrder,
          voteCount,
          percent,
          voters: optionVotes.map((vote) => ({
            name: vote.user.name,
            email: vote.user.email,
            votedAt: vote.createdAt.toISOString(),
          })),
        };
      }),
    },
  };
}

export function buildPollResultsCsv(results: ManagedPollResults): string {
  if (results.isAnonymous) {
    return toCsv(
      ["Anketa", "Možnost", "Počet hlasů", "Podíl (%)", "Celkem hlasujících", "Cílová skupina"],
      results.options.map((option) => [
        results.title,
        option.label,
        String(option.voteCount),
        `${option.percent} %`,
        String(results.totalVoters),
        String(results.targetAudienceCount),
      ]),
    );
  }

  const rows: string[][] = [];
  for (const option of results.options) {
    const voters = option.voters ?? [];
    if (voters.length === 0) {
      rows.push([results.title, option.label, "0", "0 %", "", "", ""]);
      continue;
    }
    for (const voter of voters) {
      rows.push([
        results.title,
        option.label,
        String(option.voteCount),
        `${option.percent} %`,
        voter.name,
        voter.email,
        formatPragueDateTime(new Date(voter.votedAt)),
      ]);
    }
  }
  return toCsv(
    ["Anketa", "Možnost", "Počet hlasů", "Podíl (%)", "Hlasující", "E-mail", "Čas hlasování"],
    rows,
  );
}
