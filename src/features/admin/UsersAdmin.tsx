"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { ErrorState } from "@/components/shared/ErrorState";
import {
  AUDIENCE_COLUMN_LABELS,
  AUDIENCE_COLUMN_ORDER,
  catalogSortIndex,
} from "@/lib/group-catalog";
import type { ManagedEditorPermission, ManagedUserGroup, ManagedUserRow } from "@/features/admin/users-service";
import {
  EDITOR_PERMISSION_ACTION_LABELS,
  EDITOR_PERMISSION_ACTIONS,
  EDITOR_PERMISSION_MODULE_LABELS,
  EDITOR_PERMISSION_MODULES,
} from "@/lib/editor-modules";

export function UsersAdmin({
  users,
  groups,
  managers,
  adGroupsLocked,
}: {
  users: ManagedUserRow[];
  groups: ManagedUserGroup[];
  managers: Array<{ id: string; displayName: string }>;
  adGroupsLocked: boolean;
}) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState(users[0]?.id ?? "");
  const selected = users.find((user) => user.id === selectedId) ?? users[0];
  const [error, setError] = useState<{ message: string; requestId?: string } | null>(null);
  const [lastName, setLastName] = useState(selected?.lastName ?? "");
  const [firstName, setFirstName] = useState(selected?.firstName ?? "");
  const [team, setTeam] = useState(selected?.team ?? "");
  const [jobTitle, setJobTitle] = useState(selected?.jobTitle ?? "");
  const [phone, setPhone] = useState(selected?.phone ?? "");
  const [managerId, setManagerId] = useState(selected?.managerId ?? "");
  const [role, setRole] = useState(selected?.role ?? "USER");
  const [isActive, setIsActive] = useState(selected?.isActive ?? true);
  const [groupIds, setGroupIds] = useState<string[]>(selected?.groups.map((group) => group.id) ?? []);
  const [editorPermissions, setEditorPermissions] = useState<ManagedEditorPermission[]>(
    selected?.editorPermissions ?? [],
  );

  const columns = useMemo(() => {
    return AUDIENCE_COLUMN_ORDER.map((category) => ({
      category,
      label: AUDIENCE_COLUMN_LABELS[category],
      groups: groups
        .filter((group) => group.category === category)
        .sort((left, right) => catalogSortIndex(left.category, left.code) - catalogSortIndex(right.category, right.code)),
    }));
  }, [groups]);

  function loadUser(user: ManagedUserRow) {
    setSelectedId(user.id);
    setLastName(user.lastName ?? "");
    setFirstName(user.firstName ?? "");
    setTeam(user.team ?? "");
    setJobTitle(user.jobTitle ?? "");
    setPhone(user.phone ?? "");
    setManagerId(user.managerId ?? "");
    setRole(user.role);
    setIsActive(user.isActive);
    setGroupIds(user.groups.map((group) => group.id));
    setEditorPermissions(user.editorPermissions);
    setError(null);
  }

  if (!selected) {
    return <p className="text-[length:14px] text-[var(--text-muted)]">Žádné účty k úpravě.</p>;
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
      <ul className="divide-y divide-[var(--border)] rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)]">
        {users.map((user) => (
          <li key={user.id}>
            <button
              type="button"
              className={`w-full px-3 py-2 text-left text-[length:14px] ${
                user.id === selected.id ? "bg-[var(--prose-highlight-primary)]" : ""
              }`}
              onClick={() => loadUser(user)}
            >
              <span className="block font-medium text-[var(--text-primary)]">{user.displayName}</span>
              <span className="block text-[var(--text-muted)]">
                {user.email} · {user.role}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <form
        className="flex flex-col gap-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4"
        onSubmit={(event) => {
          event.preventDefault();
          setError(null);
          void fetch(`/api/v1/admin/users/${selected.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              lastName,
              firstName,
              team,
              jobTitle,
              phone,
              managerId: managerId || null,
              role,
              isActive,
              groupIds,
              editorPermissions: role === "EDITOR" ? editorPermissions : [],
            }),
          })
            .then(async (response) => {
              const body = (await response.json()) as { error?: { message: string; requestId: string } };
              if (!response.ok) {
                throw Object.assign(new Error(body.error?.message ?? "Uživatele se nepodařilo uložit."), {
                  requestId: body.error?.requestId,
                });
              }
              router.refresh();
            })
            .catch((caught: unknown) => {
              const requestId =
                caught && typeof caught === "object" && "requestId" in caught && typeof caught.requestId === "string"
                  ? caught.requestId
                  : undefined;
              setError({
                message: caught instanceof Error ? caught.message : "Uživatele se nepodařilo uložit.",
                requestId,
              });
            });
        }}
      >
        {error ? <ErrorState message={error.message} requestId={error.requestId} /> : null}
        <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">{selected.email}</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-[length:14px] text-[var(--text-primary)]">
            Příjmení
            <Input value={lastName} onChange={(event) => setLastName(event.target.value)} />
          </label>
          <label className="text-[length:14px] text-[var(--text-primary)]">
            Jméno
            <Input value={firstName} onChange={(event) => setFirstName(event.target.value)} />
          </label>
          <label className="text-[length:14px] text-[var(--text-primary)]">
            Tým
            <Input value={team} onChange={(event) => setTeam(event.target.value)} />
          </label>
          <label className="text-[length:14px] text-[var(--text-primary)]">
            Pracovní pozice
            <Input value={jobTitle} onChange={(event) => setJobTitle(event.target.value)} />
          </label>
          <label className="text-[length:14px] text-[var(--text-primary)]">
            Telefon
            <Input value={phone} onChange={(event) => setPhone(event.target.value)} />
          </label>
          <label className="text-[length:14px] text-[var(--text-primary)]">
            Nadřízený
            <select
              className="mt-1 h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2"
              value={managerId}
              onChange={(event) => setManagerId(event.target.value)}
            >
              <option value="">Bez nadřízeného</option>
              {managers
                .filter((manager) => manager.id !== selected.id)
                .map((manager) => (
                  <option key={manager.id} value={manager.id}>
                    {manager.displayName}
                  </option>
                ))}
            </select>
          </label>
          <label className="text-[length:14px] text-[var(--text-primary)]">
            Role účtu
            <select
              className="mt-1 h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2"
              value={role}
              onChange={(event) => setRole(event.target.value as ManagedUserRow["role"])}
            >
              <option value="USER">USER</option>
              <option value="EDITOR">EDITOR</option>
              <option value="ADMIN">ADMIN</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-[length:14px] text-[var(--text-primary)]">
            <Checkbox checked={isActive} onChange={(event) => setIsActive(event.target.checked)} />
            Účet je aktivní
          </label>
        </div>

        <fieldset className="flex flex-col gap-3">
          <legend className="text-[length:14px] font-medium text-[var(--text-primary)]">Skupiny</legend>
          <p className="text-[length:12px] text-[var(--text-muted)]">
            Vazby z AD a lokální vazby jsou oddělené. {adGroupsLocked ? "Skupiny z AD jsou jen ke čtení." : "V režimu DEV lze upravit i katalogové skupiny AD."}
          </p>
          <div>
            <p className="mb-2 text-[length:14px] font-semibold">Vazby z AD</p>
            <ul className="flex flex-wrap gap-2">
              {selected.groups.filter((group) => group.source === "AD").length === 0 ? (
                <li className="text-[length:14px] text-[var(--text-muted)]">Žádné vazby z AD</li>
              ) : (
                selected.groups
                  .filter((group) => group.source === "AD")
                  .map((group) => (
                    <li
                      key={group.id}
                      className="rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[length:12px] text-[var(--text-primary)]"
                    >
                      {group.name} · AD
                    </li>
                  ))
              )}
            </ul>
          </div>
          <div>
            <p className="mb-2 text-[length:14px] font-semibold">Lokální vazby</p>
            <ul className="flex flex-wrap gap-2">
              {selected.groups.filter((group) => group.source === "LOCAL").length === 0 ? (
                <li className="text-[length:14px] text-[var(--text-muted)]">Žádné lokální vazby</li>
              ) : (
                selected.groups
                  .filter((group) => group.source === "LOCAL")
                  .map((group) => (
                    <li
                      key={group.id}
                      className="rounded-full bg-[var(--prose-highlight-accent)] px-2 py-0.5 text-[length:12px] text-[var(--text-primary)]"
                    >
                      {group.name} · LOCAL
                    </li>
                  ))
              )}
            </ul>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {columns.map((column) => (
              <div
                key={column.category}
                className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3"
              >
                <p className="mb-2 text-[length:14px] font-semibold text-[var(--text-primary)]">{column.label}</p>
                <div className="flex flex-col gap-2">
                  {column.groups.map((group) => {
                    const checked = groupIds.includes(group.id);
                    const locked = adGroupsLocked && group.source === "AD";
                    return (
                      <label key={group.id} className="flex items-center gap-2 text-[length:14px] text-[var(--text-primary)]">
                        <Checkbox
                          checked={checked}
                          disabled={locked}
                          onChange={() => {
                            if (locked) {
                              return;
                            }
                            setGroupIds((current) =>
                              checked ? current.filter((id) => id !== group.id) : [...current, group.id],
                            );
                          }}
                        />
                        {group.name}
                        <span className="text-[length:12px] text-[var(--text-muted)]">{group.source}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </fieldset>
        {role === "EDITOR" ? (
          <fieldset className="flex flex-col gap-3">
            <legend className="text-[length:14px] font-medium text-[var(--text-primary)]">Oprávnění editora</legend>
            <p className="text-[length:12px] text-[var(--text-muted)]">
              Zaškrtněte, co editor smí v jednotlivých modulech. Bez záznamu nemá k modulu žádná editorská práva.
            </p>
            <div className="overflow-x-auto rounded-[var(--radius)] border border-[var(--border)]">
              <table className="w-full min-w-[760px] text-left text-[length:13px]">
                <thead className="bg-[var(--surface-muted)]">
                  <tr>
                    <th className="px-3 py-2">Modul</th>
                    {EDITOR_PERMISSION_ACTIONS.map((action) => (
                      <th key={action} className="px-2 py-2 font-medium">
                        {EDITOR_PERMISSION_ACTION_LABELS[action]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {EDITOR_PERMISSION_MODULES.map((moduleKey) => {
                    const row =
                      editorPermissions.find((permission) => permission.moduleKey === moduleKey) ?? {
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
                    return (
                      <tr key={moduleKey} className="border-t border-[var(--border)]">
                        <td className="px-3 py-2 font-medium text-[var(--text-primary)]">
                          {EDITOR_PERMISSION_MODULE_LABELS[moduleKey]}
                        </td>
                        {EDITOR_PERMISSION_ACTIONS.map((action) => {
                          const disabled =
                            (action === "canMarkMandatory" || action === "canViewReceipts") && moduleKey !== "news";
                          return (
                            <td key={action} className="px-2 py-2">
                              <Checkbox
                                checked={row[action]}
                                disabled={disabled}
                                aria-label={`${EDITOR_PERMISSION_MODULE_LABELS[moduleKey]}: ${EDITOR_PERMISSION_ACTION_LABELS[action]}`}
                                onChange={(event) => {
                                  const checked = event.target.checked;
                                  setEditorPermissions((current) => {
                                    const next = EDITOR_PERMISSION_MODULES.map((key) => {
                                      const existing =
                                        current.find((permission) => permission.moduleKey === key) ?? {
                                          moduleKey: key,
                                          canView: false,
                                          canCreate: false,
                                          canEdit: false,
                                          canPublish: false,
                                          canDelete: false,
                                          canManage: false,
                                          canMarkMandatory: false,
                                          canViewReceipts: false,
                                        };
                                      if (key !== moduleKey) {
                                        return existing;
                                      }
                                      return { ...existing, [action]: checked };
                                    });
                                    return next;
                                  });
                                }}
                              />
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </fieldset>
        ) : null}
        <Button type="submit">Uložit uživatele</Button>
      </form>
    </div>
  );
}
