import { EMPTY_BLOCKNOTE_BODY, type BlockNoteBlock } from "@/lib/blocknote-content";
import {
  DEFAULT_WORKFLOW_CONFIG,
  type FormFieldDefinition,
  type FormWorkflowConfig,
} from "@/features/forms/form-schema";

type FormBody = {
  blocks: BlockNoteBlock[];
  fields: FormFieldDefinition[];
};

export type FormPresetId = "empty" | "event" | "likert" | "request";

export type FormPreset = {
  id: FormPresetId;
  title: string;
  description: string;
  formTitle: string;
  body: FormBody;
  workflowConfig: FormWorkflowConfig;
};

function field(partial: FormFieldDefinition): FormFieldDefinition {
  return partial;
}

export const FORM_PRESETS: FormPreset[] = [
  {
    id: "empty",
    title: "Prázdný formulář",
    description: "Začněte od nuly a pole si sestavte sami.",
    formTitle: "",
    body: { blocks: EMPTY_BLOCKNOTE_BODY, fields: [] },
    workflowConfig: DEFAULT_WORKFLOW_CONFIG,
  },
  {
    id: "event",
    title: "Zpětná vazba z firemní akce",
    description: "Bodové škály 1–5, sémantický diferenciál organizace a programu a otevřený komentář.",
    formTitle: "Zpětná vazba z firemní akce",
    body: {
      blocks: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Ohodnoťte prosím průběh firemní akce. Formulář je anonymní.", styles: {} }],
        },
      ],
      fields: [
        field({
          id: "celkova-spokojenost",
          type: "rating_scale",
          label: "Celková spokojenost s akcí",
          required: true,
          options: [],
          min: 1,
          max: 5,
          leftLabel: "Velmi nespokojen/a",
          rightLabel: "Velmi spokojen/a",
          displayStyle: "stars",
        }),
        field({
          id: "organizace-program",
          type: "semantic_differential",
          label: "Organizace a program",
          required: true,
          options: [],
          steps: 5,
          pairs: [
            { id: "prehlednost", leftLabel: "Přehledné", rightLabel: "Nepřehledné" },
            { id: "tempo", leftLabel: "Rychlé", rightLabel: "Pomalé" },
            { id: "uzitecnost", leftLabel: "Užitečné", rightLabel: "Zbytečné" },
          ],
        }),
        field({
          id: "komentar",
          type: "textarea",
          label: "Další komentář",
          required: false,
          options: [],
        }),
      ],
    },
    workflowConfig: {
      ...DEFAULT_WORKFLOW_CONFIG,
      isAnonymous: true,
      allowMultipleSubmissions: false,
      confirmationMessage: "Děkujeme za zpětnou vazbu k firemní akci.",
    },
  },
  {
    id: "likert",
    title: "Průzkum spokojenosti (Likert)",
    description: "Sada bodových škál a doporučení kolegům.",
    formTitle: "Průzkum spokojenosti",
    body: {
      blocks: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "U každého tvrzení vyberte míru souhlasu.", styles: {} }],
        },
      ],
      fields: [
        field({
          id: "informovanost",
          type: "rating_scale",
          label: "Mám dostatek informací k práci",
          required: true,
          options: [],
          min: 1,
          max: 5,
          leftLabel: "Rozhodně nesouhlasím",
          rightLabel: "Rozhodně souhlasím",
          displayStyle: "numbers",
        }),
        field({
          id: "spoluprace",
          type: "rating_scale",
          label: "Spolupráce v týmu funguje dobře",
          required: true,
          options: [],
          min: 1,
          max: 5,
          leftLabel: "Rozhodně nesouhlasím",
          rightLabel: "Rozhodně souhlasím",
          displayStyle: "numbers",
        }),
        field({
          id: "nastroje",
          type: "rating_scale",
          label: "Pracovní nástroje mi vyhovují",
          required: true,
          options: [],
          min: 1,
          max: 5,
          leftLabel: "Rozhodně nesouhlasím",
          rightLabel: "Rozhodně souhlasím",
          displayStyle: "numbers",
        }),
        field({
          id: "doporuceni",
          type: "rating_scale",
          label: "Doporučil/a bych firmu jako zaměstnavatele",
          required: true,
          options: [],
          min: 1,
          max: 5,
          leftLabel: "Rozhodně ne",
          rightLabel: "Rozhodně ano",
          displayStyle: "numbers",
        }),
      ],
    },
    workflowConfig: {
      ...DEFAULT_WORKFLOW_CONFIG,
      isAnonymous: true,
      allowMultipleSubmissions: false,
      confirmationMessage: "Děkujeme za účast v průzkumu spokojenosti.",
    },
  },
  {
    id: "request",
    title: "Interní žádost / podnět",
    description: "Kategorie podnětu, priorita, popis a termín.",
    formTitle: "Interní žádost / podnět",
    body: {
      blocks: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Popište žádost nebo podnět. Ozveme se vám s dalším postupem.", styles: {} }],
        },
      ],
      fields: [
        field({
          id: "kategorie",
          type: "select",
          label: "Kategorie podnětu",
          required: true,
          options: ["IT", "HR", "Provoz", "Jiné"],
        }),
        field({
          id: "priorita",
          type: "radio",
          label: "Priorita",
          required: true,
          options: ["Nízká", "Střední", "Vysoká"],
        }),
        field({
          id: "popis",
          type: "textarea",
          label: "Popis",
          required: true,
          options: [],
        }),
        field({
          id: "termin",
          type: "date",
          label: "Požadovaný termín",
          required: false,
          options: [],
        }),
      ],
    },
    workflowConfig: {
      ...DEFAULT_WORKFLOW_CONFIG,
      isAnonymous: false,
      allowMultipleSubmissions: true,
      confirmationMessage: "Žádost jsme přijali a předali k vyřízení.",
    },
  },
];

export function getFormPreset(id: string): FormPreset {
  return FORM_PRESETS.find((preset) => preset.id === id) ?? FORM_PRESETS[0]!;
}
