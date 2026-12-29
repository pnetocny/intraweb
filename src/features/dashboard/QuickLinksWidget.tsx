import { FileSpreadsheet, FileText, FileType, Link2 } from "lucide-react";

export type QuickLinkItem = {
  id: string;
  title: string;
  mimeType: string;
};

function iconForMime(mimeType: string) {
  if (mimeType.includes("sheet") || mimeType.includes("excel") || mimeType === "text/csv") {
    return FileSpreadsheet;
  }
  if (mimeType.includes("word") || mimeType.includes("officedocument.wordprocessing")) {
    return FileType;
  }
  if (mimeType === "application/pdf" || mimeType.startsWith("text/")) {
    return FileText;
  }
  return Link2;
}

export function QuickLinksWidget({ links }: { links: QuickLinkItem[] }) {
  return (
    <div>
      <h2 className="text-[length:18px] font-semibold leading-[26px] text-[var(--text-primary)]">Rychlé odkazy</h2>
      {links.length === 0 ? (
        <p className="mt-3 text-[length:14px] leading-5 text-[var(--text-muted)]">Zatím tu nejsou žádné dokumenty k rychlému otevření.</p>
      ) : (
        <ul className="mt-3 grid grid-cols-2 gap-2">
          {links.map((document) => {
            const Icon = iconForMime(document.mimeType);
            return (
              <li key={document.id}>
                <a
                  href={`/api/v1/documents/${document.id}/download`}
                  className="flex h-full min-h-20 flex-col items-start gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3 hover:bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--focus-ring)]"
                >
                  <Icon className="size-5 text-[var(--brand-primary)]" aria-hidden />
                  <span className="text-[length:14px] font-semibold leading-5 text-[var(--text-primary)]">{document.title}</span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
