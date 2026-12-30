"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ContentFilterBar } from "@/features/taxonomy/ContentFilterBar";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { MerchLabelPicker } from "@/features/merch/MerchLabelPicker";
import { MerchProductStatusBadge } from "@/features/merch/MerchProductStatusBadge";
import {
  MERCH_COLOR_PRESETS,
  MERCH_DEFAULT_COLOR,
  MERCH_DEFAULT_SIZE,
  MERCH_SIZE_PRESETS,
} from "@/features/merch/merch-pricing";
import {
  MERCH_ORDER_STATUS_LABELS,
  type MerchOrderTab,
  type MerchProductStatus,
  type MerchProductTab,
} from "@/features/merch/merch-status";
import { formatPragueDateTime } from "@/lib/prague-time";

type VariantRow = {
  id: string;
  sku: string;
  size: string | null;
  color: string | null;
  stock: number;
  isActive: boolean;
  orderCount: number;
};

type ProductRow = {
  id: string;
  name: string;
  slug: string;
  description: string;
  creditPrice: number;
  status: MerchProductStatus | string;
  sortOrder: number;
  deletedAt: string | null;
  stockTotal: number;
  imageCount: number;
  primaryImageUrl: string | null;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  prevId?: string | null;
  nextId?: string | null;
  audience: string[];
  variants: VariantRow[];
};

type OrderRow = {
  id: string;
  status: string;
  creditsSpent: number;
  cashTopUpCzk: number;
  createdAt: string;
  archivedAt: string | null;
  user: { name: string; email: string };
  items: Array<{ quantity: number; selectedSize: string | null; selectedColor: string | null; product: { name: string } }>;
};

type CreditRow = { id: string; name: string; email: string; balance: number };

const PRODUCT_TABS: Array<{ id: MerchProductTab; label: string }> = [
  { id: "vse", label: "Vše" },
  { id: "aktivni", label: "Aktivní" },
  { id: "priprava", label: "V přípravě" },
  { id: "archiv", label: "Archiv" },
  { id: "kos", label: "Koš" },
];

const ORDER_TABS: Array<{ id: MerchOrderTab; label: string }> = [
  { id: "fronta", label: "Aktivní fronta" },
  { id: "k-vyrizeni", label: "K vyřízení" },
  { id: "vyrizene", label: "Vyřízené" },
  { id: "stornovane", label: "Stornované" },
  { id: "archiv", label: "Archiv" },
];

