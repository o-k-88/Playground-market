import "server-only";
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { env } from "@/server/env";
import * as schema from "./schema";

export type DB = LibSQLDatabase<typeof schema>;

/**
 * One driver for both setups:
 *  - TURSO_DATABASE_URL set → hosted Turso (libSQL) database. Required on
 *    serverless hosts like Vercel, which have no persistent disk.
 *  - otherwise → a local SQLite file at DATABASE_PATH (or ":memory:" in tests).
 */
async function open(): Promise<DB> {
  const { TURSO_DATABASE_URL, TURSO_AUTH_TOKEN, DATABASE_PATH } = env();

  let client;
  if (TURSO_DATABASE_URL) {
    client = createClient({ url: TURSO_DATABASE_URL, authToken: TURSO_AUTH_TOKEN });
  } else {
    if (process.env.VERCEL) {
      throw new Error(
        "TURSO_DATABASE_URL is not set. Vercel has no persistent disk, so a hosted database is required.",
      );
    }
    const isMemory = DATABASE_PATH === ":memory:";
    if (!isMemory) fs.mkdirSync(path.dirname(path.resolve(DATABASE_PATH)), { recursive: true });
    client = createClient({
      url: isMemory ? ":memory:" : `file:${path.resolve(DATABASE_PATH)}`,
      timeout: 5000,
    });
    if (!isMemory) await client.execute("PRAGMA journal_mode = WAL");
  }

  const db = drizzle(client, { schema });
  // Idempotent: applies only migrations this database hasn't seen yet.
  await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  return db;
}

// One client per server instance (and across hot reloads in development).
const globalForDb = globalThis as unknown as { __playgroundDb?: Promise<DB> };

export function getDb(): Promise<DB> {
  if (!globalForDb.__playgroundDb) {
    globalForDb.__playgroundDb = open().catch((err) => {
      // Don't cache a failed connection; the next request retries.
      globalForDb.__playgroundDb = undefined;
      throw err;
    });
  }
  return globalForDb.__playgroundDb;
}
