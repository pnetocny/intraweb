"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, ImageIcon, Star, Trash2, Upload } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AudienceMatrixPicker } from "@/features/taxonomy/AudienceMatrixPicker";
import { MerchLabelPicker } from "@/features/merch/MerchLabelPicker";
import { MerchProductStatusBadge } from "@/features/merch/MerchProductStatusBadge";
import {
  MERCH_COLOR_PRESETS,
  MERCH_DEFAULT_COLOR,
  MERCH_DEFAULT_SIZE,
  MERCH_SIZE_PRESETS,
} from "@/features/merch/merch-pricing";
import type { MerchProductStatus } from "@/features/merch/merch-status";

export type ManagedMerchImage = {
  id: string;
  url: string;
  mimeType: string;
  altText: string | null;
  sortOrder: number;
};

export type ManagedMerchVariant = {
  id: string;
  sku: string;
  size: string | null;
  color: string | null;
  stock: number;
  isActive: boolean;
  orderCount: number;
};

export type MerchProductEditorInitial = {
  id: string;
  name: string;
  slug: string;
  description: string;
  creditPrice: number;
  status: MerchProductStatus;
  sortOrder: number;
  deletedAt: string | null;
  groupIds: string[];
  images: ManagedMerchImage[];
  variants: ManagedMerchVariant[];
};

type StagedImage = {
  localId: string;
  file: File;
  previewUrl: string;
  altText: string;
};

type InitialVariantDraft = {
  localId: string;
  color: string;
  size: string;
  sku: string;
  stock: string;
};

type VariantEditDraft = {
  variantId?: string;
  sku: string;
  color: string;
  size: string;
  stock: string;
  isActive: boolean;
};

