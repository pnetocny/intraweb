import Link from "next/link";

export function MerchCreditWidget({ balance }: { balance: number }) {
  return (
    <div>
      <h2 className="text-[length:18px] font-semibold text-[var(--text-primary)]">Merch kredit</h2>
      <p className="mt-2 text-[length:28px] font-[650] leading-9 text-[var(--text-primary)]">{balance}</p>
      <p className="mt-1 text-[length:14px] leading-5 text-[var(--text-muted)]">Aktuální zůstatek kreditů z knihy pohybů.</p>
      <Link href="/merch" className="mt-3 inline-block text-[length:14px] text-[var(--brand-primary)] underline-offset-4 hover:underline">
        Otevřít katalog
      </Link>
    </div>
  );
}
