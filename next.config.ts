import type { NextConfig } from "next";
import { BASE_SECURITY_HEADERS, HSTS_HEADER } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Next.js 16 default pro proxy je 10 MB; držíme 60 MB pro dokumenty (25 MB) i videa (50 MB) + multipart režii.
    proxyClientMaxBodySize: "60mb",
  },
  serverExternalPackages: [
    "@prisma/adapter-pg",
    "pg",
    "redis",
    "pdf-parse",
    "@napi-rs/canvas",
    "mammoth",
    "xlsx",
    "@google/genai",
  ],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [...BASE_SECURITY_HEADERS],
      },
      {
        source: "/(.*)",
        has: [{ type: "header", key: "x-forwarded-proto", value: "https" }],
        headers: [HSTS_HEADER],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