export function MerchProductEditorForm({
  mode,
  canManage,
  maxImageUploadMb,
  initial,
}: {
  mode: "create" | "edit";
  canManage: boolean;
  maxImageUploadMb: number;
  initial?: MerchProductEditorInitial;
}) {
  const router = useRouter();
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const stagedUrlsRef = useRef<string[]>([]);

  const [name, setName] = useState(mode === "edit" ? (initial?.name ?? "") : "");
  const [description, setDescription] = useState(mode === "edit" ? (initial?.description ?? "") : "");
  const [creditPrice, setCreditPrice] = useState(
    mode === "edit" && initial ? String(initial.creditPrice) : "",
  );
  const [sortOrder, setSortOrder] = useState(
    mode === "edit" && initial ? String(initial.sortOrder) : "",
  );
  const [status, setStatus] = useState<MerchProductStatus>(mode === "edit" ? (initial?.status ?? "DRAFT") : "DRAFT");
  const [groupIds, setGroupIds] = useState<string[]>(mode === "edit" ? (initial?.groupIds ?? []) : []);

  // Gallery state
  const [images, setImages] = useState<ManagedMerchImage[]>(mode === "edit" ? (initial?.images ?? []) : []);
  const [altDrafts, setAltDrafts] = useState<Record<string, string>>(() =>
    mode === "edit" ? Object.fromEntries((initial?.images ?? []).map((img) => [img.id, img.altText ?? ""])) : {},
  );
  const [stagedImages, setStagedImages] = useState<StagedImage[]>([]);
  const [imagePending, setImagePending] = useState(false);

  // Create-mode initial variants (prázdná výchozí pole)
  const [initialVariants, setInitialVariants] = useState<InitialVariantDraft[]>([
    {
      localId: "v-1",
      color: "",
      size: "",
      sku: "",
      stock: "",
    },
  ]);

  // Edit-mode variants management
  const [variants, setVariants] = useState<ManagedMerchVariant[]>(initial?.variants ?? []);
  const [variantDraft, setVariantDraft] = useState<VariantEditDraft | null>(null);
  const [matrixOpen, setMatrixOpen] = useState(false);
  const [matrixColors, setMatrixColors] = useState<string[]>(["bílá", "černá"]);
  const [matrixSizes, setMatrixSizes] = useState<string[]>(["XS", "S", "M", "L", "XL", "XXL"]);
  const [matrixStock, setMatrixStock] = useState("5");
  const [deleteVariantTarget, setDeleteVariantTarget] = useState<ManagedMerchVariant | null>(null);

  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const urls = stagedUrlsRef.current;
    return () => {
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
    };
  }, []);

  async function parseApi(response: Response) {
    const body = (await response.json().catch(() => null)) as
      | { data?: unknown; error?: { message: string } }
      | null;
    if (!response.ok) {
      throw new Error(body?.error?.message ?? "Požadavek se nezdařil.");
    }
    return body;
  }

  async function refreshProduct() {
    if (!initial?.id) {
      return;
    }
    const response = await fetch(`/api/v1/merch/admin/products/${initial.id}`);
    const body = (await response.json().catch(() => null)) as {
      data?: {
        images?: ManagedMerchImage[];
        variants?: ManagedMerchVariant[];
        name?: string;
        description?: string;
        creditPrice?: number;
        status?: MerchProductStatus;
        groupIds?: string[];
      };
    } | null;
    if (body?.data) {
      if (Array.isArray(body.data.images)) {
        setImages(body.data.images);
        setAltDrafts(Object.fromEntries(body.data.images.map((img) => [img.id, img.altText ?? ""])));
      }
      if (Array.isArray(body.data.variants)) {
        setVariants(body.data.variants);
      }
    }
    router.refresh();
  }

  async function handleFilesSelected(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) {
      return;
    }
    const files = Array.from(fileList);
    setError(null);
    setNotice(null);

    if (mode === "create") {
      const next: StagedImage[] = [];
      for (const file of files) {
        const lower = file.name.toLowerCase();
        if (!lower.endsWith(".jpg") && !lower.endsWith(".jpeg") && !lower.endsWith(".png") && !lower.endsWith(".webp")) {
          setError("Povolené jsou pouze obrázky JPEG, PNG nebo WebP (bez SVG).");
          continue;
        }
        const previewUrl = URL.createObjectURL(file);
        stagedUrlsRef.current.push(previewUrl);
        next.push({
          localId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          file,
          previewUrl,
          altText: "",
        });
      }
      if (next.length > 0) {
        setStagedImages((current) => [...current, ...next]);
      }
      return;
    }

    if (!initial?.id) {
      return;
    }
    setImagePending(true);
    try {
      for (const file of files) {
        const formData = new FormData();
        formData.set("file", file);
        const response = await fetch(`/api/v1/merch/admin/products/${initial.id}/images`, {
          method: "POST",
          body: formData,
        });
        await parseApi(response);
      }
      setNotice(files.length === 1 ? "Obrázek byl nahrán." : `Nahráno obrázků: ${files.length}.`);
      await refreshProduct();
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : "Obrázek se nepodařilo nahrát.");
    } finally {
      setImagePending(false);
    }
  }

  async function reorderExisting(nextIds: string[]) {
    if (!initial?.id) {
      return;
    }
    setImagePending(true);
    setError(null);
    try {
      const response = await fetch(`/api/v1/merch/admin/products/${initial.id}/images`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageIds: nextIds }),
      });
      await parseApi(response);
      await refreshProduct();
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : "Pořadí obrázků se nepodařilo uložit.");
    } finally {
      setImagePending(false);
    }
  }

  async function setPrimaryExisting(imageId: string) {
    if (!initial?.id) {
      return;
    }
    setImagePending(true);
    setError(null);
    try {
      const response = await fetch(`/api/v1/merch/admin/products/${initial.id}/images`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ primaryImageId: imageId }),
      });
      await parseApi(response);
      setNotice("Hlavní obrázek byl změněn.");
      await refreshProduct();
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : "Hlavní obrázek se nepodařilo nastavit.");
    } finally {
      setImagePending(false);
    }
  }

  async function saveImageAlt(imageId: string) {
    if (!initial?.id) {
      return;
    }
    setImagePending(true);
    setError(null);
    try {
      const response = await fetch(`/api/v1/merch/admin/products/${initial.id}/images/${imageId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ altText: altDrafts[imageId] ?? "" }),
      });
      await parseApi(response);
      setNotice("Popis obrázku byl uložen.");
      await refreshProduct();
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : "Popis obrázku se nepodařilo uložit.");
    } finally {
      setImagePending(false);
    }
  }

  async function deleteExistingImage(imageId: string) {
    if (!initial?.id) {
      return;
    }
    setImagePending(true);
    setError(null);
    try {
      const response = await fetch(`/api/v1/merch/admin/products/${initial.id}/images/${imageId}`, {
        method: "DELETE",
      });
      await parseApi(response);
      setNotice("Obrázek byl odstraněn.");
      await refreshProduct();
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : "Obrázek se nepodařilo smazat.");
    } finally {
      setImagePending(false);
    }
  }

  function moveStaged(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= stagedImages.length) {
      return;
    }
    setStagedImages((current) => {
      const copy = [...current];
      const [moved] = copy.splice(index, 1);
      if (moved) {
        copy.splice(target, 0, moved);
      }
      return copy;
    });
  }

  function setPrimaryStaged(index: number) {
    if (index <= 0 || index >= stagedImages.length) {
      return;
    }
    setStagedImages((current) => {
      const copy = [...current];
      const [moved] = copy.splice(index, 1);
      return moved ? [moved, ...copy] : copy;
    });
  }

  async function handleSubmit() {
    if (!canManage) {
      return;
    }
    if (!name.trim()) {
      setError("Vyplňte název produktu.");
      return;
    }
    const parsedPrice = creditPrice.trim() === "" ? Number.NaN : Number(creditPrice);
    if (!Number.isInteger(parsedPrice) || parsedPrice < 0) {
      setError("Cena v kreditech musí být celé nezáporné číslo.");
      return;
    }
    const parsedSortOrder = sortOrder.trim() === "" ? undefined : Number(sortOrder);
    if (
      parsedSortOrder !== undefined &&
      (!Number.isInteger(parsedSortOrder) || parsedSortOrder < 0 || parsedSortOrder > 9999)
    ) {
      setError("Pořadí v e-shopu musí být celé číslo od 0 do 9999.");
      return;
    }
    if (mode === "create") {
      for (let index = 0; index < initialVariants.length; index += 1) {
        const row = initialVariants[index]!;
        if (!row.color.trim() || !row.size.trim()) {
          setError(`Vyberte barvu i velikost / objem u varianty ${index + 1}.`);
          return;
        }
        const parsedStock = row.stock.trim() === "" ? 0 : Number(row.stock);
        if (!Number.isInteger(parsedStock) || parsedStock < 0) {
          setError(`Sklad u varianty ${index + 1} musí být celé nezáporné číslo.`);
          return;
        }
      }
    }
    setPending(true);
    setError(null);
    setNotice(null);

    try {
      if (mode === "create") {
        const response = await fetch("/api/v1/merch/admin/products", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            description,
            creditPrice: parsedPrice,
            status,
            sortOrder: parsedSortOrder,
            groupIds,
            initialVariants: initialVariants.map((row) => ({
              color: row.color,
              size: row.size,
              sku: row.sku.trim() || undefined,
              stock: row.stock.trim() === "" ? 0 : Number(row.stock),
              isActive: true,
            })),
          }),
        });
        const created = (await parseApi(response)) as { data?: { id: string } };
        const createdId = created.data?.id;
        if (createdId && stagedImages.length > 0) {
          for (const staged of stagedImages) {
            const formData = new FormData();
            formData.set("file", staged.file);
            if (staged.altText.trim()) {
              formData.set("altText", staged.altText.trim());
            }
            const imgRes = await fetch(`/api/v1/merch/admin/products/${createdId}/images`, {
              method: "POST",
              body: formData,
            });
            await parseApi(imgRes);
          }
        }
        setName("");
        setDescription("");
        setCreditPrice("");
        setSortOrder("");
        setStatus("DRAFT");
        setGroupIds([]);
        setStagedImages([]);
        setInitialVariants([{ localId: `v-${Date.now()}`, color: "", size: "", sku: "", stock: "" }]);
        router.push("/sprava/merch");
        router.refresh();
        return;
      }

      if (!initial?.id) {
        return;
      }
      const response = await fetch(`/api/v1/merch/products/${initial.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description,
          creditPrice: parsedPrice,
          sortOrder: parsedSortOrder,
          status,
          groupIds,
        }),
      });
      await parseApi(response);
      setNotice("Změny produktu byly uloženy.");
      router.refresh();
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : "Produkt se nepodařilo uložit.");
    } finally {
      setPending(false);
    }
  }

  function toggleMatrixValue(list: string[], value: string, setter: (next: string[]) => void) {
    setter(list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  }

  return (
    <form
      autoComplete="off"
      className="flex max-w-[var(--article-max)] flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        void handleSubmit();
      }}
    >
      {error ? (
        <p role="alert" className="rounded-[var(--radius)] border border-[var(--status-danger)] bg-[var(--status-danger-bg)] px-3 py-2 text-[length:14px] text-[var(--status-danger)]">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--status-info-bg)] px-3 py-2 text-[length:14px] text-[var(--status-info)]">
          {notice}
        </p>
      ) : null}

      {/* 1. Základní informace */}
      <section className="flex flex-col gap-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">Základní informace</h2>
          {initial ? (
            <MerchProductStatusBadge status={status} deleted={Boolean(initial.deletedAt)} />
          ) : null}
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="flex flex-col gap-1 text-[length:14px] font-medium">
            Název *
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={!canManage}
              required
            />
          </label>
          <label className="flex flex-col gap-1 text-[length:14px] font-medium">
            Stav
            <select
              className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-[length:14px] text-[var(--text-primary)]"
              value={status}
              disabled={!canManage}
              onChange={(event) => setStatus(event.target.value as MerchProductStatus)}
            >
              <option value="DRAFT">V přípravě</option>
              <option value="ACTIVE">Aktivní</option>
              <option value="ARCHIVED">Archivováno</option>
            </select>
          </label>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="flex flex-col gap-1 text-[length:14px] font-medium">
            Cena v kreditech *
            <Input
              type="number"
              min={0}
              step={1}
              value={creditPrice}
              placeholder="Např. 250"
              onChange={(event) => setCreditPrice(event.target.value)}
              disabled={!canManage}
              required
            />
            <span className="text-[length:12px] font-normal leading-4 text-[var(--text-muted)]">
              Nezáporné celé číslo. Změna ceny neovlivní již vytvořené objednávky.
            </span>
          </label>
          <label className="flex flex-col gap-1 text-[length:14px] font-medium">
            Pořadí v e-shopu
            <Input
              type="number"
              min={0}
              max={9999}
              step={1}
              value={sortOrder}
              placeholder="Automaticky na konec"
              onChange={(event) => setSortOrder(event.target.value)}
              disabled={!canManage}
            />
            <span className="text-[length:12px] font-normal leading-4 text-[var(--text-muted)]">
              Nižší číslo znamená dřívější pozici v katalogu `/merch`. Pořadí lze měnit i šipkami v přehledu.
            </span>
          </label>
        </div>
        <label className="flex flex-col gap-1 text-[length:14px] font-medium">
          Popis
          <Textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            disabled={!canManage}
            rows={4}
          />
        </label>
      </section>

      {/* 2. Obrázky produktu (galerie) */}
      <section className="flex flex-col gap-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">Obrázky produktu (galerie)</h2>
            <p className="mt-1 text-[length:13px] text-[var(--text-muted)]">
              První obrázek v pořadí se zobrazuje jako hlavní náhled v katalogu.
            </p>
          </div>
          {canManage ? (
            <>
              <input
                ref={imageInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                className="sr-only"
                aria-label="Nahrát obrázky produktu"
                onChange={(event) => {
                  void handleFilesSelected(event.target.files);
                  event.target.value = "";
                }}
              />
              <Button
                type="button"
                size="sm"
                variant="default"
                disabled={imagePending || pending}
                onClick={() => imageInputRef.current?.click()}
              >
                <Upload className="size-3.5" aria-hidden />
                {imagePending ? "Nahrávám…" : "Přidat obrázky"}
              </Button>
            </>
          ) : null}
        </div>

        {mode === "create" ? (
          stagedImages.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-[var(--radius)] border border-dashed border-[var(--border)] bg-[var(--surface-muted)] px-4 py-8 text-center">
              <ImageIcon className="size-7 text-[var(--text-muted)]" aria-hidden />
              <p className="text-[length:14px] font-medium text-[var(--text-primary)]">Zatím nejsou vybrány žádné obrázky</p>
              <p className="text-[length:12px] text-[var(--text-muted)]">
                Vybrané obrázky se nahrají automaticky po vytvoření produktu.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {stagedImages.map((img, index) => (
                <div
                  key={img.localId}
                  className="flex flex-col gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-2.5"
                >
                  <div className="relative aspect-[4/3] overflow-hidden rounded-[var(--radius)] bg-[var(--surface-muted)]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img.previewUrl} alt={img.altText || name || "Náhled"} className="h-full w-full object-cover" />
                    {index === 0 ? (
                      <span className="absolute top-2 left-2 rounded-full bg-[var(--brand-primary)] px-2 py-0.5 text-[length:11px] font-semibold text-[var(--brand-primary-foreground)]">
                        Hlavní
                      </span>
                    ) : null}
                  </div>
                  <Input
                    value={img.altText}
                    placeholder="Alternativní popis (volitelný)"
                    aria-label={`Popis obrázku ${index + 1}`}
                    onChange={(event) => {
                      const nextAlt = event.target.value;
                      setStagedImages((current) =>
                        current.map((item) => (item.localId === img.localId ? { ...item, altText: nextAlt } : item)),
                      );
                    }}
                  />
                  <div className="flex flex-wrap items-center gap-1">
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="outline"
                      disabled={index === 0}
                      aria-label="Posunout doleva"
                      onClick={() => moveStaged(index, -1)}
                    >
                      <ArrowLeft className="size-3.5" aria-hidden />
                    </Button>
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="outline"
                      disabled={index === stagedImages.length - 1}
                      aria-label="Posunout doprava"
                      onClick={() => moveStaged(index, 1)}
                    >
                      <ArrowRight className="size-3.5" aria-hidden />
                    </Button>
                    {index > 0 ? (
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() => setPrimaryStaged(index)}
                      >
                        <Star className="size-3" aria-hidden />
                        Hlavní
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      className="ml-auto"
                      onClick={() =>
                        setStagedImages((current) => current.filter((item) => item.localId !== img.localId))
                      }
                    >
                      <Trash2 className="size-3" aria-hidden />
                      Smazat
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : images.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-[var(--radius)] border border-dashed border-[var(--border)] bg-[var(--surface-muted)] px-4 py-8 text-center">
            <ImageIcon className="size-7 text-[var(--text-muted)]" aria-hidden />
            <p className="text-[length:14px] font-medium text-[var(--text-primary)]">Produkt zatím nemá žádné obrázky</p>
            <p className="text-[length:12px] text-[var(--text-muted)]">
              Nahrajte jeden nebo více obrázků produktu v bezpečném formátu JPEG, PNG nebo WebP.
            </p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {images.map((img, index) => (
              <div
                key={img.id}
                className="flex flex-col gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-2.5"
              >
                <div className="relative aspect-[4/3] overflow-hidden rounded-[var(--radius)] bg-[var(--surface-muted)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={img.url}
                    alt={img.altText || name}
                    className="h-full w-full object-cover"
                  />
                  {index === 0 ? (
                    <span className="absolute top-2 left-2 rounded-full bg-[var(--brand-primary)] px-2 py-0.5 text-[length:11px] font-semibold text-[var(--brand-primary-foreground)]">
                      Hlavní
                    </span>
                  ) : null}
                </div>
                <div className="flex gap-1">
                  <Input
                    value={altDrafts[img.id] ?? ""}
                    placeholder="Alternativní popis (alt)"
                    aria-label={`Alternativní popis obrázku ${index + 1}`}
                    disabled={!canManage || imagePending}
                    onChange={(event) =>
                      setAltDrafts((current) => ({ ...current, [img.id]: event.target.value }))
                    }
                  />
                  {canManage ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={imagePending}
                      onClick={() => void saveImageAlt(img.id)}
                    >
                      Uložit
                    </Button>
                  ) : null}
                </div>
                {canManage ? (
                  <div className="flex flex-wrap items-center gap-1">
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="outline"
                      disabled={imagePending || index === 0}
                      aria-label="Posunout doleva"
                      onClick={() => {
                        const copy = images.map((item) => item.id);
                        const [moved] = copy.splice(index, 1);
                        if (moved) {
                          copy.splice(index - 1, 0, moved);
                          void reorderExisting(copy);
                        }
                      }}
                    >
                      <ArrowLeft className="size-3.5" aria-hidden />
                    </Button>
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="outline"
                      disabled={imagePending || index === images.length - 1}
                      aria-label="Posunout doprava"
                      onClick={() => {
                        const copy = images.map((item) => item.id);
                        const [moved] = copy.splice(index, 1);
                        if (moved) {
                          copy.splice(index + 1, 0, moved);
                          void reorderExisting(copy);
                        }
                      }}
                    >
                      <ArrowRight className="size-3.5" aria-hidden />
                    </Button>
                    {index > 0 ? (
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        disabled={imagePending}
                        onClick={() => void setPrimaryExisting(img.id)}
                      >
                        <Star className="size-3" aria-hidden />
                        Nastavit jako hlavní
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      className="ml-auto"
                      disabled={imagePending}
                      onClick={() => void deleteExistingImage(img.id)}
                    >
                      <Trash2 className="size-3" aria-hidden />
                      Smazat
                    </Button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}

        <p className="text-[length:12px] leading-5 text-[var(--text-muted)]">
          Povolené formáty: <strong className="font-medium text-[var(--text-primary)]">JPEG, PNG, WebP</strong> (bez SVG) ·
          Max. velikost souboru: <strong className="font-medium text-[var(--text-primary)]">{maxImageUploadMb} MB</strong> ·
          Doporučený poměr stran <strong className="font-medium text-[var(--text-primary)]">4:3</strong> nebo{" "}
          <strong className="font-medium text-[var(--text-primary)]">1:1</strong> (obrázek se automaticky vystředí bez deformace).
        </p>
      </section>

      {/* 3. Varianty */}
      <section className="flex flex-col gap-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">Varianty</h2>
          {mode === "create" && canManage ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                setInitialVariants((current) => [
                  ...current,
                  {
                    localId: `v-${Date.now()}-${current.length}`,
                    color: "",
                    size: "",
                    sku: "",
                    stock: "",
                  },
                ])
              }
            >
              + Přidat variantu
            </Button>
          ) : null}
          {mode === "edit" && canManage && initial && !initial.deletedAt ? (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setVariantDraft({
                    sku: "",
                    color: MERCH_DEFAULT_COLOR,
                    size: MERCH_DEFAULT_SIZE,
                    stock: "0",
                    isActive: true,
                  })
                }
              >
                + Přidat variantu
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setMatrixOpen((open) => !open)}>
                Dogenerovat chybějící kombinace
              </Button>
            </div>
          ) : null}
        </div>

        {mode === "create" ? (
          <div className="flex flex-col gap-3">
            {initialVariants.map((row, index) => (
              <div
                key={row.localId}
                className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[length:14px] font-semibold text-[var(--text-primary)]">Varianta {index + 1}</p>
                  {initialVariants.length > 1 ? (
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() =>
                        setInitialVariants((current) => current.filter((item) => item.localId !== row.localId))
                      }
                    >
                      Odebrat
                    </Button>
                  ) : null}
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <MerchLabelPicker
                    label="Barva"
                    presets={MERCH_COLOR_PRESETS}
                    value={row.color}
                    allowEmpty
                    onChange={(color) =>
                      setInitialVariants((current) =>
                        current.map((item) => (item.localId === row.localId ? { ...item, color } : item)),
                      )
                    }
                  />
                  <MerchLabelPicker
                    label="Velikost / objem"
                    presets={MERCH_SIZE_PRESETS}
                    value={row.size}
                    allowEmpty
                    onChange={(size) =>
                      setInitialVariants((current) =>
                        current.map((item) => (item.localId === row.localId ? { ...item, size } : item)),
                      )
                    }
                  />
                  <label className="text-[length:14px]">
                    SKU (volitelné — doplní se automaticky)
                    <Input
                      value={row.sku}
                      placeholder="Automaticky podle názvu"
                      onChange={(event) => {
                        const sku = event.target.value;
                        setInitialVariants((current) =>
                          current.map((item) => (item.localId === row.localId ? { ...item, sku } : item)),
                        );
                      }}
                    />
                  </label>
                  <label className="text-[length:14px]">
                    Sklad (ks) *
                    <Input
                      type="number"
                      min={0}
                      step={1}
                      value={row.stock}
                      placeholder="0"
                      onChange={(event) => {
                        const stock = event.target.value;
                        setInitialVariants((current) =>
                          current.map((item) => (item.localId === row.localId ? { ...item, stock } : item)),
                        );
                      }}
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[length:14px]">
                <thead className="bg-[var(--surface-muted)]">
                  <tr>
                    <th className="px-2 py-2">SKU</th>
                    <th className="px-2 py-2">Barva</th>
                    <th className="px-2 py-2">Velikost / objem</th>
                    <th className="px-2 py-2">Sklad</th>
                    <th className="px-2 py-2">Stav</th>
                    {canManage ? <th className="px-2 py-2">Akce</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {variants.map((variant) => (
                    <tr key={variant.id} className="border-t border-[var(--border)]">
                      <td className="px-2 py-2">{variant.sku}</td>
                      <td className="px-2 py-2">{variant.color ?? "—"}</td>
                      <td className="px-2 py-2">{variant.size ?? "—"}</td>
                      <td className="px-2 py-2">{variant.stock}</td>
                      <td className="px-2 py-2">{variant.isActive ? "Aktivní" : "Skrytá"}</td>
                      {canManage ? (
                        <td className="px-2 py-2">
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                setVariantDraft({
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
                              onClick={() => setDeleteVariantTarget(variant)}
                            >
                              Smazat
                            </Button>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {variantDraft && initial ? (
              <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3">
                <h3 className="text-[length:15px] font-semibold">
                  {variantDraft.variantId ? "Upravit variantu" : "Nová varianta"}
                </h3>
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
                      type="number"
                      min={0}
                      step={1}
                      value={variantDraft.stock}
                      onChange={(event) => setVariantDraft({ ...variantDraft, stock: event.target.value })}
                    />
                  </label>
                  <MerchLabelPicker
                    label="Barva"
                    presets={MERCH_COLOR_PRESETS}
                    value={variantDraft.color}
                    onChange={(color) => setVariantDraft({ ...variantDraft, color })}
                  />
                  <MerchLabelPicker
                    label="Velikost / objem"
                    presets={MERCH_SIZE_PRESETS}
                    value={variantDraft.size}
                    onChange={(size) => setVariantDraft({ ...variantDraft, size })}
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
                    Volitelná fotka varianty (JPEG, PNG, WebP)
                    <Input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (!file || !variantDraft.variantId) {
                          return;
                        }
                        const form = new FormData();
                        form.set("file", file);
                        form.set("variantId", variantDraft.variantId);
                        void fetch(`/api/v1/merch/admin/products/${initial.id}/image`, {
                          method: "POST",
                          body: form,
                        })
                          .then(parseApi)
                          .then(() => {
                            setNotice("Fotka varianty byla uložena.");
                            void refreshProduct();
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
                    size="sm"
                    onClick={() => {
                      void fetch(`/api/v1/merch/admin/products/${initial.id}/variants`, {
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
                        .then(parseApi)
                        .then(() => {
                          setVariantDraft(null);
                          setNotice("Varianta byla uložena.");
                          void refreshProduct();
                        })
                        .catch((caught: unknown) =>
                          setError(caught instanceof Error ? caught.message : "Variantu se nepodařilo uložit."),
                        );
                    }}
                  >
                    {variantDraft.variantId ? "Uložit variantu" : "Přidat variantu"}
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setVariantDraft(null)}>
                    Zrušit
                  </Button>
                </div>
              </div>
            ) : null}

            {matrixOpen && initial ? (
              <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3">
                <h3 className="text-[length:15px] font-semibold">Hromadné dogenerování variant</h3>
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
                          onClick={() => toggleMatrixValue(matrixColors, color, setMatrixColors)}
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
                          onClick={() => toggleMatrixValue(matrixSizes, size, setMatrixSizes)}
                        >
                          {size}
                        </Button>
                      ))}
                    </div>
                  </fieldset>
                </div>
                <label className="mt-3 block max-w-xs text-[length:14px]">
                  Sklad u nových variant
                  <Input
                    type="number"
                    min={0}
                    step={1}
                    value={matrixStock}
                    onChange={(event) => setMatrixStock(event.target.value)}
                  />
                </label>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      void fetch(`/api/v1/merch/admin/products/${initial.id}/variants`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          matrix: true,
                          sizes: matrixSizes,
                          colors: matrixColors,
                          stock: Number(matrixStock),
                          skuPrefix: initial.slug,
                        }),
                      })
                        .then(parseApi)
                        .then(() => {
                          setMatrixOpen(false);
                          setNotice("Kombinace variant byly vygenerovány.");
                          void refreshProduct();
                        })
                        .catch((caught: unknown) =>
                          setError(caught instanceof Error ? caught.message : "Varianty se nepodařilo vygenerovat."),
                        );
                    }}
                  >
                    Vygenerovat vybrané kombinace
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setMatrixOpen(false)}>
                    Zavřít
                  </Button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </section>

      {/* 4. Cílová skupina (až dole pod obsahem/parametry produktu) */}
      <AudienceMatrixPicker value={groupIds} onChange={setGroupIds} />

      {/* 5. Akční lišta */}
      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-4">
        {canManage ? (
          <Button type="submit" disabled={pending || imagePending}>
            {pending ? "Ukládám…" : mode === "create" ? "Vytvořit produkt" : "Uložit změny"}
          </Button>
        ) : null}
        <Link href="/sprava/merch" className={buttonVariants({ variant: "outline" })}>
          Zpět na přehled
        </Link>
        {notice ? <span className="text-[length:13px] text-[var(--status-info)]">{notice}</span> : null}
        {error ? <span className="text-[length:13px] text-[var(--status-danger)]">{error}</span> : null}
      </div>

      <Dialog
        open={deleteVariantTarget !== null}
        onOpenChange={(open) => (!open ? setDeleteVariantTarget(null) : undefined)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Smazat variantu?</DialogTitle>
            <DialogDescription>
              {deleteVariantTarget && deleteVariantTarget.orderCount > 0
                ? "Varianta má historické objednávky — zůstane v historii jako skrytá se skladem 0."
                : "Varianta bude trvale odebrána z produktu."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeleteVariantTarget(null)}>
              Zrušit
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                if (!deleteVariantTarget || !initial?.id) {
                  return;
                }
                void fetch(
                  `/api/v1/merch/admin/products/${initial.id}/variants/${deleteVariantTarget.id}`,
                  { method: "DELETE" },
                )
                  .then(parseApi)
                  .then((payload) => {
                    const msg =
                      payload && typeof payload === "object" && "data" in payload && payload.data && typeof payload.data === "object" && "message" in payload.data
                        ? String((payload.data as { message?: string }).message)
                        : "Varianta byla odebrána.";
                    setNotice(msg);
                    setDeleteVariantTarget(null);
                    void refreshProduct();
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
    </form>
  );
}
