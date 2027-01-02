import { describe, expect, it } from "vitest";
import { TEST_USERS } from "@/lib/test-fixtures";
import {
  buildBottomBar,
  buildSearchNavItems,
  buildSidebarNav,
  canAccessSettings,
  flattenNavItems,
} from "@/lib/navigation";
import { MODULE_KEYS } from "@/lib/module-keys";

describe("navigace a moduly", () => {
  it("T2 nevidí Nastavení, T5 ano", () => {
    expect(canAccessSettings(TEST_USERS.T2)).toBe(false);
    expect(canAccessSettings(TEST_USERS.T5)).toBe(true);
    expect(buildSidebarNav(TEST_USERS.T2, MODULE_KEYS).some((item) => item.id === "settings")).toBe(false);
    expect(buildSidebarNav(TEST_USERS.T5, MODULE_KEYS).some((item) => item.id === "settings")).toBe(true);
  });

  it("vypnutý modul zmizí z menu, spodní lišty i hledání", () => {
    const enabled = MODULE_KEYS.filter((key) => key !== "news");
    const nav = buildSidebarNav(TEST_USERS.T1, enabled);
    expect(nav.some((item) => item.moduleKey === "news")).toBe(false);

    const bottom = buildBottomBar(enabled);
    expect(bottom.primary.some((item) => item.moduleKey === "news")).toBe(false);
    expect(bottom.primary).toHaveLength(3);

    const search = buildSearchNavItems(TEST_USERS.T1, enabled);
    expect(search.some((item) => item.href.startsWith("/aktuality"))).toBe(false);
  });

  it("spodní lišta má výchozí čtveřici Domů, Aktuality, Lidé a Více řeší zbytek", () => {
    const bottom = buildBottomBar(MODULE_KEYS);
    expect(bottom.primary.map((item) => item.label)).toEqual(["Domů", "Aktuality", "Lidé"]);
  });

  it("hlavní menu má pořadí Domů až Merch a nové názvy sekcí", () => {
    const nav = buildSidebarNav(TEST_USERS.T5, MODULE_KEYS, [
      { id: "p1", slug: "provozni-rad", title: "Provozní řád" },
    ]);
    expect(nav.slice(0, 8).map((item) => item.label)).toEqual([
      "Domů",
      "Aktuality",
      "Stránky",
      "Dokumenty",
      "Lidé",
      "Docházka",
      "Kalendář",
      "Merch",
    ]);
    expect(nav.find((item) => item.id === "news")?.children).toBeUndefined();
    expect(nav.find((item) => item.id === "pages")?.children?.[0]?.href).toBe("/stranky/provozni-rad");
    expect(nav.find((item) => item.id === "management")?.label).toBe("Správa obsahu");
    expect(nav.find((item) => item.id === "settings")?.label).toBe("Nastavení aplikace");
    expect(flattenNavItems(nav).some((item) => item.href === "/aktuality/povinne")).toBe(false);
  });

  it("vypnutý chatbot není ve výsledcích hledání", () => {
    const enabled = MODULE_KEYS.filter((key) => key !== "chatbot");
    const search = buildSearchNavItems(TEST_USERS.T5, enabled);
    expect(search.some((item) => item.href === "/asistent")).toBe(false);
  });

  it("Správa obsahu odpovídá pořadí stránek bez samostatné Správy anket a Nastavení aplikace neobsahuje duplicity", () => {
    const nav = buildSidebarNav(TEST_USERS.T5, MODULE_KEYS);
    const management = nav.find((item) => item.id === "management")?.children ?? [];
    expect(management.map((item) => item.label)).toEqual([
      "Rychlé odkazy",
      "Aktuality",
      "Povinné čtení",
      "Stránky",
      "Dokumenty",
      "Formuláře",
      "Lidé",
      "Docházka",
      "Kalendář",
      "Merch",
      "Kategorie",
      "Štítky",
      "Statistiky",
    ]);
    expect(management.some((item) => item.href === "/sprava/ankety")).toBe(false);
    expect(management.some((item) => item.href === "/sprava/import")).toBe(false);
    expect(management.at(-1)?.href).toBe("/sprava/statistiky");

    // Statistiky vidí jen ADMIN (USER ani EDITOR ne)
    const userNav = flattenNavItems(buildSidebarNav(TEST_USERS.T1, MODULE_KEYS));
    const editorNav = flattenNavItems(buildSidebarNav(TEST_USERS.T4, MODULE_KEYS));
    expect(userNav.some((item) => item.href === "/sprava/statistiky")).toBe(false);
    expect(editorNav.some((item) => item.href === "/sprava/statistiky")).toBe(false);

    const settings = nav.find((item) => item.id === "settings")?.children ?? [];
    expect(settings.map((item) => item.label)).toEqual([
      "Moduly",
      "Vzhled",
      "Domovská stránka",
      "Povinné čtení",
      "AI Chatbot",
      "Uživatelé a oprávnění",
      "Integrace",
      "Audit a logy",
    ]);
    expect(settings.some((item) => item.href === "/nastaveni/opravneni")).toBe(false);
  });
});
