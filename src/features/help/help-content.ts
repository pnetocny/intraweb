import type { ModuleKey } from "@/lib/module-keys";
import type { Role } from "@/lib/permissions";

export type HelpRoleScope = "USER" | "EDITOR" | "ADMIN";

export type HelpCard = {
  id: string;
  title: string;
  summary: string;
  points: string[];
  href?: string;
  hrefLabel?: string;
  moduleKey?: ModuleKey;
};

export type HelpFaqItem = {
  id: string;
  question: string;
  answer: string;
  minRole: HelpRoleScope;
  moduleKey?: ModuleKey;
};

export type HelpSection = {
  id: string;
  scope: HelpRoleScope;
  badge: string;
  title: string;
  description: string;
  cards: HelpCard[];
};

const ROLE_LABELS: Record<Role, string> = {
  USER: "Zaměstnanec",
  EDITOR: "Editor",
  ADMIN: "Administrátor",
};

const ROLE_DESCRIPTIONS: Record<Role, string> = {
  USER: "Vidíte kompletní průvodce pro čtenáře a běžné využití intranetu.",
  EDITOR: "Vidíte čtenářskou nápovědu a sekci pro správu obsahu, publikaci, dokumenty a cílení skupin.",
  ADMIN: "Vidíte kompletní nápovědu pro čtenáře, editory i správce aplikace, oprávnění, integrací a auditu.",
};

export function roleDisplayLabel(role: Role): string {
  return ROLE_LABELS[role];
}

export function roleHelpDescription(role: Role): string {
  return ROLE_DESCRIPTIONS[role];
}

function canSeeRoleScope(userRole: Role, scope: HelpRoleScope): boolean {
  if (scope === "USER") {
    return true;
  }
  if (scope === "EDITOR") {
    return userRole === "EDITOR" || userRole === "ADMIN";
  }
  return userRole === "ADMIN";
}

