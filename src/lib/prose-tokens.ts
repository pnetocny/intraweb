export const PROSE_TEXT_COLORS = [
  "default",
  "primary",
  "secondary",
  "accent",
  "muted",
  "info",
  "success",
  "warning",
  "danger",
] as const;

export type ProseTextColor = (typeof PROSE_TEXT_COLORS)[number];

export const PROSE_BG_COLORS = [
  "default",
  "primary",
  "accent",
  "muted",
  "info",
  "success",
  "warning",
  "danger",
] as const;

export type ProseBgColor = (typeof PROSE_BG_COLORS)[number];

export const CALLOUT_VARIANTS = ["info", "warning", "tip", "important"] as const;
export type CalloutVariant = (typeof CALLOUT_VARIANTS)[number];

export const CALLOUT_BORDER_COLORS = [
  "default",
  "primary",
  "secondary",
  "accent",
  "info",
  "success",
  "warning",
  "danger",
] as const;
export type CalloutBorderColor = (typeof CALLOUT_BORDER_COLORS)[number];

export const IMAGE_ALIGNMENTS = ["left", "center", "right", "full"] as const;
export type ImageAlignment = (typeof IMAGE_ALIGNMENTS)[number];

export const IMAGE_SIZES = ["small", "medium", "large", "full"] as const;
export type ImageSize = (typeof IMAGE_SIZES)[number];

export const TEXT_ALIGNMENTS = ["left", "center", "right"] as const;
export type TextAlignment = (typeof TEXT_ALIGNMENTS)[number];

export const PARAGRAPH_INDENT_LEVELS = [0, 1, 2, 3, 4] as const;
export type ParagraphIndentLevel = (typeof PARAGRAPH_INDENT_LEVELS)[number];

export const PROSE_TEXT_COLOR_OPTIONS: ReadonlyArray<{
  value: ProseTextColor;
  label: string;
  token: string;
}> = [
  { value: "default", label: "Výchozí text", token: "var(--text-primary)" },
  { value: "primary", label: "Primární", token: "var(--brand-primary)" },
  { value: "secondary", label: "Sekundární", token: "var(--brand-secondary)" },
  { value: "accent", label: "Akcent", token: "var(--brand-accent)" },
  { value: "muted", label: "Neutrální / šedá", token: "var(--text-muted)" },
  { value: "info", label: "Informace", token: "var(--status-info)" },
  { value: "success", label: "Úspěch", token: "var(--status-success)" },
  { value: "warning", label: "Varování", token: "var(--status-warning)" },
  { value: "danger", label: "Nebezpečí", token: "var(--status-danger)" },
];

export const PROSE_BG_COLOR_OPTIONS: ReadonlyArray<{
  value: ProseBgColor;
  label: string;
  token: string;
}> = [
  { value: "default", label: "Bez podbarvení", token: "var(--surface)" },
  { value: "primary", label: "Primární jemná", token: "var(--prose-highlight-primary)" },
  { value: "accent", label: "Akcent jemná", token: "var(--prose-highlight-accent)" },
  { value: "muted", label: "Neutrální šedá", token: "var(--surface-muted)" },
  { value: "info", label: "Info", token: "var(--status-info-bg)" },
  { value: "success", label: "Úspěch", token: "var(--status-success-bg)" },
  { value: "warning", label: "Varování", token: "var(--status-warning-bg)" },
  { value: "danger", label: "Nebezpečí", token: "var(--status-danger-bg)" },
];

export const CALLOUT_VARIANT_OPTIONS: ReadonlyArray<{
  value: CalloutVariant;
  label: string;
}> = [
  { value: "info", label: "Informace" },
  { value: "warning", label: "Upozornění" },
  { value: "tip", label: "Tip" },
  { value: "important", label: "Důležité" },
];

export const CALLOUT_BORDER_OPTIONS: ReadonlyArray<{
  value: CalloutBorderColor;
  label: string;
  token: string;
}> = [
  { value: "default", label: "Dle varianty", token: "var(--border)" },
  { value: "primary", label: "Primární", token: "var(--brand-primary)" },
  { value: "secondary", label: "Sekundární", token: "var(--brand-secondary)" },
  { value: "accent", label: "Akcent", token: "var(--brand-accent)" },
  { value: "info", label: "Info", token: "var(--status-info)" },
  { value: "success", label: "Úspěch", token: "var(--status-success)" },
  { value: "warning", label: "Varování", token: "var(--status-warning)" },
  { value: "danger", label: "Nebezpečí", token: "var(--status-danger)" },
];

