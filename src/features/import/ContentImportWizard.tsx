"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  FileUp,
  Info,
  Loader2,
  Paperclip,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  ImportItemCard,
  buildEditableImportItem,
  type EditableImportItem,
} from "@/features/import/ImportItemCard";
import {
  IMPORT_SPLIT_STRATEGIES,
  PAGE_STATUS_LABELS,
  SPLIT_STRATEGY_DESCRIPTIONS,
  SPLIT_STRATEGY_LABELS,
  type AnalyzeImportResponse,
  type CommitImportResponse,
  type ImportCapabilities,
  type ImportContextCategory,
  type ImportContextPage,
  type ImportPageStatus,
  type ImportSplitStrategy,
} from "@/features/import/import-schema";

type WizardStep = 1 | 2 | 3 | 4;

const MAX_USER_INSTRUCTIONS = 1500;
const MAX_EXISTING_TARGET_PAGES = 10;

const INSTRUCTION_PRESETS: Array<{ label: string; text: string; strategy?: ImportSplitStrategy }> = [
  {
    label: "Přesně do vybraných stránek",
    text: "Rozděl text přesně mezi vybrané stránky podle tématu, nic nového nevytvářej.",
    strategy: "SPLIT_INTO_EXISTING_PAGES",
  },
  {
    label: "Vše do jedné stránky (H2/H3)",
    text: "Nevytvářej nové stránky — vše nech v jedné stránce a sekce jako nadpisy H2 a H3.",
    strategy: "SINGLE_PAGE",
  },
  {
    label: "Zachovat detaily bez zkracování",
    text: "Zachovej všechny konkrétní podmínky, částky, postupy, kontakty a bezpečné odkazy bez zkracování.",
  },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} kB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatSelectedPagesCount(count: number): string {
  if (count === 1) {
    return "Vybrána: 1 stránka";
  }
  if (count >= 2 && count <= 4) {
    return `Vybrány: ${count} stránky`;
  }
  return `Vybráno: ${count} stránek`;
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

export function ContentImportWizard({
  initialPages,
  initialCategories,
  initialCapabilities,
  initialGeminiMode,
}: {
  initialPages: ImportContextPage[];
  initialCategories: ImportContextCategory[];
  initialCapabilities: ImportCapabilities;
  initialGeminiMode: "mock" | "live";
}) {
  const sourceFileInputRef = useRef<HTMLInputElement | null>(null);
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);

  const [step, setStep] = useState<WizardStep>(1);
  const [sourceText, setSourceText] = useState("");
  const [splitStrategy, setSplitStrategy] = useState<ImportSplitStrategy>("AUTO");
  const [targetExistingPageIds, setTargetExistingPageIds] = useState<string[]>([]);
  const [existingPageSearch, setExistingPageSearch] = useState("");
  const [preserveSourceText, setPreserveSourceText] = useState(true);
  const [userInstructions, setUserInstructions] = useState("");
  const [defaultTopic, setDefaultTopic] = useState("");
  const [defaultParentPageId, setDefaultParentPageId] = useState("");
  const [attachments, setAttachments] = useState<File[]>([]);
  const [attachmentCategoryId, setAttachmentCategoryId] = useState(
    initialCategories[0]?.id ?? "",
  );

  const [loadingFile, setLoadingFile] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fileInfoMessage, setFileInfoMessage] = useState<string | null>(null);
  const [copiedSummaryId, setCopiedSummaryId] = useState<string | null>(null);

  const [analysisMode, setAnalysisMode] = useState<"mock" | "live">(initialGeminiMode);
  const [strategyAppliedNote, setStrategyAppliedNote] = useState<string | undefined>(undefined);
  const [capabilities, setCapabilities] = useState<ImportCapabilities>(initialCapabilities);
  const [existingPages, setExistingPages] = useState<ImportContextPage[]>(initialPages);
  const [categories, setCategories] = useState<ImportContextCategory[]>(initialCategories);
  const [items, setItems] = useState<EditableImportItem[]>([]);
  const [commitResult, setCommitResult] = useState<CommitImportResponse | null>(null);

  const canTargetPages = capabilities.canCreatePages || capabilities.canEditPages;
  const canTargetNews = capabilities.newsModuleEnabled && capabilities.canCreateNews;

  const availableStrategies = useMemo(() => {
    return IMPORT_SPLIT_STRATEGIES.filter((strategy) => {
      if (strategy === "SINGLE_ARTICLE") {
        return canTargetNews;
      }
      if (strategy === "AUTO") {
        return true;
      }
      return canTargetPages;
    });
  }, [canTargetNews, canTargetPages]);

  const filteredTargetPages = useMemo(() => {
    const query = existingPageSearch.trim().toLocaleLowerCase("cs");
    if (!query) {
      return existingPages;
    }
    return existingPages.filter(
      (page) =>
        page.title.toLocaleLowerCase("cs").includes(query) ||
        page.slug.toLocaleLowerCase("cs").includes(query),
    );
  }, [existingPages, existingPageSearch]);

  const selectedItems = useMemo(() => items.filter((item) => item.selected), [items]);

  const batchHubs = useMemo(
    () =>
      selectedItems
        .filter((item) => item.targetType === "NEW_HUB")
        .map((item) => ({ clientId: item.clientId, title: item.title || "Nový rozcestník" })),
    [selectedItems],
  );

  const hubsAndRoots = useMemo(() => {
    const hubs = existingPages.filter((page) => page.isHub);
    const others = existingPages.filter((page) => !page.isHub);
    return [...hubs, ...others];
  }, [existingPages]);

  const hasNewCreationTargets = useMemo(
    () => selectedItems.some((item) => item.targetType !== "EXISTING_PAGE"),
    [selectedItems],
  );

  const hasUnconfirmedPublishedAppend = useMemo(
    () =>
      selectedItems.some(
        (item) =>
          item.targetType === "EXISTING_PAGE" &&
          item.existingPageAction === "APPEND_TO_EXISTING" &&
          item.targetPageStatus === "PUBLISHED" &&
          !item.confirmAppendToPublished,
      ),
    [selectedItems],
  );

  function toggleTargetExistingPage(pageId: string) {
    setTargetExistingPageIds((current) => {
      if (current.includes(pageId)) {
        return current.filter((id) => id !== pageId);
      }
      if (current.length >= MAX_EXISTING_TARGET_PAGES) {
        return current;
      }
      return [...current, pageId];
    });
  }

  async function handleSourceFileSelect(file: File | undefined) {
    if (!file) {
      return;
    }
    setLoadingFile(true);
    setError(null);
    setFileInfoMessage(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch("/api/v1/admin/import/parse-file", {
        method: "POST",
        body: form,
      });
      const payload = (await response.json()) as {
        data?: { fileName: string; text: string };
        error?: { message?: string };
      };
      if (!response.ok || !payload.data) {
        setError(payload.error?.message ?? "Soubor se nepodařilo načíst.");
        return;
      }
      setSourceText(payload.data.text);
      setFileInfoMessage(
        `Text ze souboru „${payload.data.fileName}“ byl načten do textového pole. Zkontrolujte jej a spusťte rozbor.`,
      );
    } catch {
      setError("Při načítání souboru došlo k chybě komunikace.");
    } finally {
      setLoadingFile(false);
      if (sourceFileInputRef.current) {
        sourceFileInputRef.current.value = "";
      }
    }
  }

  function handleAttachmentsAdded(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) {
      return;
    }
    const added = Array.from(fileList);
    setAttachments((current) => {
      const existingNames = new Set(current.map((file) => `${file.name}:${file.size}`));
      const uniqueNew = added.filter((file) => !existingNames.has(`${file.name}:${file.size}`));
      return [...current, ...uniqueNew].slice(0, 10);
    });
    if (attachmentInputRef.current) {
      attachmentInputRef.current.value = "";
    }
  }

  async function handleAnalyze() {
    if (!sourceText.trim()) {
      setError("Vložte nejprve text ze starého intranetu nebo načtěte soubor.");
      return;
    }
    if (splitStrategy === "SPLIT_INTO_EXISTING_PAGES" && targetExistingPageIds.length === 0) {
      setError("Vyberte alespoň 1 existující cílovou stránku, mezi které se má text rozdělit.");
      return;
    }
    setAnalyzing(true);
    setError(null);
    setStrategyAppliedNote(undefined);
    setStep(2);
    try {
      const response = await fetch("/api/v1/admin/import/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceText,
          defaultTopic,
          defaultParentPageId: defaultParentPageId || null,
          splitStrategy,
          targetExistingPageIds:
            splitStrategy === "SPLIT_INTO_EXISTING_PAGES" ? targetExistingPageIds : [],
          userInstructions: userInstructions.trim(),
          preserveSourceText,
        }),
      });
      const payload = (await response.json()) as {
        data?: AnalyzeImportResponse;
        error?: { message?: string };
      };
      if (!response.ok || !payload.data) {
        setError(payload.error?.message ?? "Rozbor obsahu se nezdařil.");
        setStep(1);
        return;
      }
      setAnalysisMode(payload.data.mode);
      setStrategyAppliedNote(payload.data.strategyAppliedNote);
      setCapabilities(payload.data.capabilities);
      setExistingPages(payload.data.context.pages);
      setCategories(payload.data.context.categories);
      if (!attachmentCategoryId && payload.data.context.categories[0]) {
        setAttachmentCategoryId(payload.data.context.categories[0].id);
      }
      setItems(payload.data.items.map(buildEditableImportItem));
      setStep(3);
    } catch {
      setError("Při volání analýzy obsahu došlo k chybě sítě.");
      setStep(1);
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleCommit() {
    if (selectedItems.length === 0 && attachments.length === 0) {
      setError("Vyberte alespoň jednu položku k importu nebo přiložte dokument.");
      return;
    }
    if (hasUnconfirmedPublishedAppend) {
      setError(
        "U publikovaných stránek s akcí „Připojit na konec“ nejprve zaškrtněte potvrzení připojení obsahu.",
      );
      return;
    }

    setCommitting(true);
    setError(null);
    try {
      const commitPayload = {
        mode: analysisMode,
        items: selectedItems.map((item) => {
          const isExisting = item.targetType === "EXISTING_PAGE";
          const isArticle = item.targetType === "NEW_ARTICLE";
          const parentId =
            !isExisting && !isArticle && item.parentChoice.startsWith("existing:")
              ? item.parentChoice.slice("existing:".length)
              : null;
          const parentTempId =
            !isExisting && !isArticle && item.parentChoice.startsWith("new:")
              ? item.parentChoice.slice("new:".length)
              : null;

          return {
            clientId: item.clientId,
            targetType: item.targetType,
            parentId,
            parentTempId,
            targetPageId: isExisting ? (item.targetPageId ?? null) : null,
            existingPageAction: isExisting ? item.existingPageAction : "COPY_ONLY",
            confirmAppendToPublished: isExisting ? item.confirmAppendToPublished : false,
            appendWithDivider: isExisting ? item.appendWithDivider : true,
            title: item.title.trim(),
            slug: item.slug.trim(),
            summary: item.summary.trim(),
            contentMarkdown: item.contentMarkdown,
            categoryId: item.categoryId,
            tags: item.tags,
            groupIds: item.groupIds,
            linkDecisions: item.detectedLinks.map((link) => ({
              url: link.url,
              label: link.label,
              action:
                !link.safe || link.kind === "BLOCKED_UNSAFE"
                  ? "remove"
                  : (item.linkActions[link.url] ?? link.defaultAction),
            })),
          };
        }),
        attachmentCategoryId: attachmentCategoryId || categories[0]?.id || null,
        attachmentGroupIds: [],
        attachmentTags: [],
      };

      let response: Response;
      if (attachments.length > 0) {
        const form = new FormData();
        form.append("payload", JSON.stringify(commitPayload));
        for (const file of attachments) {
          form.append("attachments", file);
        }
        response = await fetch("/api/v1/admin/import/commit", {
          method: "POST",
          body: form,
        });
      } else {
        response = await fetch("/api/v1/admin/import/commit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(commitPayload),
        });
      }

      const payload = (await response.json()) as {
        data?: CommitImportResponse;
        error?: { message?: string };
      };
      if (!response.ok || !payload.data) {
        setError(payload.error?.message ?? "Vybrané položky se nepodařilo uložit.");
        return;
      }

      setCommitResult(payload.data);
      setStep(4);
    } catch {
      setError("Při ukládání došlo k chybě komunikace.");
    } finally {
      setCommitting(false);
    }
  }

  async function copySummaryMarkdown(id: string, markdown: string) {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopiedSummaryId(id);
      setTimeout(() => setCopiedSummaryId((curr) => (curr === id ? null : curr)), 2000);
    } catch {
      // Clipboard API nemusí být k dispozici
    }
  }

  function resetWizard() {
    setStep(1);
    setSourceText("");
    setSplitStrategy("AUTO");
    setTargetExistingPageIds([]);
    setExistingPageSearch("");
    setPreserveSourceText(true);
    setUserInstructions("");
    setDefaultTopic("");
    setDefaultParentPageId("");
    setAttachments([]);
    setItems([]);
    setStrategyAppliedNote(undefined);
    setCommitResult(null);
    setError(null);
    setFileInfoMessage(null);
  }

  const stepsMeta: Array<{ num: WizardStep; label: string }> = [
    { num: 1, label: "1. Vstup obsahu" },
    { num: 2, label: "2. AI rozbor" },
    { num: 3, label: "3. Kontrola návrhu" },
    { num: 4, label: "4. Výsledek importu" },
  ];

  const analyzeDisabled =
    analyzing ||
    !sourceText.trim() ||
    (splitStrategy === "SPLIT_INTO_EXISTING_PAGES" && targetExistingPageIds.length === 0);

  return (
    <div className="flex max-w-[1100px] flex-col gap-5">
      {/* Step indicator */}
      <nav aria-label="Kroky importu obsahu" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stepsMeta.map((entry) => {
          const active = step === entry.num;
          const completed = step > entry.num;
          return (
            <div
              key={entry.num}
              className={`rounded-[var(--radius)] border px-3 py-2 text-[length:13px] font-semibold ${
                active
                  ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-[var(--brand-primary-foreground)]"
                  : completed
                    ? "border-[var(--status-success)] bg-[var(--status-success-bg)] text-[var(--status-success)]"
                    : "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]"
              }`}
            >
              {entry.label}
            </div>
          );
        })}
      </nav>

      {/* Mock mode badge & safety banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-2.5">
        <div className="flex items-center gap-2 text-[length:13px] text-[var(--text-primary)]">
          <Info className="size-4 shrink-0 text-[var(--brand-accent)]" aria-hidden />
          <span>
            Nový obsah se vždy ukládá výhradně jako <strong>Koncept</strong>. Stávající bloky
            existujících stránek se nikdy tiše nepřepisují.
          </span>
        </div>
        {analysisMode === "mock" ? (
          <Badge
            variant="outline"
            className="border-[var(--status-warning)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
          >
            Ukázkový lokální rozbor (MOCK režim)
          </Badge>
        ) : (
          <Badge
            variant="outline"
            className="border-[var(--status-info)] bg-[var(--status-info-bg)] text-[var(--status-info)]"
          >
            Živá AI analýza (Gemini)
          </Badge>
        )}
      </div>

      {/* Global error alert */}
      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[var(--radius)] border border-[var(--status-danger)] bg-[var(--status-danger-bg)] px-4 py-3 text-[length:14px] text-[var(--status-danger)]"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>{error}</p>
        </div>
      ) : null}

      {/* STEP 1: Input */}
      {step === 1 ? (
        <section className="flex flex-col gap-5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">
                Krok 1 — Vložte text ze starého intranetu
              </h2>
              <p className="mt-0.5 text-[length:14px] text-[var(--text-muted)]">
                Vložte prostý text nebo Markdown (včetně nadpisů a odkazů), případně načtěte text ze
                souboru. Obrázky ze starého intranetu se při importu nepřenášejí — nahrajete je
                následně přímo v editoru.
              </p>
            </div>
            <div>
              <input
                ref={sourceFileInputRef}
                type="file"
                accept=".docx,.md,.txt"
                className="sr-only"
                aria-label="Načíst text ze souboru .docx, .md nebo .txt"
                onChange={(event) => void handleSourceFileSelect(event.target.files?.[0])}
              />
              <Button
                type="button"
                variant="outline"
                disabled={loadingFile}
                onClick={() => sourceFileInputRef.current?.click()}
              >
                <FileUp className="mr-1.5 size-4" aria-hidden />
                {loadingFile ? "Načítám soubor…" : "Načíst ze souboru (.docx, .md, .txt)"}
              </Button>
            </div>
          </div>

          {fileInfoMessage ? (
            <p className="rounded-[var(--radius)] border border-[var(--status-success)] bg-[var(--status-success-bg)] px-3 py-2 text-[length:13px] text-[var(--status-success)]">
              {fileInfoMessage}
            </p>
          ) : null}

          <label className="flex flex-col gap-1.5 text-[length:14px] font-medium text-[var(--text-primary)]">
            Text nebo Markdown k rozboru *
            <Textarea
              rows={11}
              value={sourceText}
              onChange={(event) => setSourceText(event.target.value)}
              placeholder={
                "# Benefity pro zaměstnance\n\n## Stravenkový paušál\nPopis příspěvku na stravování...\n\n## MultiSport karta\nJak si kartu objednat..."
              }
              className="min-h-[220px] font-mono text-[length:13px] leading-6"
            />
          </label>

          {/* Split Strategy selector */}
          <fieldset className="flex flex-col gap-2.5">
            <legend className="text-[length:14px] font-semibold text-[var(--text-primary)]">
              Režim struktury
            </legend>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {availableStrategies.map((strategy) => {
                const selected = splitStrategy === strategy;
                return (
                  <label
                    key={strategy}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-[var(--radius)] border p-3 transition-colors ${
                      selected
                        ? "border-[var(--brand-primary)] bg-[var(--surface-muted)]"
                        : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--brand-secondary)]"
                    }`}
                  >
                    <input
                      type="radio"
                      name="splitStrategy"
                      value={strategy}
                      checked={selected}
                      onChange={() => {
                        setSplitStrategy(strategy);
                        setError(null);
                      }}
                      className="mt-1 size-4 shrink-0 accent-[var(--brand-primary)]"
                    />
                    <span className="min-w-0">
                      <span className="block text-[length:14px] font-semibold leading-5 text-[var(--text-primary)]">
                        {SPLIT_STRATEGY_LABELS[strategy]}
                      </span>
                      <span className="mt-0.5 block text-[length:12px] leading-4 text-[var(--text-muted)]">
                        {SPLIT_STRATEGY_DESCRIPTIONS[strategy]}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {/* Existing target pages multi-select for SPLIT_INTO_EXISTING_PAGES */}
          {splitStrategy === "SPLIT_INTO_EXISTING_PAGES" ? (
            <div className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--brand-accent)] bg-[var(--surface-muted)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-[length:14px] font-semibold text-[var(--text-primary)]">
                    Vyberte cílové existující stránky (1 až {MAX_EXISTING_TARGET_PAGES}) *
                  </h3>
                  <p className="text-[length:12px] text-[var(--text-muted)]">
                    AI dostane přehled nadpisů vybraných stránek a rozdělí text přesně mezi ně bez
                    zakládání nových stránek.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge
                    variant="outline"
                    className={
                      targetExistingPageIds.length > 0
                        ? "border-[var(--status-success)] bg-[var(--status-success-bg)] text-[var(--status-success)]"
                        : "border-[var(--status-warning)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
                    }
                  >
                    {formatSelectedPagesCount(targetExistingPageIds.length)}
                  </Badge>
                  {targetExistingPageIds.length > 0 ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => setTargetExistingPageIds([])}
                    >
                      Zrušit výběr
                    </Button>
                  ) : null}
                </div>
              </div>

              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-[var(--text-muted)]"
                  aria-hidden
                />
                <Input
                  value={existingPageSearch}
                  onChange={(event) => setExistingPageSearch(event.target.value)}
                  placeholder="Filtrovat stránky podle názvu nebo slugu…"
                  aria-label="Filtrovat existující stránky"
                  className="bg-[var(--surface)] pl-8"
                />
              </div>

              {filteredTargetPages.length === 0 ? (
                <p className="text-[length:13px] text-[var(--text-muted)]">
                  {existingPages.length === 0
                    ? "V portálu zatím nejsou žádné dostupné stránky."
                    : "Žádná existující stránka neodpovídá hledanému výrazu."}
                </p>
              ) : (
                <div className="max-h-60 overflow-y-auto rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-2">
                  <div className="flex flex-col gap-1">
                    {filteredTargetPages.map((page) => {
                      const checked = targetExistingPageIds.includes(page.id);
                      const disabled =
                        !checked && targetExistingPageIds.length >= MAX_EXISTING_TARGET_PAGES;
                      return (
                        <label
                          key={page.id}
                          className={`flex items-center justify-between gap-2 rounded-[var(--radius)] px-2.5 py-2 text-[length:14px] ${
                            checked
                              ? "bg-[var(--surface-muted)]"
                              : "hover:bg-[var(--surface-muted)]"
                          } ${disabled ? "opacity-50" : "cursor-pointer"}`}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <Checkbox
                              checked={checked}
                              disabled={disabled}
                              onChange={() => toggleTargetExistingPage(page.id)}
                            />
                            <span className="min-w-0">
                              <span className="block truncate font-medium text-[var(--text-primary)]">
                                {page.title}
                                {page.isHub ? " (rozcestník)" : ""}
                              </span>
                              <span className="block truncate text-[length:12px] text-[var(--text-muted)]">
                                /stranky/{page.slug}
                              </span>
                            </span>
                          </span>
                          <Badge
                            variant="outline"
                            className={`shrink-0 ${pageStatusBadgeClass(page.status)}`}
                          >
                            {PAGE_STATUS_LABELS[page.status]}
                          </Badge>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : null}

          {/* Preserve source text + custom AI instructions */}
          <div className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] p-4">
            <label className="flex items-start gap-2.5 text-[length:14px] font-medium text-[var(--text-primary)]">
              <Checkbox
                checked={preserveSourceText}
                onChange={(event) => setPreserveSourceText(event.target.checked)}
                className="mt-0.5"
              />
              <span>
                Zachovat plný text bez zkracování
                <span className="mt-0.5 block text-[length:12px] font-normal text-[var(--text-muted)]">
                  AI zachová veškerá fakta, čísla, podmínky a bezpečné URL ze zdroje a text jen
                  přehledně rozdělí a naformátuje do Markdownu.
                </span>
              </span>
            </label>

            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="import-user-instructions"
                  className="text-[length:14px] font-medium text-[var(--text-primary)]"
                >
                  Vlastní pokyn pro AI (volitelné)
                </label>
                <span className="text-[length:12px] text-[var(--text-muted)]">
                  {userInstructions.length} / {MAX_USER_INSTRUCTIONS}
                </span>
              </div>
              <Textarea
                id="import-user-instructions"
                rows={3}
                maxLength={MAX_USER_INSTRUCTIONS}
                value={userInstructions}
                onChange={(event) => setUserInstructions(event.target.value)}
                placeholder="Např. rozděl text podle tématu mezi zvolené stránky, zachovej tabulky a konkrétní termíny…"
                className="bg-[var(--surface)] text-[length:14px]"
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {INSTRUCTION_PRESETS.filter(
                  (preset) => !preset.strategy || availableStrategies.includes(preset.strategy),
                ).map((preset) => (
                  <Button
                    key={preset.label}
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => {
                      setUserInstructions(preset.text);
                      if (preset.strategy) {
                        setSplitStrategy(preset.strategy);
                      }
                    }}
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
            </div>
          </div>

          {/* Optional default topic / hub (hidden when splitting strictly into chosen existing pages) */}
          {splitStrategy !== "SPLIT_INTO_EXISTING_PAGES" && splitStrategy !== "SINGLE_ARTICLE" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-[length:14px] font-medium text-[var(--text-primary)]">
                {splitStrategy === "SUBPAGES_UNDER_PARENT"
                  ? "Nadřazený rozcestník pro podstránky"
                  : "Výchozí rozcestník / nadřazená stránka (volitelné)"}
                <select
                  className="h-9 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[length:14px] text-[var(--text-primary)]"
                  value={defaultParentPageId}
                  onChange={(event) => setDefaultParentPageId(event.target.value)}
                >
                  <option value="">Určit automaticky podle obsahu</option>
                  {hubsAndRoots.map((page) => (
                    <option key={page.id} value={page.id}>
                      {page.title}
                      {page.isHub ? " (rozcestník)" : ""}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1.5 text-[length:14px] font-medium text-[var(--text-primary)]">
                Výchozí téma (volný text pro přesnější zařazení)
                <Input
                  value={defaultTopic}
                  onChange={(event) => setDefaultTopic(event.target.value)}
                  placeholder="Např. Benefity, Onboarding, IT návody…"
                />
              </label>
            </div>
          ) : null}

          {/* Optional attachments */}
          <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="inline-flex items-center gap-1.5 text-[length:14px] font-semibold text-[var(--text-primary)]">
                  <Paperclip className="size-4 text-[var(--text-muted)]" aria-hidden />
                  Související přílohy do Dokumentů jako koncept (volitelné)
                </h3>
                <p className="mt-0.5 text-[length:13px] text-[var(--text-muted)]">
                  Povolené formáty: .pdf, .docx, .xlsx, .txt. Nahrají se bezpečně mimo veřejné
                  soubory jako koncepty v sekci Dokumenty.
                </p>
              </div>
              {capabilities.canCreateDocuments ? (
                <div>
                  <input
                    ref={attachmentInputRef}
                    type="file"
                    multiple
                    accept=".pdf,.docx,.xlsx,.txt"
                    className="sr-only"
                    aria-label="Vybrat přílohy k nahrání do Dokumentů"
                    onChange={(event) => handleAttachmentsAdded(event.target.files)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => attachmentInputRef.current?.click()}
                  >
                    Přidat přílohy
                  </Button>
                </div>
              ) : (
                <Badge variant="outline" className="border-[var(--border)] text-[var(--text-muted)]">
                  {capabilities.documentsModuleEnabled
                    ? "Bez oprávnění pro nahrání dokumentů"
                    : "Modul Dokumenty je vypnutý"}
                </Badge>
              )}
            </div>

            {capabilities.canCreateDocuments && attachments.length > 0 ? (
              <div className="mt-3 flex flex-col gap-3">
                <label className="flex max-w-sm flex-col gap-1 text-[length:13px] font-medium text-[var(--text-primary)]">
                  Kategorie pro nahrané přílohy
                  <select
                    className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:13px] text-[var(--text-primary)]"
                    value={attachmentCategoryId}
                    onChange={(event) => setAttachmentCategoryId(event.target.value)}
                  >
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </label>

                <ul className="flex flex-col gap-1.5">
                  {attachments.map((file, idx) => (
                    <li
                      key={`${file.name}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[length:13px]"
                    >
                      <span className="min-w-0 truncate text-[var(--text-primary)]">
                        {file.name}{" "}
                        <span className="text-[var(--text-muted)]">({formatBytes(file.size)})</span>
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        aria-label={`Odebrat přílohu ${file.name}`}
                        onClick={() =>
                          setAttachments((current) => current.filter((_, i) => i !== idx))
                        }
                      >
                        <Trash2 className="size-3.5 text-[var(--status-danger)]" aria-hidden />
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[length:12px] text-[var(--text-muted)]">
              Po kliknutí na tlačítko se text rozdělí podle zvoleného režimu k vaší ruční kontrole.
            </p>
            <Button type="button" disabled={analyzeDisabled} onClick={() => void handleAnalyze()}>
              <Sparkles className="mr-1.5 size-4" aria-hidden />
              Analyzovat obsah
            </Button>
          </div>
        </section>
      ) : null}

      {/* STEP 2: Analyzing loading state */}
      {step === 2 ? (
        <section className="flex flex-col items-center justify-center gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] px-6 py-14 text-center">
          <Loader2 className="size-8 animate-spin text-[var(--brand-primary)]" aria-hidden />
          <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">
            Analyzuji vložený obsah podle režimu „{SPLIT_STRATEGY_LABELS[splitStrategy]}“…
          </h2>
          <p className="max-w-md text-[length:14px] text-[var(--text-muted)]">
            Rozděluji text podle zvolené strategie, prověřuji odkazy na Google Disk/Docs i zmínky o
            chybějících přílohách.
          </p>
        </section>
      ) : null}

      {/* STEP 3: Review & edit proposals */}
      {step === 3 ? (
        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
            <div className="min-w-0">
              <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">
                Krok 3 — Ruční kontrola a úprava návrhu ({selectedItems.length} z {items.length}{" "}
                vybráno)
              </h2>
              <p className="mt-0.5 text-[length:13px] text-[var(--text-muted)]">
                Zkontrolujte rozdělení, nalezené odkazy a akci pro každou kartu. Nové položky se
                uloží výhradně jako koncept.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setItems((curr) => curr.map((item) => ({ ...item, selected: true })))}
              >
                Vybrat vše
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setItems((curr) => curr.map((item) => ({ ...item, selected: false })))
                }
              >
                Zrušit výběr
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setStep(1)}>
                <ArrowLeft className="mr-1 size-4" aria-hidden />
                Zpět na vstup
              </Button>
            </div>
          </div>

          {strategyAppliedNote ? (
            <div
              role="status"
              className="flex items-start gap-2 rounded-[var(--radius)] border border-[var(--status-info)] bg-[var(--status-info-bg)] px-4 py-3 text-[length:13px] text-[var(--status-info)]"
            >
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
              <p>{strategyAppliedNote}</p>
            </div>
          ) : null}

          {hasNewCreationTargets && !capabilities.canCreatePages && !capabilities.canCreateNews ? (
            <div
              role="alert"
              className="rounded-[var(--radius)] border border-[var(--status-warning)] bg-[var(--status-warning-bg)] px-4 py-3 text-[length:14px] text-[var(--status-warning)]"
            >
              Máte oprávnění upravovat obsah, ale nemáte právo zakládat nové stránky ani aktuality.
              Pro uložení nových konceptů požádejte správce o oprávnění vytvářet záznamy.
            </div>
          ) : null}

          <div className="flex flex-col gap-4">
            {items.map((item, index) => (
              <ImportItemCard
                key={item.clientId}
                item={item}
                index={index}
                capabilities={capabilities}
                existingPages={existingPages}
                batchHubs={batchHubs}
                categories={categories}
                onChange={(updated) => {
                  setItems((current) =>
                    current.map((entry) =>
                      entry.clientId === updated.clientId ? updated : entry,
                    ),
                  );
                }}
              />
            ))}
          </div>

          {attachments.length > 0 ? (
            <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
              <h3 className="inline-flex items-center gap-1.5 text-[length:14px] font-semibold text-[var(--text-primary)]">
                <Paperclip className="size-4 text-[var(--text-muted)]" aria-hidden />
                Připravené přílohy k nahrání do Dokumentů jako koncept ({attachments.length})
              </h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[length:13px] text-[var(--text-muted)]">
                {attachments.map((file, idx) => (
                  <li key={`${file.name}-${idx}`}>
                    {file.name} ({formatBytes(file.size)})
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
            <Button type="button" variant="outline" onClick={() => setStep(1)}>
              <ArrowLeft className="mr-1.5 size-4" aria-hidden />
              Upravit vstupní text
            </Button>
            <Button
              type="button"
              disabled={
                committing ||
                (selectedItems.length === 0 && attachments.length === 0) ||
                hasUnconfirmedPublishedAppend ||
                (hasNewCreationTargets && !capabilities.canCreatePages && !capabilities.canCreateNews)
              }
              onClick={() => void handleCommit()}
            >
              {committing ? (
                <>
                  <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden />
                  Zpracovávám…
                </>
              ) : hasNewCreationTargets ? (
                `Uložit vybrané (${selectedItems.length + attachments.length})`
              ) : (
                `Potvrdit zpracování vybraných stránek (${selectedItems.length + attachments.length})`
              )}
            </Button>
          </div>
        </section>
      ) : null}

      {/* STEP 4: Saved summary */}
      {step === 4 && commitResult ? (
        <section className="flex flex-col gap-5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4 sm:p-6">
          <div className="flex items-start gap-3 rounded-[var(--radius)] border border-[var(--status-success)] bg-[var(--status-success-bg)] p-4 text-[var(--status-success)]">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden />
            <div>
              <h2 className="text-[length:18px] font-semibold">Import dokončen</h2>
              <p className="mt-1 text-[length:14px]">
                Nové položky byly uloženy jako koncepty, vybrané doplnění bylo bezpečně připojeno na
                konec existujících stránek a texty označené jen ke zkopírování zůstaly beze změny v
                databázi.
              </p>
            </div>
          </div>

          {commitResult.appendedPages.length > 0 ? (
            <div className="space-y-2">
              <h3 className="text-[length:15px] font-semibold text-[var(--text-primary)]">
                Připojeno na konec existujících stránek ({commitResult.appendedPages.length})
              </h3>
              <ul className="flex flex-col gap-2">
                {commitResult.appendedPages.map((page) => (
                  <li
                    key={`${page.id}-${page.clientId}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[var(--text-primary)] break-words">
                        {page.title}{" "}
                        <span className="text-[length:12px] text-[var(--text-muted)]">
                          ({PAGE_STATUS_LABELS[page.status]} · +{page.addedBlockCount} bloků za{" "}
                          {page.existingBlockCount} stávajících)
                        </span>
                      </p>
                      <p className="text-[length:12px] text-[var(--text-muted)]">
                        /stranky/{page.slug}
                      </p>
                    </div>
                    <Link
                      href={page.editHref}
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                    >
                      Otevřít v editoru
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {commitResult.copyOnlyPages.length > 0 ? (
            <div className="space-y-2">
              <h3 className="text-[length:15px] font-semibold text-[var(--text-primary)]">
                Připraveno ke zkopírování (beze změny v DB · {commitResult.copyOnlyPages.length})
              </h3>
              <ul className="flex flex-col gap-2">
                {commitResult.copyOnlyPages.map((page) => (
                  <li
                    key={`${page.id}-${page.clientId}`}
                    className="flex flex-col gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[var(--text-primary)] break-words">
                        {page.title}{" "}
                        <span className="text-[length:12px] text-[var(--text-muted)]">
                          ({PAGE_STATUS_LABELS[page.status]} · neuloženo do DB)
                        </span>
                      </p>
                      <p className="text-[length:12px] text-[var(--text-muted)]">
                        /stranky/{page.slug}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!page.contentMarkdown.trim()}
                        onClick={() => void copySummaryMarkdown(page.clientId, page.contentMarkdown)}
                      >
                        {copiedSummaryId === page.clientId ? (
                          <>
                            <Check className="mr-1.5 size-4 text-[var(--status-success)]" aria-hidden />
                            Zkopírováno
                          </>
                        ) : (
                          <>
                            <Copy className="mr-1.5 size-4" aria-hidden />
                            Zkopírovat Markdown
                          </>
                        )}
                      </Button>
                      <Link
                        href={page.editHref}
                        className={buttonVariants({ variant: "outline", size: "sm" })}
                      >
                        Otevřít v editoru
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {commitResult.pages.length > 0 ? (
            <div className="space-y-2">
              <h3 className="text-[length:15px] font-semibold text-[var(--text-primary)]">
                Vytvořené koncepty stránek ({commitResult.pages.length})
              </h3>
              <ul className="flex flex-col gap-2">
                {commitResult.pages.map((page) => (
                  <li
                    key={page.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[var(--text-primary)] break-words">
                        {page.title}{" "}
                        <span className="text-[length:12px] text-[var(--text-muted)]">
                          ({page.isHub ? "Rozcestník" : page.parentId ? "Podstránka" : "Stránka"} ·
                          Koncept)
                        </span>
                      </p>
                      <p className="text-[length:12px] text-[var(--text-muted)]">
                        /stranky/{page.slug}
                      </p>
                    </div>
                    <Link
                      href={page.editHref}
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                    >
                      Otevřít v editoru
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {commitResult.articles.length > 0 ? (
            <div className="space-y-2">
              <h3 className="text-[length:15px] font-semibold text-[var(--text-primary)]">
                Vytvořené koncepty aktualit ({commitResult.articles.length})
              </h3>
              <ul className="flex flex-col gap-2">
                {commitResult.articles.map((article) => (
                  <li
                    key={article.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[var(--text-primary)] break-words">
                        {article.title}{" "}
                        <span className="text-[length:12px] text-[var(--text-muted)]">
                          (Aktualita · Koncept)
                        </span>
                      </p>
                      <p className="text-[length:12px] text-[var(--text-muted)]">
                        /aktuality/{article.slug}
                      </p>
                    </div>
                    <Link
                      href={article.editHref}
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                    >
                      Otevřít v editoru
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {commitResult.documents.length > 0 ? (
            <div className="space-y-2">
              <h3 className="text-[length:15px] font-semibold text-[var(--text-primary)]">
                Nahrané koncepty dokumentů ({commitResult.documents.length})
              </h3>
              <ul className="flex flex-col gap-2">
                {commitResult.documents.map((doc) => (
                  <li
                    key={doc.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <FileText className="size-4 shrink-0 text-[var(--text-muted)]" aria-hidden />
                      <div className="min-w-0">
                        <p className="font-medium text-[var(--text-primary)] break-words">
                          {doc.title}{" "}
                          <span className="text-[length:12px] text-[var(--text-muted)]">
                            (Koncept)
                          </span>
                        </p>
                        <p className="text-[length:12px] text-[var(--text-muted)]">
                          {doc.fileName}
                        </p>
                      </div>
                    </div>
                    <Link
                      href={doc.manageHref}
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                    >
                      Správa dokumentů
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
            <div className="flex flex-wrap gap-2">
              <Link href="/sprava/stranky" className={buttonVariants({ variant: "outline" })}>
                Přehled stránek
              </Link>
              {capabilities.newsModuleEnabled ? (
                <Link href="/sprava/aktuality" className={buttonVariants({ variant: "outline" })}>
                  Přehled aktualit
                </Link>
              ) : null}
            </div>
            <Button type="button" onClick={resetWizard}>
              Importovat další obsah
            </Button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
