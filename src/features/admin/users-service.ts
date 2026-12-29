import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import { getAuthMode } from "@/lib/auth-mode";
import { isUuid } from "@/lib/uuid";
import type { CurrentUser } from "@/lib/current-user";
import type { Role } from "@/generated/prisma/client";
import { compareDirectoryPeople, formatDirectoryName } from "@/lib/people-directory";
import {
  EDITOR_PERMISSION_MODULES,
  isEditorPermissionModule,
  type EditorPermissionModule,
} from "@/lib/editor-modules";

const ROLES: Role[] = ["ADMIN", "EDITOR", "USER"];

export type ManagedUserGroup = {
  id: string;
  category: "position" | "division" | "location";
  code: string;
  name: string;
  source: "AD" | "LOCAL";
};

export type ManagedEditorPermission = {
  moduleKey: EditorPermissionModule;
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canPublish: boolean;
  canDelete: boolean;
  canManage: boolean;
  canMarkMandatory: boolean;
  canViewReceipts: boolean;
};

export type ManagedUserRow = {
  id: string;
  email: string;
  name: string;
  displayName: string;
  lastName: string | null;
  firstName: string | null;
  team: string | null;
  jobTitle: string | null;
  phone: string | null;
  managerId: string | null;
  role: Role;
  isActive: boolean;
  groups: ManagedUserGroup[];
  editorPermissions: ManagedEditorPermission[];
};

function emptyPermission(moduleKey: EditorPermissionModule): ManagedEditorPermission {
  return {
    moduleKey,
    canView: false,
    canCreate: false,
    canEdit: false,
    canPublish: false,
    canDelete: false,
    canManage: false,
    canMarkMandatory: false,
    canViewReceipts: false,
  };
}

function mapEditorPermissions(
  rows: Array<{
    moduleKey: string;
    canView: boolean;
    canCreate: boolean;
    canEdit: boolean;
    canPublish: boolean;
    canDelete: boolean;
    canManage: boolean;
    canMarkMandatory: boolean;
    canViewReceipts: boolean;
  }>,
): ManagedEditorPermission[] {
  return EDITOR_PERMISSION_MODULES.map((moduleKey) => {
    const row = rows.find((permission) => permission.moduleKey === moduleKey);
    if (!row) {
      return emptyPermission(moduleKey);
    }
    return {
      moduleKey,
      canView: row.canView,
      canCreate: row.canCreate,
      canEdit: row.canEdit,
      canPublish: row.canPublish,
      canDelete: row.canDelete,
      canManage: row.canManage,
      canMarkMandatory: row.canMarkMandatory,
      canViewReceipts: row.canViewReceipts,
    };
  });
}

function parseEditorPermissions(value: unknown): ManagedEditorPermission[] | { issue: string } {
  if (!Array.isArray(value)) {
    return { issue: "invalid_permissions" };
  }
  const parsed: ManagedEditorPermission[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") {
      return { issue: "invalid_permissions" };
    }
    const row = item as Record<string, unknown>;
    if (typeof row.moduleKey !== "string" || !isEditorPermissionModule(row.moduleKey)) {
      return { issue: "invalid_module" };
    }
    parsed.push({
      moduleKey: row.moduleKey,
      canView: row.canView === true,
      canCreate: row.canCreate === true,
      canEdit: row.canEdit === true,
      canPublish: row.canPublish === true,
      canDelete: row.canDelete === true,
      canManage: row.canManage === true,
      canMarkMandatory: row.moduleKey === "news" && row.canMarkMandatory === true,
      canViewReceipts: row.moduleKey === "news" && row.canViewReceipts === true,
    });
  }
  return parsed;
}

function optionalText(value: unknown, max: number): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null) {
    return null;
  }
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  return trimmed.slice(0, max);
}

async function managerWouldCycle(userId: string, managerId: string): Promise<boolean> {
  if (managerId === userId) {
    return true;
  }
  let current: string | null = managerId;
  const seen = new Set<string>();
  while (current) {
    if (current === userId || seen.has(current)) {
      return true;
    }
    seen.add(current);
    const row: { managerId: string | null } | null = await prisma.user.findUnique({
      where: { id: current },
      select: { managerId: true },
    });
    current = row?.managerId ?? null;
  }
  return false;
}

