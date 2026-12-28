import Link from "next/link";
import { EmptyState } from "@/components/shared/EmptyState";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-[var(--article-max)] flex-1 flex-col justify-center px-6 py-16">
      <EmptyState
        title="Stránka nebyla nalezena"
        description="Požadovaná stránka neexistuje, nebo k ní nemáte přístup."
        action={
          <Link
            href="/"
            className="text-[length:14px] font-semibold leading-5 text-[var(--brand-primary)] underline-offset-4 hover:underline"
          >
            Zpět na Domů
          </Link>
        }
      />
    </main>
  );
}
