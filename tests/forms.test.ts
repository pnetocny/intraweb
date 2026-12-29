import "dotenv/config";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import { parseFormFields, validateSubmissionPayload } from "@/features/forms/form-schema";
import { submitForm } from "@/features/forms/form-service";
import { buildFormSubmissionsCsv, loadFormResults, updateFormSubmissionWorkflow } from "@/features/forms/form-results";
import { replaceAudience } from "@/lib/audience";
import { POST as submitRoute } from "@/app/api/v1/forms/[id]/submit/route";
import { GET as resultsRoute } from "@/app/api/v1/forms/[id]/submissions/route";
import { GET as exportRoute } from "@/app/api/v1/forms/[id]/submissions/export/route";
import { PATCH as workflowRoute } from "@/app/api/v1/forms/[id]/submissions/[submissionId]/route";
import { clearSlackMockEvents, getSlackMockEvents } from "@/lib/adapters/slack";

const authState = vi.hoisted(() => ({ user: null as CurrentUser | null }));

vi.mock("@/lib/current-user", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/current-user")>();
  return {
    ...actual,
    getCurrentUser: async () => authState.user,
  };
});

const TEST_SLUG_PREFIX = "forms-test-";

async function loadIdentity(email: string): Promise<CurrentUser | null> {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { groups: { include: { group: true } }, editorPermissions: true },
  });
  if (!user) {
    return null;
  }
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    isActive: user.isActive,
    groups: user.groups.map((membership) => ({
      category: membership.group.category,
      code: membership.group.code,
      isActive: membership.group.isActive,
    })),
    editorPermissions: user.editorPermissions,
  };
}

async function requireIdentity(email: string): Promise<CurrentUser> {
  const user = await loadIdentity(email);
  if (!user) {
    throw new Error(`Seed identita ${email} chybí. Spusťte prisma db seed.`);
  }
  return user;
}

async function cleanupForms() {
  const forms = await prisma.formDefinition.findMany({
    where: { slug: { startsWith: TEST_SLUG_PREFIX } },
    select: { id: true },
  });
  const ids = forms.map((form) => form.id);
  if (ids.length === 0) {
    return;
  }
  await prisma.notification.deleteMany({ where: { href: { in: ids.map((id) => `/sprava/formulare/${id}/odpovedi`) } } });
  await prisma.contentAudience.deleteMany({ where: { entityType: "FORM", entityId: { in: ids } } });
  await prisma.formDefinition.deleteMany({ where: { id: { in: ids } } });
}

afterEach(async () => {
  authState.user = null;
  await cleanupForms();
});

const ratingField = {
  id: "spokojenost",
  type: "rating_scale" as const,
  label: "Spokojenost",
  required: true,
  options: [],
  min: 1,
  max: 5 as const,
  leftLabel: "Špatné",
  rightLabel: "Výborné",
  displayStyle: "numbers" as const,
};

const semanticField = {
  id: "dojem",
  type: "semantic_differential" as const,
  label: "Dojem",
  required: true,
  options: [],
  steps: 5 as const,
  pairs: [{ id: "tempo", leftLabel: "Rychlé", rightLabel: "Pomalé" }],
};

describe("Validace polí formuláře", () => {
  it("přijme platnou bodovou škálu a sémantický diferenciál", () => {
    expect(parseFormFields([ratingField, semanticField])).not.toBeNull();
  });

  it("odmítne škálu mimo rozsah a diferenciál bez dvojic", () => {
    expect(parseFormFields([{ ...ratingField, max: 6 }])).toBeNull();
    expect(parseFormFields([{ ...semanticField, pairs: [] }])).toBeNull();
    const invalidRating = validateSubmissionPayload([ratingField], { spokojenost: 9 });
    expect(invalidRating.ok).toBe(false);
    const invalidSemantic = validateSubmissionPayload([semanticField], { dojem: { tempo: 8 } });
    expect(invalidSemantic.ok).toBe(false);
  });
});

