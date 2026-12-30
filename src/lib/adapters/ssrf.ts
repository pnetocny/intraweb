import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export class UnsafeOutboundUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeOutboundUrlError";
  }
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) {
    return null;
  }
  let value = 0;
  for (const part of parts) {
    const octet = Number(part);
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) {
      return null;
    }
    value = (value << 8) + octet;
  }
  return value >>> 0;
}

function inCidr(ip: string, base: string, bits: number): boolean {
  const ipInt = ipv4ToInt(ip);
  const baseInt = ipv4ToInt(base);
  if (ipInt === null || baseInt === null) {
    return false;
  }
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

function expandIpv6(address: string): number[] | null {
  const raw = address.trim().toLowerCase();
  if (!raw.includes(":")) {
    return null;
  }
  const [headRaw, tailRaw] = raw.split("::");
  const head = headRaw ? headRaw.split(":").filter(Boolean) : [];
  const tail = raw.includes("::") ? (tailRaw ? tailRaw.split(":").filter(Boolean) : []) : [];
  if (!raw.includes("::") && head.length !== 8) {
    return raw.split(":").length === 8 ? parseHextets(raw.split(":")) : null;
  }
  const missing = 8 - head.length - tail.length;
  if (missing < 0) {
    return null;
  }
  return parseHextets([...head, ...Array.from({ length: missing }, () => "0"), ...tail]);
}

function parseHextets(parts: string[]): number[] | null {
  if (parts.length !== 8) {
    return null;
  }
  const values: number[] = [];
  for (const part of parts) {
    if (!/^[0-9a-f]{1,4}$/.test(part)) {
      return null;
    }
    values.push(Number.parseInt(part, 16));
  }
  return values;
}

function ipv4FromMapped(hextets: number[]): string | null {
  if (hextets[0] === 0 && hextets[1] === 0 && hextets[2] === 0 && hextets[3] === 0 && hextets[4] === 0 && hextets[5] === 0xffff) {
    const high = hextets[6] ?? 0;
    const low = hextets[7] ?? 0;
    return `${(high >> 8) & 255}.${high & 255}.${(low >> 8) & 255}.${low & 255}`;
  }
  return null;
}

function isBlockedIpv6(address: string): boolean {
  const hextets = expandIpv6(address);
  if (!hextets) {
    return true;
  }
  const mapped = ipv4FromMapped(hextets);
  if (mapped) {
    return isBlockedIpAddress(mapped);
  }
  const first = hextets[0] ?? 0;
  if (hextets.every((value, index) => (index === 7 ? value === 1 : value === 0))) {
    return true;
  }
  if (hextets.every((value) => value === 0)) {
    return true;
  }
  if ((first & 0xfe00) === 0xfc00) {
    return true;
  }
  if ((first & 0xffc0) === 0xfe80) {
    return true;
  }
  if ((first & 0xff00) === 0xff00) {
    return true;
  }
  return false;
}

export function isBlockedIpAddress(address: string): boolean {
  const normalized = address.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!normalized) {
    return true;
  }

  if (normalized.startsWith("::ffff:")) {
    const mapped = normalized.slice("::ffff:".length);
    if (mapped.includes(".")) {
      return isBlockedIpAddress(mapped);
    }
  }

  const version = isIP(normalized);
  if (version === 6) {
    return isBlockedIpv6(normalized);
  }
  if (version !== 4) {
    return true;
  }

  return (
    inCidr(normalized, "0.0.0.0", 8) ||
    inCidr(normalized, "10.0.0.0", 8) ||
    inCidr(normalized, "100.64.0.0", 10) ||
    inCidr(normalized, "127.0.0.0", 8) ||
    inCidr(normalized, "169.254.0.0", 16) ||
    inCidr(normalized, "172.16.0.0", 12) ||
    inCidr(normalized, "192.168.0.0", 16) ||
    inCidr(normalized, "198.18.0.0", 15) ||
    inCidr(normalized, "224.0.0.0", 4) ||
    normalized === "255.255.255.255"
  );
}

