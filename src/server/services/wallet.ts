import "server-only";
import { and, desc, eq, lt, sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { portfolios, transactions, wallets, type TransactionType } from "@/server/db/schema";
import { AppError, NotFoundError } from "@/server/errors";
import { dollarsToCents } from "@/server/money";

export function getWallet(userId: number) {
  const wallet = getDb().select().from(wallets).where(eq(wallets.userId, userId)).get();
  if (!wallet) throw new NotFoundError("Wallet not found.");
  return wallet;
}

export function getPrimaryPortfolioId(userId: number): number {
  const p = getDb()
    .select({ id: portfolios.id })
    .from(portfolios)
    .where(eq(portfolios.userId, userId))
    .orderBy(portfolios.id)
    .get();
  if (!p) throw new NotFoundError("Portfolio not found.");
  return p.id;
}

/** Adds virtual (pretend) money. No payment processing is involved. */
export function deposit(userId: number, amountDollars: number) {
  const cents = dollarsToCents(amountDollars);
  if (cents <= 0) throw new AppError("Amount must be at least $0.01.");

  return getDb().transaction((tx) => {
    const wallet = tx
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

export type TransactionFilter = {
  type?: TransactionType;
  symbol?: string;
  limit?: number;
  /** Return transactions with id lower than this (for pagination). */
  before?: number;
};

export function listTransactions(userId: number, filter: TransactionFilter = {}) {
  const limit = Math.min(Math.max(filter.limit ?? 50, 1), 200);
  const conditions = [eq(transactions.userId, userId)];
  if (filter.type) conditions.push(eq(transactions.type, filter.type));
  if (filter.symbol) conditions.push(eq(transactions.symbol, filter.symbol.toUpperCase()));
  if (filter.before) conditions.push(lt(transactions.id, filter.before));

  const rows = getDb()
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
