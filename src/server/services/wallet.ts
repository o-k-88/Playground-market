import "server-only";
import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import {
  holdings,
  portfolios,
  portfolioSnapshots,
  transactions,
  wallets,
  type TransactionType,
} from "@/server/db/schema";
import { AppError, NotFoundError } from "@/server/errors";
import { dollarsToCents } from "@/server/money";

export async function getWallet(userId: number) {
  const db = await getDb();
  const wallet = await db.select().from(wallets).where(eq(wallets.userId, userId)).get();
  if (!wallet) throw new NotFoundError("Wallet not found.");
  return wallet;
}

export async function getPrimaryPortfolioId(userId: number): Promise<number> {
  const db = await getDb();
  const p = await db
    .select({ id: portfolios.id })
    .from(portfolios)
    .where(eq(portfolios.userId, userId))
    .orderBy(portfolios.id)
    .get();
  if (!p) throw new NotFoundError("Portfolio not found.");
  return p.id;
}

/** Adds virtual (pretend) money. No payment processing is involved. */
export async function deposit(userId: number, amountDollars: number) {
  const cents = dollarsToCents(amountDollars);
  if (cents <= 0) throw new AppError("Amount must be at least $0.01.");

  const db = await getDb();
  return db.transaction(async (tx) => {
    const wallet = await tx
      .update(wallets)
      .set({
        cashCents: sql`${wallets.cashCents} + ${cents}`,
        totalDepositedCents: sql`${wallets.totalDepositedCents} + ${cents}`,
      })
      .where(eq(wallets.userId, userId))
      .returning()
      .get();
    if (!wallet) throw new NotFoundError("Wallet not found.");

    return tx
      .insert(transactions)
      .values({
        userId,
        type: "DEPOSIT",
        amountCents: cents,
        cashAfterCents: wallet.cashCents,
        note: "Virtual deposit",
      })
      .returning()
      .get();
  });
}

/**
 * Starts the account over at $0: removes all holdings, transactions and
 * performance history and zeroes the wallet. Can't be undone. The login,
 * portfolio and dashboard layout are kept.
 */
export async function resetAccount(userId: number) {
  const db = await getDb();
  await db.transaction(async (tx) => {
    const wallet = await tx
      .update(wallets)
      .set({ cashCents: 0, totalDepositedCents: 0 })
      .where(eq(wallets.userId, userId))
      .returning()
      .get();
    if (!wallet) throw new NotFoundError("Wallet not found.");

    const ownPortfolios = tx.select({ id: portfolios.id }).from(portfolios).where(eq(portfolios.userId, userId));
    await tx.delete(holdings).where(inArray(holdings.portfolioId, ownPortfolios));
    await tx.delete(transactions).where(eq(transactions.userId, userId));
    await tx.delete(portfolioSnapshots).where(eq(portfolioSnapshots.userId, userId));

    // Same starting point a new $0 account has on the performance chart.
    await tx.insert(portfolioSnapshots).values({
      userId,
      takenAt: new Date(),
      totalValueCents: 0,
      cashCents: 0,
      holdingsValueCents: 0,
      costBasisCents: 0,
      netDepositsCents: 0,
    });
  });
}

export type TransactionFilter = {
  type?: TransactionType;
  symbol?: string;
  limit?: number;
  /** Return transactions with id lower than this (for pagination). */
  before?: number;
};

export async function listTransactions(userId: number, filter: TransactionFilter = {}) {
  const limit = Math.min(Math.max(filter.limit ?? 50, 1), 200);
  const conditions = [eq(transactions.userId, userId)];
  if (filter.type) conditions.push(eq(transactions.type, filter.type));
  if (filter.symbol) conditions.push(eq(transactions.symbol, filter.symbol.toUpperCase()));
  if (filter.before) conditions.push(lt(transactions.id, filter.before));

  const db = await getDb();
  const rows = await db
    .select()
    .from(transactions)
    .where(and(...conditions))
    .orderBy(desc(transactions.id))
    .limit(limit + 1)
    .all();
  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit);
  return { items, nextBefore: hasMore ? items[items.length - 1].id : null };
}