export async function listManagedUsers(): Promise<{
  users: ManagedUserRow[];
  groups: ManagedUserGroup[];
  managers: Array<{ id: string; displayName: string }>;
  adGroupsLocked: boolean;
}> {
  const [users, groups] = await Promise.all([
    prisma.user.findMany({
      include: { groups: { include: { group: true } }, editorPermissions: true },
    }),
    prisma.groupDefinition.findMany({
      where: { isActive: true },
    }),
  ]);
  const mappedUsers = users
    .map((user) => ({
      id: user.id,
      email: user.email,
      name: user.name,
      displayName: formatDirectoryName(user),
      lastName: user.lastName,
      firstName: user.firstName,
      team: user.team,
      jobTitle: user.jobTitle,
      phone: user.phone,
      managerId: user.managerId,
      role: user.role,
      isActive: user.isActive,
      editorPermissions: mapEditorPermissions(user.editorPermissions),
      groups: user.groups.map((membership) => ({
        id: membership.group.id,
        category: membership.group.category,
        code: membership.group.code,
        name: membership.group.name,
        source: membership.group.source,
      })),
    }))
    .sort(compareDirectoryPeople);
  return {
    users: mappedUsers,
    groups: groups.map((group) => ({
      id: group.id,
      category: group.category,
      code: group.code,
      name: group.name,
      source: group.source,
    })),
    managers: mappedUsers
      .filter((user) => user.isActive)
      .map((user) => ({ id: user.id, displayName: user.displayName })),
    adGroupsLocked: getAuthMode() === "ADFS",
  };
}

export async function updateManagedUser(input: {
  actor: CurrentUser;
  id: string;
  lastName?: unknown;
  firstName?: unknown;
  team?: unknown;
  jobTitle?: unknown;
  phone?: unknown;
  managerId?: unknown;
  role?: unknown;
  isActive?: unknown;
  groupIds?: unknown;
  editorPermissions?: unknown;
}): Promise<
  | { ok: true; user: ManagedUserRow }
  | {
      ok: false;
      code: "FORBIDDEN" | "NOT_FOUND" | "VALIDATION_ERROR" | "CONFLICT";
      issue?: string;
    }
