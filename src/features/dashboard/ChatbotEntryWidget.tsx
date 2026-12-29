import Link from "next/link";
import { Bot } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

export function ChatbotEntryWidget() {
  return (
    <div>
      <div className="flex items-center gap-2">
        <Bot className="size-5 text-[var(--brand-primary)]" aria-hidden />
        <h2 className="text-[length:18px] font-semibold leading-[26px] text-[var(--text-primary)]">AI Chatbot</h2>
      </div>
      <p className="mt-2 text-[length:14px] leading-5 text-[var(--text-muted)]">
        Zeptejte se na publikované aktuality a dokumenty ve vaší audience.
      </p>
      <Link href="/asistent" className={`${buttonVariants()} mt-3`}>
        Otevřít asistenta
      </Link>
    </div>
  );
}
