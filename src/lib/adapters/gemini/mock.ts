import { createHash } from "node:crypto";
import { assertEmbeddingDimensions } from "@/lib/adapters/gemini/dimensions";
import {
  GEMINI_EMBEDDING_DIMENSIONS,
  GEMINI_MOCK_LABEL,
  type GeminiAdapter,
  type GeminiChatInput,
  type GeminiChatResult,
  type GeminiToolHandler,
} from "@/lib/adapters/gemini/types";

function mockVectorFromText(text: string): number[] {
  const values: number[] = [];
  let seed = text;
  while (values.length < GEMINI_EMBEDDING_DIMENSIONS) {
    const digest = createHash("sha256").update(seed).digest();
    for (let index = 0; index < digest.length && values.length < GEMINI_EMBEDDING_DIMENSIONS; index += 1) {
      values.push((digest[index]! / 255) * 2 - 1);
    }
    seed = digest.toString("hex");
  }
  return assertEmbeddingDimensions(values, "mock embedding");
}

function excerpt(text: string, max = 280): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= max) {
    return normalized;
  }
  return `${normalized.slice(0, max - 1).trimEnd()}…`;
}

export function buildMockChatAnswer(input: GeminiChatInput): string {
  if (input.contextChunks.length === 0) {
    return [
      GEMINI_MOCK_LABEL,
      "",
      "V dostupných firemních podkladech jsem tuto informaci nenašel.",
    ].join("\n");
  }

  const lines = [
    GEMINI_MOCK_LABEL,
    "",
    "Na základě nalezených oprávněných podkladů:",
    "",
  ];
  for (const chunk of input.contextChunks) {
    const label = chunk.sourceLabel ? `${chunk.sourceLabel}: ${chunk.title}` : chunk.title;
    lines.push(`• ${label}: ${excerpt(chunk.content)}`);
  }
  return lines.join("\n");
}

type MockToolUser = {
  ref?: string;
  name?: string;
  jobTitle?: string | null;
  position?: string | null;
  division?: string | null;
  team?: string | null;
  location?: string | null;
  emailToken?: string | null;
  phoneToken?: string | null;
};

