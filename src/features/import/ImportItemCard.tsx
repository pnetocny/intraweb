"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  FileWarning,
  FolderTree,
  Link2,
  Paperclip,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { TagPicker } from "@/features/taxonomy/TagPicker";
import { AudienceMatrixPicker } from "@/features/taxonomy/AudienceMatrixPicker";
import { slugifyTitle } from "@/lib/slug";
import {
  CONFIDENCE_LABELS,
  LINK_KIND_LABELS,
  PAGE_STATUS_LABELS,
  TARGET_TYPE_LABELS,
  type ImportCapabilities,
  type ImportContextCategory,
  type ImportContextPage,
  type ImportExistingPageAction,
  type ImportLinkAction,
  type ImportPageStatus,
  type ImportTargetType,
  type ProposedImportItem,
} from "@/features/import/import-schema";

export type EditableImportItem = ProposedImportItem & {
  selected: boolean;
  /** "" | "existing:<uuid>" | "new:<clientId>" */
  parentChoice: string;
  groupIds: string[];
  linkActions: Record<string, ImportLinkAction>;
  existingPageAction: ImportExistingPageAction;
  confirmAppendToPublished: boolean;
  appendWithDivider: boolean;
};

export function buildParentChoiceFromProposal(item: ProposedImportItem): string {
  if (item.targetType === "NEW_ARTICLE" || item.targetType === "EXISTING_PAGE") {
    return "";
  }
  if (item.suggestedParentId) {
    return `existing:${item.suggestedParentId}`;
  }
  if (item.suggestedParentTempId) {
    return `new:${item.suggestedParentTempId}`;
  }
  return "";
}

export function buildEditableImportItem(item: ProposedImportItem): EditableImportItem {
  const linkActions: Record<string, ImportLinkAction> = {};
  for (const link of item.detectedLinks) {
    linkActions[link.url] =
      !link.safe || link.kind === "BLOCKED_UNSAFE" ? "remove" : link.defaultAction;
  }
  return {
    ...item,
    selected: item.targetType === "EXISTING_PAGE" ? item.contentMarkdown.trim().length > 0 : true,
    parentChoice: buildParentChoiceFromProposal(item),
    groupIds: [],
    linkActions,
    existingPageAction: "COPY_ONLY",
    confirmAppendToPublished: false,
    appendWithDivider: true,
  };
}

function confidenceBadgeClass(confidence: ProposedImportItem["confidence"]): string {
  if (confidence === "high") {
    return "border-[var(--status-success)] bg-[var(--status-success-bg)] text-[var(--status-success)]";
  }
  if (confidence === "medium") {
    return "border-[var(--status-info)] bg-[var(--status-info-bg)] text-[var(--status-info)]";
  }
  return "border-[var(--status-warning)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]";
}

function pageStatusBadgeClass(status: ImportPageStatus): string {
  if (status === "PUBLISHED") {
    return "border-[var(--status-success)] bg-[var(--status-success-bg)] text-[var(--status-success)]";
  }
  if (status === "ARCHIVED") {
    return "border-[var(--status-warning)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]";
  }
  return "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-primary)]";
}

function linkKindBadgeClass(kind: ProposedImportItem["detectedLinks"][number]["kind"]): string {
  switch (kind) {
    case "BLOCKED_UNSAFE":
      return "border-[var(--status-danger)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]";
    case "OLD_INTERNAL":
      return "border-[var(--status-warning)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]";
    case "GOOGLE_DRIVE_DOC":
    case "GOOGLE_DRIVE_FOLDER":
      return "border-[var(--status-info)] bg-[var(--status-info-bg)] text-[var(--status-info)]";
    case "EXTERNAL_HTTPS":
      return "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-primary)]";
  }
}