function hostnameOf(url: URL): string {
  return url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
}

export function assertHttpsUrlShape(raw: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new UnsafeOutboundUrlError("ICS URL není platná.");
  }
  if (parsed.protocol !== "https:") {
    throw new UnsafeOutboundUrlError("ICS zdroj musí používat jen https://.");
  }
  if (parsed.username || parsed.password) {
    throw new UnsafeOutboundUrlError("ICS URL nesmí obsahovat přihlašovací údaje.");
  }
  const host = hostnameOf(parsed);
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) {
    throw new UnsafeOutboundUrlError("ICS URL míří na zakázaného hostitele.");
  }
  if (isIP(host) && isBlockedIpAddress(host)) {
    throw new UnsafeOutboundUrlError("ICS URL míří na loopback nebo privátní IP rozsah.");
  }
  return parsed;
}

export async function assertSafeOutboundHttpsUrl(raw: string): Promise<URL> {
  const parsed = assertHttpsUrlShape(raw);
  const host = hostnameOf(parsed);
  if (isIP(host)) {
    return parsed;
  }

  let records: Array<{ address: string }>;
  try {
    records = await lookup(host, { all: true, verbatim: true });
  } catch {
    throw new UnsafeOutboundUrlError("ICS hostitele se nepodařilo přeložit.");
  }
  if (records.length === 0) {
    throw new UnsafeOutboundUrlError("ICS hostitel nemá žádnou IP adresu.");
  }
  for (const record of records) {
    if (isBlockedIpAddress(record.address)) {
      throw new UnsafeOutboundUrlError("ICS URL se přeložila na loopback nebo privátní IP rozsah.");
    }
  }
  return parsed;
}

export async function fetchSafeHttps(input: {
  url: string;
  timeoutMs: number;
  maxBytes: number;
  headers?: Record<string, string>;
}): Promise<{ body: string; finalUrl: string }> {
  let current = input.url;
  for (let hop = 0; hop < 4; hop += 1) {
    const safeUrl = await assertSafeOutboundHttpsUrl(current);
    const response = await fetch(safeUrl, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(input.timeoutMs),
      headers: input.headers,
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) {
        throw new UnsafeOutboundUrlError("ICS přesměrování nemá cílovou adresu.");
      }
      const redirected = new URL(location, safeUrl);
      if (redirected.protocol !== "https:") {
        throw new UnsafeOutboundUrlError("ICS přesměrování musí zůstat na https://.");
      }
      current = redirected.toString();
      await assertSafeOutboundHttpsUrl(current);
      continue;
    }

    if (!response.ok) {
      throw new Error(`ICS zdroj vrátil HTTP ${response.status}.`);
    }

    const contentLengthHeader = response.headers.get("content-length");
    if (contentLengthHeader) {
      const declaredLength = Number(contentLengthHeader);
      if (Number.isFinite(declaredLength) && declaredLength > input.maxBytes) {
        await response.body?.cancel();
        throw new Error("ICS odpověď překročila povolený limit velikosti.");
      }
    }

    if (response.body) {
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            break;
          }
          if (!value) {
            continue;
          }
          totalBytes += value.byteLength;
          if (totalBytes > input.maxBytes) {
            await reader.cancel();
            throw new Error("ICS odpověď překročila povolený limit velikosti.");
          }
          chunks.push(value);
        }
      } finally {
        reader.releaseLock();
      }
      const buffer = Buffer.concat(chunks, totalBytes);
      return { body: buffer.toString("utf8"), finalUrl: safeUrl.toString() };
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.byteLength > input.maxBytes) {
      throw new Error("ICS odpověď překročila povolený limit velikosti.");
    }
    return { body: buffer.toString("utf8"), finalUrl: safeUrl.toString() };
  }
  throw new UnsafeOutboundUrlError("ICS zdroj provedl příliš mnoho přesměrování.");
}
