"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { MerchImageCarousel } from "@/features/merch/MerchImageCarousel";
import { compareMerchSizes, payrollConsentLabel, MERCH_CONSENT_TEXT_VERSION } from "@/features/merch/merch-pricing";
import type { MerchProductPublic } from "@/features/merch/merch-catalog";

type CartLine = {
  productId: string;
  variantId: string;
  quantity: number;
};

type Quote = {
  totalCredits: number;
  availableCredits: number;
  creditsSpent: number;
  cashTopUpCzk: number;
  creditToCzkRate: number;
};

function variantLabel(size: string | null, color: string | null): string {
  const parts = [color, size].filter(Boolean);
  return parts.length > 0 ? parts.join(" / ") : "Výchozí varianta";
}

export function MerchShop({
  products,
  initialBalance,
  creditToCzkRate,
  focusSlug,
}: {
  products: MerchProductPublic[];
  initialBalance: number;
  creditToCzkRate: number;
  focusSlug?: string;
}) {
  const visible = focusSlug ? products.filter((product) => product.slug === focusSlug) : products;
  const [cart, setCart] = useState<CartLine[]>([]);
  const [selection, setSelection] = useState<Record<string, { size: string | null; color: string | null }>>({});
  const [quote, setQuote] = useState<Quote>({
    totalCredits: 0,
    availableCredits: initialBalance,
    creditsSpent: 0,
    cashTopUpCzk: 0,
    creditToCzkRate,
  });
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<{ message: string; requestId?: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [clearCartOpen, setClearCartOpen] = useState(false);
  const [dialogConsent, setDialogConsent] = useState(false);
  const router = useRouter();

  const productById = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const displayedQuote =
    cart.length === 0
      ? {
          totalCredits: 0,
          availableCredits: initialBalance,
          creditsSpent: 0,
          cashTopUpCzk: 0,
          creditToCzkRate,
        }
      : quote;

  useEffect(() => {
    if (cart.length === 0) {
      return;
    }
    const controller = new AbortController();
    void fetch("/api/v1/merch/orders/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: cart.map((line) => ({ variantId: line.variantId, quantity: line.quantity })) }),
      signal: controller.signal,
    })
      .then(async (response) => {
        const body = (await response.json()) as { data?: Quote; error?: { message: string; requestId: string } };
        if (!response.ok || !body.data) {
          setError({ message: body.error?.message ?? "Rozpis ceny se nepodařilo načíst.", requestId: body.error?.requestId });
          return;
        }
        setError(null);
        setQuote(body.data);
        setQuoting(false);
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === "AbortError") {
          return;
        }
        setQuoting(false);
        setError({ message: "Rozpis ceny se nepodařilo načíst." });
      });
    return () => controller.abort();
  }, [cart, creditToCzkRate, initialBalance]);

  function selectedVariant(product: MerchProductPublic) {
    const fallback = product.variants.find((variant) => variant.stock > 0) ?? product.variants[0] ?? null;
    const current = selection[product.id] ?? {
      size: fallback?.size ?? null,
      color: fallback?.color ?? null,
    };
    const match = product.variants.find(
      (variant) => (variant.size ?? null) === (current.size ?? null) && (variant.color ?? null) === (current.color ?? null),
    );
    return { current, match: match ?? product.variants[0] ?? null };
  }

  function addToCart(product: MerchProductPublic) {
    const { match } = selectedVariant(product);
    if (!match || match.stock <= 0) {
      return;
    }
    setSuccess(null);
    setQuoting(true);
    setCart((lines) => {
      const existing = lines.find((line) => line.variantId === match.id);
      if (existing) {
        return lines.map((line) =>
          line.variantId === match.id ? { ...line, quantity: line.quantity + 1 } : line,
        );
      }
      return [...lines, { productId: product.id, variantId: match.id, quantity: 1 }];
    });
  }

  async function submitOrder(payrollDeductionConsent: boolean) {
    setPending(true);
    setError(null);
    setSuccess(null);
    try {
      const response = await fetch("/api/v1/merch/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cart.map((line) => ({ variantId: line.variantId, quantity: line.quantity })),
          payrollDeductionConsent,
          expectedCreditsSpent: displayedQuote.creditsSpent,
          expectedCashTopUpCzk: displayedQuote.cashTopUpCzk,
        }),
      });
      const body = (await response.json()) as {
        data?: { orderId: string };
        error?: { message: string; requestId: string; details?: Array<{ field: string; issue: string }> };
      };
      if (response.status === 409 && body.error?.details) {
        const next: Quote = { ...displayedQuote };
        for (const detail of body.error.details) {
          if (detail.field === "totalCredits") next.totalCredits = Number(detail.issue);
          if (detail.field === "availableCredits") next.availableCredits = Number(detail.issue);
          if (detail.field === "creditsSpent") next.creditsSpent = Number(detail.issue);
          if (detail.field === "cashTopUpCzk") next.cashTopUpCzk = Number(detail.issue);
          if (detail.field === "creditToCzkRate") next.creditToCzkRate = Number(detail.issue);
        }
        setQuote(next);
        setConsent(false);
        setDialogConsent(false);
        setConfirmOpen(false);
        setError({
          message: body.error.message,
          requestId: body.error.requestId,
        });
        return;
      }
      if (!response.ok || !body.data) {
        setError({
          message: body.error?.message ?? "Objednávku se nepodařilo odeslat.",
          requestId: body.error?.requestId,
        });
        return;
      }
      setCart([]);
      setConsent(false);
      setDialogConsent(false);
      setConfirmOpen(false);
      setSuccess(`Objednávka ${body.data.orderId} byla potvrzena.`);
      router.refresh();
    } catch {
      setError({ message: "Objednávku se nepodařilo odeslat." });
    } finally {
      setPending(false);
    }
  }

  if (visible.length === 0) {
    return <EmptyState title="Katalog je prázdný" description="Ve vaší audience teď nejsou žádné merch produkty." />;
  }

  const isDetailView = Boolean(focusSlug);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className={isDetailView ? "grid gap-4" : "grid auto-rows-fr gap-4 md:grid-cols-2"}>
        {visible.map((product) => {
          const sizes = ([...new Set(product.variants.map((variant) => variant.size).filter(Boolean))] as string[]).sort(
            compareMerchSizes,
          );
          const colors = [...new Set(product.variants.map((variant) => variant.color).filter(Boolean))] as string[];
          const { current, match } = selectedVariant(product);
          const soldOut = !match || match.stock <= 0;
          const variantSpecificImage =
            match?.imageUrl && match.imageUrl !== product.imageUrl && !product.images.some((img) => img.url === match.imageUrl)
              ? [{ id: `variant-${match.id}`, url: match.imageUrl, altText: `${product.name} — ${variantLabel(match.size, match.color)}`, sortOrder: -1 }]
              : [];
          const galleryImages = [...variantSpecificImage, ...product.images];
          return (
            <article
              key={product.id}
              className="flex h-full flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4"
            >
              <MerchImageCarousel
                images={galleryImages}
                fallbackUrl={match?.imageUrl ?? product.imageUrl}
                productName={product.name}
                href={`/merch/${product.slug}`}
                variant={isDetailView ? "detail" : "card"}
              />
              <div>
                <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">
                  <Link href={`/merch/${product.slug}`} className="hover:underline">
                    {product.name}
                  </Link>
                </h2>
                <p className="mt-1 text-[length:14px] leading-5 text-[var(--text-muted)]">{product.description}</p>
              </div>
              {colors.length > 0 ? (
                <fieldset>
                  <legend className="text-[length:14px] font-medium text-[var(--text-primary)]">Barva</legend>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {colors.map((color) => {
                      const available = product.variants.some(
                        (variant) =>
                          variant.color === color &&
                          (current.size ? variant.size === current.size : true) &&
                          variant.stock > 0,
                      );
                      return (
                        <Button
                          key={color}
                          type="button"
                          size="sm"
                          variant={current.color === color ? "default" : "outline"}
                          disabled={!available}
                          onClick={() =>
                            setSelection((state) => ({
                              ...state,
                              [product.id]: { size: current.size, color },
                            }))
                          }
                        >
                          {available ? color : `${color} · Vyprodáno`}
                        </Button>
                      );
                    })}
                  </div>
                </fieldset>
              ) : null}
              {sizes.length > 0 ? (
                <fieldset>
                  <legend className="text-[length:14px] font-medium text-[var(--text-primary)]">Velikost / objem</legend>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {sizes.map((size) => {
                      const variant = product.variants.find(
                        (item) => item.size === size && (current.color ? item.color === current.color : true),
                      );
                      const available = Boolean(variant && variant.stock > 0);
                      return (
                        <Button
                          key={size}
                          type="button"
                          size="sm"
                          variant={current.size === size ? "default" : "outline"}
                          disabled={!available}
                          onClick={() =>
                            setSelection((state) => ({
                              ...state,
                              [product.id]: { size, color: current.color },
                            }))
                          }
                        >
                          {available ? size : `${size} · Vyprodáno`}
                        </Button>
                      );
                    })}
                  </div>
                </fieldset>
              ) : null}
              <div className="mt-auto flex flex-col gap-2">
                <p className="text-[length:16px] font-semibold text-[var(--text-primary)]">{product.creditPrice} kreditů</p>
                <p className="text-[length:14px] text-[var(--text-muted)]">
                  {match ? `${variantLabel(match.size, match.color)} · skladem ${match.stock} ks` : "Varianta není dostupná"}
                </p>
                <Button type="button" disabled={soldOut} onClick={() => addToCart(product)}>
                  {soldOut ? "Vyprodáno" : "Přidat do košíku"}
                </Button>
              </div>
            </article>
          );
        })}
      </div>
      <aside className="h-fit rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
        <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">Košík</h2>
        {cart.length === 0 ? (
          <p className="mt-2 text-[length:14px] text-[var(--text-muted)]">Košík je prázdný.</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2">
            {cart.map((line) => {
              const product = productById.get(line.productId);
              const variant = product?.variants.find((item) => item.id === line.variantId);
              return (
                <li key={line.variantId} className="text-[length:14px] text-[var(--text-primary)]">
                  {product?.name} · {variantLabel(variant?.size ?? null, variant?.color ?? null)} × {line.quantity}
                </li>
              );
            })}
          </ul>
        )}
        <dl className="mt-4 grid gap-2 text-[length:14px]">
          <div className="flex justify-between gap-3">
            <dt className="text-[var(--text-muted)]">Celkem kreditů</dt>
            <dd>{displayedQuote.totalCredits}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-[var(--text-muted)]">Dostupné kredity</dt>
            <dd>{displayedQuote.availableCredits}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-[var(--text-muted)]">Strženo kreditů</dt>
            <dd>{displayedQuote.creditsSpent}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-[var(--text-muted)]">Doplatek</dt>
            <dd>{displayedQuote.cashTopUpCzk} Kč</dd>
          </div>
        </dl>
        {displayedQuote.cashTopUpCzk > 0 ? (
          <div className="mt-4 rounded-[var(--radius)] border border-[var(--status-warning)] bg-[var(--status-warning-bg)] p-3">
            <label className="flex items-start gap-2 text-[length:14px] leading-5 text-[var(--text-primary)]">
              <Checkbox checked={consent} onChange={(event) => setConsent(event.target.checked)} />
              <span>
                {payrollConsentLabel(displayedQuote.cashTopUpCzk)} Verze textu {MERCH_CONSENT_TEXT_VERSION}.
              </span>
            </label>
            <p className="mt-2 text-[length:12px] leading-4 text-[var(--text-muted)]">
              Platba probíhá srážkou ze mzdy. Pokladna zpracuje doplatek podle exportu, platební brána se nepoužívá.
            </p>
          </div>
        ) : null}
        {error ? (
          <div className="mt-4">
            <ErrorState message={error.message} requestId={error.requestId} />
          </div>
        ) : null}
        {success ? (
          <p className="mt-4 rounded-[var(--radius)] bg-[var(--status-success-bg)] px-3 py-2 text-[length:14px] text-[var(--status-success)]">
            {success}{" "}
            <Link href="/merch/moje-objednavky" className="underline">
              Moje objednávky
            </Link>
          </p>
        ) : null}
        <div className="mt-4 flex flex-col gap-2">
          <Button
            type="button"
            disabled={pending || quoting || cart.length === 0 || (displayedQuote.cashTopUpCzk > 0 && !consent)}
            onClick={() => {
              setDialogConsent(consent);
              setConfirmOpen(true);
            }}
          >
            {pending ? "Odesílám…" : "Odeslat objednávku"}
          </Button>
          {cart.length > 0 ? (
            <Button type="button" variant="outline" onClick={() => setClearCartOpen(true)}>
              Vyprázdnit košík
            </Button>
          ) : null}
        </div>
      </aside>

      <Dialog open={clearCartOpen} onOpenChange={setClearCartOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Vyprázdnit košík</DialogTitle>
            <DialogDescription>Opravdu chcete z košíku odebrat všechny položky?</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setClearCartOpen(false)}>
              Zrušit
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                setCart([]);
                setConsent(false);
                setClearCartOpen(false);
              }}
            >
              Vyprázdnit košík
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Shrnutí objednávky</DialogTitle>
            <DialogDescription>Chcete tuto objednávku závazně odeslat?</DialogDescription>
          </DialogHeader>
          <ul className="flex flex-col gap-2 text-[length:14px] text-[var(--text-primary)]">
            {cart.map((line) => {
              const product = productById.get(line.productId);
              const variant = product?.variants.find((item) => item.id === line.variantId);
              const credits = (product?.creditPrice ?? 0) * line.quantity;
              return (
                <li key={line.variantId}>
                  {product?.name} · {variant?.color ?? "bez barvy"} · {variant?.size ?? "bez velikosti / objemu"} · {line.quantity} ks ·{" "}
                  {credits} kreditů
                </li>
              );
            })}
          </ul>
          <dl className="grid gap-2 text-[length:14px]">
            <div className="flex justify-between gap-3">
              <dt className="text-[var(--text-muted)]">Celkem kredity</dt>
              <dd>{displayedQuote.totalCredits}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-[var(--text-muted)]">Odečteno z vašeho zůstatku</dt>
              <dd>{displayedQuote.creditsSpent}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-[var(--text-muted)]">Doplatek ze mzdy</dt>
              <dd>{displayedQuote.cashTopUpCzk} Kč</dd>
            </div>
          </dl>
          {displayedQuote.cashTopUpCzk > 0 ? (
            <label className="flex items-start gap-2 text-[length:14px] leading-5 text-[var(--text-primary)]">
              <Checkbox checked={dialogConsent} onChange={(event) => setDialogConsent(event.target.checked)} />
              <span>
                {payrollConsentLabel(displayedQuote.cashTopUpCzk)} Verze textu {MERCH_CONSENT_TEXT_VERSION}.
              </span>
            </label>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmOpen(false)}>
              Vrátit se
            </Button>
            <Button
              type="button"
              disabled={pending || quoting || (displayedQuote.cashTopUpCzk > 0 && !dialogConsent)}
              onClick={() => {
                setConsent(dialogConsent);
                void submitOrder(dialogConsent);
              }}
            >
              Závazně objednat
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
