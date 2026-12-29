export type PeopleDirectoryView = "table" | "cards";

export const PEOPLE_DIRECTORY_VIEW_STORAGE_KEY = "intraweb-people-directory-view";

export function parsePeopleDirectoryView(value: unknown): PeopleDirectoryView | null {
  if (value === "table" || value === "tabulka") {
    return "table";
  }
  if (value === "cards" || value === "karty") {
    return "cards";
  }
  return null;
}

export function peopleDirectoryViewParam(view: PeopleDirectoryView): "tabulka" | "karty" {
  return view === "table" ? "tabulka" : "karty";
}

export function formatDirectoryName(person: {
  lastName?: string | null;
  firstName?: string | null;
  name: string;
}): string {
  const lastName = person.lastName?.trim() ?? "";
  const firstName = person.firstName?.trim() ?? "";
  if (lastName && firstName) {
    return `${lastName} ${firstName}`;
  }
  if (lastName) {
    return lastName;
  }
  if (firstName) {
    return firstName;
  }
  return person.name;
}

export function compareDirectoryPeople(
  left: { lastName?: string | null; firstName?: string | null; name: string },
  right: { lastName?: string | null; firstName?: string | null; name: string },
): number {
  const lastLeft = left.lastName?.trim() || left.name;
  const lastRight = right.lastName?.trim() || right.name;
  const lastCmp = lastLeft.localeCompare(lastRight, "cs");
  if (lastCmp !== 0) {
    return lastCmp;
  }
  const firstLeft = left.firstName?.trim() ?? "";
  const firstRight = right.firstName?.trim() ?? "";
  const firstCmp = firstLeft.localeCompare(firstRight, "cs");
  if (firstCmp !== 0) {
    return firstCmp;
  }
  return formatDirectoryName(left).localeCompare(formatDirectoryName(right), "cs");
}

export function directoryInitials(person: {
  lastName?: string | null;
  firstName?: string | null;
  name: string;
}): string {
  const lastName = person.lastName?.trim() ?? "";
  const firstName = person.firstName?.trim() ?? "";
  if (lastName || firstName) {
    return `${lastName[0] ?? ""}${firstName[0] ?? ""}`.toLocaleUpperCase("cs-CZ");
  }
  return person.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toLocaleUpperCase("cs-CZ") ?? "")
    .join("");
}

export function safeDirectoryImage(image: string | null | undefined): string | null {
  if (!image) {
    return null;
  }
  const trimmed = image.trim();
  if (trimmed.startsWith("/api/v1/media/")) {
    return trimmed;
  }
  if (trimmed.startsWith("https://")) {
    return trimmed;
  }
  return null;
}

export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}