describe("Odeslání, anonymita, workflow a CSV", () => {
  it("T1 odešle C4 formulář, T3 dostane 404", async () => {
    const t1 = await requireIdentity("t1@intraweb.local");
    const t3 = await requireIdentity("t3@intraweb.local");
    const t5 = await requireIdentity("t5@intraweb.local");
    const form = await prisma.formDefinition.create({
      data: {
        title: "Forms test C4",
        slug: `${TEST_SLUG_PREFIX}c4`,
        status: "PUBLISHED",
        authorId: t5.id,
        body: { blocks: [], fields: [{ id: "text", type: "text", label: "Text", required: true, options: [] }] },
        workflowConfig: {
          isAnonymous: false,
          allowMultipleSubmissions: true,
          confirmationMessage: "Děkujeme.",
          notifyUserIds: [],
          notifySlack: false,
        },
      },
    });
    const did = await prisma.groupDefinition.findFirstOrThrow({ where: { code: "DID" } });
    const zlin = await prisma.groupDefinition.findFirstOrThrow({ where: { code: "ZLIN_ZA_DVOREM" } });
    await replaceAudience("FORM", form.id, [did.id, zlin.id]);

    const t1Result = await submitForm({ user: t1, slug: form.slug, payload: { text: "Ahoj" } });
    expect(t1Result.ok).toBe(true);
    const t3Result = await submitForm({ user: t3, slug: form.slug, payload: { text: "Ne" } });
    expect(t3Result.ok).toBe(false);
    if (!t3Result.ok) {
      expect(t3Result.issue).toBe("not_found");
    }

    authState.user = t3;
    const denied = await submitRoute(new Request(`http://localhost/api/v1/forms/${form.slug}/submit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ payload: { text: "Ne" } }),
    }), { params: Promise.resolve({ id: form.slug }) });
    expect(denied.status).toBe(404);
  });

  it("anonymní režim neprozradí identitu v přehledu ani CSV", async () => {
    const t1 = await requireIdentity("t1@intraweb.local");
    const t5 = await requireIdentity("t5@intraweb.local");
    const form = await prisma.formDefinition.create({
      data: {
        title: "Forms test anonym",
        slug: `${TEST_SLUG_PREFIX}anonym`,
        status: "PUBLISHED",
        authorId: t5.id,
        body: { blocks: [], fields: [ratingField, semanticField] },
        workflowConfig: {
          isAnonymous: true,
          allowMultipleSubmissions: false,
          confirmationMessage: "Děkujeme.",
          notifyUserIds: [],
          notifySlack: false,
        },
      },
    });
    const submitted = await submitForm({
      user: t1,
      slug: form.slug,
      payload: { spokojenost: 4, dojem: { tempo: 2 } },
    });
    expect(submitted.ok).toBe(true);
    const duplicate = await submitForm({
      user: t1,
      slug: form.slug,
      payload: { spokojenost: 5, dojem: { tempo: 1 } },
    });
    expect(duplicate.ok).toBe(false);

    const results = await loadFormResults(t5, form.id);
    expect(results.ok).toBe(true);
    if (!results.ok) {
      return;
    }
    const serialized = JSON.stringify(results.submissions);
    expect(serialized).toContain("Anonymní respondent");
    expect(serialized).not.toContain(t1.email);
    expect(serialized).not.toContain(t1.id);
    expect(results.submissions[0]?.respondent.email).toBeNull();

    authState.user = t5;
    const api = await resultsRoute(new Request(`http://localhost/api/v1/forms/${form.id}/submissions`), {
      params: Promise.resolve({ id: form.id }),
    });
    const apiBody = await api.text();
    expect(api.status).toBe(200);
    expect(apiBody).toContain("Anonymní respondent");
    expect(apiBody).not.toContain(t1.email);
    expect(apiBody).not.toContain(t1.id);

    const csv = await buildFormSubmissionsCsv(t5, form.id);
    expect(csv.ok).toBe(true);
    if (csv.ok) {
      expect(csv.csv.startsWith("\uFEFF")).toBe(true);
      expect(csv.csv).toContain("Anonymní respondent");
      expect(csv.csv).not.toContain(t1.email);
      expect(csv.csv).not.toContain(t1.id);
    }

    const exported = await exportRoute(new Request(`http://localhost/api/v1/forms/${form.id}/submissions/export`), {
      params: Promise.resolve({ id: form.id }),
    });
    const bytes = Buffer.from(await exported.arrayBuffer());
    expect(exported.status).toBe(200);
    expect(bytes[0]).toBe(0xef);
    expect(bytes[1]).toBe(0xbb);
    expect(bytes[2]).toBe(0xbf);
    const csvText = bytes.toString("utf8");
    expect(csvText).toContain("Anonymní respondent");
    expect(csvText).not.toContain(t1.email);
  });

  it("změní stav workflow, zapíše audit a notifikuje řešitele", async () => {
    const t1 = await requireIdentity("t1@intraweb.local");
    const t5 = await requireIdentity("t5@intraweb.local");
    const t4 = await requireIdentity("t4@intraweb.local");
    clearSlackMockEvents();
    const form = await prisma.formDefinition.create({
      data: {
        title: "Forms test workflow",
        slug: `${TEST_SLUG_PREFIX}workflow`,
        status: "PUBLISHED",
        authorId: t5.id,
        body: { blocks: [], fields: [{ id: "text", type: "textarea", label: "Popis", required: true, options: [] }] },
        workflowConfig: {
          isAnonymous: false,
          allowMultipleSubmissions: true,
          confirmationMessage: "Přijato.",
          notifyUserIds: [t5.id],
          notifySlack: true,
        },
      },
    });
    const submitted = await submitForm({ user: t1, slug: form.slug, payload: { text: "Potřebuji pomoc." } });
    expect(submitted.ok).toBe(true);
    if (!submitted.ok) {
      return;
    }
    const notification = await prisma.notification.findFirst({
      where: { userId: t5.id, type: "FORM_SUBMISSION", href: `/sprava/formulare/${form.id}/odpovedi` },
    });
    expect(notification).not.toBeNull();
    expect(getSlackMockEvents().some((event) => event.kind === "form-submission")).toBe(true);
    expect(getSlackMockEvents().some((event) => event.text.includes("Potřebuji pomoc."))).toBe(false);

    authState.user = t4;
    const forbidden = await resultsRoute(new Request(`http://localhost/api/v1/forms/${form.id}/submissions`), {
      params: Promise.resolve({ id: form.id }),
    });
    expect(forbidden.status).toBe(403);

    authState.user = t5;
    const patched = await workflowRoute(
      new Request(`http://localhost/api/v1/forms/${form.id}/submissions/${submitted.submission.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workflowStatus: "IN_PROGRESS",
          assignedToId: t5.id,
          internalNote: "Beru si to.",
        }),
      }),
      { params: Promise.resolve({ id: form.id, submissionId: submitted.submission.id }) },
    );
    expect(patched.status).toBe(200);
    const stored = await prisma.formSubmission.findUniqueOrThrow({ where: { id: submitted.submission.id } });
    expect(stored.workflowStatus).toBe("IN_PROGRESS");
    expect(stored.assignedToId).toBe(t5.id);
    expect(stored.internalNote).toBe("Beru si to.");
    const audit = await prisma.auditLog.findFirst({
      where: { action: "FORM_SUBMISSION_WORKFLOW", entityId: submitted.submission.id },
    });
    expect(audit).not.toBeNull();

    const updated = await updateFormSubmissionWorkflow({
      user: t5,
      formId: form.id,
      submissionId: submitted.submission.id,
      workflowStatus: "RESOLVED",
    });
    expect(updated.ok).toBe(true);
  });
});