export const IMAGE_ALIGNMENT_OPTIONS: ReadonlyArray<{
  value: ImageAlignment;
  label: string;
}> = [
  { value: "left", label: "Vlevo" },
  { value: "center", label: "Na střed" },
  { value: "right", label: "Vpravo" },
  { value: "full", label: "Celá šířka" },
];

export const IMAGE_SIZE_OPTIONS: ReadonlyArray<{
  value: ImageSize;
  label: string;
}> = [
  { value: "small", label: "Malý (30 %)" },
  { value: "medium", label: "Střední (50 %)" },
  { value: "large", label: "Velký (75 %)" },
  { value: "full", label: "100 %" },
];

const TEXT_COLOR_SET = new Set<string>(PROSE_TEXT_COLORS);
const BG_COLOR_SET = new Set<string>(PROSE_BG_COLORS);
const CALLOUT_VARIANT_SET = new Set<string>(CALLOUT_VARIANTS);
const CALLOUT_BORDER_SET = new Set<string>(CALLOUT_BORDER_COLORS);
const IMAGE_ALIGNMENT_SET = new Set<string>(IMAGE_ALIGNMENTS);
const IMAGE_SIZE_SET = new Set<string>(IMAGE_SIZES);
const TEXT_ALIGNMENT_SET = new Set<string>(TEXT_ALIGNMENTS);

export function isProseTextColor(value: unknown): value is ProseTextColor {
  return typeof value === "string" && TEXT_COLOR_SET.has(value);
}

export function isProseBgColor(value: unknown): value is ProseBgColor {
  return typeof value === "string" && BG_COLOR_SET.has(value);
}

export function isCalloutVariant(value: unknown): value is CalloutVariant {
  return typeof value === "string" && CALLOUT_VARIANT_SET.has(value);
}

export function isCalloutBorderColor(value: unknown): value is CalloutBorderColor {
  return typeof value === "string" && CALLOUT_BORDER_SET.has(value);
}

export function isImageAlignment(value: unknown): value is ImageAlignment {
  return typeof value === "string" && IMAGE_ALIGNMENT_SET.has(value);
}

export function isImageSize(value: unknown): value is ImageSize {
  return typeof value === "string" && IMAGE_SIZE_SET.has(value);
}

export function isTextAlignment(value: unknown): value is TextAlignment {
  return typeof value === "string" && TEXT_ALIGNMENT_SET.has(value);
}

export function isParagraphIndentLevel(value: unknown): value is ParagraphIndentLevel {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 4
  );
}

const TEXT_COLOR_CLASS_MAP: Record<ProseTextColor, string> = {
  default: "",
  primary: "intraweb-text-primary",
  secondary: "intraweb-text-secondary",
  accent: "intraweb-text-accent",
  muted: "intraweb-text-muted",
  info: "intraweb-text-info",
  success: "intraweb-text-success",
  warning: "intraweb-text-warning",
  danger: "intraweb-text-danger",
};

const BG_COLOR_CLASS_MAP: Record<ProseBgColor, string> = {
  default: "",
  primary: "intraweb-bg-primary",
  accent: "intraweb-bg-accent",
  muted: "intraweb-bg-muted",
  info: "intraweb-bg-info",
  success: "intraweb-bg-success",
  warning: "intraweb-bg-warning",
  danger: "intraweb-bg-danger",
};

const TEXT_ALIGN_CLASS_MAP: Record<TextAlignment, string> = {
  left: "intraweb-align-left",
  center: "intraweb-align-center",
  right: "intraweb-align-right",
};

export function proseTextColorClass(value: unknown): string {
  return isProseTextColor(value) ? TEXT_COLOR_CLASS_MAP[value] : "";
}

export function proseBgColorClass(value: unknown): string {
  return isProseBgColor(value) ? BG_COLOR_CLASS_MAP[value] : "";
}

export function proseAlignClass(value: unknown): string {
  return isTextAlignment(value) ? TEXT_ALIGN_CLASS_MAP[value] : "";
}

const INDENT_CLASS_MAP: Record<ParagraphIndentLevel, string> = {
  0: "",
  1: "intraweb-indent-1",
  2: "intraweb-indent-2",
  3: "intraweb-indent-3",
  4: "intraweb-indent-4",
};

export function proseIndentClass(value: unknown): string {
  return isParagraphIndentLevel(value) ? INDENT_CLASS_MAP[value] : "";
}

export function calloutVariantLabel(variant: CalloutVariant): string {
  return CALLOUT_VARIANT_OPTIONS.find((item) => item.value === variant)?.label ?? "Informace";
}
