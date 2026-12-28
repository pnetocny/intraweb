import Link from "next/link";
import { Bot } from "lucide-react";

export function ChatbotFab() {
  return (
    <Link
      href="/asistent"
      className="fixed right-4 z-30 flex size-12 items-center justify-center rounded-full bg-[var(--brand-accent)] text-[var(--brand-accent-foreground)] shadow-md bottom-[calc(var(--bottombar-height)+16px)] md:bottom-6"
      aria-label="Otevřít AI chatbota"
    >
      <Bot className="size-6" aria-hidden />
    </Link>
  );
}