export function ImportItemCard({
  item,
  index,
  capabilities,
  existingPages,
  batchHubs,
  categories,
  onChange,
}: {
  item: EditableImportItem;
  index: number;
  capabilities: ImportCapabilities;
  existingPages: ImportContextPage[];
  batchHubs: Array<{ clientId: string; title: string }>;
  categories: ImportContextCategory[];
  onChange: (next: EditableImportItem) => void;
}) {
  const [copied, setCopied] = useState(false);

  const isExistingPage = item.targetType === "EXISTING_PAGE";
  const isArticle = item.targetType === "NEW_ARTICLE";
  const availableTargetTypes: ImportTargetType[] = [];
  if (capabilities.canCreatePages) {
    availableTargetTypes.push("NEW_HUB", "NEW_SUBPAGE_OF_EXISTING", "NEW_PAGE");
  }
  if (capabilities.canCreateNews) {
    availableTargetTypes.push("NEW_ARTICLE");
  }

  const availableBatchHubs = batchHubs.filter((hub) => hub.clientId !== item.clientId);
  const blockedCount = item.detectedLinks.filter(
    (link) => !link.safe || link.kind === "BLOCKED_UNSAFE",
  ).length;

  const targetStatus: ImportPageStatus = item.targetPageStatus ?? "DRAFT";
  const canAppendToTarget =
    capabilities.canEditPages &&
    (targetStatus !== "PUBLISHED" || capabilities.canPublishPages);

  function updateField<K extends keyof EditableImportItem>(
    key: K,
    value: EditableImportItem[K],
  ) {
    onChange({ ...item, [key]: value });
  }

  function handleTargetTypeChange(nextType: ImportTargetType) {
    if (nextType === "NEW_ARTICLE") {
      onChange({
        ...item,
        targetType: nextType,
        parentChoice: "",
      });
      return;
    }
    if (nextType === "NEW_HUB") {
      const nextParent =
        item.parentChoice === `new:${item.clientId}` ? "" : item.parentChoice;
      onChange({
        ...item,
        targetType: nextType,
        parentChoice: nextParent,
      });
      return;
    }
    onChange({ ...item, targetType: nextType });
  }

  function handleParentChange(nextChoice: string) {
    let nextTargetType = item.targetType;
    if (nextChoice.startsWith("existing:") && item.targetType === "NEW_PAGE") {
      nextTargetType = "NEW_SUBPAGE_OF_EXISTING";
    } else if (!nextChoice && item.targetType === "NEW_SUBPAGE_OF_EXISTING") {
      nextTargetType = "NEW_PAGE";
    }
    onChange({
      ...item,
      parentChoice: nextChoice,
      targetType: nextTargetType,
    });
  }

  async function handleCopyMarkdown() {
    try {
      await navigator.clipboard.writeText(item.contentMarkdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API nemusí být k dispozici
    }
  }

  return (
    <article
      className="min-w-0 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4 sm:p-5"
      aria-label={`Návrh položky ${index + 1}: ${item.title}`}
    >
      {/* Card Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-3">
        <label className="flex min-w-0 items-start gap-2.5">
          <Checkbox
            checked={item.selected}
            onChange={(event) => updateField("selected", event.target.checked)}
            className="mt-1"
            aria-label={`Zahrnout položku ${item.title}`}
          />
          <span className="min-w-0">
            <span className="block text-[length:16px] font-semibold leading-6 text-[var(--text-primary)] break-words">
              {index + 1}. {item.title || "Bez názvu"}
            </span>
            <span className="block text-[length:12px] text-[var(--text-muted)]">
              {isExistingPage
                ? `Cílová existující stránka (/stranky/${item.targetPageSlug ?? item.slug})`
                : `Importovat jako koncept (${TARGET_TYPE_LABELS[item.targetType]})`}
            </span>
          </span>
        </label>

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="outline" className={confidenceBadgeClass(item.confidence)}>
            {CONFIDENCE_LABELS[item.confidence]}
          </Badge>
          {isExistingPage ? (
            <>
              <Badge
                variant="outline"
                className="border-[var(--brand-accent)] bg-[var(--surface-muted)] text-[var(--text-primary)]"
              >
                Existující stránka
              </Badge>
              <Badge variant="outline" className={pageStatusBadgeClass(targetStatus)}>
                {PAGE_STATUS_LABELS[targetStatus]}
              </Badge>
            </>
          ) : (
            <Badge
              variant="outline"
              className="border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-primary)]"
            >
              Koncept
            </Badge>
          )}
        </div>
      </div>

      {/* AI Reason */}
      <div className="mt-3 flex items-start gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[length:13px] leading-5 text-[var(--text-primary)]">
        <Sparkles className="mt-0.5 size-4 shrink-0 text-[var(--brand-accent)]" aria-hidden />
        <p className="min-w-0">
          <span className="font-semibold">Proč AI navrhuje toto umístění: </span>
          {item.reason}
        </p>
      </div>

      {/* Unmatched / fallback warning for EXISTING_PAGE */}
      {isExistingPage && item.unmatchedWarning ? (
        <div
          role="status"
          className="mt-3 flex items-start gap-2 rounded-[var(--radius)] border border-[var(--status-warning)] bg-[var(--status-warning-bg)] px-3 py-2.5 text-[length:13px] leading-5 text-[var(--status-warning)]"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p className="min-w-0">
            {item.contentMarkdown.trim().length === 0
              ? "Pro tuto existující stránku nebyl ve zdrojovém textu nalezen žádný přiřazený obsah. Můžete text doplnit ručně nebo položku ponechat odškrtnutou."
              : "Tato karta obsahuje také nezařazený/nadbytečný text sloučený serverem, aby nevznikla nechtěná nová stránka. Před uložením jej prosím zkontrolujte."}
          </p>
        </div>
      ) : null}

      {/* Possible duplicate page warning (only for new page targets) */}
      {!isExistingPage && item.possibleDuplicatePageId && item.possibleDuplicatePageTitle ? (
        <div
          role="status"
          className="mt-3 flex flex-wrap items-start justify-between gap-2 rounded-[var(--radius)] border border-[var(--status-warning)] bg-[var(--status-warning-bg)] px-3 py-2.5 text-[length:13px] leading-5 text-[var(--status-warning)]"
        >
          <div className="flex min-w-0 items-start gap-2">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <p className="min-w-0">
              V portálu už existuje podobná stránka{" "}
              <strong className="font-semibold">„{item.possibleDuplicatePageTitle}“</strong>
              {item.possibleDuplicatePageSlug ? ` (/${item.possibleDuplicatePageSlug})` : ""}. Import
              existující stránku nepřepíše — založí nový koncept, nebo tuto položku odškrtněte.
            </p>
          </div>
          <Link
            href={`/sprava/stranky/${item.possibleDuplicatePageId}`}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex shrink-0 items-center gap-1 font-semibold underline underline-offset-2"
          >
            Zobrazit existující stránku
            <ExternalLink className="size-3.5" aria-hidden />
          </Link>
        </div>
      ) : null}

      {/* Editable body */}
      <div className={`mt-4 flex flex-col gap-4 ${item.selected ? "" : "opacity-60"}`}>
        {isExistingPage ? (
          /* Controls specific to EXISTING_PAGE target */
          <div className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[length:14px] font-semibold text-[var(--text-primary)]">
                  Způsob použití textu pro stránku „{item.targetPageTitle ?? item.title}“
                </p>
                <p className="text-[length:12px] text-[var(--text-muted)]">
                  Stávající obsah, URL slug, nadřazený rozcestník ani cílová skupina stránky se nikdy
                  nepřepíšou.
                </p>
              </div>
              {item.targetPageId ? (
                <Link
                  href={`/sprava/stranky/${item.targetPageId}`}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex shrink-0 items-center gap-1 text-[length:13px] font-semibold text-[var(--brand-primary)] underline underline-offset-2"
                >
                  Otevřít stránku v editoru
                  <ExternalLink className="size-3.5" aria-hidden />
                </Link>
              ) : null}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-[length:13px] font-medium text-[var(--text-primary)]">
                Akce při uložení
                <select
                  className="h-9 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[length:14px] text-[var(--text-primary)]"
                  value={item.existingPageAction}
                  disabled={!item.selected}
                  onChange={(event) => {
                    const nextAction = event.target.value as ImportExistingPageAction;
                    onChange({
                      ...item,
                      existingPageAction: nextAction,
                      confirmAppendToPublished:
                        nextAction === "APPEND_TO_EXISTING" ? item.confirmAppendToPublished : false,
                    });
                  }}
                >
                  <option value="COPY_ONLY">Jen připravit ke zkopírování (beze změny v DB)</option>
                  <option value="APPEND_TO_EXISTING" disabled={!canAppendToTarget}>
                    Připojit na konec existující stránky
                  </option>
                </select>
              </label>

              <div className="flex items-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!item.contentMarkdown.trim()}
                  onClick={() => void handleCopyMarkdown()}
                >
                  {copied ? (
                    <>
                      <Check className="mr-1.5 size-4 text-[var(--status-success)]" aria-hidden />
                      Zkopírováno do schránky
                    </>
                  ) : (
                    <>
                      <Copy className="mr-1.5 size-4" aria-hidden />
                      Zkopírovat Markdown
                    </>
                  )}
                </Button>
              </div>
            </div>

            {!canAppendToTarget ? (
              <p className="text-[length:12px] text-[var(--text-muted)]">
                {!capabilities.canEditPages
                  ? "Připojení k existující stránce vyžaduje oprávnění upravovat stránky — můžete text zkopírovat ručně."
                  : "Cílová stránka je publikovaná a přímé připojení vyžaduje oprávnění publikovat stránky."}
              </p>
            ) : null}

            {item.existingPageAction === "APPEND_TO_EXISTING" ? (
              <div className="flex flex-col gap-2.5 border-t border-[var(--border)] pt-3">
                <label className="flex items-center gap-2 text-[length:13px] text-[var(--text-primary)]">
                  <Checkbox
                    checked={item.appendWithDivider}
                    disabled={!item.selected}
                    onChange={(event) => updateField("appendWithDivider", event.target.checked)}
                  />
                  Přidat před připojené bloky vodorovný oddělovač
                </label>

                {targetStatus === "PUBLISHED" ? (
                  <label className="flex items-start gap-2 rounded-[var(--radius)] border border-[var(--status-warning)] bg-[var(--status-warning-bg)] p-3 text-[length:13px] text-[var(--status-warning)]">
                    <Checkbox
                      checked={item.confirmAppendToPublished}
                      disabled={!item.selected}
                      onChange={(event) =>
                        updateField("confirmAppendToPublished", event.target.checked)
                      }
                      className="mt-0.5"
                    />
                    <span>
                      <strong>Potvrzuji připojení obsahu na konec publikované stránky.</strong>{" "}
                      Stávající bloky stránky zůstanou zachovány a nový text bude ihned viditelný
                      čtenářům této stránky.
                    </span>
                  </label>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : (
          /* Controls for NEW_PAGE / NEW_SUBPAGE_OF_EXISTING / NEW_HUB / NEW_ARTICLE */
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-[length:14px] font-medium text-[var(--text-primary)]">
                Typ cíle
                <select
                  className="h-9 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[length:14px] text-[var(--text-primary)]"
                  value={item.targetType}
                  disabled={!item.selected}
                  onChange={(event) => handleTargetTypeChange(event.target.value as ImportTargetType)}
                >
                  {availableTargetTypes.map((type) => (
                    <option key={type} value={type}>
                      {TARGET_TYPE_LABELS[type]}
                    </option>
                  ))}
                </select>
              </label>

              {!isArticle ? (
                <label className="flex flex-col gap-1 text-[length:14px] font-medium text-[var(--text-primary)]">
                  <span className="inline-flex items-center gap-1.5">
                    <FolderTree className="size-4 text-[var(--text-muted)]" aria-hidden />
                    Nadřazená stránka (rozcestník)
                  </span>
                  <select
                    className="h-9 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[length:14px] text-[var(--text-primary)]"
                    value={item.parentChoice}
                    disabled={!item.selected}
                    onChange={(event) => handleParentChange(event.target.value)}
                  >
                    <option value="">Žádná — stránka v kořeni</option>
                    {availableBatchHubs.length > 0 ? (
                      <optgroup label="Nové rozcestníky z tohoto importu">
                        {availableBatchHubs.map((hub) => (
                          <option key={hub.clientId} value={`new:${hub.clientId}`}>
                            Nový rozcestník: {hub.title}
                          </option>
                        ))}
                      </optgroup>
                    ) : null}
                    {existingPages.length > 0 ? (
                      <optgroup label="Existující stránky v portálu">
                        {existingPages.map((page) => (
                          <option key={page.id} value={`existing:${page.id}`}>
                            {page.title}
                            {page.isHub ? " (rozcestník)" : ""}
                          </option>
                        ))}
                      </optgroup>
                    ) : null}
                  </select>
                </label>
              ) : (
                <label className="flex flex-col gap-1 text-[length:14px] font-medium text-[var(--text-primary)]">
                  Kategorie aktuality *
                  <select
                    className="h-9 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[length:14px] text-[var(--text-primary)]"
                    value={item.categoryId ?? ""}
                    disabled={!item.selected}
                    onChange={(event) => {
                      const chosen = categories.find((cat) => cat.id === event.target.value);
                      onChange({
                        ...item,
                        categoryId: chosen?.id ?? null,
                        categoryName: chosen?.name ?? null,
                      });
                    }}
                  >
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-[length:14px] font-medium text-[var(--text-primary)]">
                Název *
                <Input
                  value={item.title}
                  disabled={!item.selected}
                  onChange={(event) => {
                    const nextTitle = event.target.value;
                    onChange({
                      ...item,
                      title: nextTitle,
                      slug: slugifyTitle(nextTitle),
                    });
                  }}
                  required
                />
              </label>

              <label className="flex flex-col gap-1 text-[length:14px] font-medium text-[var(--text-primary)]">
                URL slug
                <Input
                  value={item.slug}
                  disabled={!item.selected}
                  onChange={(event) => updateField("slug", event.target.value)}
                />
              </label>
            </div>

            <label className="flex flex-col gap-1 text-[length:14px] font-medium text-[var(--text-primary)]">
              Perex / shrnutí
              <Textarea
                rows={2}
                value={item.summary}
                disabled={!item.selected}
                onChange={(event) => updateField("summary", event.target.value)}
                placeholder="Krátké shrnutí obsahu…"
              />
            </label>

            {!isArticle ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-[length:14px] font-medium text-[var(--text-primary)]">
                  Tématická kategorie (pro přehled a případné přepnutí na aktualitu)
                  <select
                    className="h-9 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[length:14px] text-[var(--text-primary)]"
                    value={item.categoryId ?? ""}
                    disabled={!item.selected}
                    onChange={(event) => {
                      const chosen = categories.find((cat) => cat.id === event.target.value);
                      onChange({
                        ...item,
                        categoryId: chosen?.id ?? null,
                        categoryName: chosen?.name ?? null,
                      });
                    }}
                  >
                    <option value="">Bez kategorie</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex items-end">
                  <p className="text-[length:12px] leading-4 text-[var(--text-muted)]">
                    U statických stránek se kategorie a štítky použijí pouze při přepnutí cíle na
                    aktualitu; u stránek zůstává hlavní hierarchie přes rozcestník.
                  </p>
                </div>
              </div>
            ) : null}

            {/* Shared TagPicker */}
            <div className="min-w-0">
              <TagPicker
                value={item.tags}
                onChange={(nextTags) => updateField("tags", nextTags)}
              />
            </div>
          </>
        )}

        {/* Editable Markdown content */}
        <label className="flex flex-col gap-1 text-[length:14px] font-medium text-[var(--text-primary)]">
          {isExistingPage
            ? "Přiřazený obsah pro tuto stránku (Markdown — při připojení se převede na BlockNote bloky)"
            : "Obsah sekce (před uložením se převede na čisté BlockNote bloky)"}
          <Textarea
            rows={6}
            value={item.contentMarkdown}
            disabled={!item.selected}
            onChange={(event) => updateField("contentMarkdown", event.target.value)}
            className="font-mono text-[length:13px] leading-5"
          />
        </label>

        {/* Detected Links Table */}
        <section className="flex flex-col gap-2" aria-label="Nalezené odkazy">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="inline-flex items-center gap-1.5 text-[length:14px] font-semibold text-[var(--text-primary)]">
              <Link2 className="size-4 text-[var(--text-muted)]" aria-hidden />
              Nalezené odkazy ({item.detectedLinks.length})
            </h3>
            {blockedCount > 0 ? (
              <span className="inline-flex items-center gap-1 text-[length:12px] font-medium text-[var(--status-danger)]">
                <ShieldAlert className="size-3.5" aria-hidden />
                {blockedCount} zablokovaný nebezpečný odkaz
              </span>
            ) : null}
          </div>

          {item.detectedLinks.length === 0 ? (
            <p className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[length:13px] text-[var(--text-muted)]">
              V této sekci nebyly nalezeny žádné URL odkazy.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {item.detectedLinks.map((link) => {
                const blocked = !link.safe || link.kind === "BLOCKED_UNSAFE";
                const currentAction = blocked
                  ? "remove"
                  : (item.linkActions[link.url] ?? link.defaultAction);

                return (
                  <div
                    key={link.id}
                    className="flex flex-col gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className={linkKindBadgeClass(link.kind)}>
                          {LINK_KIND_LABELS[link.kind]}
                        </Badge>
                        {link.label && link.label !== link.url ? (
                          <span className="text-[length:13px] font-medium text-[var(--text-primary)] break-words">
                            {link.label}
                          </span>
                        ) : null}
                      </div>
                      <p className="break-all font-mono text-[length:12px] text-[var(--text-muted)]">
                        {link.url}
                      </p>
                      <p className="text-[length:12px] leading-4 text-[var(--text-muted)]">
                        {link.note}
                      </p>
                    </div>

                    <div className="shrink-0 sm:w-64">
                      {blocked ? (
                        <div className="rounded-[var(--radius)] border border-[var(--status-danger)] bg-[var(--status-danger-bg)] px-2.5 py-1.5 text-[length:12px] font-semibold text-[var(--status-danger)]">
                          Odebrat — uložení zakázáno
                        </div>
                      ) : (
                        <label className="flex flex-col gap-1 text-[length:12px] font-medium text-[var(--text-muted)]">
                          <span>Akce pro odkaz</span>
                          <select
                            className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:13px] text-[var(--text-primary)]"
                            value={currentAction}
                            disabled={!item.selected}
                            onChange={(event) => {
                              onChange({
                                ...item,
                                linkActions: {
                                  ...item.linkActions,
                                  [link.url]: event.target.value as ImportLinkAction,
                                },
                              });
                            }}
                          >
                            <option value="keep">Ponechat jako odkaz</option>
                            <option value="keep_with_reminder">
                              Ponechat + připomenout ruční stažení do Dokumentů
                            </option>
                            <option value="remove">Odebrat</option>
                          </select>
                        </label>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Attachment & Image Hints Box */}
        {item.attachmentHints.length > 0 ? (
          <section
            aria-label="Připomenutí chybějících příloh a obrázků"
            className="rounded-[var(--radius)] border border-[var(--status-warning)] bg-[var(--status-warning-bg)] p-3 text-[var(--status-warning)]"
          >
            <div className="mb-1.5 flex items-center gap-2 text-[length:13px] font-semibold">
              <Paperclip className="size-4 shrink-0" aria-hidden />
              <span>Připomenutí chybějících příloh nebo obrázků ({item.attachmentHints.length})</span>
            </div>
            <ul className="list-disc space-y-1 pl-5 text-[length:13px] leading-5">
              {item.attachmentHints.map((hint, hintIdx) => (
                <li key={hintIdx} className="break-words">
                  {hint}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {/* AudienceMatrixPicker at the very bottom of the card (for newly created content) */}
        {!isExistingPage ? (
          <div className="border-t border-[var(--border)] pt-4">
            <AudienceMatrixPicker
              value={item.groupIds}
              onChange={(nextGroupIds) => updateField("groupIds", nextGroupIds)}
            />
          </div>
        ) : null}
      </div>

      {!item.selected ? (
        <p className="mt-3 flex items-center gap-1.5 text-[length:12px] text-[var(--text-muted)]">
          <FileWarning className="size-3.5 shrink-0" aria-hidden />
          Tato položka je odškrtnutá a při uložení se přeskočí.
        </p>
      ) : null}
    </article>
  );
}
