import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A separate build folder for QA builds next to a running `next dev` (NEXT_DIST_DIR=.next-qa).
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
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
