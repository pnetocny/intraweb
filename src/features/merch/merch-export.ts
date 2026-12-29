import { prisma } from "@/lib/db";
import { toCsv } from "@/lib/csv";
import { formatPragueDateTime } from "@/lib/prague-time";

export async function buildPayrollCsv(options?: { includeArchived?: boolean }): Promise<string> {
  const orders = await prisma.merchOrder.findMany({
    where: {
      status: { in: ["CONFIRMED", "FULFILLED"] },
      cashTopUpCzk: { gt: 0 },
      ...(options?.includeArchived ? {} : { archivedAt: null }),
    },
    orderBy: { createdAt: "asc" },
    include: {
      user: { select: { name: true, email: true } },
      items: { include: { product: true } },
    },
  });

  const headers = [
    "Číslo objednávky",
    "Zaměstnanec",
    "E-mail",
    "Položky/varianty",
    "Použité kredity",
    "Doplatek Kč",
    "Kurz Kč/kredit",
    "Souhlas (ANO)",
    "Čas souhlasu",
    "Verze textu",
    "Stav",
  ];

  const rows = orders.map((order) => {
    const items = order.items
      .map((item) => {
        const variant = [item.selectedColor, item.selectedSize].filter(Boolean).join(" / ");
        return `${item.product.name}${variant ? ` (${variant})` : ""} × ${item.quantity}`;
      })
      .join(", ");
    return [
      order.id,
      order.user.name,
      order.user.email,
      items,
      String(order.creditsSpent),
      String(order.cashTopUpCzk),
      String(order.creditToCzkRateSnapshot),
      order.payrollDeductionConsent ? "ANO" : "NE",
      order.payrollDeductionConsentAt ? formatPragueDateTime(order.payrollDeductionConsentAt) : "",
      order.payrollDeductionConsentTextVersion ?? "",
      order.status,
    ];
  });

  return toCsv(headers, rows);
}
