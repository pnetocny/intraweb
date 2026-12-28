const FORMULA_PREFIX = /^[=+\-@\t\r]/;
const CSV_DELIMITER = ";";
const UTF8_BOM = "\uFEFF";

export function escapeCsvCell(value: string): string {
  const guarded = FORMULA_PREFIX.test(value) ? `'${value}` : value;
  if (/[";\n\r,]/.test(guarded)) {
    return `"${guarded.replace(/"/g, '""')}"`;
  }
  return guarded;
}

export function toCsv(headers: string[], rows: string[][]): string {
  const lines = [
    headers.map((header) => escapeCsvCell(header)).join(CSV_DELIMITER),
    ...rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(CSV_DELIMITER)),
  ];
  return `${UTF8_BOM}${lines.join("\r\n")}\r\n`;
}
