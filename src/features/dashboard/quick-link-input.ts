import { isSafeLinkUrl } from "@/lib/safe-url";
import { parseQuickLinkIcon, type QuickLinkIconName } from "@/lib/quick-link-icons";

export type QuickLinkInput = {
  title: string;
  url: string;
  icon: QuickLinkIconName;
  isForced: boolean;
  sortOrder: number;
  groupIds: string[];
};

export function parseQuickLinkInput(
  value: unknown,
  options: { allowForced: boolean },
): { ok: true; value: QuickLinkInput } | { ok: false; field: string; issue: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, field: "body", issue: "invalid" };
  }
  const record = value as Record<string, unknown>;
  const title = typeof record.title === "string" ? record.title.trim() : "";
  if (title.length < 1 || title.length > 80) {
    return { ok: false, field: "title", issue: "invalid" };
  }
  const url = typeof record.url === "string" ? record.url.trim() : "";
  if (!isSafeLinkUrl(url)) {
    return { ok: false, field: "url", issue: "unsafe" };
  }
  const icon = parseQuickLinkIcon(record.icon);
  if (!icon) {
    return { ok: false, field: "icon", issue: "invalid" };
  }
  const sortOrderRaw = record.sortOrder === undefined ? 0 : record.sortOrder;
  const sortOrder = typeof sortOrderRaw === "number" ? sortOrderRaw : Number(sortOrderRaw);
  if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 999) {
    return { ok: false, field: "sortOrder", issue: "invalid" };
  }
  const isForced = options.allowForced ? record.isForced === true : false;
  const groupIds = Array.isArray(record.groupIds)
    ? record.groupIds.filter((item): item is string => typeof item === "string")
    : [];
  return { ok: true, value: { title, url, icon, isForced, sortOrder, groupIds } };
}