function stripDiacriticsLower(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

function detectDivisionFilter(normalized: string): string | undefined {
  if (/\bdid\b/.test(normalized)) {
    return "DID";
  }
  if (/\bepa\b/.test(normalized)) {
    return "EPA";
  }
  if (/\bg\s*&\s*s\b|\bgs\b/.test(normalized)) {
    return "GS";
  }
  return undefined;
}

function detectLocationFilter(normalized: string): string | undefined {
  const pairs: Array<[RegExp, string]> = [
    [/\bbrn[eoěa]\b|\bfimu\b/, "Brno"],
    [/\bostrav\w*|\bskelet\b/, "Ostrava"],
    [/\bprah\w*|\bpraz\w*|\bflow\b/, "Praha"],
    [/\bza\s+dvorem\b/, "Zlín, Za Dvorem"],
    [/\bzameck\w*/, "Zlín, Zámecká"],
    [/\btic\b/, "Zlín, TIC"],
    [/\bzlin\w*/, "Zlín"],
    [/\bolomouc\w*/, "Olomouc"],
    [/\bprerov\w*/, "Přerov"],
    [/\bvsetin\w*/, "Vsetín"],
  ];
  for (const [pattern, label] of pairs) {
    if (pattern.test(normalized)) {
      return label;
    }
  }
  return undefined;
}

function detectPositionFilter(normalized: string): string | undefined {
  if (/\btop\s*management\b/.test(normalized)) {
    return "TopManagement";
  }
  if (/\bteam\s*leader|\btl\b/.test(normalized)) {
    return "TL";
  }
  return undefined;
}

const MOCK_STOP_WORDS = new Set([
  "a",
  "ale",
  "co",
  "dela",
  "email",
  "e",
  "mail",
  "jak",
  "jaka",
  "jake",
  "jaky",
  "je",
  "jeho",
  "jeji",
  "jsou",
  "k",
  "kde",
  "kdo",
  "kolega",
  "kolegovi",
  "kolegove",
  "kolegu",
  "kolegy",
  "kolegyne",
  "kolegyni",
  "kolik",
  "kontakt",
  "lidi",
  "lide",
  "ma",
  "mame",
  "mi",
  "na",
  "nadrizena",
  "nadrizene",
  "nadrizeneho",
  "nadrizeny",
  "nas",
  "o",
  "od",
  "pan",
  "pana",
  "pani",
  "panovi",
  "panu",
  "podrizena",
  "podrizene",
  "podrizeni",
  "podrizeny",
  "podrizenych",
  "pozice",
  "pracuje",
  "pracuji",
  "pro",
  "prosim",
  "se",
  "sedi",
  "sef",
  "sefa",
  "sefem",
  "telefon",
  "tym",
  "tymu",
  "u",
  "v",
  "ve",
  "vsechny",
  "vypis",
  "zamestnancu",
  "zamestnanci",
]);

function extractMockPersonQuery(rawQuery: string): string {
  const cleaned = stripDiacriticsLower(rawQuery).replace(/\be-mail\w*/g, "email");
  const tokens = cleaned
    .split(/[^a-z]+/)
    .filter((token) => token.length >= 2 && !MOCK_STOP_WORDS.has(token));
  return tokens.slice(0, 3).join(" ");
}

function formatMockPersonLine(u: MockToolUser): string {
  const details: string[] = [];
  if (u.jobTitle || u.position) {
    details.push(u.jobTitle ?? u.position ?? "");
  }
  const org = [u.division, u.team].filter(Boolean).join(" · ");
  if (org) {
    details.push(org);
  }
  if (u.location) {
    details.push(u.location);
  }
  if (u.phoneToken) {
    details.push(`tel. ${u.phoneToken}`);
  }
  if (u.emailToken) {
    details.push(u.emailToken);
  }
  return `- ${u.name ?? "Zaměstnanec"}${details.length > 0 ? ` (${details.join(", ")})` : ""}`;
}

async function routeMockDirectoryTool(
  lastUserText: string,
  tools: GeminiToolHandler,
): Promise<GeminiChatResult | null> {
  const normalized = stripDiacriticsLower(lastUserText);
  const division = detectDivisionFilter(normalized);
  const location = detectLocationFilter(normalized);
  const position = detectPositionFilter(normalized);

  // 1. Organizační vazby (podřízení / nadřízený / kolegové)
  const isSubordinates = /\bpodrizen\w*/.test(normalized);
  const isManager = /\bnadrizen\w*|\bsef\w*/.test(normalized);
  const isPeers = /\bkolegov\w*|\bstejnem\s+(?:tymu|oddeleni)/.test(normalized);

  if (isSubordinates || isManager || isPeers) {
    const userQuery = extractMockPersonQuery(lastUserText);
    if (!userQuery) {
      return null;
    }
    const direction = isSubordinates ? "subordinates" : isManager ? "manager" : "peers";
    const recursive = /\bvsechny\b|\bneprim\w*|\bcel[ey]\s+strom/.test(normalized);
    const out = await tools.execute("get_org_relations", { userQuery, direction, recursive });
    if (out.enabled === false) {
      return null;
    }
    if (out.found !== true) {
      const candidates = Array.isArray(out.candidates) ? (out.candidates as MockToolUser[]) : [];
      if (out.ambiguous === true && candidates.length > 0) {
        return {
          text: [
            `Našel jsem více osob, upřesni prosím jméno:`,
            "",
            ...candidates.map(formatMockPersonLine),
          ].join("\n"),
          usage: { promptTokens: null, completionTokens: null },
          usedChunkIds: [],
          usedTools: ["get_org_relations"],
          notFound: false,
        };
      }
      return null;
    }
    const target = out.user as MockToolUser | undefined;
    const related = Array.isArray(out.related) ? (out.related as MockToolUser[]) : [];
    const header =
      direction === "subordinates"
        ? related.length > 0
          ? `Podřízení uživatele ${target?.name ?? userQuery} (${related.length}):`
          : `${target?.name ?? userQuery} nemá v adresáři Lidé žádné evidované aktivní podřízené.`
        : direction === "manager"
          ? related.length > 0
            ? `Nadřízený uživatele ${target?.name ?? userQuery}:`
            : `${target?.name ?? userQuery} nemá v adresáři Lidé uvedeného nadřízeného.`
          : related.length > 0
            ? `Kolegové uživatele ${target?.name ?? userQuery} (${related.length}):`
            : `${target?.name ?? userQuery} nemá v adresáři Lidé evidované kolegy.`;
    return {
      text: related.length > 0 ? [header, "", ...related.map(formatMockPersonLine)].join("\n") : header,
      usage: { promptTokens: null, completionTokens: null },
      usedChunkIds: [],
      usedTools: ["get_org_relations"],
      notFound: false,
    };
  }

  // 2. Počet zaměstnanců (count_directory)
  if (/\bkolik\b/.test(normalized) && /\b(lidi|lide|zamestnanc\w*|koleg\w*|clenu|pracuj\w*)\b/.test(normalized)) {
    const out = await tools.execute("count_directory", {
      ...(division ? { division } : {}),
      ...(location ? { location } : {}),
      ...(position ? { position } : {}),
    });
    if (out.enabled === false) {
      return null;
    }
    const count = typeof out.count === "number" ? out.count : 0;
    const scopeParts = [
      division ? `v divizi ${division}` : null,
      location ? `v lokaci ${location}` : null,
      position ? `v roli ${position}` : null,
    ].filter(Boolean);
    const scope = scopeParts.length > 0 ? ` ${scopeParts.join(", ")}` : "";
    return {
      text: `V adresáři Lidé je${scope} celkem ${count} aktivních zaměstnanců.`,
      usage: { promptTokens: null, completionTokens: null },
      usedChunkIds: [],
      usedTools: ["count_directory"],
      notFound: false,
    };
  }

  // 3. Vyhledávání podle lokace / divize / pozice nebo jména osoby
  const isPeopleFilterQuery =
    Boolean(division || location || position) &&
    /\b(kdo|vypis|seznam|lidi|lide|zamestnanc\w*|koleg\w*|pracuj\w*|sedi)\b/.test(normalized);

  const isPersonLookupQuery =
    /(?:pracuj\w*\s+u\s+nas|jaky\s+ma\s+(?:e-?mail|mail|telefon|kontakt)|(?:kontakt|telefon|e-?mail|mail)\s+na\b|(?:^|\s)(?:pan|pani|pana|kolega|kolegyne)\s+)/.test(
      normalized,
    );

  if (isPeopleFilterQuery || isPersonLookupQuery) {
    const query = isPersonLookupQuery ? extractMockPersonQuery(lastUserText) : "";
    const out = await tools.execute("search_directory", {
      ...(query ? { query } : {}),
      ...(division ? { division } : {}),
      ...(location ? { location } : {}),
      ...(position ? { position } : {}),
    });
    if (out.enabled === false) {
      return null;
    }
    const users = Array.isArray(out.users) ? (out.users as MockToolUser[]) : [];
    if (users.length === 0) {
      return null;
    }
    if (users.length === 1) {
      const person = users[0]!;
      return {
        text: [`Ano, ${person.name} u nás pracuje:`, "", formatMockPersonLine(person)].join("\n"),
        usage: { promptTokens: null, completionTokens: null },
        usedChunkIds: [],
        usedTools: ["search_directory"],
        notFound: false,
      };
    }
    return {
      text: [
        `V adresáři Lidé jsem našel ${users.length} aktivních zaměstnanců:`,
        "",
        ...users.map(formatMockPersonLine),
      ].join("\n"),
      usage: { promptTokens: null, completionTokens: null },
      usedChunkIds: [],
      usedTools: ["search_directory"],
      notFound: false,
    };
  }

  return null;
}

export const mockGeminiAdapter: GeminiAdapter = {
  async embed(texts) {
    return texts.map((text) => mockVectorFromText(text));
  },
  async chat(input): Promise<GeminiChatResult> {
    if (input.tools && input.tools.declarations.length > 0) {
      const lastUser = [...input.messages].reverse().find((m) => m.role === "user");
      if (lastUser) {
        const routed = await routeMockDirectoryTool(lastUser.content, input.tools);
        if (routed) {
          return routed;
        }
      }
    }

    const notFound = input.contextChunks.length === 0;
    return {
      text: buildMockChatAnswer(input),
      usage: { promptTokens: null, completionTokens: null },
      usedChunkIds: notFound ? [] : input.contextChunks.map((chunk) => chunk.chunkId),
      usedTools: [],
      notFound,
    };
  },
};
