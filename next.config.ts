import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // En Cloudflare Workers la optimización de next/image requiere el binding de
  // Cloudflare Images (puede facturar). Los assets ya son WebP y el feed de IG
  // se guarda pre-redimensionado, así que se sirve el archivo tal cual: $0.
  images: { unoptimized: true },
  experimental: {
    agentUpgrade: "security",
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
