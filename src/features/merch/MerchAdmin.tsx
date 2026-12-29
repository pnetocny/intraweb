"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AudiencePicker } from "@/features/taxonomy/AudiencePicker";
import { ErrorState } from "@/components/shared/ErrorState";
import { MerchLabelPicker } from "@/features/merch/MerchLabelPicker";
import {
  MERCH_COLOR_PRESETS,
  MERCH_DEFAULT_COLOR,
  MERCH_DEFAULT_SIZE,
  MERCH_SIZE_PRESETS,
} from "@/features/merch/merch-pricing";

type VariantRow = {
  id: string;
  sku: string;
  size: string | null;
  color: string | null;
  stock: number;
  isActive: boolean;
};

type ProductRow = {
  id: string;
  name: string;
  slug: string;
  description: string;
  creditPrice: number;
  isActive: boolean;
  variants: VariantRow[];
};

type OrderRow = {
  id: string;
  status: string;
  creditsSpent: number;
  cashTopUpCzk: number;
  user: { name: string; email: string };
  items: Array<{ quantity: number; selectedSize: string | null; selectedColor: string | null; product: { name: string } }>;
};

type CreditRow = { id: string; name: string; email: string; balance: number };

export function MerchAdmin({
  products,
  orders,
  credits,
  creditToCzkRate,
  isAdmin,
}: {
  products: ProductRow[];
  orders: OrderRow[];
  credits: CreditRow[];
  creditToCzkRate: number;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [creditPrice, setCreditPrice] = useState("0");
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [newColor, setNewColor] = useState(MERCH_DEFAULT_COLOR);
  const [newSize, setNewSize] = useState(MERCH_DEFAULT_SIZE);
  const [rate, setRate] = useState(String(creditToCzkRate));
  const [adjustUserId, setAdjustUserId] = useState(credits[0]?.id ?? "");
  const [adjustDelta, setAdjustDelta] = useState("0");
  const [adjustReason, setAdjustReason] = useState("");
  const [matrixProductId, setMatrixProductId] = useState(products[0]?.id ?? "");
  const [matrixColors, setMatrixColors] = useState<string[]>(["bílá", "černá"]);
  const [matrixSizes, setMatrixSizes] = useState<string[]>(["XS", "S", "M", "L", "XL", "XXL"]);
  const [customMatrixColor, setCustomMatrixColor] = useState("");
  const [customMatrixSize, setCustomMatrixSize] = useState("");
  const [matrixStock, setMatrixStock] = useState("5");
  const [variantProductId, setVariantProductId] = useState(products[0]?.id ?? "");
  const [editingVariantId, setEditingVariantId] = useState<string | undefined>(undefined);
  const [variantSku, setVariantSku] = useState("");
  const [variantColor, setVariantColor] = useState(MERCH_DEFAULT_COLOR);
  const [variantSize, setVariantSize] = useState(MERCH_DEFAULT_SIZE);
  const [variantStock, setVariantStock] = useState("0");
  const selectedProduct = useMemo(
    () => products.find((product) => product.id === matrixProductId) ?? products[0],
    [matrixProductId, products],
  );
  const variantProduct = useMemo(
    () => products.find((product) => product.id === variantProductId) ?? products[0],
    [variantProductId, products],
  );

  function toggleValue(list: string[], value: string, setter: (next: string[]) => void) {
    setter(list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  }

  function addCustomValue(raw: string, list: string[], setter: (next: string[]) => void, clear: () => void) {
    const value = raw.trim();
    if (!value) {
      return;
    }
    if (!list.includes(value)) {
      setter([...list, value]);
    }
    clear();
  }

  async function parseResponse(response: Response) {
    const body = (await response.json()) as { error?: { message: string } };
    if (!response.ok) {
      throw new Error(body.error?.message ?? "Požadavek se nezdařil.");
    }
  }

  return (
    <div className="flex flex-col gap-8">
      {error ? <ErrorState message={error} /> : null}

      {isAdmin ? (
        <section className="rounded-[var(--radius)] border border-[var(--border)] p-4">
          <h2 className="text-[length:18px] font-semibold">Kurz kreditů</h2>
          <p className="mt-1 text-[length:14px] text-[var(--text-muted)]">
            Doplatek v Kč = chybějící kredity × kurz. Výchozí hodnota je 1.
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <label className="text-[length:14px]">
              Kč za 1 kredit
              <Input value={rate} onChange={(event) => setRate(event.target.value)} />
            </label>
            <Button
              type="button"
              onClick={() => {
                void fetch("/api/v1/merch/settings", {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ creditToCzkRate: Number(rate) }),
                })
                  .then(parseResponse)
                  .then(() => router.refresh())
                  .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Kurz se nepodařilo uložit."));
              }}
            >
              Uložit kurz
            </Button>
            <a
              href="/api/v1/merch/orders/export-payroll"
              className="text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
            >
              Export pro mzdovou účtárnu
            </a>
          </div>
        </section>
      ) : null}

      <section className="rounded-[var(--radius)] border border-[var(--border)] p-4">
        <h2 className="text-[length:18px] font-semibold">Nový produkt</h2>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <label className="text-[length:14px]">
            Název *
            <Input value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <label className="text-[length:14px]">
            Cena v kreditech *
            <Input value={creditPrice} onChange={(event) => setCreditPrice(event.target.value)} />
          </label>
        </div>
        <label className="mt-3 block text-[length:14px]">
          Popis
          <Textarea value={description} onChange={(event) => setDescription(event.target.value)} />
        </label>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <MerchLabelPicker label="Barva" presets={MERCH_COLOR_PRESETS} value={newColor} onChange={setNewColor} />
          <MerchLabelPicker
            label="Velikost / objem"
            presets={MERCH_SIZE_PRESETS}
            value={newSize}
            onChange={setNewSize}
          />
        </div>
        <div className="mt-3">
          <AudiencePicker value={groupIds} onChange={setGroupIds} />
        </div>
        <div className="mt-3">
          <Button
            type="button"
            onClick={() => {
              void fetch("/api/v1/merch/admin/products", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  name,
                  description,
                  creditPrice: Number(creditPrice),
                  groupIds,
                  defaultStock: 0,
                  defaultColor: newColor,
                  defaultSize: newSize,
                }),
              })
                .then(parseResponse)
                .then(() => {
                  setName("");
                  setDescription("");
                  setNewColor(MERCH_DEFAULT_COLOR);
                  setNewSize(MERCH_DEFAULT_SIZE);
                  router.refresh();
                })
                .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Produkt se nepodařilo uložit."));
            }}
          >
            Vytvořit produkt
          </Button>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-[length:18px] font-semibold">Produkty a varianty</h2>
        <div className="flex flex-col gap-4">
          {products.map((product) => (
            <article key={product.id} className="rounded-[var(--radius)] border border-[var(--border)] p-4">
              <h3 className="font-semibold">
                {product.name} · {product.creditPrice} kreditů · {product.isActive ? "aktivní" : "neaktivní"}
              </h3>
              <p className="text-[length:14px] text-[var(--text-muted)]">{product.description}</p>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-[length:14px]">
                  <thead className="bg-[var(--surface-muted)]">
                    <tr>
                      <th className="px-2 py-2">SKU</th>
                      <th className="px-2 py-2">Barva</th>
                      <th className="px-2 py-2">Velikost / objem</th>
                      <th className="px-2 py-2">Sklad</th>
                      <th className="px-2 py-2">Akce</th>
                    </tr>
                  </thead>
                  <tbody>
                    {product.variants.map((variant) => (
                      <tr key={variant.id} className="border-t border-[var(--border)]">
                        <td className="px-2 py-2">{variant.sku}</td>
                        <td className="px-2 py-2">{variant.color ?? "—"}</td>
                        <td className="px-2 py-2">{variant.size ?? "—"}</td>
                        <td className="px-2 py-2">
                          {variant.stock}
                          {variant.isActive ? "" : " · neaktivní"}
                        </td>
                        <td className="px-2 py-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setVariantProductId(product.id);
                              setEditingVariantId(variant.id);
                              setVariantSku(variant.sku);
                              setVariantColor(variant.color ?? MERCH_DEFAULT_COLOR);
                              setVariantSize(variant.size ?? MERCH_DEFAULT_SIZE);
                              setVariantStock(String(variant.stock));
                            }}
                          >
                            Upravit
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="rounded-[var(--radius)] border border-[var(--border)] p-4">
        <h2 className="text-[length:18px] font-semibold">Přidat nebo upravit variantu</h2>
        <p className="mt-1 text-[length:14px] text-[var(--text-muted)]">
          U každé varianty zadejte barvu i velikost nebo objem. U hrnku nebo lahve lze zvolit například černá a 350 ml
          nebo UNI.
        </p>
        <label className="mt-3 block text-[length:14px]">
          Produkt
          <select
            className="mt-1 h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2"
            value={variantProduct?.id ?? ""}
            onChange={(event) => {
              setVariantProductId(event.target.value);
              setEditingVariantId(undefined);
            }}
          >
            {products.map((product) => (
              <option key={product.id} value={product.id}>
                {product.name}
              </option>
            ))}
          </select>
        </label>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <label className="text-[length:14px]">
            SKU *
            <Input value={variantSku} onChange={(event) => setVariantSku(event.target.value)} />
          </label>
          <label className="text-[length:14px]">
            Sklad *
            <Input value={variantStock} onChange={(event) => setVariantStock(event.target.value)} />
          </label>
          <MerchLabelPicker
            label="Barva"
            presets={MERCH_COLOR_PRESETS}
            value={variantColor}
            onChange={setVariantColor}
          />
          <MerchLabelPicker
            label="Velikost / objem"
            presets={MERCH_SIZE_PRESETS}
            value={variantSize}
            onChange={setVariantSize}
          />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={!variantProduct}
            onClick={() => {
              if (!variantProduct) {
                return;
              }
              void fetch(`/api/v1/merch/admin/products/${variantProduct.id}/variants`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  variantId: editingVariantId,
                  sku: variantSku,
                  color: variantColor,
                  size: variantSize,
                  stock: Number(variantStock),
                }),
              })
                .then(parseResponse)
                .then(() => {
                  setEditingVariantId(undefined);
                  setVariantSku("");
                  setVariantStock("0");
                  router.refresh();
                })
                .catch((caught: unknown) =>
                  setError(caught instanceof Error ? caught.message : "Variantu se nepodařilo uložit."),
                );
            }}
          >
            {editingVariantId ? "Uložit variantu" : "Přidat variantu"}
          </Button>
          {editingVariantId ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setEditingVariantId(undefined);
                setVariantSku("");
                setVariantColor(MERCH_DEFAULT_COLOR);
                setVariantSize(MERCH_DEFAULT_SIZE);
                setVariantStock("0");
              }}
            >
              Zrušit úpravu
            </Button>
          ) : null}
        </div>
      </section>

      <section className="rounded-[var(--radius)] border border-[var(--border)] p-4">
        <h2 className="text-[length:18px] font-semibold">Hromadné varianty velikost / objem × barva</h2>
        <p className="mt-1 text-[length:14px] text-[var(--text-muted)]">
          Vygeneruje chybějící kombinace. Barvu i velikost nebo objem lze vybrat z předvoleb, nebo dopsat vlastní
          hodnotu. Prázdné parametry se nepoužívají.
        </p>
        <label className="mt-3 block text-[length:14px]">
          Produkt
          <select
            className="mt-1 h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2"
            value={selectedProduct?.id ?? ""}
            onChange={(event) => setMatrixProductId(event.target.value)}
          >
            {products.map((product) => (
              <option key={product.id} value={product.id}>
                {product.name}
              </option>
            ))}
          </select>
        </label>
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          <fieldset>
            <legend className="text-[length:14px] font-medium">Barvy</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {MERCH_COLOR_PRESETS.map((color) => (
                <Button
                  key={color}
                  type="button"
                  size="sm"
                  variant={matrixColors.includes(color) ? "default" : "outline"}
                  onClick={() => toggleValue(matrixColors, color, setMatrixColors)}
                >
                  {color}
                </Button>
              ))}
            </div>
            <div className="mt-2 flex gap-2">
              <Input
                value={customMatrixColor}
                onChange={(event) => setCustomMatrixColor(event.target.value)}
                placeholder="Vlastní barva"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  addCustomValue(customMatrixColor, matrixColors, setMatrixColors, () => setCustomMatrixColor(""))
                }
              >
                Přidat
              </Button>
            </div>
          </fieldset>
          <fieldset>
            <legend className="text-[length:14px] font-medium">Velikost / objem</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {MERCH_SIZE_PRESETS.map((size) => (
                <Button
                  key={size}
                  type="button"
                  size="sm"
                  variant={matrixSizes.includes(size) ? "default" : "outline"}
                  onClick={() => toggleValue(matrixSizes, size, setMatrixSizes)}
                >
                  {size}
                </Button>
              ))}
            </div>
            <div className="mt-2 flex gap-2">
              <Input
                value={customMatrixSize}
                onChange={(event) => setCustomMatrixSize(event.target.value)}
                placeholder="Vlastní velikost nebo objem"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  addCustomValue(customMatrixSize, matrixSizes, setMatrixSizes, () => setCustomMatrixSize(""))
                }
              >
                Přidat
              </Button>
            </div>
          </fieldset>
        </div>
        <label className="mt-3 block text-[length:14px]">
          Sklad u nových variant
          <Input value={matrixStock} onChange={(event) => setMatrixStock(event.target.value)} />
        </label>
        <div className="mt-3">
          <Button
            type="button"
            disabled={!selectedProduct || matrixColors.length === 0 || matrixSizes.length === 0}
            onClick={() => {
              if (!selectedProduct) {
                return;
              }
              void fetch(`/api/v1/merch/admin/products/${selectedProduct.id}/variants`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  matrix: true,
                  sizes: matrixSizes,
                  colors: matrixColors,
                  stock: Number(matrixStock),
                  skuPrefix: selectedProduct.slug,
                }),
              })
                .then(parseResponse)
                .then(() => router.refresh())
                .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Varianty se nepodařilo vygenerovat."));
            }}
          >
            Vygenerovat vybrané kombinace
          </Button>
        </div>
      </section>

      {isAdmin ? (
        <section className="rounded-[var(--radius)] border border-[var(--border)] p-4">
          <h2 className="text-[length:18px] font-semibold">Kredity uživatelů</h2>
          <ul className="mt-3 flex flex-col gap-1 text-[length:14px]">
            {credits.map((row) => (
              <li key={row.id}>
                {row.name} · {row.email} · {row.balance} kreditů
              </li>
            ))}
          </ul>
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            <select
              className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2"
              value={adjustUserId}
              onChange={(event) => setAdjustUserId(event.target.value)}
            >
              {credits.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
            </select>
            <Input value={adjustDelta} onChange={(event) => setAdjustDelta(event.target.value)} />
            <Input
              placeholder="Důvod úpravy"
              value={adjustReason}
              onChange={(event) => setAdjustReason(event.target.value)}
            />
          </div>
          <div className="mt-3">
            <Button
              type="button"
              onClick={() => {
                void fetch("/api/v1/merch/credits/adjust", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    userId: adjustUserId,
                    delta: Number(adjustDelta),
                    reason: adjustReason,
                  }),
                })
                  .then(parseResponse)
                  .then(() => {
                    setAdjustReason("");
                    router.refresh();
                  })
                  .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Kredity se nepodařilo upravit."));
              }}
            >
              Upravit kredity
            </Button>
          </div>
        </section>
      ) : null}

      <section>
        <h2 className="mb-3 text-[length:18px] font-semibold">Objednávky</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[length:14px]">
            <thead className="bg-[var(--surface-muted)]">
              <tr>
                <th className="px-2 py-2">Číslo</th>
                <th className="px-2 py-2">Zaměstnanec</th>
                <th className="px-2 py-2">Stav</th>
                <th className="px-2 py-2">Doplatek</th>
                <th className="px-2 py-2">Akce</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id} className="border-t border-[var(--border)]">
                  <td className="px-2 py-2">{order.id}</td>
                  <td className="px-2 py-2">{order.user.name}</td>
                  <td className="px-2 py-2">{order.status}</td>
                  <td className="px-2 py-2">{order.cashTopUpCzk} Kč</td>
                  <td className="px-2 py-2">
                    <div className="flex flex-wrap gap-2">
                      {order.status === "CONFIRMED" ? (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            void fetch(`/api/v1/merch/orders/${order.id}/status`, {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ status: "FULFILLED" }),
                            })
                              .then(parseResponse)
                              .then(() => router.refresh())
                              .catch((caught: unknown) =>
                                setError(caught instanceof Error ? caught.message : "Stav se nepodařilo změnit."),
                              );
                          }}
                        >
                          Vyřízeno
                        </Button>
                      ) : null}
                      {order.status === "CONFIRMED" || order.status === "FULFILLED" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            void fetch(`/api/v1/merch/orders/${order.id}/status`, {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ status: "CANCELLED", reason: "Storno správcem" }),
                            })
                              .then(parseResponse)
                              .then(() => router.refresh())
                              .catch((caught: unknown) =>
                                setError(caught instanceof Error ? caught.message : "Storno se nepodařilo."),
                              );
                          }}
                        >
                          Stornovat
                        </Button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
