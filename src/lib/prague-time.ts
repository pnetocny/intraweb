const PRAGUE_TIME_ZONE = "Europe/Prague";

export function formatPragueDateTime(value: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: PRAGUE_TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(value);

  const read = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? "";

  return `${read("day")}.${read("month")}.${read("year")} ${read("hour")}:${read("minute")}:${read("second")}`;
}
