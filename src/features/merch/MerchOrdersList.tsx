import { EmptyState } from "@/components/shared/EmptyState";
import { formatPragueDateTime } from "@/lib/prague-time";

const STATUS_LABELS: Record<string, string> = {
  PENDING_CONFIRMATION: "Čeká na potvrzení",
  CONFIRMED: "Potvrzeno",
  FULFILLED: "Vyřízeno",
  CANCELLED: "Stornováno",
};

export function MerchOrdersList({
  orders,
}: {
  orders: Array<{
    id: string;
    status: string;
    creditsSpent: number;
    cashTopUpCzk: number;
    createdAt: Date;
    items: Array<{
      quantity: number;
      selectedSize: string | null;
      selectedColor: string | null;
      product: { name: string };
    }>;
  }>;
}) {
  if (orders.length === 0) {
    return <EmptyState title="Žádné objednávky" description="Zatím jste nevytvořili žádnou objednávku." />;
  }
  return (
    <ul className="flex flex-col gap-3">
      {orders.map((order) => (
        <li key={order.id} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
          <p className="font-semibold text-[var(--text-primary)]">
            {STATUS_LABELS[order.status] ?? order.status} · {formatPragueDateTime(order.createdAt)}
          </p>
          <p className="mt-1 text-[length:14px] text-[var(--text-muted)]">Číslo {order.id}</p>
          <ul className="mt-2 text-[length:14px] text-[var(--text-primary)]">
            {order.items.map((item, index) => (
              <li key={`${order.id}-${index}`}>
                {item.product.name}
                {item.selectedColor || item.selectedSize
                  ? ` (${[item.selectedColor, item.selectedSize].filter(Boolean).join(" / ")})`
                  : ""}{" "}
                × {item.quantity}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[length:14px] text-[var(--text-muted)]">
            Kredity {order.creditsSpent} · doplatek {order.cashTopUpCzk} Kč
          </p>
        </li>
      ))}
    </ul>
  );
}
