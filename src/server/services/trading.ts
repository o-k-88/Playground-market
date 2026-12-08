import "server-only";
import { and, eq, sql } from "drizzle-orm";
import type { DB } from "@/server/db/client";
import { getDb } from "@/server/db/client";
import { holdings, transactions, wallets, type PriceSource, type Transaction } from "@/server/db/schema";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import {
  dollarsToCents,
  microToShares,
  proportionalCostCents,
  quantityForBudget,
  sharesToMicro,
  valueCents,
} from "@/server/money";
import { getQuote } from "@/server/market/service";
import type { TradeInput } from "@/lib/validation";
import { getPrimaryPortfolioId } from "./wallet";
import { recordSnapshot } from "./portfolio";

/*
 * Trade execution rules (simulation):
 *  - Orders are market orders, filled immediately and in full at the latest
 *    quote our backend fetched (never a price sent by the browser).
 *  - While the market is closed, orders fill at the last close price, unless
 *    ALLOW_TRADING_WHEN_MARKET_CLOSED=false.
 *  - No commissions, no slippage, no short selling, no margin.
 *  - Cost basis uses the weighted average cost method.
 */

export type ExecutionPrice = { price: number; source: PriceSource };

const fmtUsd = (cents: number) =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
const fmtShares = (micro: number) =>
  microToShares(micro).toLocaleString("en-US", { maximumFractionDigits: 6 });

/**
 * Applies an order atomically. Exported separately from `placeTrade` so it
 * can be tested with a fixed price and an in-memory database.
 */
export async function executeOrder(
  db: DB,
  userId: number,
  portfolioId: number,
  order: TradeInput,
  exec: ExecutionPrice,
): Promise<Transaction> {
  const { price } = exec;
  if (!(price > 0) || !Number.isFinite(price)) throw new AppError("Invalid execution price.", 503);

  // libSQL write transactions start with BEGIN IMMEDIATE, so concurrent
  // orders for the same account are serialized.
  return db.transaction(async (tx) => {
    const wallet = await tx.select().from(wallets).where(eq(wallets.userId, userId)).get();
    if (!wallet) throw new AppError("Wallet not found.", 404);

    const holding = await tx
      .select()
      .from(holdings)
      .where(and(eq(holdings.portfolioId, portfolioId), eq(holdings.symbol, order.symbol)))
      .get();

    if (order.side === "BUY") {
      let qty: number;
      if (order.mode === "shares") {
        qty = sharesToMicro(order.shares);
      } else if (order.mode === "amount") {
        qty = quantityForBudget(dollarsToCents(order.amount), price);
      } else {
        throw new AppError("Invalid order.");
      }
      const cost = valueCents(qty, price);
      if (qty <= 0 || cost <= 0) {
        throw new AppError("Order is too small. The minimum order value is $0.01.", 422, "order_too_small");
      }
      if (cost > wallet.cashCents) {
        throw new AppError(
          `Insufficient virtual cash: this order costs ${fmtUsd(cost)} but you have ${fmtUsd(wallet.cashCents)} available.`,
          422,
          "insufficient_funds",
        );
      }

      const debited = await tx
        .update(wallets)
        .set({ cashCents: sql`${wallets.cashCents} - ${cost}` })
        .where(and(eq(wallets.id, wallet.id), sql`${wallets.cashCents} >= ${cost}`))
        .returning({ cashCents: wallets.cashCents })
        .get();
      if (!debited) throw new AppError("Insufficient virtual cash.", 422, "insufficient_funds");

      if (holding) {
        await tx.update(holdings)
          .set({
            quantityMicro: holding.quantityMicro + qty,
            costBasisCents: holding.costBasisCents + cost,
          })
          .where(eq(holdings.id, holding.id));
      } else {
        await tx.insert(holdings)
          .values({ portfolioId, symbol: order.symbol, quantityMicro: qty, costBasisCents: cost });
      }

      return tx
        .insert(transactions)
        .values({
          userId,
          portfolioId,
          type: "BUY",
          symbol: order.symbol,
          quantityMicro: qty,
          price,
          amountCents: cost,
          cashAfterCents: debited.cashCents,
          priceSource: exec.source,
        })
        .returning()
        .get();
    }

    // ---- SELL
    if (!holding) {
      throw new AppError(`You don't own any ${order.symbol} shares.`, 422, "no_position");
    }
    let qty: number;
    if (order.mode === "all") qty = holding.quantityMicro;
    else if (order.mode === "shares") qty = sharesToMicro(order.shares);
    else qty = Math.min(Math.round((dollarsToCents(order.amount) * 10_000) / price), holding.quantityMicro);

    if (qty > holding.quantityMicro) {
      throw new AppError(
        `You only own ${fmtShares(holding.quantityMicro)} shares of ${order.symbol}.`,
        422,
        "insufficient_shares",
      );
    }
    const proceeds = valueCents(qty, price);
    if (qty <= 0 || proceeds <= 0) {
      throw new AppError("Order is too small. The minimum order value is $0.01.", 422, "order_too_small");
    }

    const removedCost = proportionalCostCents(holding.costBasisCents, qty, holding.quantityMicro);
    const realized = proceeds - removedCost;

    if (qty === holding.quantityMicro) {
      await tx.delete(holdings).where(eq(holdings.id, holding.id));
    } else {
      await tx.update(holdings)
        .set({
          quantityMicro: holding.quantityMicro - qty,
          costBasisCents: holding.costBasisCents - removedCost,
        })
        .where(eq(holdings.id, holding.id));
    }

    const credited = await tx
      .update(wallets)
      .set({ cashCents: sql`${wallets.cashCents} + ${proceeds}` })
      .where(eq(wallets.id, wallet.id))
      .returning({ cashCents: wallets.cashCents })
      .get();
    if (!credited) throw new AppError("Wallet not found.", 404);

    return tx
      .insert(transactions)
      .values({
        userId,
        portfolioId,
        type: "SELL",
        symbol: order.symbol,
        quantityMicro: qty,
        price,
        amountCents: proceeds,
        realizedPlCents: realized,
        cashAfterCents: credited.cashCents,
        priceSource: exec.source,
      })
      .returning()
      .get();
  });
}

/** Validated order from the API → fetch an authoritative price → execute. */
export async function placeTrade(userId: number, order: TradeInput) {
  const quote = await getQuote(order.symbol, "trade");

  if (quote.stale) {
    throw new AppError(
      `Couldn't get a current price for ${order.symbol} right now (market data limit or outage). Please try again shortly.`,
      503,
      "price_unavailable",
    );
  }
  if (order.side === "BUY" && !["Common Stock", "ETF", "Unknown"].includes(quote.instrumentType)) {
    throw new AppError(`${order.symbol} is a ${quote.instrumentType}. Only stocks and ETFs are supported.`, 422);
  }
  if (!quote.isMarketOpen && !env().ALLOW_TRADING_WHEN_MARKET_CLOSED) {
    throw new AppError("The market is closed. Orders can be placed during regular trading hours.", 409, "market_closed");
  }

  const source: PriceSource =
    quote.source === "demo" ? "demo" : quote.isMarketOpen ? "live" : "last_close";

  const db = await getDb();
  const portfolioId = await getPrimaryPortfolioId(userId);
  const tx = await executeOrder(db, userId, portfolioId, order, { price: quote.price, source });

  // Best effort: a snapshot failure must not fail a completed trade.
  try {
    await recordSnapshot(userId, { force: true });
  } catch (err) {
    console.error("[trading] snapshot after trade failed", err);
  }
  return { transaction: tx, quote };
}
