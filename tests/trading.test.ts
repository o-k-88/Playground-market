import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, type DB } from "@/server/db/client";
import { holdings, transactions, wallets } from "@/server/db/schema";
import { registerUser } from "@/server/services/accounts";
import { deposit, getPrimaryPortfolioId, getWallet } from "@/server/services/wallet";
import { executeOrder } from "@/server/services/trading";
import { AppError } from "@/server/errors";
import type { TradeInput } from "@/lib/validation";

let db: DB;
let userId: number;
let portfolioId: number;
const live = (price: number) => ({ price, source: "live" as const });
const order = (o: TradeInput, price: number) => executeOrder(db, userId, portfolioId, o, live(price));
const cash = async () => (await getWallet(userId)).cashCents;

beforeAll(async () => {
  db = await getDb();
  const user = await registerUser({ name: "Tester", email: "t@example.com", password: "password123" });
  userId = user.id;
  portfolioId = await getPrimaryPortfolioId(userId);
});

const holding = (symbol: string) => db.select().from(holdings).where(eq(holdings.symbol, symbol)).get();

describe("account setup", () => {
  it("starts with the configured balance and a deposit record", async () => {
    expect(await cash()).toBe(1_000_000);
    const txs = await db.select().from(transactions).where(eq(transactions.userId, userId)).all();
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
  it("buys shares, deducting cash and tracking cost basis", async () => {
    await order({ symbol: "AAPL", side: "BUY", mode: "shares", shares: 2 }, 100);
    await order({ symbol: "AAPL", side: "BUY", mode: "shares", shares: 1 }, 130);
    const h = (await holding("AAPL"))!;
    expect(h.quantityMicro).toBe(3_000_000);
    expect(h.costBasisCents).toBe(33_000); // avg $110
    expect(await cash()).toBe(1_000_000 - 33_000);
  });

  it("buys fractional shares by dollar amount", async () => {
    const tx = await order({ symbol: "MSFT", side: "BUY", mode: "amount", amount: 100 }, 333.33);
    expect(tx.amountCents).toBeLessThanOrEqual(10_000);
    expect(tx.amountCents).toBeGreaterThan(9_999);
    expect(tx.quantityMicro).toBe(300_003);
  });

  it("sells part of a position and realizes P/L against average cost", async () => {
    const tx = await order({ symbol: "AAPL", side: "SELL", mode: "shares", shares: 1 }, 150);
    // proceeds 150.00 - avg cost 110.00
    expect(tx.realizedPlCents).toBe(4_000);
    const h = (await holding("AAPL"))!;
    expect(h.quantityMicro).toBe(2_000_000);
    expect(h.costBasisCents).toBe(22_000); // average cost unchanged at $110
  });

  it("sells an entire position and removes the holding", async () => {
    const tx = await order({ symbol: "AAPL", side: "SELL", mode: "all" }, 90);
    expect(tx.realizedPlCents).toBe(18_000 - 22_000);
    expect(await holding("AAPL")).toBeUndefined();
  });

  it("refuses to spend more than the available cash", async () => {
    const before = await cash();
    await expect(order({ symbol: "NVDA", side: "BUY", mode: "shares", shares: 100_000 }, 500)).rejects.toThrowError(
      AppError,
    );
    expect(await cash()).toBe(before);
    expect(await holding("NVDA")).toBeUndefined();
  });

  it("refuses to sell more shares than owned or shares not owned", async () => {
    await expect(order({ symbol: "MSFT", side: "SELL", mode: "shares", shares: 5 }, 300)).rejects.toThrow(/only own/);
    await expect(order({ symbol: "TSLA", side: "SELL", mode: "shares", shares: 1 }, 300)).rejects.toThrow(/don't own/);
  });

  it("serializes concurrent orders so cash can't be overspent", async () => {
    const available = await cash();
    const shares = Math.floor(available / 100 / 2 / 10) + 1; // each order costs just over half the cash
    const results = await Promise.allSettled([
      order({ symbol: "SPY", side: "BUY", mode: "shares", shares }, 10),
      order({ symbol: "SPY", side: "BUY", mode: "shares", shares }, 10),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await cash()).toBeGreaterThanOrEqual(0);
    await order({ symbol: "SPY", side: "SELL", mode: "all" }, 10);
  });

  it("keeps cash + transactions consistent", async () => {
    await deposit(userId, 250.55);
    const txs = await db.select().from(transactions).where(eq(transactions.userId, userId)).all();
    let total = 0;
    for (const t of txs) total += t.type === "BUY" ? -t.amountCents : t.amountCents;
    const w = (await db.select().from(wallets).where(eq(wallets.userId, userId)).get())!;
    expect(total).toBe(w.cashCents);
    expect(txs[txs.length - 1].cashAfterCents).toBe(w.cashCents);
  });

  it("enforces the non-negative cash constraint in the database itself", async () => {
    // Drizzle wraps the driver error; the SQLite message is on `cause`.
    await expect(db.update(wallets).set({ cashCents: -1 }).where(eq(wallets.userId, userId))).rejects.toMatchObject({
      cause: { message: expect.stringMatching(/CHECK constraint/) },
    });
  });
});
