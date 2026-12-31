import "dotenv/config";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/current-user";
import { GET as listPollsRoute, POST as createPollRoute } from "@/app/api/v1/polls/route";
import {
  GET as getPollRoute,
  PATCH as patchPollRoute,
  DELETE as deletePollRoute,
} from "@/app/api/v1/polls/[id]/route";
import { POST as votePollRoute } from "@/app/api/v1/polls/[id]/vote/route";
import { GET as resultsPollRoute } from "@/app/api/v1/polls/[id]/results/route";
import { GET as exportPollRoute } from "@/app/api/v1/polls/[id]/export/route";

const authState = vi.hoisted(() => ({ user: null as CurrentUser | null }));

vi.mock("@/lib/current-user", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/current-user")>();
  return {
    ...actual,
    getCurrentUser: async () => authState.user,
  };
});

const createdPollIds: string[] = [];

async function loadIdentity(email: string): Promise<CurrentUser> {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { groups: { include: { group: true } }, editorPermissions: true },
  });
  if (!user) {
    throw new Error(`Chybí seed identita ${email}.`);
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

afterEach(async () => {
  authState.user = null;
  if (createdPollIds.length > 0) {
    const ids = [...createdPollIds];
    createdPollIds.length = 0;
    await prisma.pollVote.deleteMany({ where: { pollId: { in: ids } } });
    await prisma.pollOption.deleteMany({ where: { pollId: { in: ids } } });
    await prisma.contentAudience.deleteMany({ where: { entityType: "POLL", entityId: { in: ids } } });
    await prisma.poll.deleteMany({ where: { id: { in: ids } } });
  }
});

describe("Rychlé ankety — hlasování, ABAC, anonymita, RBAC a vypnutý modul", () => {
  it("single-choice odmítne 2 možnosti, duplicitní hlas bez allowChangeVote vrátí 409 a uzavřená anketa odmítne hlas", async () => {
    const admin = await loadIdentity("t5@intraweb.local");
    const t1 = await loadIdentity("t1@intraweb.local");
    const t2 = await loadIdentity("t2@intraweb.local");

    authState.user = admin;
    const createRes = await createPollRoute(
      new Request("http://localhost:3001/api/v1/polls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "QA anketa single-choice",
          description: "Vyberte jednu možnost",
          options: ["Ráno, 9:00", "Odpoledne, 14:00", "Večer, 18:00"],
          isMultipleChoice: false,
          isAnonymous: false,
          allowChangeVote: false,
          showResultsPolicy: "AFTER_VOTE",
          status: "PUBLISHED",
          groupIds: [],
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      data: { id: string; options: Array<{ id: string; label: string }> };
    };
    createdPollIds.push(created.data.id);
    expect(created.data.options.map((o) => o.label)).toEqual(["Ráno, 9:00", "Odpoledne, 14:00", "Večer, 18:00"]);

    const opt0 = created.data.options[0]!.id;
    const opt1 = created.data.options[1]!.id;

    // Před hlasováním běžný čtenář nevidí výsledky (AFTER_VOTE)
    authState.user = t1;
    const beforeVoteRes = await getPollRoute(
      new Request(`http://localhost:3001/api/v1/polls/${created.data.id}`),
      { params: Promise.resolve({ id: created.data.id }) },
    );
    expect(beforeVoteRes.status).toBe(200);
    expect(beforeVoteRes.headers.get("Cache-Control")).toBe("private, no-store");
    const beforeVote = (await beforeVoteRes.json()) as {
      data: { resultsVisible: boolean; totalVoters?: number; options: Array<{ voteCount?: number }> };
    };
    expect(beforeVote.data.resultsVisible).toBe(false);
    expect(beforeVote.data.totalVoters).toBeUndefined();
    expect(beforeVote.data.options[0]?.voteCount).toBeUndefined();

    // Single-choice odmítne 2 možnosti -> 422
    const twoOptionsRes = await votePollRoute(
      new Request(`http://localhost:3001/api/v1/polls/${created.data.id}/vote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ optionIds: [opt0, opt1] }),
      }),
      { params: Promise.resolve({ id: created.data.id }) },
    );
    expect(twoOptionsRes.status).toBe(422);

    // Platný 1 hlas -> 200 a zobrazí výsledky
    const validVoteRes = await votePollRoute(
      new Request(`http://localhost:3001/api/v1/polls/${created.data.id}/vote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ optionIds: [opt0] }),
      }),
      { params: Promise.resolve({ id: created.data.id }) },
    );
    expect(validVoteRes.status).toBe(200);
    const afterVote = (await validVoteRes.json()) as {
      data: { resultsVisible: boolean; totalVoters: number; hasVoted: boolean };
    };
    expect(afterVote.data.hasVoted).toBe(true);
    expect(afterVote.data.resultsVisible).toBe(true);
    expect(afterVote.data.totalVoters).toBe(1);

    // Opakovaný hlas bez allowChangeVote -> 409 CONFLICT
    const duplicateRes = await votePollRoute(
      new Request(`http://localhost:3001/api/v1/polls/${created.data.id}/vote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ optionIds: [opt1] }),
      }),
      { params: Promise.resolve({ id: created.data.id }) },
    );
    expect(duplicateRes.status).toBe(409);

    // Admin uzavře anketu -> další uživatel T2 již nemůže hlasovat (409)
    authState.user = admin;
    const closeRes = await patchPollRoute(
      new Request(`http://localhost:3001/api/v1/polls/${created.data.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ closeNow: true }),
      }),
      { params: Promise.resolve({ id: created.data.id }) },
    );
    expect(closeRes.status).toBe(200);

    authState.user = t2;
    const closedVoteRes = await votePollRoute(
      new Request(`http://localhost:3001/api/v1/polls/${created.data.id}/vote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ optionIds: [opt0] }),
      }),
      { params: Promise.resolve({ id: created.data.id }) },
    );
    expect(closedVoteRes.status).toBe(409);
  });

  it("anonymní anketa nevrací identitu v /results ani v /export CSV (nosniff), ABAC C4 skryje anketu před T3", async () => {
    const admin = await loadIdentity("t5@intraweb.local");
    const t1 = await loadIdentity("t1@intraweb.local");
    const t3 = await loadIdentity("t3@intraweb.local");
    const didGroup = await prisma.groupDefinition.findUnique({
      where: { category_code: { category: "division", code: "DID" } },
    });
    const zlinGroup = await prisma.groupDefinition.findUnique({
      where: { category_code: { category: "location", code: "ZLIN_ZA_DVOREM" } },
    });
    if (!didGroup || !zlinGroup) {
      throw new Error("Chybí skupiny DID / ZLIN_ZA_DVOREM.");
    }

    authState.user = admin;
    const createRes = await createPollRoute(
      new Request("http://localhost:3001/api/v1/polls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "QA anonymní C4 anketa",
          options: ["Ano", "Ne"],
          isAnonymous: true,
          isMultipleChoice: false,
          showResultsPolicy: "AFTER_CLOSE",
          status: "PUBLISHED",
          groupIds: [didGroup.id, zlinGroup.id],
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      data: { id: string; options: Array<{ id: string }> };
    };
    createdPollIds.push(created.data.id);
    const yesId = created.data.options[0]!.id;

    // T3 (Brno — mimo C4) nevidí anketu v seznamu, dostane 404 na detail i hlasování
    authState.user = t3;
    const t3List = await listPollsRoute(new Request("http://localhost:3001/api/v1/polls"));
    expect(t3List.status).toBe(200);
    const t3ListBody = (await t3List.json()) as { data: Array<{ id: string }> };
    expect(t3ListBody.data.some((p) => p.id === created.data.id)).toBe(false);

    const t3Detail = await getPollRoute(
      new Request(`http://localhost:3001/api/v1/polls/${created.data.id}`),
      { params: Promise.resolve({ id: created.data.id }) },
    );
    expect(t3Detail.status).toBe(404);

    const t3Vote = await votePollRoute(
      new Request(`http://localhost:3001/api/v1/polls/${created.data.id}/vote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ optionIds: [yesId] }),
      }),
      { params: Promise.resolve({ id: created.data.id }) },
    );
    expect(t3Vote.status).toBe(404);

    // T1 (DID Zlín) smí hlasovat; při AFTER_CLOSE nevidí výsledky ani po hlasování
    authState.user = t1;
    const t1Vote = await votePollRoute(
      new Request(`http://localhost:3001/api/v1/polls/${created.data.id}/vote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ optionIds: [yesId] }),
      }),
      { params: Promise.resolve({ id: created.data.id }) },
    );
    expect(t1Vote.status).toBe(200);
    const t1VoteBody = (await t1Vote.json()) as { data: { resultsVisible: boolean; totalVoters?: number } };
    expect(t1VoteBody.data.resultsVisible).toBe(false);
    expect(t1VoteBody.data.totalVoters).toBeUndefined();

    // T1 (USER) nesmí na /results ani /export -> 403
    expect(
      (
        await resultsPollRoute(new Request(`http://localhost:3001/api/v1/polls/${created.data.id}/results`), {
          params: Promise.resolve({ id: created.data.id }),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await exportPollRoute(new Request(`http://localhost:3001/api/v1/polls/${created.data.id}/export`), {
          params: Promise.resolve({ id: created.data.id }),
        })
      ).status,
    ).toBe(403);

    // ADMIN dostane /results a /export CSV bez identity (bez userId, jména i e-mailu)
    authState.user = admin;
    const resultsRes = await resultsPollRoute(
      new Request(`http://localhost:3001/api/v1/polls/${created.data.id}/results`),
      { params: Promise.resolve({ id: created.data.id }) },
    );
    expect(resultsRes.status).toBe(200);
    const resultsText = await resultsRes.text();
    expect(resultsText).not.toContain(t1.id);
    expect(resultsText).not.toContain(t1.email);
    expect(resultsText).not.toContain(t1.name);

    const exportRes = await exportPollRoute(
      new Request(`http://localhost:3001/api/v1/polls/${created.data.id}/export`),
      { params: Promise.resolve({ id: created.data.id }) },
    );
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(exportRes.headers.get("Cache-Control")).toBe("private, no-store");
    const csvBytes = new Uint8Array(await exportRes.arrayBuffer());
    expect(Array.from(csvBytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const csv = new TextDecoder("utf-8").decode(csvBytes);
    expect(csv).toContain(";");
    expect(csv).not.toContain(t1.id);
    expect(csv).not.toContain(t1.email);
    expect(csv).not.toContain(t1.name);
  });

  it("T4 bez news.canPublish nesmí publikovat anketu a vypnutý modul news vrátí 404 MODULE_DISABLED", async () => {
    const t4 = await loadIdentity("t4@intraweb.local");
    const admin = await loadIdentity("t5@intraweb.local");

    // T4 bez canPublish nesmí publikovat rovnou při POST
    authState.user = t4;
    const t4PublishDirect = await createPollRoute(
      new Request("http://localhost:3001/api/v1/polls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "QA T4 nesmí publikovat",
          options: ["A", "B"],
          status: "PUBLISHED",
        }),
      }),
    );
    expect(t4PublishDirect.status).toBe(403);

    // T4 smí založit DRAFT
    const t4DraftRes = await createPollRoute(
      new Request("http://localhost:3001/api/v1/polls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "QA T4 koncept",
          options: ["A", "B"],
          status: "DRAFT",
        }),
      }),
    );
    expect(t4DraftRes.status).toBe(201);
    const t4Draft = (await t4DraftRes.json()) as { data: { id: string } };
    createdPollIds.push(t4Draft.data.id);

    // T4 nesmí přepnout DRAFT na PUBLISHED -> 403
    const t4PublishPatch = await patchPollRoute(
      new Request(`http://localhost:3001/api/v1/polls/${t4Draft.data.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "PUBLISHED" }),
      }),
      { params: Promise.resolve({ id: t4Draft.data.id }) },
    );
    expect(t4PublishPatch.status).toBe(403);

    // Vypnutý modul news -> 404 MODULE_DISABLED na všech endpointech anket
    await prisma.moduleConfig.update({ where: { moduleKey: "news" }, data: { enabled: false } });
    try {
      authState.user = admin;
      const [r1, r2, r3, r4, r5, r6] = await Promise.all([
        listPollsRoute(new Request("http://localhost:3001/api/v1/polls")),
        getPollRoute(new Request(`http://localhost:3001/api/v1/polls/${t4Draft.data.id}`), {
          params: Promise.resolve({ id: t4Draft.data.id }),
        }),
        votePollRoute(
          new Request(`http://localhost:3001/api/v1/polls/${t4Draft.data.id}/vote`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ optionIds: [] }),
          }),
          { params: Promise.resolve({ id: t4Draft.data.id }) },
        ),
        resultsPollRoute(new Request(`http://localhost:3001/api/v1/polls/${t4Draft.data.id}/results`), {
          params: Promise.resolve({ id: t4Draft.data.id }),
        }),
        exportPollRoute(new Request(`http://localhost:3001/api/v1/polls/${t4Draft.data.id}/export`), {
          params: Promise.resolve({ id: t4Draft.data.id }),
        }),
        deletePollRoute(new Request(`http://localhost:3001/api/v1/polls/${t4Draft.data.id}`, { method: "DELETE" }), {
          params: Promise.resolve({ id: t4Draft.data.id }),
        }),
      ]);
      for (const res of [r1, r2, r3, r4, r5, r6]) {
        expect(res.status).toBe(404);
        const body = (await res.json()) as { error: { code: string } };
        expect(body.error.code).toBe("MODULE_DISABLED");
      }
    } finally {
      await prisma.moduleConfig.update({ where: { moduleKey: "news" }, data: { enabled: true } });
    }
  });
});
