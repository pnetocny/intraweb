"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const SETTINGS_LABELS: Record<string, string> = {
  "/nastaveni/moduly": "Moduly",
  "/nastaveni/domov": "Domovská stránka",
  "/nastaveni/uzivatele": "Uživatelé a skupiny",
  "/nastaveni/opravneni": "Oprávnění editorů",
  "/nastaveni/vzhled": "Vzhled",
  "/nastaveni/rychle-odkazy": "Rychlé odkazy",
  "/nastaveni/integrace": "Integrace",
  "/nastaveni/audit": "Audit",
  "/nastaveni/stitky": "Štítky",
  "/nastaveni/povinne-cteni": "Povinné čtení",
};

const MANAGEMENT_LABELS: Record<string, string> = {
  "/sprava/aktuality": "Aktuality",
  "/sprava/ankety": "Ankety",
  "/sprava/dokumenty": "Dokumenty",
  "/sprava/lide": "Lidé",
  "/sprava/merch": "Merch",
  "/sprava/dochazka": "Docházka",
  "/sprava/kalendar": "Kalendář",
  "/sprava/stranky": "Stránky",
  "/sprava/formulare": "Formuláře",
  "/sprava/povinne-cteni": "Povinné čtení",
  "/sprava/kategorie": "Kategorie",
  "/sprava/stitky": "Štítky",
};

function sectionFor(pathname: string): { section: string; href: string; page: string } | null {
  if (pathname === "/nastaveni" || pathname.startsWith("/nastaveni/")) {
    const match = Object.keys(SETTINGS_LABELS).find((href) => pathname === href || pathname.startsWith(`${href}/`));
    return {
      section: "Nastavení aplikace",
      href: "/nastaveni/moduly",
      page: match ? SETTINGS_LABELS[match] ?? "Nastavení aplikace" : "Nastavení aplikace",
    };
  }
  if (pathname === "/sprava" || pathname.startsWith("/sprava/")) {
    const match = Object.keys(MANAGEMENT_LABELS).find((href) => pathname === href || pathname.startsWith(`${href}/`));
    return {
      section: "Správa obsahu",
      href: match ?? "/sprava/aktuality",
      page: match ? MANAGEMENT_LABELS[match] ?? "Správa obsahu" : "Správa obsahu",
    };
  }
  return null;
}

export function SectionBreadcrumb() {
  const pathname = usePathname();
  const section = sectionFor(pathname);
  if (!section) {
    return null;
  }
  return (
    <nav aria-label="Drobečková navigace" className="mb-4 text-[length:13px] leading-5 text-[var(--text-muted)]">
      <ol className="flex flex-wrap items-center gap-1">
        <li>
          <Link href={section.href} className="font-medium text-[var(--brand-primary)] underline-offset-4 hover:underline">
            {section.section}
          </Link>
        </li>
        {section.page !== section.section ? (
          <>
            <li aria-hidden>/</li>
            <li className="text-[var(--text-primary)]">{section.page}</li>
          </>
        ) : null}
      </ol>
    </nav>
  );
}