export function MerchAdmin({
  section,
  productTab,
  orderTab,
  productCounts,
  orderCounts,
  canManageCatalog,
  canReorderProducts,
  products,
  orders,
  credits,
  creditToCzkRate,
  isAdmin,
  groups,
}: {
  section: "produkty" | "objednavky" | "kredity";
  productTab: MerchProductTab;
  orderTab: MerchOrderTab;
  productCounts: Record<MerchProductTab, number>;
  orderCounts: Record<MerchOrderTab, number>;
  canManageCatalog: boolean;
  canReorderProducts: boolean;
  products: ProductRow[];
  orders: OrderRow[];
  credits: CreditRow[];
  creditToCzkRate: number;
  isAdmin: boolean;
  groups: Array<{ value: string; label: string }>;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);
  const [rate, setRate] = useState(String(creditToCzkRate));
  const [includeArchivedPayroll, setIncludeArchivedPayroll] = useState(false);
  const [adjustUserId, setAdjustUserId] = useState(credits[0]?.id ?? "");
  const [adjustDelta, setAdjustDelta] = useState("0");
  const [adjustReason, setAdjustReason] = useState("");
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [variantDraft, setVariantDraft] = useState<{
    productId: string;
    variantId?: string;
    sku: string;
    color: string;
    size: string;
    stock: string;
    isActive: boolean;
  } | null>(null);
  const [matrixProductId, setMatrixProductId] = useState<string | null>(null);
  const [matrixColors, setMatrixColors] = useState<string[]>(["bílá", "černá"]);
  const [matrixSizes, setMatrixSizes] = useState<string[]>(["XS", "S", "M", "L", "XL", "XXL"]);
  const [matrixStock, setMatrixStock] = useState("5");
  const [confirm, setConfirm] = useState<
    | { kind: "delete-variant"; productId: string; variant: VariantRow }
    | { kind: "delete-product"; product: ProductRow }
    | null
  >(null);

  const matrixProduct = useMemo(
    () => products.find((product) => product.id === matrixProductId) ?? null,
    [matrixProductId, products],
  );

  function hrefFor(next: Record<string, string | undefined>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(next)) {
      if (!value) {
        params.delete(key);
      } else {
        params.set(key, value);
      }
    }
    const query = params.toString();
    return query ? `/sprava/merch?${query}` : "/sprava/merch";
  }

  async function parseResponse(response: Response) {
    const body = (await response.json().catch(() => null)) as
      | { error?: { message: string }; data?: { message?: string } }
      | null;
    if (!response.ok) {
      throw new Error(body?.error?.message ?? "Požadavek se nezdařil.");
    }
    return body;
  }

  function toggleValue(list: string[], value: string, setter: (next: string[]) => void) {
    setter(list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  }

  return (
    <div className="flex flex-col gap-6">
      {error ? <ErrorState message={error} /> : null}
      {notice ? (
        <p className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--status-info-bg)] px-3 py-2 text-[length:14px] text-[var(--status-info)]">
          {notice}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Správa merche">
        {[
          { id: "produkty", label: "Produkty" },
          { id: "objednavky", label: "Objednávky" },
          ...(isAdmin ? [{ id: "kredity", label: "Kredity a mzdy" }] : []),
        ].map((tab) => {
          const selected = section === tab.id;
          return (
            <Link
              key={tab.id}
              href={hrefFor({
                zalozka: tab.id === "produkty" ? undefined : tab.id,
                stav: undefined,
                objednavky: undefined,
                q: undefined,
                razeni: undefined,
                cileni: undefined,
                doplatek: undefined,
              })}
              role="tab"
              aria-selected={selected}
              className={`rounded-[var(--radius)] border px-3 py-1.5 text-[length:14px] font-semibold ${
                selected
                  ? "border-[var(--brand-primary)] bg-[var(--surface-muted)] text-[var(--brand-primary)]"
                  : "border-[var(--border)] text-[var(--text-primary)]"
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>

      {section === "produkty" ? (
        <>
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Stav produktů">
            {PRODUCT_TABS.map((tab) => {
              const selected = productTab === tab.id;
              return (
                <Link
                  key={tab.id}
                  href={hrefFor({ stav: tab.id === "vse" ? undefined : tab.id, zalozka: undefined })}
                  role="tab"
                  aria-selected={selected}
                  className={`rounded-[var(--radius)] border px-3 py-1.5 text-[length:14px] font-semibold ${
                    selected
                      ? "border-[var(--brand-primary)] bg-[var(--surface-muted)] text-[var(--brand-primary)]"
                      : "border-[var(--border)] text-[var(--text-primary)]"
                  }`}
                >
                  {tab.label} ({productCounts[tab.id]})
                </Link>
              );
            })}
          </div>

          <ContentFilterBar
            searchPlaceholder="Hledat podle názvu nebo SKU"
            tags={[]}
            extraSelects={[
              {
                name: "cileni",
                label: "Cílení",
                options: [{ value: "bez", label: "Bez omezení" }, ...groups],
              },
              {
                name: "razeni",
                label: "Řazení",
                options: [
                  { value: "poradi", label: "Pořadí v e-shopu" },
                  { value: "nazev", label: "Název" },
                  { value: "cena", label: "Cena v kreditech" },
                  { value: "sklad", label: "Celkový sklad" },
                  { value: "nejnovejsi", label: "Nejnovější" },
                ],
              },
            ]}
          />

          {products.length === 0 ? (
            <EmptyState title="Žádné produkty" description="Pro zvolený filtr tu teď nejsou žádné produkty." />
          ) : (
            <div className="flex flex-col gap-4">
              {products.map((product) => (
                <article key={product.id} className="rounded-[var(--radius)] border border-[var(--border)] p-4">
                  <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                      {product.primaryImageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={product.primaryImageUrl}
                          alt=""
                          className="h-16 w-20 shrink-0 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-muted)] object-cover"
                        />
                      ) : null}
                      <div className="min-w-0">
                        <h3 className="font-semibold">
                          <Link href={`/sprava/merch/${product.id}`} className="hover:underline">
                            {product.name}
                          </Link>{" "}
                          · {product.creditPrice} kreditů · sklad {product.stockTotal}
                        </h3>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          <MerchProductStatusBadge status={product.status} deleted={Boolean(product.deletedAt)} />
                          <span className="text-[length:12px] text-[var(--text-muted)]">
                            {product.imageCount === 0
                              ? "Bez obrázků"
                              : product.imageCount === 1
                                ? "1 obrázek"
                                : product.imageCount >= 2 && product.imageCount <= 4
                                  ? `${product.imageCount} obrázky`
                                  : `${product.imageCount} obrázků`}
                          </span>
                        </div>
                        <p className="mt-2 text-[length:14px] text-[var(--text-muted)]">{product.description}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {!product.deletedAt && canReorderProducts ? (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={reordering || !product.canMoveUp}
                            onClick={() => {
                              setReordering(true);
                              setError(null);
                              void fetch("/api/v1/merch/admin/products/reorder", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({
                                  id: product.id,
                                  direction: "up",
                                  swapWithId: product.prevId ?? undefined,
                                }),
                              })
                                .then(parseResponse)
                                .then(() => router.refresh())
                                .catch((caught: unknown) =>
                                  setError(caught instanceof Error ? caught.message : "Pořadí se nepodařilo změnit."),
                                )
                                .finally(() => setReordering(false));
                            }}
                          >
                            ↑ Nahoru
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={reordering || !product.canMoveDown}
                            onClick={() => {
                              setReordering(true);
                              setError(null);
                              void fetch("/api/v1/merch/admin/products/reorder", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({
                                  id: product.id,
                                  direction: "down",
                                  swapWithId: product.nextId ?? undefined,
                                }),
                              })
                                .then(parseResponse)
                                .then(() => router.refresh())
                                .catch((caught: unknown) =>
                                  setError(caught instanceof Error ? caught.message : "Pořadí se nepodařilo změnit."),
                                )
                                .finally(() => setReordering(false));
                            }}
                          >
                            ↓ Dolů
                          </Button>
                        </>
                      ) : null}
                      {!product.deletedAt && canManageCatalog ? (
                        <Link
                          href={`/sprava/merch/${product.id}`}
                          className={buttonVariants({ variant: "outline", size: "sm" })}
                        >
                          Upravit
                        </Link>
                      ) : null}
                      {!product.deletedAt ? (
                        <label className="text-[length:13px]">
                          Stav
                          <select
                            className="ml-2 h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2"
                            value={product.status}
                            aria-label={`Stav produktu ${product.name}`}
                            onChange={(event) => {
                              void fetch(`/api/v1/merch/admin/products/${product.id}`, {
                                method: "PATCH",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ status: event.target.value }),
                              })
                                .then(parseResponse)
                                .then(() => router.refresh())
                                .catch((caught: unknown) =>
                                  setError(caught instanceof Error ? caught.message : "Stav se nepodařilo změnit."),
                                );
                            }}
                          >
                            <option value="ACTIVE">Aktivní</option>
                            <option value="DRAFT">V přípravě</option>
                            <option value="ARCHIVED">Archivovat</option>
                          </select>
                        </label>
                      ) : null}
                      {!product.deletedAt ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            void fetch(`/api/v1/merch/admin/products/${product.id}`, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ action: "trash" }),
                            })
                              .then(parseResponse)
                              .then(() => router.refresh())
                              .catch((caught: unknown) =>
                                setError(caught instanceof Error ? caught.message : "Produkt se nepodařilo přesunout do koše."),
                              );
                          }}
                        >
                          Do koše
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            void fetch(`/api/v1/merch/admin/products/${product.id}`, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ action: "restore" }),
                            })
                              .then(parseResponse)
                              .then(() => router.refresh())
                              .catch((caught: unknown) =>
                                setError(caught instanceof Error ? caught.message : "Produkt se nepodařilo obnovit."),
                              );
                          }}
                        >
                          Obnovit z koše
                        </Button>
                      )}
                      {isAdmin && product.deletedAt ? (
                        <Button type="button" size="sm" variant="outline" onClick={() => setConfirm({ kind: "delete-product", product })}>
                          Trvale smazat
                        </Button>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-[length:14px]">
                      <thead className="bg-[var(--surface-muted)]">
                        <tr>
                          <th className="px-2 py-2">SKU</th>
                          <th className="px-2 py-2">Barva</th>
                          <th className="px-2 py-2">Velikost / objem</th>
                          <th className="px-2 py-2">Sklad</th>
                          <th className="px-2 py-2">Stav</th>
                          <th className="px-2 py-2">Akce</th>
                        </tr>
                      </thead>
                      <tbody>
                        {product.variants.map((variant) => (
                          <tr key={variant.id} className="border-t border-[var(--border)]">
                            <td className="px-2 py-2">{variant.sku}</td>
                            <td className="px-2 py-2">{variant.color ?? "—"}</td>
                            <td className="px-2 py-2">{variant.size ?? "—"}</td>
                            <td className="px-2 py-2">{variant.stock}</td>
                            <td className="px-2 py-2">{variant.isActive ? "Aktivní" : "Skrytá"}</td>
                            <td className="px-2 py-2">
                              <div className="flex flex-wrap gap-2">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    setVariantDraft({
                                      productId: product.id,
                                      variantId: variant.id,
                                      sku: variant.sku,
                                      color: variant.color ?? MERCH_DEFAULT_COLOR,
                                      size: variant.size ?? MERCH_DEFAULT_SIZE,
                                      stock: String(variant.stock),
                                      isActive: variant.isActive,
                                    })
                                  }
                                >
                                  Upravit
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => setConfirm({ kind: "delete-variant", productId: product.id, variant })}
                                >
                                  Smazat
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {!product.deletedAt ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() =>
                          setVariantDraft({
                            productId: product.id,
                            sku: "",
                            color: MERCH_DEFAULT_COLOR,
                            size: MERCH_DEFAULT_SIZE,
                            stock: "0",
                            isActive: true,
                          })
                        }
                      >
                        Přidat variantu
                      </Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => setMatrixProductId(product.id)}>
                        Dogenerovat chybějící kombinace
                      </Button>
                    </div>
                  ) : null}

                  {variantDraft?.productId === product.id ? (
                    <div className="mt-4 rounded-[var(--radius)] border border-[var(--border)] p-3">
                      <h4 className="font-semibold">{variantDraft.variantId ? "Upravit variantu" : "Nová varianta"}</h4>
                      <div className="mt-3 grid gap-3 md:grid-cols-2">
                        <label className="text-[length:14px]">
                          SKU *
                          <Input
                            value={variantDraft.sku}
                            onChange={(event) => setVariantDraft({ ...variantDraft, sku: event.target.value })}
                          />
                        </label>
                        <label className="text-[length:14px]">
                          Sklad *
                          <Input
                            value={variantDraft.stock}
                            onChange={(event) => setVariantDraft({ ...variantDraft, stock: event.target.value })}
                          />
                        </label>
                        <MerchLabelPicker
                          label="Barva"
                          presets={MERCH_COLOR_PRESETS}
                          value={variantDraft.color}
                          onChange={(value) => setVariantDraft({ ...variantDraft, color: value })}
                        />
                        <MerchLabelPicker
                          label="Velikost / objem"
                          presets={MERCH_SIZE_PRESETS}
                          value={variantDraft.size}
                          onChange={(value) => setVariantDraft({ ...variantDraft, size: value })}
                        />
                      </div>
                      <label className="mt-3 flex items-center gap-2 text-[length:14px]">
                        <Checkbox
                          checked={variantDraft.isActive}
                          onChange={(event) => setVariantDraft({ ...variantDraft, isActive: event.target.checked })}
                        />
                        Aktivní
                      </label>
                      {variantDraft.variantId ? (
                        <label className="mt-3 block text-[length:14px]">
                          Fotka varianty
                          <Input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,.jpg,.jpeg,.png,.webp"
                            onChange={(event) => {
                              const file = event.target.files?.[0];
                              if (!file || !variantDraft.variantId) {
                                return;
                              }
                              const form = new FormData();
                              form.set("file", file);
                              form.set("variantId", variantDraft.variantId);
                              void fetch(`/api/v1/merch/admin/products/${product.id}/image`, {
                                method: "POST",
                                body: form,
                              })
                                .then(parseResponse)
                                .then(() => {
                                  setNotice("Fotka varianty byla uložena.");
                                  router.refresh();
                                })
                                .catch((caught: unknown) =>
                                  setError(caught instanceof Error ? caught.message : "Fotku se nepodařilo uložit."),
                                );
                            }}
                          />
                        </label>
                      ) : null}
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          type="button"
                          onClick={() => {
                            void fetch(`/api/v1/merch/admin/products/${product.id}/variants`, {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                variantId: variantDraft.variantId,
                                sku: variantDraft.sku,
                                color: variantDraft.color,
                                size: variantDraft.size,
                                stock: Number(variantDraft.stock),
                                isActive: variantDraft.isActive,
                              }),
                            })
                              .then(parseResponse)
                              .then(() => {
                                setVariantDraft(null);
                                router.refresh();
                              })
                              .catch((caught: unknown) =>
                                setError(caught instanceof Error ? caught.message : "Variantu se nepodařilo uložit."),
                              );
                          }}
                        >
                          {variantDraft.variantId ? "Uložit variantu" : "Přidat variantu"}
                        </Button>
                        <Button type="button" variant="outline" onClick={() => setVariantDraft(null)}>
                          Zrušit
                        </Button>
                      </div>
                    </div>
                  ) : null}

                  {matrixProduct?.id === product.id ? (
                    <div className="mt-4 rounded-[var(--radius)] border border-[var(--border)] p-3">
                      <h4 className="font-semibold">Hromadné dogenerování variant</h4>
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
                        </fieldset>
                      </div>
                      <label className="mt-3 block text-[length:14px]">
                        Sklad u nových variant
                        <Input value={matrixStock} onChange={(event) => setMatrixStock(event.target.value)} />
                      </label>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          type="button"
                          onClick={() => {
                            void fetch(`/api/v1/merch/admin/products/${product.id}/variants`, {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                matrix: true,
                                sizes: matrixSizes,
                                colors: matrixColors,
                                stock: Number(matrixStock),
                                skuPrefix: product.slug,
                              }),
                            })
                              .then(parseResponse)
                              .then(() => {
                                setMatrixProductId(null);
                                router.refresh();
                              })
                              .catch((caught: unknown) =>
                                setError(caught instanceof Error ? caught.message : "Varianty se nepodařilo vygenerovat."),
                              );
                          }}
                        >
                          Vygenerovat vybrané kombinace
                        </Button>
                        <Button type="button" variant="outline" onClick={() => setMatrixProductId(null)}>
                          Zavřít
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          )}
        </>
      ) : null}

      {section === "objednavky" ? (
        <>
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Stav objednávek">
            {ORDER_TABS.map((tab) => {
              const selected = orderTab === tab.id;
              return (
                <Link
                  key={tab.id}
                  href={hrefFor({
                    zalozka: "objednavky",
                    objednavky: tab.id === "fronta" ? undefined : tab.id,
                  })}
                  role="tab"
                  aria-selected={selected}
                  className={`rounded-[var(--radius)] border px-3 py-1.5 text-[length:14px] font-semibold ${
                    selected
                      ? "border-[var(--brand-primary)] bg-[var(--surface-muted)] text-[var(--brand-primary)]"
                      : "border-[var(--border)] text-[var(--text-primary)]"
                  }`}
                >
                  {tab.label} ({orderCounts[tab.id]})
                </Link>
              );
            })}
          </div>
          <ContentFilterBar
            searchPlaceholder="Hledat podle čísla, zaměstnance nebo produktu"
            tags={[]}
            extraSelects={[
              {
                name: "razeni",
                label: "Řazení",
                options: [
                  { value: "nejnovejsi", label: "Nejnovější" },
                  { value: "nejstarsi", label: "Nejstarší" },
                ],
              },
            ]}
          />
          <label className="flex items-center gap-2 text-[length:14px]">
            <Checkbox
              checked={searchParams.get("doplatek") === "1"}
              onChange={(event) => {
                router.push(hrefFor({ zalozka: "objednavky", doplatek: event.target.checked ? "1" : undefined }));
              }}
            />
            Jen s doplatkem ze mzdy
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={selectedOrderIds.length === 0}
              onClick={() => {
                void fetch("/api/v1/merch/admin/orders/archive", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ orderIds: selectedOrderIds, archived: orderTab !== "archiv" }),
                })
                  .then(parseResponse)
                  .then(() => {
                    setSelectedOrderIds([]);
                    router.refresh();
                  })
                  .catch((caught: unknown) =>
                    setError(caught instanceof Error ? caught.message : "Archivaci se nepodařilo provést."),
                  );
              }}
            >
              {orderTab === "archiv" ? "Obnovit vybrané z archivu" : "Archivovat vybrané"}
            </Button>
            {orderTab !== "archiv" ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  void fetch("/api/v1/merch/admin/orders/archive", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ allClosed: true }),
                  })
                    .then(parseResponse)
                    .then(() => router.refresh())
                    .catch((caught: unknown) =>
                      setError(caught instanceof Error ? caught.message : "Hromadnou archivaci se nepodařilo provést."),
                    );
                }}
              >
                Archivovat všechny vyřízené a stornované
              </Button>
            ) : null}
          </div>
          {orders.length === 0 ? (
            <EmptyState title="Žádné objednávky" description="Pro zvolený filtr tu teď nejsou žádné objednávky." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[length:14px]">
                <thead className="bg-[var(--surface-muted)]">
                  <tr>
                    <th className="px-2 py-2">
                      <span className="sr-only">Výběr</span>
                    </th>
                    <th className="px-2 py-2">Číslo</th>
                    <th className="px-2 py-2">Zaměstnanec</th>
                    <th className="px-2 py-2">Položky</th>
                    <th className="px-2 py-2">Stav</th>
                    <th className="px-2 py-2">Doplatek</th>
                    <th className="px-2 py-2">Datum</th>
                    <th className="px-2 py-2">Akce</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order) => (
                    <tr key={order.id} className="border-t border-[var(--border)]">
                      <td className="px-2 py-2">
                        <Checkbox
                          checked={selectedOrderIds.includes(order.id)}
                          aria-label={`Vybrat objednávku ${order.id}`}
                          onChange={(event) => {
                            setSelectedOrderIds((current) =>
                              event.target.checked ? [...current, order.id] : current.filter((id) => id !== order.id),
                            );
                          }}
                        />
                      </td>
                      <td className="px-2 py-2">{order.id}</td>
                      <td className="px-2 py-2">
                        {order.user.name}
                        <div className="text-[length:12px] text-[var(--text-muted)]">{order.user.email}</div>
                      </td>
                      <td className="px-2 py-2">
                        {order.items
                          .map((item) => {
                            const variant = [item.selectedColor, item.selectedSize].filter(Boolean).join(" / ");
                            return `${item.product.name}${variant ? ` (${variant})` : ""} × ${item.quantity}`;
                          })
                          .join(", ")}
                      </td>
                      <td className="px-2 py-2">{MERCH_ORDER_STATUS_LABELS[order.status] ?? order.status}</td>
                      <td className="px-2 py-2">{order.cashTopUpCzk} Kč</td>
                      <td className="px-2 py-2">{formatPragueDateTime(new Date(order.createdAt))}</td>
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
                          {(order.status === "FULFILLED" || order.status === "CANCELLED") && !order.archivedAt ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                void fetch("/api/v1/merch/admin/orders/archive", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ orderId: order.id, archived: true }),
                                })
                                  .then(parseResponse)
                                  .then(() => router.refresh())
                                  .catch((caught: unknown) =>
                                    setError(caught instanceof Error ? caught.message : "Objednávku se nepodařilo archivovat."),
                                  );
                              }}
                            >
                              Archivovat
                            </Button>
                          ) : null}
                          {order.archivedAt ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                void fetch("/api/v1/merch/admin/orders/archive", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ orderId: order.id, archived: false }),
                                })
                                  .then(parseResponse)
                                  .then(() => router.refresh())
                                  .catch((caught: unknown) =>
                                    setError(caught instanceof Error ? caught.message : "Objednávku se nepodařilo obnovit."),
                                  );
                              }}
                            >
                              Obnovit z archivu
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}

      {section === "kredity" && isAdmin ? (
        <>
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
            </div>
            <label className="mt-3 flex items-center gap-2 text-[length:14px]">
              <Checkbox
                checked={includeArchivedPayroll}
                onChange={(event) => setIncludeArchivedPayroll(event.target.checked)}
              />
              Zahrnout i archivované vyřízené objednávky
            </label>
            <a
              href={`/api/v1/merch/orders/export-payroll${includeArchivedPayroll ? "?archivovane=1" : ""}`}
              className="mt-3 inline-block text-[length:14px] font-semibold text-[var(--brand-primary)] underline-offset-4 hover:underline"
            >
              Export pro mzdovou účtárnu
            </a>
          </section>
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
        </>
      ) : null}

      <Dialog open={confirm !== null} onOpenChange={(open) => (!open ? setConfirm(null) : undefined)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirm?.kind === "delete-product" ? "Trvale smazat produkt" : "Smazat variantu"}</DialogTitle>
            <DialogDescription>
              {confirm?.kind === "delete-variant" && confirm.variant.orderCount > 0
                ? "Varianta má historické objednávky, proto zůstane v historii. Bude skryta a sklad se nastaví na 0."
                : confirm?.kind === "delete-product"
                  ? "Trvalé smazání je nevratné. Pokud má produkt historické objednávky, použijte Archivovat."
                  : "Varianta nemá žádné objednávky a bude smazána z databáze."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirm(null)}>
              Zrušit
            </Button>
            <Button
              type="button"
              onClick={() => {
                if (!confirm) {
                  return;
                }
                if (confirm.kind === "delete-product") {
                  void fetch(`/api/v1/merch/admin/products/${confirm.product.id}`, { method: "DELETE" })
                    .then(parseResponse)
                    .then(() => {
                      setConfirm(null);
                      router.refresh();
                    })
                    .catch((caught: unknown) =>
                      setError(caught instanceof Error ? caught.message : "Produkt se nepodařilo smazat."),
                    );
                  return;
                }
                void fetch(`/api/v1/merch/admin/products/${confirm.productId}/variants/${confirm.variant.id}`, {
                  method: "DELETE",
                })
                  .then(parseResponse)
                  .then((body) => {
                    setConfirm(null);
                    if (body?.data?.message) {
                      setNotice(body.data.message);
                    }
                    router.refresh();
                  })
                  .catch((caught: unknown) =>
                    setError(caught instanceof Error ? caught.message : "Variantu se nepodařilo smazat."),
                  );
              }}
            >
              Potvrdit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
