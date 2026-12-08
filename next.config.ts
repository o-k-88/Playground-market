import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // The database client applies pending migrations on first use, so the SQL
  // files must be deployed alongside every server function.
  outputFileTracingIncludes: {
    "/*": ["./drizzle/**/*"],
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
