import { prisma } from "@/lib/db";
import { isModuleEnabled } from "@/lib/modules";
import type { GeminiToolDeclaration, GeminiToolHandler } from "@/lib/adapters/gemini";

export type DirectoryLookupSource = {
  title: string;
  href: string;
  kind: "people";
  sourceLabel: "Lidé";
};

export type DirectoryLookupResult = {
  text: string;
  sources: DirectoryLookupSource[];
  matchedUserIds: string[];
};

export type SafeDirectoryPerson = {
  ref: string;
  name: string;
  jobTitle: string | null;
  position: string | null;
  division: string | null;
  divisionCode: string | null;
  team: string | null;
  location: string | null;
  locationCode: string | null;
  managerRef: string | null;
  managerName: string | null;
  emailToken: string;
  phoneToken: string | null;
};

type RawDirectoryUser = {
  id: string;
  name: string;
  firstName: string | null;
  lastName: string | null;
  email: string;
  phone: string | null;
  jobTitle: string | null;
  team: string | null;
  managerId: string | null;
  groups: Array<{
    group: {
      category: string;
      code: string;
      name: string;
    };
  }>;
};

type NormalizedDirectoryUser = RawDirectoryUser & {
  displayName: string;
  position: string | null;
  positionCode: string | null;
  division: string | null;
  divisionCode: string | null;
  location: string | null;
  locationCode: string | null;
};

const USER_DIRECTORY_SELECT = {
  id: true,
  name: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  jobTitle: true,
  team: true,
  managerId: true,
  groups: {
    where: { group: { isActive: true } },
    select: {
      group: {
        select: {
          category: true,
          code: true,
          name: true,
        },
      },
    },
  },
} as const;

const PHONE_EXTRACT_RE =
  /(?<![A-Za-z0-9])(?:\(?\s*(?:\+420|00420)\s*\)?[\s.-]*)?(?:[2-9]\d{2}[\s.-]?\d{3}[\s.-]?\d{3})(?!\d)/g;

const EMAIL_EXTRACT_RE =
  /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?![A-Za-z0-9._%+-])/g;

const CONTACT_LOOKUP_INTENT_RE =
  /(?:ci\s+je|kdo\s+ma|komu\s+patri|kdo\s+je|kdo\s+pouziva|kdo\s+volal|volal|zmeskan|telefon|cislo|mobil|kontakt|e-?mail|mail|linka|hledam|najdi|overit|zjisti)/i;

// Koncovky seřazené od nejdelší; odstraňují se jen tehdy, zůstane-li kořen alespoň 3 znaky.
const CZECH_NAME_SUFFIXES = [
  "ovou",
  "ova",
  "ove",
  "ovi",
  "ou",
  "em",
  "a",
  "e",
  "i",
  "o",
  "u",
  "y",
] as const;

const SHORT_FIRST_NAME_DECLENSION_SUFFIXES = new Set([
  "a",
  "e",
  "i",
  "o",
  "u",
  "y",
  "ou",
  "em",
  "ovi",
]);

const QUERY_SALUTATIONS = new Set([
  "pan",
  "pani",
  "pana",
  "panu",
  "panovi",
  "panem",
  "slecna",
  "slecny",
  "slecnu",
  "slecne",
  "kolega",
  "kolegy",
  "kolegovi",
  "kolegu",
  "kolegyne",
  "kolegyni",
  "ing",
  "mgr",
  "bc",
  "mudr",
  "judr",
  "phdr",
  "rndr",
  "phd",
  "dr",
  "dis",
  "mba",
]);

