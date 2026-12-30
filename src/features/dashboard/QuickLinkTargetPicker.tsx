"use client";

import { useEffect, useMemo, useState } from "react";
import { Info } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  buildDocumentTargetUrl,
  buildFilteredViewUrl,
  buildPageTargetUrl,
  detectQuickLinkTarget,
  type QuickLinkDocDisposition,
  type QuickLinkFilterSection,
  type QuickLinkTargetType,
} from "@/features/dashboard/quick-link-target";

type HeadingOption = {
  id: string;
  text: string;
  level: 2 | 3 | 4;
};

type PageTargetOption = {
  id: string;
  slug: string;
  title: string;
  headings: HeadingOption[];
  hasRestrictedAudience: boolean;
};

type DocumentTargetOption = {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  canInline: boolean;
  hasRestrictedAudience: boolean;
};

type TaxonomyOption = {
  slug: string;
  name: string;
};

type TargetsPayload = {
  pages: PageTargetOption[];
  documents: DocumentTargetOption[];
  categories: TaxonomyOption[];
  tags: TaxonomyOption[];
  enabledModules: {
    news: boolean;
    documents: boolean;
  };
};

const EMPTY_TARGETS: TargetsPayload = {
  pages: [],
  documents: [],
  categories: [],
  tags: [],
  enabledModules: { news: true, documents: true },
};

function headingIndentPrefix(level: 2 | 3 | 4): string {
  if (level === 4) {
    return "—— ";
  }
  if (level === 3) {
    return "— ";
  }
  return "";
}

