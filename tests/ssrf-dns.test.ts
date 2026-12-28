import { beforeEach, describe, expect, it, vi } from "vitest";

const lookupMock = vi.fn();

vi.mock("node:dns/promises", () => ({
  lookup: (...args: unknown[]) => lookupMock(...args),
}));

describe("ICS DNS překlad IP", () => {
  beforeEach(() => {
    lookupMock.mockReset();
  });

  it("odmítne hostname přeložený na loopback, ULA i mapované IPv4", async () => {
    const { assertSafeOutboundHttpsUrl } = await import("@/lib/adapters/ssrf");

    lookupMock.mockResolvedValueOnce([{ address: "127.0.0.1", family: 4 }]);
    await expect(assertSafeOutboundHttpsUrl("https://calendar.example.corp/feed.ics")).rejects.toThrow(
      /přeložila|loopback|privátní/,
    );

    lookupMock.mockResolvedValueOnce([{ address: "::1", family: 6 }]);
    await expect(assertSafeOutboundHttpsUrl("https://calendar.example.corp/feed.ics")).rejects.toThrow(
      /přeložila|loopback|privátní/,
    );

    lookupMock.mockResolvedValueOnce([{ address: "fc00::1", family: 6 }]);
    await expect(assertSafeOutboundHttpsUrl("https://calendar.example.corp/feed.ics")).rejects.toThrow(
      /přeložila|loopback|privátní/,
    );

    lookupMock.mockResolvedValueOnce([{ address: "::ffff:127.0.0.1", family: 6 }]);
    await expect(assertSafeOutboundHttpsUrl("https://calendar.example.corp/feed.ics")).rejects.toThrow(
      /přeložila|loopback|privátní/,
    );
  });

  it("povolí hostname přeložený na veřejnou IP", async () => {
    const { assertSafeOutboundHttpsUrl } = await import("@/lib/adapters/ssrf");
    lookupMock.mockResolvedValueOnce([{ address: "8.8.8.8", family: 4 }]);
    await expect(assertSafeOutboundHttpsUrl("https://calendar.example.corp/feed.ics")).resolves.toBeInstanceOf(URL);
  });
});
