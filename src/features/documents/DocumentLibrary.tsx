import Link from "next/link";
import { Download, ExternalLink } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { TagChip } from "@/features/taxonomy/TagFilterBar";
import { canInlineDocument, documentDownloadHref, documentFileKind, formatFileSize } from "@/lib/content-query";
import { formatPragueDate } from "@/lib/prague-time";
import { tagFilterSearchParams } from "@/lib/tag-query";

export type DocumentLibraryItem = {
  id: string;
  title: string;
  description: string | null;
  fileName: string;
  mimeType: string;
  byteSize: number;
  updatedAt: Date;
  categoryName: string;
  tags: Array<{ id: string; slug: string; name: string }>;
};

function FileTypeBadge({ kind }: { kind: ReturnType<typeof documentFileKind> }) {
  const tone =
    kind === "PDF"
      ? "bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
      : kind === "DOCX"
        ? "bg-[var(--status-info-bg)] text-[var(--status-info)]"
        : kind === "XLSX"
          ? "bg-[var(--status-success-bg)] text-[var(--status-success)]"
          : "bg-[var(--surface-muted)] text-[var(--text-primary)]";
  return (
    <span className={`inline-flex h-6 items-center rounded-full px-2 text-[length:12px] font-semibold leading-4 ${tone}`}>
      {kind === "OTHER" ? "Soubor" : kind}
    </span>
  );
}

export function DocumentLibrary({ documents }: { documents: DocumentLibraryItem[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {documents.map((document) => {
        const kind = documentFileKind(document.mimeType, document.fileName);
        const canOpen = canInlineDocument(document.mimeType, document.fileName);
        const openHref = documentDownloadHref(document.id, { disposition: "inline" });
        const downloadHref = documentDownloadHref(document.id, { disposition: "attachment" });
        const trimmedTitle = document.title.trim();
        const trimmedDescription = document.description?.trim() ?? "";
        const trimmedFileName = document.fileName.trim();
        const showDescription = Boolean(trimmedDescription && trimmedDescription !== trimmedTitle);
        const showFileName = Boolean(
          trimmedFileName &&
            trimmedFileName !== trimmedTitle &&
            trimmedFileName !== trimmedDescription,
        );
        return (
          <li
            key={document.id}
            id={document.id}
            className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <FileTypeBadge kind={kind} />
                  <span className="text-[length:12px] leading-4 text-[var(--text-muted)]">{document.categoryName}</span>
                  <span className="text-[length:12px] leading-4 text-[var(--text-muted)]">
                    {formatFileSize(document.byteSize)}
                  </span>
                  <span className="text-[length:12px] leading-4 text-[var(--text-muted)]">
                    Upraveno {formatPragueDate(document.updatedAt)}
                  </span>
                </div>
                {canOpen ? (
                  <a
                    href={openHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 block break-words text-[length:16px] font-semibold leading-6 text-[var(--text-primary)] hover:underline"
                  >
                    {document.title}
                  </a>
                ) : (
                  <p className="mt-2 break-words text-[length:16px] font-semibold leading-6 text-[var(--text-primary)]">
                    {document.title}
                  </p>
                )}
                {showDescription ? (
                  <p className="mt-1 break-words text-[length:14px] leading-5 text-[var(--text-muted)]">
                    {trimmedDescription}
                  </p>
                ) : null}
                {showFileName ? (
                  <p
                    className="mt-1 truncate text-[length:12px] leading-4 text-[var(--text-muted)]"
                    title={document.fileName}
                  >
                    {document.fileName}
                  </p>
                ) : null}
                {document.tags.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {document.tags.map((tag) => (
                      <TagChip
                        key={tag.id}
                        href={`/dokumenty${tagFilterSearchParams([tag.slug])}`}
                        name={tag.name}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {canOpen ? (
                  <>
                    <a
                      href={openHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-analytics-type="DOCUMENT"
                      data-analytics-label={`Otevřít: ${document.title}`}
                      className={buttonVariants({ variant: "default", size: "sm" })}
                    >
                      <ExternalLink className="size-3.5" aria-hidden />
                      Otevřít
                    </a>
                    <a
                      href={downloadHref}
                      data-analytics-type="DOCUMENT"
                      data-analytics-label={`Stáhnout: ${document.title}`}
                      className={buttonVariants({ variant: "outline", size: "icon-sm" })}
                      aria-label={`Stáhnout ${document.title}`}
                    >
                      <Download className="size-3.5" aria-hidden />
                    </a>
                  </>
                ) : (
                  <a
                    href={downloadHref}
                    data-analytics-type="DOCUMENT"
                    data-analytics-label={`Stáhnout: ${document.title}`}
                    className={buttonVariants({ variant: "default", size: "sm" })}
                  >
                    <Download className="size-3.5" aria-hidden />
                    Stáhnout
                  </a>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function DocumentsManageLink() {
  return (
    <Link href="/sprava/dokumenty" className={buttonVariants({ variant: "outline" })}>
      Správa dokumentů
    </Link>
  );
}
