import type { MetadataRoute } from "next";
import { DEFAULT_SHORT_NAME, DEFAULT_SITE_NAME } from "@/lib/appearance-tokens";

export default function manifest(): MetadataRoute.Manifest {
  const name = process.env.SITE_NAME?.trim() || DEFAULT_SITE_NAME;
  const shortName = process.env.SITE_COMPANY_NAME?.trim() || DEFAULT_SHORT_NAME;
  return {
    name,
    short_name: shortName,
    description: "Firemní intranet Monet+.",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#1b365d",
    lang: "cs",
    icons: [
      {
        src: "/icons/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
