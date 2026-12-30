import "server-only";
import { z } from "zod";

/**
 * Server-side configuration. Parsed once and validated with Zod so a
 * misconfiguration fails loudly at startup rather than mid-request.
 * Nothing in this file is ever sent to the browser.
 */
const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  /** Local SQLite file, used when TURSO_DATABASE_URL is not set. */
  DATABASE_PATH: z.string().default("./data/playground.db"),
  /** Hosted Turso database (libsql://…). Required in production on Vercel. */
  TURSO_DATABASE_URL: z.string().trim().optional().transform((v) => (v ? v : undefined)),
  TURSO_AUTH_TOKEN: z.string().trim().optional().transform((v) => (v ? v : undefined)),
  /** Twelve Data API key. When absent the app runs on the built-in demo market. */
  TWELVE_DATA_API_KEY: z.string().trim().optional().transform((v) => (v ? v : undefined)),
  /** Credits per minute allowed by the Twelve Data plan (free plan: 8). */
  TWELVE_DATA_CREDITS_PER_MINUTE: z.coerce.number().int().positive().default(8),
  /** Virtual cash every new account starts with, in dollars. */
  STARTING_BALANCE: z.coerce.number().nonnegative().max(1_000_000_000).default(0),
  /** Allow simulated trades at the last close while the market is closed. */
  ALLOW_TRADING_WHEN_MARKET_CLOSED: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  SESSION_TTL_DAYS: z.coerce.number().int().positive().max(365).default(30),
  /** Set by Vercel on its build and runtime environments. */
  VERCEL: z.string().trim().optional().transform((v) => (v ? v : undefined)),
});

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | undefined;

export function env(): Env {
  if (!cached) {
    const parsed = EnvSchema.safeParse(process.env);
    if (!parsed.success) {
      throw new Error(`Invalid environment configuration: ${parsed.error.message}`);
    }
    cached = parsed.data;
  }
  return cached;
}