function stripDiacriticsLower(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

/**
 * Normalizuje české telefonní číslo na 9místný řetězec číslic bez mezer, pomlček, závorek a předvolby +420 / 00420.
 */
export function normalizeCzechPhoneDigits(raw: string | null | undefined): string | null {
  if (!raw) {
    return null;
  }
  const stripped = raw.replace(/[\s().\u00a0-]/g, "");
  let digits = stripped;
  if (digits.startsWith("+420")) {
    digits = digits.slice(4);
  } else if (digits.startsWith("00420")) {
    digits = digits.slice(5);
  } else if (digits.startsWith("420") && digits.length === 12) {
    digits = digits.slice(3);
  }
  if (!/^[2-9]\d{8}$/.test(digits)) {
    return null;
  }
  return digits;
}

export function extractContactIdentifiers(text: string): {
  phones: string[];
  rawPhones: string[];
  emails: string[];
} {
  const phones: string[] = [];
  const rawPhones: string[] = [];
  const seenPhones = new Set<string>();

  for (const match of text.matchAll(PHONE_EXTRACT_RE)) {
    const raw = match[0].trim();
    const normalized = normalizeCzechPhoneDigits(raw);
    if (normalized && !seenPhones.has(normalized)) {
      seenPhones.add(normalized);
      phones.push(normalized);
      rawPhones.push(raw);
    }
  }

  const emails: string[] = [];
  const seenEmails = new Set<string>();
  for (const match of text.matchAll(EMAIL_EXTRACT_RE)) {
    const normalized = match[0].trim().toLowerCase();
    if (!seenEmails.has(normalized)) {
      seenEmails.add(normalized);
      emails.push(normalized);
    }
  }

  return { phones, rawPhones, emails };
}

export function looksLikeContactLookupQuery(text: string): boolean {
  const { phones, emails } = extractContactIdentifiers(text);
  if (phones.length === 0 && emails.length === 0) {
    return false;
  }
  const normalized = stripDiacriticsLower(text);
  if (CONTACT_LOOKUP_INTENT_RE.test(normalized)) {
    return true;
  }
  const remainder = text
    .replace(PHONE_EXTRACT_RE, " ")
    .replace(EMAIL_EXTRACT_RE, " ")
    .replace(/[\s?!.,;:"'()\-–—]+/g, "")
    .trim();
  return remainder.length <= 12;
}

/**
 * Odstraní z českého jména/příjmení (bez diakritiky, malá písmena) běžnou pádovou koncovku,
 * pouze pokud zůstane kořen o délce alespoň 3 znaky.
 */
export function stemCzechNameToken(rawToken: string): string {
  const normalized = stripDiacriticsLower(rawToken).replace(/[^a-z]/g, "");
  if (normalized.length <= 3) {
    return normalized;
  }
  for (const suffix of CZECH_NAME_SUFFIXES) {
    if (normalized.endsWith(suffix) && normalized.length - suffix.length >= 3) {
      return normalized.slice(0, normalized.length - suffix.length);
    }
  }
  return normalized;
}

function collapseCzechFleetingE(stem: string): string {
  if (stem.length >= 5 && /[^aeiouy]e[klmnr]$/.test(stem)) {
    return `${stem.slice(0, -2)}${stem.slice(-1)}`;
  }
  return stem;
}

function tokenizeNormalizedWords(value: string): string[] {
  return stripDiacriticsLower(value)
    .split(/[^a-z0-9]+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2);
}

function matchesSingleNameToken(
  queryToken: string,
  personToken: string,
  allowShortFirstNameDeclension: boolean,
): boolean {
  if (queryToken === personToken) {
    return true;
  }
  const qStem = stemCzechNameToken(queryToken);
  const pStem = stemCzechNameToken(personToken);
  if (qStem.length >= 3 && pStem.length >= 3) {
    if (qStem === pStem || collapseCzechFleetingE(qStem) === collapseCzechFleetingE(pStem)) {
      return true;
    }
  }
  if (
    allowShortFirstNameDeclension &&
    personToken.length === 3 &&
    /[aeiouy]$/.test(personToken) &&
    queryToken.length >= 3 &&
    queryToken.length <= 5 &&
    queryToken.startsWith(personToken.slice(0, 2))
  ) {
    return SHORT_FIRST_NAME_DECLENSION_SUFFIXES.has(queryToken.slice(2));
  }
  return false;
}

export function matchesPersonByNameTokens(
  rawQueryTokens: readonly string[],
  person: { firstName: string | null; lastName: string | null; name: string },
): boolean {
  const queryTokens = rawQueryTokens
    .map((token) => stripDiacriticsLower(token).replace(/[^a-z]/g, ""))
    .filter((token) => token.length >= 2 && !QUERY_SALUTATIONS.has(token));

  if (queryTokens.length === 0 || queryTokens.length > 4) {
    return false;
  }
  if (!queryTokens.some((token) => token.length >= 3)) {
    return false;
  }

  const firstTokens = person.firstName?.trim() ? tokenizeNormalizedWords(person.firstName) : [];
  const lastTokens = person.lastName?.trim() ? tokenizeNormalizedWords(person.lastName) : [];
  const hasSplitName = firstTokens.length > 0 || lastTokens.length > 0;

  const candidateTokens: Array<{ token: string; isFirstName: boolean }> = hasSplitName
    ? [
        ...firstTokens.map((token) => ({ token, isFirstName: true })),
        ...lastTokens.map((token) => ({ token, isFirstName: false })),
      ]
    : tokenizeNormalizedWords(person.name).map((token, index) => ({
        token,
        isFirstName: index === 0,
      }));

  if (candidateTokens.length === 0) {
    return false;
  }

  const usedIndices = new Set<number>();
  for (const queryToken of queryTokens) {
    const matchIndex = candidateTokens.findIndex(
      (entry, idx) =>
        !usedIndices.has(idx) &&
        matchesSingleNameToken(
          queryToken,
          entry.token,
          entry.isFirstName && (queryTokens.length >= 2 || person.firstName !== null),
        ),
    );
    if (matchIndex === -1) {
      return false;
    }
    usedIndices.add(matchIndex);
  }
  return true;
}

function normalizeLocationNeedle(raw: string): string[] {
  const cleaned = stripDiacriticsLower(raw).trim();
  const variants = new Set<string>([cleaned]);
  // Český lokál měst (Praze -> prah, Brně -> brn, Ostravě -> ostrav, Zlíně -> zlin, Přerově -> prerov, Vsetíně -> vsetin)
  const aliases: Array<[RegExp, string]> = [
    [/\bpraz\w*/g, "praha"],
    [/\bbrn\w*/g, "brno"],
    [/\bostrav\w*/g, "ostrava"],
    [/\bzlin\w*/g, "zlin"],
    [/\bolomouc\w*/g, "olomouc"],
    [/\bprerov\w*/g, "prerov"],
    [/\bvsetin\w*/g, "vsetin"],
    [/\bdvor\w*/g, "za dvorem"],
    [/\bzameck\w*/g, "zamecka"],
    [/\bskelet\w*/g, "skelet"],
    [/\bfimu\b/g, "fimu"],
    [/\bflow\b/g, "flow"],
    [/\btic\b/g, "tic"],
  ];
  for (const [pattern, target] of aliases) {
    if (pattern.test(cleaned)) {
      variants.add(target);
    }
  }
  const stem = stemCzechNameToken(cleaned);
  if (stem.length >= 3) {
    variants.add(stem);
  }
  return [...variants].filter((v) => v.length >= 2);
}

function normalizeDivisionNeedle(raw: string): string[] {
  const cleaned = stripDiacriticsLower(raw).trim();
  const compact = cleaned.replace(/[^a-z0-9]/g, "");
  const variants = new Set<string>([cleaned]);
  if (compact) {
    variants.add(compact);
  }
  if (compact === "gs" || cleaned.includes("g&s")) {
    variants.add("gs");
    variants.add("g&s");
  }
  return [...variants].filter((v) => v.length >= 2);
}

function normalizePositionNeedle(raw: string): string[] {
  const cleaned = stripDiacriticsLower(raw).trim();
  const variants = new Set<string>([cleaned]);
  if (/\b(tl|team\s*leader|vedouci|manazer|manager)\b/.test(cleaned)) {
    variants.add("tl");
    variants.add("team_leader");
    variants.add("team leader");
  }
  if (/\b(top\s*management|vedeni|reditel)\b/.test(cleaned)) {
    variants.add("top_management");
    variants.add("topmanagement");
  }
  if (/\b(zamestnan|employee)\b/.test(cleaned)) {
    variants.add("employee");
    variants.add("zamestnanec");
  }
  const stem = stemCzechNameToken(cleaned);
  if (stem.length >= 3) {
    variants.add(stem);
  }
  return [...variants].filter((v) => v.length >= 2);
}

function matchesDivisionFilter(user: NormalizedDirectoryUser, rawFilter?: string): boolean {
  const filter = rawFilter?.trim();
  if (!filter) {
    return true;
  }
  const needles = normalizeDivisionNeedle(filter);
  const haystack = stripDiacriticsLower(
    [user.division, user.divisionCode, user.team].filter(Boolean).join(" "),
  );
  const compactHaystack = haystack.replace(/[^a-z0-9\s]/g, "");
  return needles.some((needle) => haystack.includes(needle) || compactHaystack.includes(needle));
}

function matchesLocationFilter(user: NormalizedDirectoryUser, rawFilter?: string): boolean {
  const filter = rawFilter?.trim();
  if (!filter) {
    return true;
  }
  const needles = normalizeLocationNeedle(filter);
  const haystack = stripDiacriticsLower(
    [user.location, user.locationCode?.replace(/_/g, " ")].filter(Boolean).join(" "),
  );
  return needles.some((needle) => haystack.includes(needle));
}

function matchesPositionFilter(user: NormalizedDirectoryUser, rawFilter?: string): boolean {
  const filter = rawFilter?.trim();
  if (!filter) {
    return true;
  }
  const needles = normalizePositionNeedle(filter);
  const haystack = stripDiacriticsLower(
    [user.position, user.positionCode, user.jobTitle].filter(Boolean).join(" "),
  );
  return needles.some((needle) => haystack.includes(needle));
}

function formatFullName(person: {
  firstName: string | null;
  lastName: string | null;
  name: string;
}): string {
  const first = person.firstName?.trim() ?? "";
  const last = person.lastName?.trim() ?? "";
  if (first && last) {
    return `${first} ${last}`;
  }
  return person.name.trim();
}

function normalizeUsers(rows: ReadonlyArray<RawDirectoryUser>): NormalizedDirectoryUser[] {
  return rows
    .map((user) => {
      const groups = user.groups.map((membership) => membership.group);
      const positionGroup = groups.find((g) => g.category === "position");
      const divisionGroup = groups.find((g) => g.category === "division");
      const locationGroup = groups.find((g) => g.category === "location");
      return {
        ...user,
        displayName: formatFullName(user),
        position: positionGroup?.name ?? null,
        positionCode: positionGroup?.code ?? null,
        division: divisionGroup?.name ?? null,
        divisionCode: divisionGroup?.code ?? null,
        location: locationGroup?.name ?? null,
        locationCode: locationGroup?.code ?? null,
      };
    })
    .sort((left, right) => left.displayName.localeCompare(right.displayName, "cs"));
}

async function loadActiveDirectoryUsers(): Promise<NormalizedDirectoryUser[]> {
  const rows = await prisma.user.findMany({
    where: { isActive: true },
    select: USER_DIRECTORY_SELECT,
  });
  return normalizeUsers(rows);
}

function formatSinglePersonBlock(person: NormalizedDirectoryUser): string {
  const lines: string[] = [];
  const roleLabel = person.jobTitle?.trim() || person.position?.trim() || "";
  if (roleLabel) {
    lines.push(`- Pozice: ${roleLabel}`);
  }
  const orgParts = [person.division?.trim(), person.team?.trim()].filter(Boolean);
  if (orgParts.length > 0) {
    lines.push(`- Oddělení / tým: ${orgParts.join(" · ")}`);
  }
  if (person.location?.trim()) {
    lines.push(`- Lokace: ${person.location.trim()}`);
  }
  if (person.phone?.trim()) {
    lines.push(`- Telefon: ${person.phone.trim()}`);
  }
  lines.push(`- E-mail: ${person.email}`);
  return lines.join("\n");
}

/**
 * Rychlá lokální zkratka výhradně pro čisté reverzní vyhledání telefonu nebo e-mailu
 * (např. „+420 541 100 103“ nebo „Čí je toto telefonní číslo? +420 541 100 103“).
 * Nevolá Gemini API a respektuje ModuleConfig("people") i isActive: true.
 */
export async function tryFastContactLookup(message: string): Promise<DirectoryLookupResult | null> {
  if (!looksLikeContactLookupQuery(message)) {
    return null;
  }

  const peopleEnabled = await isModuleEnabled("people");
  if (!peopleEnabled) {
    return null;
  }

  const { phones, emails } = extractContactIdentifiers(message);
  if (phones.length === 0 && emails.length === 0) {
    return null;
  }

  const phoneSet = new Set(phones);
  const emailSet = new Set(emails);

  const orFilters: Array<Record<string, unknown>> = [];
  if (phones.length > 0) {
    orFilters.push({ phone: { not: null } });
  }
  if (emails.length > 0) {
    orFilters.push({
      OR: emails.map((email) => ({
        email: { equals: email, mode: "insensitive" },
      })),
    });
  }

  const candidates = await prisma.user.findMany({
    where: {
      isActive: true,
      OR: orFilters,
    },
    select: USER_DIRECTORY_SELECT,
  });

  const matched = normalizeUsers(candidates).filter((candidate) => {
    const emailMatch = emailSet.has(candidate.email.trim().toLowerCase());
    const normalizedPhone = normalizeCzechPhoneDigits(candidate.phone);
    const phoneMatch = normalizedPhone !== null && phoneSet.has(normalizedPhone);
    return emailMatch || phoneMatch;
  });

  if (matched.length === 0) {
    return null;
  }

  const sources: DirectoryLookupSource[] = matched.map((person) => ({
    title: `Lidé — ${person.displayName}`,
    href: `/lide?q=${encodeURIComponent(person.email)}`,
    kind: "people",
    sourceLabel: "Lidé",
  }));

  let text: string;
  if (matched.length === 1) {
    const person = matched[0]!;
    const intro =
      phones.length > 0 && person.phone
        ? `Telefonní číslo ${person.phone.trim()} patří v adresáři Lidé: ${person.displayName}.`
        : `Kontakt ${person.email} patří v adresáři Lidé: ${person.displayName}.`;
    text = `${intro}\n\n${formatSinglePersonBlock(person)}`;
  } else {
    const blocks = matched.map(
      (person) => `${person.displayName}\n${formatSinglePersonBlock(person)}`,
    );
    text = `V adresáři Lidé jsem našel více shod (${matched.length}):\n\n${blocks.join("\n\n")}`;
  }

  return {
    text,
    sources,
    matchedUserIds: matched.map((person) => person.id),
  };
}

// Zpětně kompatibilní alias pro stávající volající
export const tryDirectoryLookup = tryFastContactLookup;

export const DIRECTORY_TOOL_DECLARATIONS: GeminiToolDeclaration[] = [
  {
    name: "search_directory",
    description:
      "Vyhledá aktivní zaměstnance v adresáři Lidé podle jména/příjmení (včetně českého skloňování), telefonu, e-mailu nebo filtrů divize, lokace a pozice. Vrací zástupné tokeny [EMAIL_USER_N] a [PHONE_USER_N] místo osobních údajů.",
    parameters: {
      type: "OBJECT",
      properties: {
        query: {
          type: "STRING",
          description:
            "Volitelný dotaz na jméno, příjmení, tým, pozici, telefon nebo e-mail (např. 'Černá', 'Eva Černá', 'Novák', 'Core Platform').",
        },
        division: {
          type: "STRING",
          description: "Volitelný filtr divize (např. 'DID', 'EPA', 'G&S' / 'GS').",
        },
        location: {
          type: "STRING",
          description:
            "Volitelný filtr lokace/pobočky (např. 'Brno', 'Zlín', 'Zlín, Za Dvorem', 'Praha', 'Ostrava', 'Olomouc', 'Přerov', 'Vsetín').",
        },
        position: {
          type: "STRING",
          description:
            "Volitelný filtr role nebo pracovní pozice (např. 'TL', 'TopManagement', 'Zaměstnanec', 'vývojář').",
        },
        limit: {
          type: "INTEGER",
          description: "Maximální počet vrácených osob (1–25, výchozí 15).",
        },
      },
    },
  },
  {
    name: "get_org_relations",
    description:
      "Vyhledá osobu v adresáři Lidé a vrátí její organizační vazby podle skutečných vazeb managerId v databázi: přímé či nepřímé podřízené (subordinates), nadřízeného (manager) nebo kolegy v týmu/oddělení (peers).",
    parameters: {
      type: "OBJECT",
      properties: {
        userQuery: {
          type: "STRING",
          description:
            "Jméno/příjmení osoby (i vyskloňované, např. 'Novák', 'pana Nováka', 'Eva Černá') nebo interní reference [USER_REF_1].",
        },
        direction: {
          type: "STRING",
          description: "Typ organizační vazby.",
          enum: ["subordinates", "manager", "peers"],
        },
        recursive: {
          type: "BOOLEAN",
          description:
            "Pokud je true, vrátí u podřízených celý podřízený strom (všechny úrovně) a u nadřízeného celou cestu vedením nahoru. Výchozí false.",
        },
      },
      required: ["userQuery", "direction"],
    },
  },
  {
    name: "count_directory",
    description:
      "Vrátí přesný počet aktivních zaměstnanců v adresáři Lidé podle volitelných filtrů divize, lokace a pozice (při prázdných filtrech i rozpad podle divizí a lokací).",
    parameters: {
      type: "OBJECT",
      properties: {
        division: {
          type: "STRING",
          description: "Volitelný filtr divize (např. 'DID', 'EPA', 'G&S' / 'GS').",
        },
        location: {
          type: "STRING",
          description: "Volitelný filtr lokace (např. 'Brno', 'Zlín', 'Praha', 'Ostrava').",
        },
        position: {
          type: "STRING",
          description: "Volitelný filtr role/pozice (např. 'TL', 'TopManagement', 'Zaměstnanec').",
        },
      },
    },
  },
];

export type DirectoryToolSession = {
  toolHandler: GeminiToolHandler;
  restoreTokens(text: string): string;
  getCitations(): DirectoryLookupSource[];
  getUsedTools(): string[];
};

const USER_TOKEN_RE = /\[(EMAIL_USER|PHONE_USER|USER_REF)_(\d+)\]/g;

/**
 * Vytvoří per-request relaci pro read-only Prisma nástroje nad adresářem Lidé.
 * Mapovací tabulka [EMAIL_USER_N] / [PHONE_USER_N] / [USER_REF_N] žije výhradně v RAM
 * po dobu jednoho požadavku — do Gemini API nikdy neodejde žádný reálný e-mail ani telefon.
 */
export function createDirectoryToolSession(): DirectoryToolSession {
  let refSeq = 0;
  const userIdToIndex = new Map<string, number>();
  const refToUserId = new Map<string, string>();
  const tokenToValue = new Map<string, string>();
  const touchedPeople = new Map<string, { displayName: string; email: string }>();
  const usedTools: string[] = [];
  let broadDirectoryUsed = false;

  function ensureIndex(user: NormalizedDirectoryUser): number {
    const existing = userIdToIndex.get(user.id);
    if (existing !== undefined) {
      return existing;
    }
    refSeq += 1;
    userIdToIndex.set(user.id, refSeq);
    const ref = `[USER_REF_${refSeq}]`;
    refToUserId.set(ref, user.id);
    tokenToValue.set(ref, user.displayName);
    tokenToValue.set(`[EMAIL_USER_${refSeq}]`, user.email);
    if (user.phone?.trim()) {
      tokenToValue.set(`[PHONE_USER_${refSeq}]`, user.phone.trim());
    }
    return refSeq;
  }

  function serializeForLlm(
    user: NormalizedDirectoryUser,
    byId: ReadonlyMap<string, NormalizedDirectoryUser>,
    recordCitation = true,
  ): SafeDirectoryPerson {
    const idx = ensureIndex(user);
    if (recordCitation) {
      touchedPeople.set(user.id, { displayName: user.displayName, email: user.email });
    }
    const manager = user.managerId ? byId.get(user.managerId) ?? null : null;
    const managerIdx = manager ? ensureIndex(manager) : null;
    return {
      ref: `[USER_REF_${idx}]`,
      name: user.displayName,
      jobTitle: user.jobTitle,
      position: user.position,
      division: user.division,
      divisionCode: user.divisionCode,
      team: user.team,
      location: user.location,
      locationCode: user.locationCode,
      managerRef: managerIdx !== null ? `[USER_REF_${managerIdx}]` : null,
      managerName: manager ? manager.displayName : null,
      emailToken: `[EMAIL_USER_${idx}]`,
      phoneToken: user.phone?.trim() ? `[PHONE_USER_${idx}]` : null,
    };
  }

  function matchUsersByQuery(
    users: ReadonlyArray<NormalizedDirectoryUser>,
    rawQuery: string,
  ): NormalizedDirectoryUser[] {
    const trimmed = rawQuery.trim();
    if (!trimmed) {
      return [...users];
    }

    // Podpora přímé reference [USER_REF_N] z předchozího volání nástroje
    const directUserId = refToUserId.get(trimmed);
    if (directUserId) {
      return users.filter((u) => u.id === directUserId);
    }

    const { phones, emails } = extractContactIdentifiers(trimmed);
    if (phones.length > 0 || emails.length > 0) {
      const phoneSet = new Set(phones);
      const emailSet = new Set(emails);
      return users.filter((u) => {
        const normPhone = normalizeCzechPhoneDigits(u.phone);
        return (
          (normPhone !== null && phoneSet.has(normPhone)) ||
          emailSet.has(u.email.trim().toLowerCase())
        );
      });
    }

    const words = tokenizeNormalizedWords(trimmed);
    const nameMatched = users.filter((u) => matchesPersonByNameTokens(words, u));
    if (nameMatched.length > 0) {
      return nameMatched;
    }

    // Obecnější shoda přes tým / pracovní pozici / název skupiny
    const normalizedNeedle = stripDiacriticsLower(trimmed);
    const needleStem = stemCzechNameToken(trimmed);
    return users.filter((u) => {
      const haystack = stripDiacriticsLower(
        [u.displayName, u.jobTitle, u.team, u.division, u.location, u.position]
          .filter(Boolean)
          .join(" "),
      );
      return (
        haystack.includes(normalizedNeedle) ||
        (needleStem.length >= 3 && haystack.includes(needleStem))
      );
    });
  }

  async function runSearchDirectory(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const enabled = await isModuleEnabled("people");
    if (!enabled) {
      return { enabled: false, error: "Modul Lidé je vypnutý.", totalMatches: 0, users: [] };
    }

    const query = typeof args.query === "string" ? args.query.trim() : "";
    const division = typeof args.division === "string" ? args.division.trim() : "";
    const location = typeof args.location === "string" ? args.location.trim() : "";
    const position = typeof args.position === "string" ? args.position.trim() : "";
    const rawLimit = typeof args.limit === "number" && Number.isFinite(args.limit) ? Math.floor(args.limit) : 15;
    const limit = Math.min(Math.max(rawLimit, 1), 25);

    const allUsers = await loadActiveDirectoryUsers();
    const byId = new Map(allUsers.map((u) => [u.id, u]));

    let filtered = allUsers.filter(
      (u) =>
        matchesDivisionFilter(u, division) &&
        matchesLocationFilter(u, location) &&
        matchesPositionFilter(u, position),
    );
    if (query) {
      filtered = matchUsersByQuery(filtered, query);
    }

    if (filtered.length > 5 || (!query && (division || location || position))) {
      broadDirectoryUsed = true;
    }

    const sliced = filtered.slice(0, limit);
    return {
      enabled: true,
      totalMatches: filtered.length,
      returnedCount: sliced.length,
      users: sliced.map((u) => serializeForLlm(u, byId)),
    };
  }

  async function runGetOrgRelations(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const enabled = await isModuleEnabled("people");
    if (!enabled) {
      return { enabled: false, found: false, error: "Modul Lidé je vypnutý.", related: [] };
    }

    const userQuery = typeof args.userQuery === "string" ? args.userQuery.trim() : "";
    const direction =
      args.direction === "subordinates" || args.direction === "manager" || args.direction === "peers"
        ? args.direction
        : "subordinates";
    const recursive = args.recursive === true;

    if (!userQuery) {
      return { enabled: true, found: false, error: "Chybí parametr userQuery.", related: [] };
    }

    const allUsers = await loadActiveDirectoryUsers();
    const byId = new Map(allUsers.map((u) => [u.id, u]));
    const matchedTargets = matchUsersByQuery(allUsers, userQuery);

    if (matchedTargets.length === 0) {
      return {
        enabled: true,
        found: false,
        direction,
        message: "Zadaná osoba nebyla v adresáři aktivních zaměstnanců nalezena.",
        related: [],
      };
    }

    if (matchedTargets.length > 1) {
      broadDirectoryUsed = true;
      return {
        enabled: true,
        found: false,
        ambiguous: true,
        direction,
        message: "Dotazu odpovídá více aktivních zaměstnanců, je potřeba upřesnit jméno.",
        candidates: matchedTargets.slice(0, 10).map((u) => serializeForLlm(u, byId)),
        related: [],
      };
    }

    const target = matchedTargets[0]!;
    const safeTarget = serializeForLlm(target, byId);
    let relatedUsers: NormalizedDirectoryUser[] = [];
    let relationBasis: string = "managerId";

    if (direction === "manager") {
      const visited = new Set<string>([target.id]);
      let currentManagerId = target.managerId;
      let depth = 0;
      while (currentManagerId && !visited.has(currentManagerId) && depth < 10) {
        const manager = byId.get(currentManagerId);
        if (!manager) {
          break;
        }
        visited.add(manager.id);
        relatedUsers.push(manager);
        if (!recursive) {
          break;
        }
        currentManagerId = manager.managerId;
        depth += 1;
      }
    } else if (direction === "subordinates") {
      const childrenByManager = new Map<string, NormalizedDirectoryUser[]>();
      for (const user of allUsers) {
        if (user.managerId) {
          const list = childrenByManager.get(user.managerId) ?? [];
          list.push(user);
          childrenByManager.set(user.managerId, list);
        }
      }
      const visited = new Set<string>([target.id]);
      const queue: Array<{ id: string; depth: number }> = [{ id: target.id, depth: 0 }];
      while (queue.length > 0) {
        const current = queue.shift()!;
        if (!recursive && current.depth >= 1) {
          continue;
        }
        if (current.depth >= 10) {
          continue;
        }
        for (const child of childrenByManager.get(current.id) ?? []) {
          if (!visited.has(child.id)) {
            visited.add(child.id);
            relatedUsers.push(child);
            if (recursive) {
              queue.push({ id: child.id, depth: current.depth + 1 });
            }
          }
        }
      }
      relatedUsers.sort((left, right) => left.displayName.localeCompare(right.displayName, "cs"));
    } else {
      // direction === "peers": stejný nadřízený, případně stejný tým nebo divize
      if (target.managerId) {
        relatedUsers = allUsers.filter(
          (u) => u.id !== target.id && u.managerId === target.managerId,
        );
        relationBasis = "same_manager";
      }
      if (relatedUsers.length === 0 && target.team?.trim()) {
        const targetTeam = stripDiacriticsLower(target.team.trim());
        relatedUsers = allUsers.filter(
          (u) => u.id !== target.id && u.team && stripDiacriticsLower(u.team.trim()) === targetTeam,
        );
        relationBasis = "same_team";
      }
      if (relatedUsers.length === 0 && target.divisionCode) {
        relatedUsers = allUsers.filter(
          (u) => u.id !== target.id && u.divisionCode === target.divisionCode,
        );
        relationBasis = "same_division";
      }
    }

    if (relatedUsers.length > 4) {
      broadDirectoryUsed = true;
    }

    return {
      enabled: true,
      found: true,
      direction,
      recursive,
      relationBasis,
      user: safeTarget,
      totalRelated: relatedUsers.length,
      related: relatedUsers.slice(0, 25).map((u) => serializeForLlm(u, byId)),
    };
  }

  async function runCountDirectory(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const enabled = await isModuleEnabled("people");
    if (!enabled) {
      return { enabled: false, error: "Modul Lidé je vypnutý.", count: 0 };
    }

    const division = typeof args.division === "string" ? args.division.trim() : "";
    const location = typeof args.location === "string" ? args.location.trim() : "";
    const position = typeof args.position === "string" ? args.position.trim() : "";

    const allUsers = await loadActiveDirectoryUsers();
    const filtered = allUsers.filter(
      (u) =>
        matchesDivisionFilter(u, division) &&
        matchesLocationFilter(u, location) &&
        matchesPositionFilter(u, position),
    );

    broadDirectoryUsed = true;

    const breakdownByDivision: Record<string, number> = {};
    const breakdownByLocation: Record<string, number> = {};
    for (const user of filtered) {
      if (user.division) {
        breakdownByDivision[user.division] = (breakdownByDivision[user.division] ?? 0) + 1;
      }
      if (user.location) {
        breakdownByLocation[user.location] = (breakdownByLocation[user.location] ?? 0) + 1;
      }
    }

    return {
      enabled: true,
      count: filtered.length,
      filtersApplied: {
        division: division || null,
        location: location || null,
        position: position || null,
      },
      breakdownByDivision,
      breakdownByLocation,
    };
  }

  async function execute(name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
    usedTools.push(name);
    switch (name) {
      case "search_directory":
        return runSearchDirectory(args);
      case "get_org_relations":
        return runGetOrgRelations(args);
      case "count_directory":
        return runCountDirectory(args);
      default:
        return { error: `Neznámý nástroj: ${name}` };
    }
  }

  function restoreTokens(text: string): string {
    if (!text || tokenToValue.size === 0) {
      return text;
    }
    return text.replace(USER_TOKEN_RE, (token) => tokenToValue.get(token) ?? token);
  }

  function getCitations(): DirectoryLookupSource[] {
    if (usedTools.length === 0) {
      return [];
    }
    if (broadDirectoryUsed || touchedPeople.size === 0 || touchedPeople.size > 5) {
      return [
        {
          title: "Lidé — adresář kolegů",
          href: "/lide",
          kind: "people",
          sourceLabel: "Lidé",
        },
      ];
    }
    return [...touchedPeople.values()].map((person) => ({
      title: `Lidé — ${person.displayName}`,
      href: `/lide?q=${encodeURIComponent(person.email)}`,
      kind: "people",
      sourceLabel: "Lidé",
    }));
  }

  return {
    toolHandler: {
      declarations: DIRECTORY_TOOL_DECLARATIONS,
      execute,
      maxCalls: 3,
    },
    restoreTokens,
    getCitations,
    getUsedTools: () => [...usedTools],
  };
}
