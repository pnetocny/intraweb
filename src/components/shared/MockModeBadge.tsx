import { Badge } from "@/components/ui/badge";

export function MockModeBadge({ visible }: { visible: boolean }) {
  if (!visible) {
    return null;
  }
  return (
    <Badge variant="outline" className="border-[var(--status-warning)] text-[var(--status-warning)]">
      Ukázková data (mock režim)
    </Badge>
  );
}
