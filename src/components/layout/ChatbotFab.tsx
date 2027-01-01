"use client";

import { useState } from "react";
import { Bot } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ChatConversation } from "@/features/chatbot/ChatConversation";

export function ChatbotFab({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        type="button"
        size="icon-lg"
        className="fixed right-4 z-30 hidden size-12 rounded-full bg-[var(--brand-accent)] text-[var(--brand-accent-foreground)] shadow-md md:bottom-6 md:inline-flex"
        aria-label="Otevřít AI chatbota"
        onClick={() => setOpen(true)}
      >
        <Bot className="size-6" aria-hidden />
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="flex w-full flex-col bg-[var(--surface)] sm:max-w-md">
          <SheetHeader>
            <SheetTitle>AI Chatbot</SheetTitle>
          </SheetHeader>
          <div className="flex-1 overflow-hidden px-4 pb-4">
            <ChatConversation compact userId={userId} onNavigateFullPage={() => setOpen(false)} />
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
