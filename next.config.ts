import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Seed people and seed campaigns are read from disk at runtime; ship them with every server function (Vercel).
  outputFileTracingIncludes: {
    '/*': ['./seed/**/*.json', './campaign-seed/**/*.json'],
    '/**/*': ['./seed/**/*.json', './campaign-seed/**/*.json'],
  },
  partialPrefetching: true,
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
