"use client";

import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { buildSearchQuery } from "@/lib/content-query";
import {
  PEOPLE_DIRECTORY_VIEW_STORAGE_KEY,
  parsePeopleDirectoryView,
  peopleDirectoryViewParam,
  type PeopleDirectoryView,
} from "@/lib/people-directory";

export function PeopleViewToggle({
  defaultView,
  currentView,
}: {
  defaultView: PeopleDirectoryView;
  currentView: PeopleDirectoryView;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    if (searchParams.get("zobrazeni")) {
      return;
    }
    const stored = parsePeopleDirectoryView(window.localStorage.getItem(PEOPLE_DIRECTORY_VIEW_STORAGE_KEY));
    if (!stored || stored === defaultView) {
      return;
    }
    const next = new URLSearchParams(searchParams.toString());
    next.set("zobrazeni", peopleDirectoryViewParam(stored));
    router.replace(`${pathname}?${next.toString()}`);
  }, [defaultView, pathname, router, searchParams]);

  function select(view: PeopleDirectoryView) {
    window.localStorage.setItem(PEOPLE_DIRECTORY_VIEW_STORAGE_KEY, view);
    const next: Record<string, string | undefined> = {};
    searchParams.forEach((value, key) => {
      next[key] = value;
    });
    next.zobrazeni = peopleDirectoryViewParam(view);
    router.push(`${pathname}${buildSearchQuery(next)}`);
  }

  return (
    <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Zobrazení adresáře">
      <Button type="button" size="sm" variant={currentView === "table" ? "default" : "outline"} onClick={() => select("table")}>
        Tabulka
      </Button>
      <Button type="button" size="sm" variant={currentView === "cards" ? "default" : "outline"} onClick={() => select("cards")}>
        Karty
      </Button>
    </div>
  );
}