export function QuickLinkTargetPicker({
  scope,
  url,
  title,
  onUrlChange,
  onSuggestTitle,
  idPrefix,
  resetKey,
}: {
  scope: "GLOBAL" | "USER";
  url: string;
  title: string;
  onUrlChange: (url: string) => void;
  onSuggestTitle?: (title: string) => void;
  idPrefix: string;
  resetKey: string;
}) {
  const [targets, setTargets] = useState<TargetsPayload>(EMPTY_TARGETS);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const initialDetected = useMemo(() => detectQuickLinkTarget(url), [url]);
  const [targetType, setTargetType] = useState<QuickLinkTargetType>(
    url.trim() ? initialDetected.type : "custom",
  );
  const [pageSlug, setPageSlug] = useState(initialDetected.type === "page" ? initialDetected.slug : "");
  const [pageAnchor, setPageAnchor] = useState(initialDetected.type === "page" ? initialDetected.anchor : "");
  const [documentId, setDocumentId] = useState(initialDetected.type === "document" ? initialDetected.documentId : "");
  const [docDisposition, setDocDisposition] = useState<QuickLinkDocDisposition>(
    initialDetected.type === "document" ? initialDetected.disposition : "inline",
  );
  const [filterSection, setFilterSection] = useState<QuickLinkFilterSection>(
    initialDetected.type === "filter" ? initialDetected.section : "news",
  );
  const [filterCategory, setFilterCategory] = useState(
    initialDetected.type === "filter" ? initialDetected.categorySlug : "",
  );
  const [filterTag, setFilterTag] = useState(initialDetected.type === "filter" ? initialDetected.tagSlug : "");
  const [filterMandatory, setFilterMandatory] = useState(
    initialDetected.type === "filter" ? initialDetected.mandatoryOnly : false,
  );
  const [syncedKey, setSyncedKey] = useState(resetKey);

  if (syncedKey !== resetKey) {
    setSyncedKey(resetKey);
    const detected = url.trim() ? detectQuickLinkTarget(url) : { type: "custom" as const };
    setTargetType(detected.type);
    setPageSlug(detected.type === "page" ? detected.slug : "");
    setPageAnchor(detected.type === "page" ? detected.anchor : "");
    setDocumentId(detected.type === "document" ? detected.documentId : "");
    setDocDisposition(detected.type === "document" ? detected.disposition : "inline");
    setFilterSection(detected.type === "filter" ? detected.section : "news");
    setFilterCategory(detected.type === "filter" ? detected.categorySlug : "");
    setFilterTag(detected.type === "filter" ? detected.tagSlug : "");
    setFilterMandatory(detected.type === "filter" ? detected.mandatoryOnly : false);
  }

  useEffect(() => {
    let cancelled = false;
    const endpoint = scope === "GLOBAL" ? "/api/v1/quick-links/targets?scope=GLOBAL" : "/api/v1/quick-links/targets";
    void fetch(endpoint)
      .then((response) => response.json())
      .then((body: { data?: TargetsPayload; error?: { message: string } }) => {
        if (cancelled) {
          return;
        }
        if (!body.data) {
          setLoadError(body.error?.message ?? "Nepodařilo se načíst cíle intranetu.");
          return;
        }
        setTargets(body.data);
        setLoadError(null);
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError("Nepodařilo se načíst cíle intranetu.");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [scope]);

  const selectedPage = useMemo(
    () => targets.pages.find((page) => page.slug === pageSlug) ?? null,
    [targets.pages, pageSlug],
  );
  const selectedDocument = useMemo(
    () => targets.documents.find((doc) => doc.id === documentId) ?? null,
    [targets.documents, documentId],
  );

  function suggestTitleIfEmpty(candidate: string) {
    if (!title.trim() && candidate.trim() && onSuggestTitle) {
      onSuggestTitle(candidate.trim().slice(0, 80));
    }
  }

  function handleTargetTypeChange(nextType: QuickLinkTargetType) {
    setTargetType(nextType);
    if (nextType === "page") {
      const nextPage = selectedPage ?? targets.pages[0] ?? null;
      if (nextPage) {
        setPageSlug(nextPage.slug);
        setPageAnchor("");
        onUrlChange(buildPageTargetUrl(nextPage.slug));
        suggestTitleIfEmpty(nextPage.title);
      }
      return;
    }
    if (nextType === "document") {
      const nextDoc = selectedDocument ?? targets.documents[0] ?? null;
      if (nextDoc) {
        const nextDisposition: QuickLinkDocDisposition = nextDoc.canInline ? "inline" : "attachment";
        setDocumentId(nextDoc.id);
        setDocDisposition(nextDisposition);
        onUrlChange(buildDocumentTargetUrl(nextDoc.id, nextDisposition));
        suggestTitleIfEmpty(nextDoc.title);
      }
      return;
    }
    if (nextType === "filter") {
      const nextSection: QuickLinkFilterSection = targets.enabledModules.news
        ? filterSection === "documents" && targets.enabledModules.documents
          ? "documents"
          : "news"
        : "documents";
      setFilterSection(nextSection);
      onUrlChange(
        buildFilteredViewUrl({
          section: nextSection,
          categorySlug: filterCategory,
          tagSlug: filterTag,
          mandatoryOnly: nextSection === "news" ? filterMandatory : false,
        }),
      );
    }
  }

  function handlePageChange(nextSlug: string) {
    setPageSlug(nextSlug);
    setPageAnchor("");
    onUrlChange(buildPageTargetUrl(nextSlug));
    const page = targets.pages.find((item) => item.slug === nextSlug);
    if (page) {
      suggestTitleIfEmpty(page.title);
    }
  }

  function handleAnchorChange(nextAnchor: string) {
    setPageAnchor(nextAnchor);
    if (pageSlug) {
      onUrlChange(buildPageTargetUrl(pageSlug, nextAnchor));
    }
  }

  function handleDocumentChange(nextId: string) {
    setDocumentId(nextId);
    const doc = targets.documents.find((item) => item.id === nextId);
    const nextDisposition: QuickLinkDocDisposition = doc?.canInline ? docDisposition : "attachment";
    setDocDisposition(nextDisposition);
    if (nextId) {
      onUrlChange(buildDocumentTargetUrl(nextId, nextDisposition));
    }
    if (doc) {
      suggestTitleIfEmpty(doc.title);
    }
  }

  function handleDispositionChange(nextDisposition: QuickLinkDocDisposition) {
    setDocDisposition(nextDisposition);
    if (documentId) {
      onUrlChange(buildDocumentTargetUrl(documentId, nextDisposition));
    }
  }

  function updateFilter(patch: {
    section?: QuickLinkFilterSection;
    categorySlug?: string;
    tagSlug?: string;
    mandatoryOnly?: boolean;
  }) {
    const nextSection = patch.section ?? filterSection;
    const nextCategory = patch.categorySlug !== undefined ? patch.categorySlug : filterCategory;
    const nextTag = patch.tagSlug !== undefined ? patch.tagSlug : filterTag;
    const nextMandatory =
      nextSection === "news"
        ? patch.mandatoryOnly !== undefined
          ? patch.mandatoryOnly
          : filterMandatory
        : false;
    setFilterSection(nextSection);
    setFilterCategory(nextCategory);
    setFilterTag(nextTag);
    setFilterMandatory(nextMandatory);
    onUrlChange(
      buildFilteredViewUrl({
        section: nextSection,
        categorySlug: nextCategory,
        tagSlug: nextTag,
        mandatoryOnly: nextMandatory,
      }),
    );
  }

  const showRestrictedNotice =
    scope === "GLOBAL" &&
    ((targetType === "page" && selectedPage?.hasRestrictedAudience) ||
      (targetType === "document" && selectedDocument?.hasRestrictedAudience));

  return (
    <div className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-3">
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${idPrefix}-target-type`}>Typ cíle</Label>
        <select
          id={`${idPrefix}-target-type`}
          className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)]"
          value={targetType}
          onChange={(event) => handleTargetTypeChange(event.target.value as QuickLinkTargetType)}
        >
          <option value="page">Stránka intranetu</option>
          {targets.enabledModules.documents ? <option value="document">Dokument</option> : null}
          {targets.enabledModules.news || targets.enabledModules.documents ? (
            <option value="filter">Filtrovaný pohled</option>
          ) : null}
          <option value="custom">Vlastní / externí URL</option>
        </select>
      </div>

      {loading && targetType !== "custom" ? (
        <p className="text-[length:13px] text-[var(--text-muted)]">Načítám dostupné cíle…</p>
      ) : null}
      {loadError && targetType !== "custom" ? (
        <p className="text-[length:13px] text-[var(--status-danger)]">{loadError}</p>
      ) : null}

      {targetType === "page" && !loading ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${idPrefix}-target-page`}>Stránka</Label>
            <select
              id={`${idPrefix}-target-page`}
              className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)]"
              value={pageSlug}
              onChange={(event) => handlePageChange(event.target.value)}
            >
              <option value="">Vyberte publikovanou stránku</option>
              {targets.pages.map((page) => (
                <option key={page.id} value={page.slug}>
                  {page.title}
                </option>
              ))}
            </select>
          </div>
          {selectedPage ? (
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${idPrefix}-target-anchor`}>Sekce / nadpis na stránce (volitelně)</Label>
              <select
                id={`${idPrefix}-target-anchor`}
                className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)]"
                value={pageAnchor}
                onChange={(event) => handleAnchorChange(event.target.value)}
              >
                <option value="">Celá stránka (začátek)</option>
                {selectedPage.headings.map((heading) => (
                  <option key={heading.id} value={heading.id}>
                    {headingIndentPrefix(heading.level)}
                    {heading.text} (#{heading.id})
                  </option>
                ))}
              </select>
              {selectedPage.headings.length === 0 ? (
                <p className="text-[length:12px] text-[var(--text-muted)]">
                  Tato stránka neobsahuje žádné podnadpisy H2–H4 pro přímý skok na kotvu.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {targetType === "document" && !loading ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${idPrefix}-target-doc`}>Dokument</Label>
            <select
              id={`${idPrefix}-target-doc`}
              className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)]"
              value={documentId}
              onChange={(event) => handleDocumentChange(event.target.value)}
            >
              <option value="">Vyberte publikovaný dokument</option>
              {targets.documents.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.title} ({doc.fileName})
                </option>
              ))}
            </select>
          </div>
          {selectedDocument ? (
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${idPrefix}-target-disposition`}>Akce při kliknutí</Label>
              <select
                id={`${idPrefix}-target-disposition`}
                className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)]"
                value={selectedDocument.canInline ? docDisposition : "attachment"}
                onChange={(event) => handleDispositionChange(event.target.value as QuickLinkDocDisposition)}
              >
                {selectedDocument.canInline ? (
                  <option value="inline">Otevřít v prohlížeči</option>
                ) : null}
                <option value="attachment">Stáhnout</option>
              </select>
              {!selectedDocument.canInline ? (
                <p className="text-[length:12px] text-[var(--text-muted)]">
                  Tento typ souboru nepodporuje náhled v prohlížeči — odkaz soubor rovnou stáhne.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {targetType === "filter" && !loading ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${idPrefix}-filter-section`}>Sekce</Label>
            <select
              id={`${idPrefix}-filter-section`}
              className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)]"
              value={filterSection}
              onChange={(event) => updateFilter({ section: event.target.value as QuickLinkFilterSection })}
            >
              {targets.enabledModules.news ? <option value="news">Aktuality</option> : null}
              {targets.enabledModules.documents ? <option value="documents">Dokumenty</option> : null}
            </select>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${idPrefix}-filter-category`}>Kategorie (volitelně)</Label>
              <select
                id={`${idPrefix}-filter-category`}
                className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)]"
                value={filterCategory}
                onChange={(event) => updateFilter({ categorySlug: event.target.value })}
              >
                <option value="">Všechny kategorie</option>
                {targets.categories.map((category) => (
                  <option key={category.slug} value={category.slug}>
                    {category.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${idPrefix}-filter-tag`}>Štítek (volitelně)</Label>
              <select
                id={`${idPrefix}-filter-tag`}
                className="h-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)]"
                value={filterTag}
                onChange={(event) => updateFilter({ tagSlug: event.target.value })}
              >
                <option value="">Všechny štítky</option>
                {targets.tags.map((tag) => (
                  <option key={tag.slug} value={tag.slug}>
                    {tag.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {filterSection === "news" ? (
            <label className="flex items-center gap-2 text-[length:14px] text-[var(--text-primary)]">
              <Checkbox
                checked={filterMandatory}
                onChange={(event) => updateFilter({ mandatoryOnly: event.target.checked })}
              />
              Jen povinné
            </label>
          ) : null}
        </div>
      ) : null}

      {showRestrictedNotice ? (
        <div
          role="note"
          className="flex items-start gap-2 rounded-[var(--radius)] bg-[var(--status-info-bg)] px-3 py-2 text-[length:13px] leading-5 text-[var(--status-info)]"
        >
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            Cílový obsah má omezenou cílovou skupinu. Odkaz otevřou jen uživatelé s oprávněním na cílový obsah.
          </p>
        </div>
      ) : null}

      <div className="flex flex-col gap-1">
        <Label htmlFor={`${idPrefix}-url`}>Adresa (URL)</Label>
        <Input
          id={`${idPrefix}-url`}
          value={url}
          placeholder="Např. /stranky/benefity#stravenky nebo https://..."
          onChange={(event) => onUrlChange(event.target.value)}
          required
        />
        <p className="text-[length:12px] leading-4 text-[var(--text-muted)]">
          Podporovány jsou interní cesty včetně kotev a filtrů (např. <code>/stranky/benefity#stravenky</code>,{" "}
          <code>/aktuality?tag=bozp</code>) i externí adresy <code>https://</code>.
        </p>
      </div>
    </div>
  );
}
