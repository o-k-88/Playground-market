import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { holdings, transactions, wallets } from "@/server/db/schema";
import { registerUser } from "@/server/services/accounts";
import { deposit, getPrimaryPortfolioId, getWallet } from "@/server/services/wallet";
import { executeOrder } from "@/server/services/trading";
import { AppError } from "@/server/errors";

let userId: number;
let portfolioId: number;
const live = (price: number) => ({ price, source: "live" as const });

beforeAll(async () => {
  const user = await registerUser({ name: "Tester", email: "t@example.com", password: "password123" });
  userId = user.id;
  portfolioId = getPrimaryPortfolioId(userId);
});

const holding = (symbol: string) =>
  getDb().select().from(holdings).where(eq(holdings.symbol, symbol)).get();

describe("account setup", () => {
  it("starts with the configured balance and a deposit record", () => {
    expect(getWallet(userId).cashCents).toBe(1_000_000);
    const txs = getDb().select().from(transactions).where(eq(transactions.userId, userId)).all();
    expect(txs).toHaveLength(1);
    expect(txs[0].type).toBe("DEPOSIT");
  });

  it("rejects a duplicate email", async () => {
    await expect(
      registerUser({ name: "Dup", email: "t@example.com", password: "password123" }),
    ).rejects.toMatchObject({ status: 409 });
  });
});

describe("trading", () => {
  it("buys shares, deducting cash and tracking cost basis", () => {
    const db = getDb();
    executeOrder(db, userId, portfolioId, { symbol: "AAPL", side: "BUY", mode: "shares", shares: 2 }, live(100));
    executeOrder(db, userId, portfolioId, { symbol: "AAPL", side: "BUY", mode: "shares", shares: 1 }, live(130));
    const h = holding("AAPL")!;
    expect(h.quantityMicro).toBe(3_000_000);
    expect(h.costBasisCents).toBe(33_000); // avg $110
    expect(getWallet(userId).cashCents).toBe(1_000_000 - 33_000);
  });

  it("buys fractional shares by dollar amount", () => {
    const tx = executeOrder(getDb(), userId, portfolioId, { symbol: "MSFT", side: "BUY", mode: "amount", amount: 100 }, live(333.33));
    expect(tx.amountCents).toBeLessThanOrEqual(10_000);
    expect(tx.amountCents).toBeGreaterThan(9_999);
    expect(tx.quantityMicro).toBe(300_003);
  });

  it("sells part of a position and realizes P/L against average cost", () => {
    const tx = executeOrder(getDb(), userId, portfolioId, { symbol: "AAPL", side: "SELL", mode: "shares", shares: 1 }, live(150));
    // proceeds 150.00 - avg cost 110.00
    expect(tx.realizedPlCents).toBe(4_000);
    const h = holding("AAPL")!;
    expect(h.quantityMicro).toBe(2_000_000);
    expect(h.costBasisCents).toBe(22_000); // average cost unchanged at $110
  });

  it("sells an entire position and removes the holding", () => {
    const tx = executeOrder(getDb(), userId, portfolioId, { symbol: "AAPL", side: "SELL", mode: "all" }, live(90));
    expect(tx.realizedPlCents).toBe(18_000 - 22_000);
    expect(holding("AAPL")).toBeUndefined();
  });

  it("refuses to spend more than the available cash", () => {
    const before = getWallet(userId).cashCents;
    expect(() =>
      executeOrder(getDb(), userId, portfolioId, { symbol: "NVDA", side: "BUY", mode: "shares", shares: 100_000 }, live(500)),
    ).toThrowError(AppError);
    expect(getWallet(userId).cashCents).toBe(before);
    expect(holding("NVDA")).toBeUndefined();
  });

  it("refuses to sell more shares than owned or shares not owned", () => {
    expect(() =>
      executeOrder(getDb(), userId, portfolioId, { symbol: "MSFT", side: "SELL", mode: "shares", shares: 5 }, live(300)),
    ).toThrow(/only own/);
    expect(() =>
      executeOrder(getDb(), userId, portfolioId, { symbol: "TSLA", side: "SELL", mode: "shares", shares: 1 }, live(300)),
    ).toThrow(/don't own/);
  });

  it("keeps cash + transactions consistent", () => {
    deposit(userId, 250.55);
    const txs = getDb().select().from(transactions).where(eq(transactions.userId, userId)).all();
    let cash = 0;
    for (const t of txs) cash += t.type === "BUY" ? -t.amountCents : t.amountCents;
    const w = getDb().select().from(wallets).where(eq(wallets.userId, userId)).get()!;
    expect(cash).toBe(w.cashCents);
    expect(txs[txs.length - 1].cashAfterCents).toBe(w.cashCents);
  });

  it("enforces the non-negative cash constraint in the database itself", () => {
    expect(() =>
      getDb().update(wallets).set({ cashCents: -1 }).where(eq(wallets.userId, userId)).run(),
    ).toThrow(/CHECK constraint/);
  });
});
