import type { NextConfig } from "next";
import { BASE_SECURITY_HEADERS, HSTS_HEADER } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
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
