import { defineConfig } from "drizzle-kit";

// drizzle-kit doesn't read .env.local on its own.
try {
  process.loadEnvFile(".env.local");
} catch {
  /* no .env.local: rely on the shell environment */
}

const tursoUrl = process.env.TURSO_DATABASE_URL;

// With TURSO_DATABASE_URL set, `db:studio` / `db:migrate` work on the hosted
// database; otherwise on the local SQLite file.
export default tursoUrl
  ? defineConfig({
      dialect: "turso",
      schema: "./src/server/db/schema.ts",
      out: "./drizzle",
      dbCredentials: { url: tursoUrl, authToken: process.env.TURSO_AUTH_TOKEN },
    })
  : defineConfig({
      dialect: "sqlite",
      schema: "./src/server/db/schema.ts",
      out: "./drizzle",
      dbCredentials: { url: `file:${process.env.DATABASE_PATH ?? "./data/playground.db"}` },
    });