> {
  if (input.actor.role !== "ADMIN") {
    return { ok: false, code: "FORBIDDEN" };
  }
  if (!isUuid(input.id)) {
    return { ok: false, code: "NOT_FOUND" };
  }
  const existing = await prisma.user.findUnique({
    where: { id: input.id },
    include: { groups: { include: { group: true } } },
  });
  if (!existing) {
    return { ok: false, code: "NOT_FOUND" };
  }

  const lastName = optionalText(input.lastName, 80);
  const firstName = optionalText(input.firstName, 80);
  const team = optionalText(input.team, 80);
  const jobTitle = optionalText(input.jobTitle, 120);
  const phone = optionalText(input.phone, 40);
  if (
    (input.lastName !== undefined && lastName === undefined) ||
    (input.firstName !== undefined && firstName === undefined) ||
    (input.team !== undefined && team === undefined) ||
    (input.jobTitle !== undefined && jobTitle === undefined) ||
    (input.phone !== undefined && phone === undefined)
  ) {
    return { ok: false, code: "VALIDATION_ERROR", issue: "invalid_text" };
  }

  let managerId: string | null | undefined;
  if (input.managerId !== undefined) {
    if (input.managerId === null || input.managerId === "") {
      managerId = null;
    } else if (typeof input.managerId === "string" && isUuid(input.managerId)) {
      managerId = input.managerId;
    } else {
      return { ok: false, code: "VALIDATION_ERROR", issue: "invalid_manager" };
    }
  }
  if (managerId) {
    if (managerId === existing.id) {
      return { ok: false, code: "VALIDATION_ERROR", issue: "manager_self" };
    }
    const manager = await prisma.user.findUnique({ where: { id: managerId }, select: { id: true, isActive: true } });
    if (!manager || !manager.isActive) {
      return { ok: false, code: "VALIDATION_ERROR", issue: "manager_missing" };
    }
    if (await managerWouldCycle(existing.id, managerId)) {
      return { ok: false, code: "VALIDATION_ERROR", issue: "manager_cycle" };
    }
  }

  let role: Role | undefined;
  if (input.role !== undefined) {
    if (typeof input.role !== "string" || !ROLES.includes(input.role as Role)) {
      return { ok: false, code: "VALIDATION_ERROR", issue: "invalid_role" };
    }
    role = input.role as Role;
  }
  let isActive: boolean | undefined;
  if (input.isActive !== undefined) {
    if (typeof input.isActive !== "boolean") {
      return { ok: false, code: "VALIDATION_ERROR", issue: "invalid_active" };
    }
    isActive = input.isActive;
  }

  const nextRole = role ?? existing.role;
  const nextActive = isActive ?? existing.isActive;
  if (existing.role === "ADMIN" && existing.isActive && (nextRole !== "ADMIN" || nextActive === false)) {
    const activeAdmins = await prisma.user.count({ where: { role: "ADMIN", isActive: true } });
    if (activeAdmins <= 1) {
      return { ok: false, code: "CONFLICT", issue: "last_admin" };
    }
  }

  let nextGroupIds: string[] | undefined;
  if (input.groupIds !== undefined) {
    if (!Array.isArray(input.groupIds) || input.groupIds.some((id) => typeof id !== "string" || !isUuid(id))) {
      return { ok: false, code: "VALIDATION_ERROR", issue: "invalid_groups" };
    }
    const requested = [...new Set(input.groupIds as string[])];
    const catalog = await prisma.groupDefinition.findMany({
      where: { id: { in: requested }, isActive: true },
    });
    if (catalog.length !== requested.length) {
      return { ok: false, code: "VALIDATION_ERROR", issue: "unknown_group" };
    }
    const adLocked = getAuthMode() === "ADFS";
    const currentAdIds = existing.groups.filter((membership) => membership.group.source === "AD").map((membership) => membership.groupId);
    if (adLocked) {
      const requestedAd = catalog.filter((group) => group.source === "AD").map((group) => group.id);
      const sameAd =
        requestedAd.length === currentAdIds.length && requestedAd.every((id) => currentAdIds.includes(id));
      if (!sameAd) {
        return { ok: false, code: "VALIDATION_ERROR", issue: "ad_groups_locked" };
      }
      nextGroupIds = [...currentAdIds, ...catalog.filter((group) => group.source === "LOCAL").map((group) => group.id)];
    } else {
      nextGroupIds = requested;
    }
  }

  let nextPermissions: ManagedEditorPermission[] | undefined;
  if (input.editorPermissions !== undefined) {
    const parsed = parseEditorPermissions(input.editorPermissions);
    if ("issue" in parsed) {
      return { ok: false, code: "VALIDATION_ERROR", issue: parsed.issue };
    }
    nextPermissions = parsed;
  }

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: existing.id },
      data: {
        lastName: lastName === undefined ? existing.lastName : lastName,
        firstName: firstName === undefined ? existing.firstName : firstName,
        team: team === undefined ? existing.team : team,
        jobTitle: jobTitle === undefined ? existing.jobTitle : jobTitle,
        phone: phone === undefined ? existing.phone : phone,
        managerId: managerId === undefined ? existing.managerId : managerId,
        role: nextRole,
        isActive: nextActive,
      },
    });
    if (nextGroupIds) {
      await tx.userGroup.deleteMany({ where: { userId: existing.id } });
      for (const groupId of nextGroupIds) {
        await tx.userGroup.create({
          data: { userId: existing.id, groupId, assignedById: input.actor.id },
        });
      }
    }
    if (nextRole !== "EDITOR") {
      await tx.editorPermission.deleteMany({ where: { userId: existing.id } });
    } else if (nextPermissions) {
      for (const permission of nextPermissions) {
        const hasAny =
          permission.canView ||
          permission.canCreate ||
          permission.canEdit ||
          permission.canPublish ||
          permission.canDelete ||
          permission.canManage ||
          permission.canMarkMandatory ||
          permission.canViewReceipts;
        if (!hasAny) {
          await tx.editorPermission.deleteMany({
            where: { userId: existing.id, moduleKey: permission.moduleKey },
          });
          continue;
        }
        await tx.editorPermission.upsert({
          where: { userId_moduleKey: { userId: existing.id, moduleKey: permission.moduleKey } },
          update: {
            canView: permission.canView,
            canCreate: permission.canCreate,
            canEdit: permission.canEdit,
            canPublish: permission.canPublish,
            canDelete: permission.canDelete,
            canManage: permission.canManage,
            canMarkMandatory: permission.canMarkMandatory,
            canViewReceipts: permission.canViewReceipts,
          },
          create: {
            userId: existing.id,
            moduleKey: permission.moduleKey,
            canView: permission.canView,
            canCreate: permission.canCreate,
            canEdit: permission.canEdit,
            canPublish: permission.canPublish,
            canDelete: permission.canDelete,
            canManage: permission.canManage,
            canMarkMandatory: permission.canMarkMandatory,
            canViewReceipts: permission.canViewReceipts,
          },
        });
      }
    }
  });

  await writeAuditLog({
    actorId: input.actor.id,
    action: "USER_UPDATE",
    entityType: "User",
    entityId: existing.id,
    payload: {
      role: nextRole,
      isActive: nextActive,
      managerId: managerId === undefined ? existing.managerId : managerId,
      editorPermissions: nextRole === "EDITOR" ? nextPermissions ?? null : [],
    },
  });

  const listed = await listManagedUsers();
  const user = listed.users.find((row) => row.id === existing.id);
  if (!user) {
    return { ok: false, code: "NOT_FOUND" };
  }
  return { ok: true, user };
}
