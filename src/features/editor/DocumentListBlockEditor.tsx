"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { Files, Plus, Trash2, X } from "lucide-react";
import {
  UNCATEGORIZED_CATEGORY_LABEL,
  UNCATEGORIZED_CATEGORY_VALUE,
} from "@/lib/content-query";
import {
  DOCUMENT_LIST_MAX_GROUPS,
  DOCUMENT_LIST_MAX_LIMIT,
  DOCUMENT_LIST_MAX_TAGS,
  DOCUMENT_LIST_MAX_TITLE_LENGTH,
  DOCUMENT_LIST_MIN_LIMIT,
  DOCUMENT_LIST_SORT_OPTIONS,
  buildTagGroupsSummarySegments,
  countTagGroupsTotalTags,
  parseDocumentListProps,
  resolveEffectiveTagGroups,
  serializeDocumentListTagGroups,
  type DocumentListBlockProps,
  type DocumentListSortBy,
  type DocumentListTagGroup,
} from "@/lib/document-list-block";

type CategoryOption = {
  id: string;
  slug: string;
  name: string;
};

type TagOption = {
  id: string;
  slug: string;
  name: string;
};

type TaxonomyCache = {
  categories: CategoryOption[];
  tags: TagOption[];
};

let taxonomyPromise: Promise<TaxonomyCache> | null = null;
let taxonomyData: TaxonomyCache | null = null;

function loadTaxonomyOptions(): Promise<TaxonomyCache> {
  if (taxonomyData) {
    return Promise.resolve(taxonomyData);
  }
  if (taxonomyPromise) {
    return taxonomyPromise;
  }
  taxonomyPromise = Promise.all([
    fetch("/api/v1/categories")
      .then((res) => (res.ok ? res.json() : { data: [] }))
      .then((payload: { data?: CategoryOption[] }) =>
        Array.isArray(payload.data) ? payload.data : [],
      )
      .catch(() => [] as CategoryOption[]),
    fetch("/api/v1/tags")
      .then((res) => (res.ok ? res.json() : { data: [] }))
      .then((payload: { data?: TagOption[] }) =>
        Array.isArray(payload.data) ? payload.data : [],
      )
      .catch(() => [] as TagOption[]),
  ]).then(([categories, tags]) => {
    const result = { categories, tags };
    if (categories.length > 0 || tags.length > 0) {
      taxonomyData = result;
    }
    taxonomyPromise = null;
    return result;
  });
  return taxonomyPromise;
}

function formatDocumentCountLabel(count: number): string {
  if (count === 1) {
    return "1 dokument";
  }
  if (count >= 2 && count <= 4) {
    return `${count} dokumenty`;
  }
  return `${count} dokumentů`;
}