export function buildHelpSectionsForUser(input: {
  role: Role;
  enabledModules: readonly ModuleKey[];
  maxUploadMb: number;
}): {
  sections: HelpSection[];
  faq: HelpFaqItem[];
} {
  const enabled = new Set(input.enabledModules);
  const maxMb = input.maxUploadMb;

  const isModuleAllowed = (moduleKey?: ModuleKey) => !moduleKey || enabled.has(moduleKey);

  const allUserCards: HelpCard[] = [
    {
      id: "user-start",
      title: "Orientace, hledání a vlastní nastavení",
      summary: "Základní ovládání intranetu z počítače i mobilu.",
      points: [
        "Klávesovou zkratkou Ctrl+K otevřete rychlé vyhledávání napříč aktualitami, stránkami, dokumenty, lidmi i navigací.",
        "Na domovské stránce si můžete upravit volitelné widgety a osobní rychlé odkazy; povinné widgety zůstávají vždy viditelné.",
        "V Nastavení účtu si přepnete světlý, tmavý nebo systémový motiv, oznámení a volbu skrytí přečtených aktualit.",
      ],
      href: "/nastaveni-uctu",
      hrefLabel: "Otevřít nastavení účtu",
    },
    {
      id: "user-news",
      title: "Aktuality, povinné čtení a ankety",
      summary: "Firemní novinky, povinná sdělení a rychlé hlasování.",
      moduleKey: "news",
      points: [
        "Aktuality a ankety najdete pohromadě — filtrujte je podle kategorie, štítků, fulltextu nebo rychlých přepínačů „Jen povinné“ a „Jen ankety“. Video zprávy lze přehrát přímo v kartě či detailu.",
        "Povinný článek zobrazí horní lištu a okno s krátkým odpočtem — potvrzení čtení se ukládá pouze za vás osobně. Běžné články si můžete označit jako přečtené.",
        "V anketách (na nástěnce, v aktualitách i u detailu článku) hlasujete jedním kliknutím; podle nastavení ankety anonymně nebo s možností změny hlasu.",
      ],
      href: "/aktuality",
      hrefLabel: "Přejít na aktuality",
    },
    {
      id: "user-pages",
      title: "Statické stránky a rozcestníky",
      summary: "Stálé firemní informace, pobočky, benefity a živé seznamy dokumentů.",
      points: [
        "V sekci Stránky najdete přehled rozcestníků a jejich podstránek (např. benefity, pobočky nebo firemní akce).",
        "U delších stránek pomáhá pravá osnova nadpisů pro rychlý skok na konkrétní část textu.",
        "Stránky mohou obsahovat i dynamický seznam dokumentů (např. směrnice či archiv výročních zpráv), který se aktualizuje živě podle vašich oprávnění.",
      ],
      href: "/stranky",
      hrefLabel: "Otevřít přehled stránek",
    },
    {
      id: "user-documents",
      title: "Dokumenty a formuláře",
      summary: "Směrnice, šablony, vyhledávání, řazení a elektronické formuláře.",
      moduleKey: "documents",
      points: [
        "V knihovně dokumentů můžete vyhledávat bez ohledu na diakritiku (v názvu, popisu, názvu souboru, kategorii i štítcích), filtrovat podle kategorie, typu souboru i více štítků a řadit (Nejnovější, Naposledy upravené, Název A–Z / Z–A, Nejstarší).",
        "Dokumenty PDF a TXT otevřete rovnou v novém okně prohlížeče (Otevřít) nebo stáhnete do počítače; DOCX a XLSX se bezpečně stahují přes autorizované API.",
        "Ve Formulářích můžete vyplňovat dotazníky i žádosti; u anonymních průzkumů se vaše identita k odpovědi neukládá.",
      ],
      href: "/dokumenty",
      hrefLabel: "Otevřít knihovnu dokumentů",
    },
    {
      id: "user-people-work",
      title: "Lidé, docházka a kalendář",
      summary: "Adresář kolegů, přehled směn a firemních událostí.",
      moduleKey: "people",
      points: [
        "V sekci Lidé vyhledáte kontakty kolegů, zařazení do týmů a přehled organizační struktury.",
        "V Docházce vidíte pouze vlastní dnešní a měsíční stav (vedoucí týmů vidí dnešní přehled svého týmu) a v Kalendáři nadcházející firemní akce.",
      ],
      href: "/lide",
      hrefLabel: "Otevřít adresář lidí",
    },
    {
      id: "user-merch",
      title: "Firemní merch a kredity",
      summary: "Objednávky oblečení a doplňků za firemní kredity.",
      moduleKey: "merch",
      points: [
        "Na kartě produktu zvolíte variantu (velikost/barvu/objem) a uvidíte aktuální stav skladu i zůstatek kreditů.",
        "Pokud cena přesahuje vaše kredity, aplikace spočítá doplatek v Kč a vyžádá si váš osobní souhlas se srážkou ze mzdy.",
        "Stav objednávek sledujete v sekci Moje objednávky.",
      ],
      href: "/merch",
      hrefLabel: "Otevřít katalog merche",
    },
    {
      id: "user-chatbot",
      title: "AI Chatbot (Asistent)",
      summary: "Rychlé odpovědi z firemních podkladů i adresáře lidí ve vaší audienci.",
      moduleKey: "chatbot",
      points: [
        "Asistent odpovídá z publikovaných aktualit, dokumentů a statických stránek ve vaší audienci (upřednostňuje aktuálnější podklady a uvádí klikatelné zdroje; formuláře neindexuje).",
        "Umí vyhledávat i ve firemním adresáři lidí (kontakty, role, týmy, pobočky a nadřízené) s ochranou citlivých osobních údajů.",
        "Zprávu odešlete klávesou Enter, nový řádek vložíte pomocí Shift+Enter; hledání můžete zúžit vybranými štítky nebo využít rychlé návrhy dotazů.",
      ],
      href: "/asistent",
      hrefLabel: "Otevřít AI asistenta",
    },
  ];
  const userCards = allUserCards.filter((card) => isModuleAllowed(card.moduleKey));

  const allEditorCards: HelpCard[] = [
    {
      id: "editor-lifecycle",
      title: "Životní cyklus obsahu a vliv na AI asistenta",
      summary: "Jak fungují stavy Koncept, Publikováno, Archivováno a Koš.",
      points: [
        "Koncept: vidí pouze oprávnění správci a editoři; nezobrazuje se čtenářům ani v AI asistentovi.",
        "Publikováno: viditelné pro vybranou cílovou skupinu (audienci) a automaticky zaindexované pro AI asistenta.",
        "Archivováno a Koš: obsah zmizí z knihovny i z indexu AI; z koše lze položku obnovit (trvale maže jen Administrátor). Archivované dokumenty lze volitelně zobrazit na stránkách přes blok Seznam dokumentů.",
      ],
      href: "/sprava/aktuality",
      hrefLabel: "Otevřít správu aktualit",
    },
    {
      id: "editor-audience",
      title: "Cílení obsahu (ABAC skupiny)",
      summary: "Přesné řízení, kdo uvidí článek, dokument, stránku či produkt.",
      points: [
        "Nevyberete-li žádnou skupinu, obsah je dostupný všem aktivním zaměstnancům.",
        "Uvnitř jedné kategorie (Divize / Lokace / Pozice) platí logické NEBO; mezi různými kategoriemi platí logické A.",
        "Stejný filtr automaticky platí i při vyhledávání, v dynamickém bloku Seznam dokumentů, při stahování příloh a v odpovědích AI asistenta.",
      ],
    },
    {
      id: "editor-articles-pages",
      title: "Editor, dynamický Seznam dokumentů a ankety",
      summary: "BlockNote bloky, sjednocená správa aktualit s anketami a rozcestníky.",
      points: [
        "V BlockNote editoru vkládejte nadpisy, callouty, tabulky, zabezpečené obrázky i dynamický blok „+ Seznam dokumentů“ (také přes / v editoru) s filtrem kategorie, závorkovým skládačem štítků („nebo“ uvnitř skupiny, „a současně“ mezi skupinami), řazením, limitem a volbou archivovaných dokumentů.",
        "Ve Správě aktualit spravujete články i ankety (včetně úvodního obrázku anket) na jednom místě — s hromadnou publikací, archivací, změnou kategorie, úpravou štítků a CSV exportem.",
        "Ve Správě stránek tvoříte rozcestníky s hero bannery, sbalujete větve stromu a řadíte pořadí podstránek.",
      ],
      href: "/sprava/stranky",
      hrefLabel: "Otevřít správu stránek",
    },
    {
      id: "editor-documents",
      title: "Správa a nahrávání dokumentů",
      summary: "Limity souborů, hromadné nahrávání a hromadné akce včetně změny kategorie.",
      moduleKey: "documents",
      points: [
        `Povolené formáty jsou PDF, DOCX, XLSX a TXT s maximální velikostí ${maxMb} MB na soubor (max. 5 štítků na dokument).`,
        "Hromadné nahrání přijme až 10 souborů v jedné dávce; po dokončení se fronta automaticky vyprázdní, aby nedošlo ke zdvojení.",
        "Nad vybranými dokumenty lze hromadně publikovat, převést na koncept, archivovat, přesunout do koše, změnit kategorii („Změnit kategorii“), přidat/odebrat štítky i exportovat CSV (RAG index se aktualizuje automaticky).",
      ],
      href: "/sprava/dokumenty",
      hrefLabel: "Otevřít správu dokumentů",
    },
    {
      id: "editor-forms-mandatory",
      title: "Formuláře, povinné čtení, kategorie a štítky",
      summary: "Workflow odpovědí, evidence potvrzení a taxonomie.",
      points: [
        "U formulářů sledujte odpovědi, měňte stav workflow (Nový / Rozpracováno / Vyřešeno / Zamítnuto) a exportujte přehledy do CSV.",
        "V Povinném čtení vidíte stav potvrzení po článcích; u aktualizované verze článku lze vyžádat nové potvrzení.",
        "Sjednocujte duplicitní štítky v sekci Štítky a udržujte přehledný seznam Kategorií.",
      ],
      href: "/sprava/formulare",
      hrefLabel: "Otevřít správu formulářů",
    },
    {
      id: "editor-merch",
      title: "Správa merche a kreditů zaměstnanců",
      summary: "Katalog produktů, galerie obrázků, varianty a hromadný import kreditů.",
      moduleKey: "merch",
      points: [
        "U produktů spravujete více obrázků v galerii, skladové varianty (velikosti, barvy, objemy) a stavy objednávek včetně mzdového CSV exportu.",
        "Kredity zaměstnanců lze upravovat jednotlivě i hromadně importem ze souboru XLSX nebo CSV s přehledným náhledem změn před potvrzením.",
      ],
      href: "/sprava/merch",
      hrefLabel: "Otevřít správu merche",
    },
  ];
  const editorCards = allEditorCards.filter((card) => isModuleAllowed(card.moduleKey));

  const allAdminCards: HelpCard[] = [
    {
      id: "admin-modules-home",
      title: "Moduly, domovská stránka a vzhled",
      summary: "Zapínání sekcí portálu, hero bannery sekcí a firemní barvy.",
      points: [
        "Vypnutý modul okamžitě zmizí z menu, vyhledávání, mobilní lišty, dynamických bloků i API (fail-closed 404).",
        "V nastavení Domovské stránky upravíte hero banner, výchozí globální rozložení widgetů, počet aktualit a odpočet povinného čtení.",
        "V záložce Vzhled měníte korporátní barvy, loga (WCAG AA ve světlém i tmavém motivu) a úvodní hero bannery jednotlivých sekcí intranetu.",
      ],
      href: "/nastaveni/vzhled",
      hrefLabel: "Otevřít nastavení vzhledu",
    },
    {
      id: "admin-users-permissions",
      title: "Uživatelé, skupiny a oprávnění editorů",
      summary: "Role a granulární práva po jednotlivých modulech.",
      points: [
        "Rozlišujte role Zaměstnanec, Editor a Administrátor. Deaktivovaný uživatel má okamžitě odepřený přístup ke všem API.",
        "Editorům přidělujte přesná práva po modulech (Zobrazit, Vytvořit, Upravit, Publikovat, Smazat, Spravovat, Povinné čtení).",
        "Skupiny Divize, Lokace a Pozice slouží pro ABAC cílení a synchronizaci z ADFS.",
      ],
      href: "/nastaveni/uzivatele",
      hrefLabel: "Otevřít správu uživatelů",
    },
    {
      id: "admin-chatbot",
      title: "Nastavení AI chatbota",
      summary: "Vrstvený prompt, uvítací text, rychlé dotazy a ochrana PII.",
      moduleKey: "chatbot",
      points: [
        "V Nastavení chatbota upravíte název asistenta, uvítací zprávu, rychlé návrhy dotazů a firemní doplňkové instrukce bez možnosti oslabit bezpečnostní pravidla.",
        "PII filtr a ABAC pre-filter chrání citlivé osobní údaje i obsah mimo oprávnění uživatele ještě před předáním kontextu modelu.",
      ],
      href: "/nastaveni/chatbot",
      hrefLabel: "Otevřít nastavení chatbota",
    },
    {
      id: "admin-integrations-rag",
      title: "Integrace a provoz RAG indexu",
      summary: "Stav napojení ADFS, Giriton, Kalendář, Slack a Gemini API.",
      points: [
        "Na stránce Integrace vidíte aktivní režim (mock / live / ICS / Google API), čas posledního úspěchu v Europe/Prague a sanitizované chyby.",
        "Reindexaci RAG indexu nad všemi publikovanými články, dokumenty a stránkami lze spustit z API (/api/v1/chatbot/reindex) nebo CLI (npm run rag:reindex).",
      ],
      href: "/nastaveni/integrace",
      hrefLabel: "Otevřít stav integrací",
    },
    {
      id: "admin-analytics",
      title: "Statistiky používání intranetu",
      summary: "Agregované přehledy návštěvnosti, vyhledávání, toků a zdraví obsahu.",
      points: [
        "Ve Správě obsahu → Statistiky (/sprava/statistiky) vidí Administrátor agregovaná data za zvolené období (7, 30, 90 dní nebo rok) a podle typu zařízení.",
        "Přehled ukazuje nejnavštěvovanější stránky, nečtený obsah, toky návštěvníků (odkud → kam), hledané výrazy včetně dotazů bez výsledku, využití AI asistenta a adopci podle divizí a lokací (jen skupiny s alespoň 3 aktivními uživateli).",
        "Data slouží výhradně ke zlepšování intranetu — nikdy se neukládá obsah chatových zpráv ani seznam akcí konkrétních zaměstnanců. Přehled lze exportovat do CSV.",
      ],
      href: "/sprava/statistiky",
      hrefLabel: "Otevřít statistiky",
    },
    {
      id: "admin-audit-retention",
      title: "Auditní log, archivace a trvalé mazání",
      summary: "Důkazní záznamy, retenční lhůty a bezpečné exporty.",
      points: [
        "V Auditu můžete filtrovat operace, stahovat jednotlivé CSV/JSONL exporty nebo kompletní ZIP archiv s SHA-256 manifestem.",
        "Retenční lhůty nastavujete přímo v sekci Audit; trvalé smazání položek z koše (purge) je vyhrazeno výhradně roli Administrátor.",
        "Finančně a důkazně citlivé tabulky (objednávky, kredity, potvrzení čtení, odeslané formuláře) jsou chráněny proti nechtěnému smazání uživatele.",
      ],
      href: "/nastaveni/audit",
      hrefLabel: "Otevřít audit a logy",
    },
  ];
  const adminCards = allAdminCards.filter((card) => isModuleAllowed(card.moduleKey));

  const allSections: HelpSection[] = [
    {
      id: "sekce-uzivatel",
      scope: "USER",
      badge: "Pro všechny uživatele",
      title: "Jak používat intranet",
      description: "Každodenní práce s aktualitami, stránkami, dokumenty, lidmi, merchem a AI asistentem.",
      cards: userCards,
    },
    {
      id: "sekce-editor",
      scope: "EDITOR",
      badge: "Editor a Administrátor",
      title: "Správa obsahu a publikace",
      description: "Tvorba obsahu, dynamický seznam dokumentů, hromadné akce, cílení na skupiny a životní cyklus.",
      cards: editorCards,
    },
    {
      id: "sekce-admin",
      scope: "ADMIN",
      badge: "Pouze Administrátor",
      title: "Správa aplikace a provoz",
      description: "Konfigurace modulů, rolí, oprávnění editorů, vzhledu, chatbota, externích integrací a auditu.",
      cards: adminCards,
    },
  ];

  const allFaq: HelpFaqItem[] = [
    {
      id: "faq-search",
      question: "Proč nevidím některé články, dokumenty nebo stránky, o kterých mluví kolegové?",
      answer:
        "Obsah intranetu může být zacílen na konkrétní divizi, pobočku nebo pozici. Zobrazují se vám pouze publikované položky, které odpovídají vašim skupinám v profilu.",
      minRole: "USER",
    },
    {
      id: "faq-documents-search-sort",
      question: "Jak rychle najdu a seřadím dokumenty v knihovně?",
      answer:
        "Na stránce Dokumenty použijte vyhledávací pole (hledá bez ohledu na diakritiku v názvu, popisu, názvu souboru, kategorii i štítcích), kombinujte filtry kategorie, typu souboru a více štítků a zvolte řazení (Nejnovější, Naposledy upravené, Název A–Z, Název Z–A nebo Nejstarší).",
      minRole: "USER",
      moduleKey: "documents",
    },
    {
      id: "faq-chat-keys",
      question: "Jak v AI chatu vložit nový řádek bez odeslání dotazu?",
      answer:
        "Stiskněte Shift+Enter pro zalomení řádku. Samotný Enter zprávu ihned odešle.",
      minRole: "USER",
      moduleKey: "chatbot",
    },
    {
      id: "faq-chat-sources",
      question: "Z čeho AI asistent čerpá odpovědi a umí najít kontakty kolegů?",
      answer:
        "Asistent odpovídá výhradně z publikovaných aktualit, dokumentů a statických stránek ve vaší audienci a navíc bezpečně vyhledává ve firemním adresáři lidí (kontakty, týmy, pobočky, nadřízení). Koncepty, archiv, koš, formuláře ani citlivé osobní údaje nikdy nepoužívá.",
      minRole: "USER",
      moduleKey: "chatbot",
    },
    {
      id: "faq-doc-list-block",
      question: "Jak vložit na stránku živý seznam dokumentů s kombinací štítků?",
      answer:
        "V BlockNote editoru klikněte v horní liště na „+ Seznam dokumentů“ (nebo napište /). V kartě bloku zvolte kategorii, řazení, limit a případně složte podmínky štítků: uvnitř jedné skupiny platí „nebo“ a mezi skupinami „a současně“ — živý náhled pod skládačem ukáže přesné znění pravidla. Na publikované stránce každý čtenář uvidí jen dokumenty, ke kterým má oprávnění.",
      minRole: "EDITOR",
      moduleKey: "documents",
    },
    {
      id: "faq-bulk-category",
      question: "Lze hromadně zařadit více dokumentů, článků nebo anket do jiné kategorie?",
      answer:
        "Ano. Ve Správě dokumentů i ve Správě aktualit zaškrtněte vybrané položky, v horní liště hromadných akcí vyberte cílovou kategorii a klikněte na „Změnit kategorii“. Změna se zapíše do auditu a u článků i dokumentů automaticky aktualizuje index AI asistenta.",
      minRole: "EDITOR",
    },
    {
      id: "faq-doc-limits",
      question: "Jaké dokumenty a v jaké velikosti lze nahrát?",
      answer: `Podporovány jsou formáty PDF, DOCX, XLSX a TXT do velikosti ${maxMb} MB na jeden soubor. V hromadném nahrání můžete vložit až 10 souborů najednou; po dokončení se fronta automaticky vyprázdní.`,
      minRole: "EDITOR",
      moduleKey: "documents",
    },
    {
      id: "faq-bulk-publish",
      question: "Proč nemohu u vybraných dokumentů nebo článků kliknout na Publikovat?",
      answer:
        "Hromadná i jednotlivá publikace vyžaduje právo „Publikovat“ pro daný modul. Pokud máte jen právo vytvářet nebo upravovat koncepty, požádejte administrátora o rozšíření oprávnění.",
      minRole: "EDITOR",
    },
    {
      id: "faq-admin-purge",
      question: "Jaký je rozdíl mezi přesunem do koše a trvalým smazáním?",
      answer:
        "Přesun do koše položku skryje a odstraní z AI indexu, ale lze ji kdykoli obnovit. Trvalé smazání (purge) může provést pouze Administrátor — nenávratně smaže záznam, přiložené soubory z disku i vazby cílení.",
      minRole: "ADMIN",
    },
  ];

  return {
    sections: allSections.filter((section) => canSeeRoleScope(input.role, section.scope) && section.cards.length > 0),
    faq: allFaq.filter((item) => canSeeRoleScope(input.role, item.minRole) && isModuleAllowed(item.moduleKey)),
  };
}
