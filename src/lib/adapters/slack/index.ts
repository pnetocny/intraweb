import { writeAuditLog } from "@/lib/audit";
import { sanitizeIntegrationError } from "@/lib/adapters/sanitize";
import { assertHttpsUrlShape } from "@/lib/adapters/ssrf";
import { recordIntegrationError, recordIntegrationSuccess } from "@/lib/adapters/sync-state";

export type MandatoryNewsPayload = {
  title: string;
  url: string;
  audienceSummary: string;
  targeted?: boolean;
};

export type MerchOrderPayload = {
  orderId: string;
  userDisplayName: string;
  itemSummary: string;
};

export type FormSubmissionPayload = {
  title: string;
  url: string;
  anonymous: boolean;
};

export type SlackMockEvent = {
  kind: "mandatory-news" | "merch-order" | "form-submission";
  text: string;
  createdAt: string;
};

export interface SlackAdapter {
  notifyMandatoryNews(payload: MandatoryNewsPayload): Promise<void>;
  notifyMerchOrder(payload: MerchOrderPayload): Promise<void>;
  notifyFormSubmission(payload: FormSubmissionPayload): Promise<void>;
}

const mockEvents: SlackMockEvent[] = [];

export function escapeSlackMrkdwn(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function getSlackMode(): "mock" | "live" {
  const mode = (process.env.SLACK_MODE ?? "mock").trim().toLowerCase();
  if (mode === "mock" || mode === "live") {
    return mode;
  }
  throw new Error("SLACK_MODE musí být mock nebo live.");
}

export function getSlackMockEvents(): SlackMockEvent[] {
  return mockEvents.map((event) => ({ ...event }));
}

export function clearSlackMockEvents(): void {
  mockEvents.length = 0;
}

function slackTimeoutMs(): number {
  const value = Number(process.env.SLACK_TIMEOUT_MS ?? 5000);
  return Number.isFinite(value) ? Math.min(Math.max(value, 1000), 5000) : 5000;
}

function intranetUrl(pathOrUrl: string): string {
  if (pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://")) {
    return pathOrUrl;
  }
  const base = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return `${base}${pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`}`;
}

function revealTargetedTitles(): boolean {
  return (process.env.SLACK_MANDATORY_NEWS_REVEAL_TARGETED_TITLE ?? "").trim().toLowerCase() === "true";
}

export function mandatoryNewsText(payload: MandatoryNewsPayload): string {
  const url = escapeSlackMrkdwn(intranetUrl(payload.url));
  const audience = escapeSlackMrkdwn(payload.audienceSummary.trim() || "cílená skupina");
  const targeted = payload.targeted === true;
  if (targeted && !revealTargetedTitles()) {
    return `V intranetu je nová povinná aktualita pro užší skupinu zaměstnanců.\n${url}\nAudience: ${audience}`;
  }
  const title = escapeSlackMrkdwn(payload.title.trim() || "Povinná aktualita");
  return `Povinná aktualita: *${title}*\n${url}\nAudience: ${audience}`;
}

function merchOrderText(payload: MerchOrderPayload): string {
  const orderId = escapeSlackMrkdwn(payload.orderId);
  const name = escapeSlackMrkdwn(payload.userDisplayName);
  const items = escapeSlackMrkdwn(payload.itemSummary);
  return `Nová objednávka merche ${orderId}\n${name}: ${items}`;
}

export function formSubmissionText(payload: FormSubmissionPayload): string {
  const title = escapeSlackMrkdwn(payload.title.trim() || "Formulář");
  const url = escapeSlackMrkdwn(intranetUrl(payload.url));
  const mode = payload.anonymous ? "Anonymní průzkum" : "Podepsaná žádost";
  return `Nová odpověď na formulář: *${title}*\n${mode}\n${url}`;
}

async function postWebhook(webhookUrl: string, text: string): Promise<void> {
  const safeUrl = assertHttpsUrlShape(webhookUrl);
  const response = await fetch(safeUrl, {
    method: "POST",
    redirect: "manual",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
    signal: AbortSignal.timeout(slackTimeoutMs()),
  });
  if (response.status >= 300 && response.status < 400) {
    throw new Error("Slack webhook nesmí přesměrovávat.");
  }
  if (!response.ok) {
    throw new Error(`Slack webhook vrátil HTTP ${response.status}.`);
  }
}

function requireLiveWebhook(kind: "mandatory" | "merch" | "form"): string {
  const url =
    kind === "mandatory"
      ? process.env.SLACK_WEBHOOK_MANDATORY_NEWS?.trim() ?? ""
      : kind === "merch"
        ? process.env.SLACK_WEBHOOK_MERCH_ORDER?.trim() ?? ""
        : process.env.SLACK_WEBHOOK_FORM_SUBMISSION?.trim() ?? "";
  if (!url) {
    throw new Error(
      kind === "mandatory"
        ? "SLACK_MODE=live vyžaduje SLACK_WEBHOOK_MANDATORY_NEWS."
        : kind === "merch"
          ? "SLACK_MODE=live vyžaduje SLACK_WEBHOOK_MERCH_ORDER."
          : "SLACK_MODE=live vyžaduje SLACK_WEBHOOK_FORM_SUBMISSION.",
    );
  }
  return url;
}

async function deliver(
  kind: SlackMockEvent["kind"],
  text: string,
  webhookKind: "mandatory" | "merch" | "form",
): Promise<void> {
  const mode = getSlackMode();
  if (mode === "mock") {
    mockEvents.push({ kind, text, createdAt: new Date().toISOString() });
    await recordIntegrationSuccess("slack", kind);
    return;
  }
  await postWebhook(requireLiveWebhook(webhookKind), text);
  await recordIntegrationSuccess("slack", kind);
}

export const slackAdapter: SlackAdapter = {
  async notifyMandatoryNews(payload) {
    await deliver("mandatory-news", mandatoryNewsText(payload), "mandatory");
  },
  async notifyMerchOrder(payload) {
    await deliver("merch-order", merchOrderText(payload), "merch");
  },
  async notifyFormSubmission(payload) {
    await deliver("form-submission", formSubmissionText(payload), "form");
  },
};

async function notifySafely(
  action: string,
  entityType: string,
  entityId: string,
  actorId: string | null,
  runner: () => Promise<void>,
): Promise<void> {
  try {
    await runner();
  } catch (error) {
    const message = sanitizeIntegrationError(error);
    await recordIntegrationError("slack", message);
    try {
      await writeAuditLog({
        actorId,
        action,
        entityType,
        entityId,
        payload: { slack: "failed", message },
      });
    } catch {
      // Audit nesmí zvrátit už dokončenou publikaci ani objednávku.
    }
  }
}

export async function notifyMandatoryNewsSafe(
  payload: MandatoryNewsPayload,
  actorId: string | null,
  articleId: string,
): Promise<void> {
  await notifySafely("SLACK_MANDATORY_NEWS_FAILED", "Article", articleId, actorId, () =>
    slackAdapter.notifyMandatoryNews(payload),
  );
}

export async function notifyMerchOrderSafe(
  payload: MerchOrderPayload,
  actorId: string | null,
): Promise<void> {
  await notifySafely("SLACK_MERCH_ORDER_FAILED", "MerchOrder", payload.orderId, actorId, () =>
    slackAdapter.notifyMerchOrder(payload),
  );
}

export async function notifyFormSubmissionSafe(
  payload: FormSubmissionPayload,
  actorId: string | null,
  formId: string,
): Promise<void> {
  await notifySafely("SLACK_FORM_SUBMISSION_FAILED", "FormDefinition", formId, actorId, () =>
    slackAdapter.notifyFormSubmission(payload),
  );
}