export function DocumentListBlockEditor({
  rawProps,
  editable,
  onChange,
  onRemove,
}: {
  rawProps: Record<string, unknown>;
  editable: boolean;
  onChange: (nextProps: Partial<DocumentListBlockProps>) => void;
  onRemove: () => void;
}) {
  const idPrefix = useId();
  const parsed = parseDocumentListProps(rawProps);
  const effectiveGroups = useMemo(
    () => resolveEffectiveTagGroups(parsed),
    [parsed],
  );
  const serializedTagGroupsJson = useMemo(
    () => serializeDocumentListTagGroups(effectiveGroups),
    [effectiveGroups],
  );

  // Lokální rozpracovaná nová skupina (neukládá se do JSON bloku, dokud uživatel nevybere první štítek)
  const [draftGroupOpen, setDraftGroupOpen] = useState(false);
  const [editingLimit, setEditingLimit] = useState<string | null>(null);
  const limitInput = editingLimit ?? String(parsed.limit);
  const [categories, setCategories] = useState<CategoryOption[]>(() => taxonomyData?.categories ?? []);
  const [tags, setTags] = useState<TagOption[]>(() => taxonomyData?.tags ?? []);
  const [countState, setCountState] = useState<
    | { status: "loading" }
    | { status: "disabled" }
    | { status: "error" }
    | { status: "ready"; totalMatches: number; visibleCount: number }
  >({ status: "loading" });

  useEffect(() => {
    let active = true;
    void loadTaxonomyOptions().then((loaded) => {
      if (!active) {
        return;
      }
      setCategories(loaded.categories);
      setTags(loaded.tags);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams();
      params.set("mode", "documentListCount");
      if (parsed.categoryId) {
        params.set("categoryId", parsed.categoryId);
      }
      if (serializedTagGroupsJson) {
        params.set("tagGroupsJson", serializedTagGroupsJson);
      }
      params.set("sortBy", parsed.sortBy);
      params.set("limit", String(parsed.limit));
      params.set("showArchived", parsed.showArchived ? "true" : "false");

      setCountState({ status: "loading" });
      void fetch(`/api/v1/documents?${params.toString()}`, { signal: controller.signal })
        .then(async (response) => {
          if (response.status === 404) {
            setCountState({ status: "disabled" });
            return;
          }
          if (!response.ok) {
            setCountState({ status: "error" });
            return;
          }
          const payload = (await response.json()) as {
            data?: { totalMatches?: number; visibleCount?: number };
          };
          const totalMatches = typeof payload.data?.totalMatches === "number" ? payload.data.totalMatches : 0;
          const visibleCount = typeof payload.data?.visibleCount === "number" ? payload.data.visibleCount : 0;
          setCountState({ status: "ready", totalMatches, visibleCount });
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setCountState({ status: "error" });
          }
        });
    }, 150);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [parsed.categoryId, serializedTagGroupsJson, parsed.sortBy, parsed.limit, parsed.showArchived]);

  const tagNameMap = useMemo(
    () => new Map(tags.map((tag) => [tag.slug, tag.name])),
    [tags],
  );
  const summarySegments = useMemo(
    () => buildTagGroupsSummarySegments(effectiveGroups, tagNameMap),
    [effectiveGroups, tagNameMap],
  );

  const totalTags = countTagGroupsTotalTags(effectiveGroups);
  const savedGroupCount = effectiveGroups.length;
  const visibleGroupCount = savedGroupCount + (draftGroupOpen ? 1 : 0);
  const canAddTag = totalTags < DOCUMENT_LIST_MAX_TAGS;
  const canAddGroup =
    !draftGroupOpen &&
    savedGroupCount < DOCUMENT_LIST_MAX_GROUPS &&
    totalTags < DOCUMENT_LIST_MAX_TAGS;

  function commitGroups(nextGroups: DocumentListTagGroup[]) {
    onChange({
      tagGroupsJson: serializeDocumentListTagGroups(nextGroups),
      tagSlug: "",
    });
  }

  function addTagToGroup(groupIndex: number, slug: string) {
    if (!slug || !canAddTag) {
      return;
    }
    const target = effectiveGroups[groupIndex];
    if (!target || target.tagSlugs.includes(slug)) {
      return;
    }
    const nextGroups = effectiveGroups.map((group, idx) =>
      idx === groupIndex ? { tagSlugs: [...group.tagSlugs, slug] } : group,
    );
    commitGroups(nextGroups);
  }

  function addTagToDraftGroup(slug: string) {
    if (!slug || !canAddTag) {
      return;
    }
    const nextGroups = [...effectiveGroups, { tagSlugs: [slug] }];
    setDraftGroupOpen(false);
    commitGroups(nextGroups);
  }

  function removeTagFromGroup(groupIndex: number, slug: string) {
    const nextGroups = effectiveGroups
      .map((group, idx) =>
        idx === groupIndex
          ? { tagSlugs: group.tagSlugs.filter((item) => item !== slug) }
          : group,
      )
      .filter((group) => group.tagSlugs.length > 0);
    commitGroups(nextGroups);
  }

  function removeGroup(groupIndex: number) {
    commitGroups(effectiveGroups.filter((_, idx) => idx !== groupIndex));
  }

  function clearAllTagRules() {
    setDraftGroupOpen(false);
    commitGroups([]);
  }

  function commitLimit(raw: string) {
    const trimmed = raw.trim();
    const numeric = Number(trimmed);
    setEditingLimit(null);
    if (!trimmed || !Number.isFinite(numeric)) {
      return;
    }
    const clamped = Math.max(
      DOCUMENT_LIST_MIN_LIMIT,
      Math.min(DOCUMENT_LIST_MAX_LIMIT, Math.trunc(numeric)),
    );
    if (clamped !== parsed.limit) {
      onChange({ limit: clamped });
    }
  }

  return (
    <div
      className="my-2 w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-3.5 text-[var(--text-primary)]"
      contentEditable={false}
      data-testid="document-list-editor-card"
      onKeyDown={(event) => event.stopPropagation()}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-2.5">
        <div className="flex items-center gap-2">
          <span className="inline-flex size-7 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--prose-highlight-primary)] text-[var(--brand-primary)]">
            <Files className="size-4" aria-hidden />
          </span>
          <div>
            <p className="text-[length:14px] font-semibold leading-5 text-[var(--text-primary)]">
              Seznam dokumentů
            </p>
            <p className="text-[length:12px] leading-4 text-[var(--text-muted)]">
              Dynamický blok — obsah se aktualizuje živě z knihovny dokumentů
            </p>
          </div>
        </div>
        {editable ? (
          <button
            type="button"
            aria-label="Odstranit blok Seznam dokumentů"
            onClick={onRemove}
            className="inline-flex h-7 items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:12px] font-medium text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
          >
            <Trash2 className="size-3.5" aria-hidden />
            <span>Smazat</span>
          </button>
        ) : null}
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label
          htmlFor={`${idPrefix}-title`}
          className="flex flex-col gap-1 text-[length:12px] font-medium text-[var(--text-muted)] sm:col-span-2"
        >
          <span>Nadpis sekce (volitelný)</span>
          <input
            id={`${idPrefix}-title`}
            type="text"
            maxLength={DOCUMENT_LIST_MAX_TITLE_LENGTH}
            disabled={!editable}
            placeholder="Např. Aktuální směrnice"
            value={parsed.title}
            onChange={(event) => onChange({ title: event.target.value })}
            className="h-8 w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[length:13px] font-normal text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
        </label>

        <label
          htmlFor={`${idPrefix}-category`}
          className="flex flex-col gap-1 text-[length:12px] font-medium text-[var(--text-muted)]"
        >
          <span>Kategorie</span>
          <select
            id={`${idPrefix}-category`}
            aria-label="Kategorie dokumentů"
            disabled={!editable}
            value={parsed.categoryId}
            onChange={(event) => onChange({ categoryId: event.target.value })}
            className="h-8 w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:13px] font-normal text-[var(--text-primary)]"
          >
            <option value="">Všechny kategorie</option>
            <option value={UNCATEGORIZED_CATEGORY_VALUE}>{UNCATEGORIZED_CATEGORY_LABEL}</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </label>

        <label
          htmlFor={`${idPrefix}-sort`}
          className="flex flex-col gap-1 text-[length:12px] font-medium text-[var(--text-muted)]"
        >
          <span>Řazení</span>
          <select
            id={`${idPrefix}-sort`}
            aria-label="Řazení dokumentů"
            disabled={!editable}
            value={parsed.sortBy}
            onChange={(event) => onChange({ sortBy: event.target.value as DocumentListSortBy })}
            className="h-8 w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:13px] font-normal text-[var(--text-primary)]"
          >
            {DOCUMENT_LIST_SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        {/* Skládač podmínek štítků se závorkami (uvnitř skupiny „nebo“, mezi skupinami „a současně“) */}
        <div className="flex flex-col gap-2.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-muted)] p-3 sm:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[length:12px] font-semibold text-[var(--text-primary)]">
                Podmínky štítků
              </span>
              <span className="ml-2 text-[length:11px] text-[var(--text-muted)]">
                ({totalTags}/{DOCUMENT_LIST_MAX_TAGS} štítků, {visibleGroupCount}/{DOCUMENT_LIST_MAX_GROUPS} skupin)
              </span>
            </div>
            {editable && visibleGroupCount > 0 ? (
              <button
                type="button"
                onClick={clearAllTagRules}
                className="inline-flex h-7 items-center rounded-[var(--radius-sm)] px-2 text-[length:12px] font-medium text-[var(--text-muted)] hover:text-[var(--status-danger)]"
              >
                Vymazat štítky
              </button>
            ) : null}
          </div>

          {visibleGroupCount === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[length:12px] leading-4 text-[var(--text-muted)]">
                Všechny štítky — přidejte skupinu podmínek pro filtrování podle štítků.
              </p>
              {editable ? (
                <button
                  type="button"
                  disabled={!canAddTag || tags.length === 0}
                  onClick={() => setDraftGroupOpen(true)}
                  className="inline-flex h-7 items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[length:12px] font-medium text-[var(--brand-primary)] hover:bg-[var(--prose-highlight-primary)] disabled:opacity-50"
                >
                  <Plus className="size-3.5" aria-hidden />
                  <span>Přidat podmínku štítku</span>
                </button>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {effectiveGroups.map((group, groupIndex) => {
                const availableInGroup = tags.filter((tag) => !group.tagSlugs.includes(tag.slug));
                return (
                  <div key={`group-${groupIndex}`} className="flex flex-col gap-2">
                    {groupIndex > 0 ? (
                      <div className="flex items-center gap-2" aria-hidden>
                        <span className="h-px flex-1 bg-[var(--border)]" />
                        <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-[length:11px] font-semibold text-[var(--brand-primary)]">
                          a současně
                        </span>
                        <span className="h-px flex-1 bg-[var(--border)]" />
                      </div>
                    ) : null}

                    <div
                      data-testid={`tag-group-${groupIndex}`}
                      className="rounded-[var(--radius-sm)] border border-[var(--border)] border-l-4 border-l-[var(--brand-primary)] bg-[var(--surface)] p-2.5"
                    >
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[length:11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                          Skupina {groupIndex + 1} (stačí libovolný štítek ve skupině)
                        </span>
                        {editable ? (
                          <button
                            type="button"
                            aria-label={`Odebrat skupinu ${groupIndex + 1}`}
                            onClick={() => removeGroup(groupIndex)}
                            className="inline-flex h-6 items-center gap-1 rounded px-1.5 text-[length:11px] font-medium text-[var(--text-muted)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)]"
                          >
                            <X className="size-3" aria-hidden />
                            <span>Odebrat skupinu</span>
                          </button>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {group.tagSlugs.map((slug, tagIndex) => {
                          const label = tagNameMap.get(slug) ?? slug;
                          return (
                            <div key={slug} className="inline-flex items-center gap-1.5">
                              {tagIndex > 0 ? (
                                <span className="text-[length:11px] font-semibold text-[var(--brand-accent)]">
                                  nebo
                                </span>
                              ) : null}
                              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-0.5 text-[length:12px] font-medium text-[var(--text-primary)]">
                                <span>#{label}</span>
                                {editable ? (
                                  <button
                                    type="button"
                                    aria-label={`Odebrat štítek ${label}`}
                                    onClick={() => removeTagFromGroup(groupIndex, slug)}
                                    className="inline-flex size-4 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)]"
                                  >
                                    <X className="size-3" aria-hidden />
                                  </button>
                                ) : null}
                              </span>
                            </div>
                          );
                        })}

                        {editable && canAddTag && availableInGroup.length > 0 ? (
                          <select
                            aria-label={`Přidat další štítek (nebo) do skupiny ${groupIndex + 1}`}
                            value=""
                            onChange={(event) => addTagToGroup(groupIndex, event.target.value)}
                            className="h-7 rounded-[var(--radius-sm)] border border-dashed border-[var(--border)] bg-[var(--surface-raised)] px-2 text-[length:12px] font-normal text-[var(--text-primary)]"
                          >
                            <option value="">+ nebo další štítek</option>
                            {availableInGroup.map((tag) => (
                              <option key={tag.id} value={tag.slug}>
                                {tag.name}
                              </option>
                            ))}
                          </select>
                        ) : null}
                      </div>
                    </div>
                  </div>
                );
              })}

              {draftGroupOpen && editable ? (
                <div className="flex flex-col gap-2">
                  {savedGroupCount > 0 ? (
                    <div className="flex items-center gap-2" aria-hidden>
                      <span className="h-px flex-1 bg-[var(--border)]" />
                      <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-[length:11px] font-semibold text-[var(--brand-primary)]">
                        a současně
                      </span>
                      <span className="h-px flex-1 bg-[var(--border)]" />
                    </div>
                  ) : null}
                  <div className="rounded-[var(--radius-sm)] border border-dashed border-[var(--brand-primary)] bg-[var(--surface)] p-2.5">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[length:11px] font-semibold uppercase tracking-wide text-[var(--brand-primary)]">
                        Skupina {savedGroupCount + 1} (vyberte první štítek)
                      </span>
                      <button
                        type="button"
                        onClick={() => setDraftGroupOpen(false)}
                        className="inline-flex h-6 items-center gap-1 rounded px-1.5 text-[length:11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <X className="size-3" aria-hidden />
                        <span>Zrušit</span>
                      </button>
                    </div>
                    <select
                      aria-label={`Vybrat první štítek ve skupině ${savedGroupCount + 1}`}
                      value=""
                      onChange={(event) => addTagToDraftGroup(event.target.value)}
                      className="h-8 w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-raised)] px-2 text-[length:13px] font-normal text-[var(--text-primary)]"
                    >
                      <option value="">Vyberte štítek…</option>
                      {tags.map((tag) => (
                        <option key={tag.id} value={tag.slug}>
                          {tag.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : null}

              {editable && savedGroupCount > 0 && canAddGroup && tags.length > 0 ? (
                <div className="pt-0.5">
                  <button
                    type="button"
                    onClick={() => setDraftGroupOpen(true)}
                    className="inline-flex h-7 items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[length:12px] font-medium text-[var(--brand-primary)] hover:bg-[var(--prose-highlight-primary)]"
                  >
                    <span>+ a současně další podmínka (nová skupina)</span>
                  </button>
                </div>
              ) : null}
            </div>
          )}

          {summarySegments.length > 0 ? (
            <p
              data-testid="document-list-tag-rule-preview"
              className="rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--prose-highlight-primary)] px-2.5 py-1.5 text-[length:12px] leading-5 text-[var(--text-primary)]"
            >
              {summarySegments.map((segment, index) =>
                segment.kind === "tag" ? (
                  <strong key={index} className="font-semibold text-[var(--brand-primary)]">
                    {segment.value}
                  </strong>
                ) : (
                  <span key={index}>{segment.value}</span>
                ),
              )}
            </p>
          ) : null}
        </div>

        <label
          htmlFor={`${idPrefix}-limit`}
          className="flex flex-col gap-1 text-[length:12px] font-medium text-[var(--text-muted)]"
        >
          <span>Limit položek (1–100)</span>
          <input
            id={`${idPrefix}-limit`}
            type="number"
            min={DOCUMENT_LIST_MIN_LIMIT}
            max={DOCUMENT_LIST_MAX_LIMIT}
            step={1}
            disabled={!editable}
            value={limitInput}
            onChange={(event) => {
              const value = event.target.value;
              setEditingLimit(value);
              const numeric = Number(value);
              if (
                value.trim() !== "" &&
                Number.isInteger(numeric) &&
                numeric >= DOCUMENT_LIST_MIN_LIMIT &&
                numeric <= DOCUMENT_LIST_MAX_LIMIT
              ) {
                onChange({ limit: numeric });
              }
            }}
            onBlur={() => commitLimit(limitInput)}
            className="h-8 w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[length:13px] font-normal text-[var(--text-primary)]"
          />
        </label>

        <label
          htmlFor={`${idPrefix}-archived`}
          className="flex cursor-pointer items-center gap-2 self-end pb-1.5 text-[length:13px] font-medium text-[var(--text-primary)]"
        >
          <input
            id={`${idPrefix}-archived`}
            type="checkbox"
            disabled={!editable}
            checked={parsed.showArchived}
            onChange={(event) => onChange({ showArchived: event.target.checked })}
            className="size-4 rounded border-[var(--border)] accent-[var(--brand-primary)]"
          />
          <span>Zahrnout i archivované dokumenty</span>
        </label>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[length:12px] leading-4 text-[var(--text-muted)]">
        {countState.status === "loading" ? (
          <span>Načítám počet odpovídajících dokumentů…</span>
        ) : countState.status === "disabled" ? (
          <span className="font-medium text-[var(--status-warning)]">
            Modul Dokumenty je vypnutý — na stránce se blok čtenářům nezobrazí.
          </span>
        ) : countState.status === "ready" ? (
          <span>
            <strong className="font-semibold text-[var(--text-primary)]">
              Odpovídá {formatDocumentCountLabel(countState.totalMatches)}
            </strong>
            {countState.totalMatches > countState.visibleCount
              ? ` (zobrazí se prvních ${countState.visibleCount})`
              : ""}
            {" — Na stránce se zobrazí dokumenty podle oprávnění přihlášeného uživatele."}
          </span>
        ) : (
          <span>Na stránce se zobrazí dokumenty podle oprávnění přihlášeného uživatele.</span>
        )}
      </div>
    </div>
  );
}
