export const DASHBOARD_EDITOR_PARAM = "nastenka";
export const DASHBOARD_EDITOR_HREF = `/?${DASHBOARD_EDITOR_PARAM}=1`;

export function isDashboardEditorOpen(value: string | null): boolean {
  return value === "1";
}
