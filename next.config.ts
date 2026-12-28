import type { NextConfig } from "next";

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
