import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db/client";
import {
  dashboardConfigs,
  portfolios,
  portfolioSnapshots,
  transactions,
  users,
  wallets,
} from "@/server/db/schema";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import { dollarsToCents } from "@/server/money";
import { getDummyHash, hashPassword, verifyPassword } from "@/server/auth/password";
import { defaultLayout } from "@/lib/dashboard";
import type { LoginSchema, RegisterSchema } from "@/lib/validation";

/** Drizzle wraps driver errors (`cause`); libSQL reports the detail in `extendedCode`. */
function isUniqueViolation(err: unknown): boolean {
  for (let e = err as Record<string, unknown> | undefined; e && typeof e === "object"; e = e.cause as typeof e) {
    if (String(e.extendedCode ?? e.code ?? "").startsWith("SQLITE_CONSTRAINT_UNIQUE")) return true;
    if (typeof e.message === "string" && e.message.includes("UNIQUE constraint failed")) return true;
  }
  return false;
}

/**
 * Creates the user together with everything an account needs (wallet,
 * portfolio, starting deposit, default dashboard) in one transaction.
 */
export async function registerUser(input: z.infer<typeof RegisterSchema>) {
  const db = await getDb();
  const passwordHash = await hashPassword(input.password);
  const startingCents = dollarsToCents(env().STARTING_BALANCE);

  try {
    return await db.transaction(async (tx) => {
      const user = await tx
        .insert(users)
        .values({ email: input.email, name: input.name, passwordHash })
        .returning({ id: users.id, email: users.email, name: users.name })
        .get();

      await tx.insert(wallets)
        .values({ userId: user.id, cashCents: startingCents, totalDepositedCents: startingCents });
      await tx.insert(portfolios).values({ userId: user.id, name: "Main" });

      if (startingCents > 0) {
        await tx.insert(transactions)
          .values({
            userId: user.id,
            type: "DEPOSIT",
            amountCents: startingCents,
            cashAfterCents: startingCents,
            note: "Starting balance",
          });
      }

      await tx.insert(dashboardConfigs)
        .values({ userId: user.id, layoutJson: JSON.stringify(defaultLayout()) });

      await tx.insert(portfolioSnapshots)
        .values({
          userId: user.id,
          takenAt: new Date(),
          totalValueCents: startingCents,
          cashCents: startingCents,
          holdingsValueCents: 0,
          costBasisCents: 0,
          netDepositsCents: startingCents,
        });

      return user;
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new AppError("An account with this email already exists.", 409, "email_taken");
    }
    throw err;
  }
}

// --------------------------------------------------- login throttling ---

const FAILURE_WINDOW_MS = 15 * 60_000;
const MAX_FAILURES = 5;
const globalForAuth = globalThis as unknown as {
  __loginFailures?: Map<string, { count: number; first: number }>;
};
const failures = (globalForAuth.__loginFailures ??= new Map());

function checkThrottle(email: string) {
  const f = failures.get(email);
  if (!f) return;
  if (Date.now() - f.first > FAILURE_WINDOW_MS) {
    failures.delete(email);
    return;
  }
  if (f.count >= MAX_FAILURES) {
    throw new AppError("Too many failed sign-in attempts. Try again in 15 minutes.", 429, "too_many_attempts");
  }
}

function recordFailure(email: string) {
  const f = failures.get(email);
  if (!f || Date.now() - f.first > FAILURE_WINDOW_MS) {
    failures.set(email, { count: 1, first: Date.now() });
  } else {
    f.count += 1;
  }
}

export async function authenticate(input: z.infer<typeof LoginSchema>) {
  checkThrottle(input.email);
  const db = await getDb();
  const user = await db.select().from(users).where(eq(users.email, input.email)).get();

  // Always run a hash comparison so response time doesn't reveal whether
  // the email exists.
  const ok = await verifyPassword(input.password, user?.passwordHash ?? (await getDummyHash()));
  if (!user || !ok) {
    recordFailure(input.email);
    throw new AppError("Invalid email or password.", 401, "invalid_credentials");
  }
  failures.delete(input.email);
  return { id: user.id, email: user.email, name: user.name };
}
