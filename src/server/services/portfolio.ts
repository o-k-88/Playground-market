import "server-only";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { holdings, portfolioSnapshots, stocks, transactions, wallets } from "@/server/db/schema";
import { averageCost, microToShares, percent, valueCents } from "@/server/money";
import { getQuotes, type MarketQuote } from "@/server/market/service";
import type { PerformanceRange } from "@/lib/validation";
import { getPrimaryPortfolioId, getWallet } from "./wallet";

/** All values in cents unless the name says otherwise. Computed on the server only. */
export type HoldingView = {
  symbol: string;
  name: string;
  shares: number;
  averageCost: number; // dollars per share
  costBasisCents: number;
  price: number | null; // dollars per share
  previousClose: number | null;
  marketValueCents: number;
  unrealizedPlCents: number;
  unrealizedPlPct: number | null;
  dayChangeCents: number | null;
  dayChangePct: number | null;
  weightPct: number;
  priceStale: boolean;
  priceMissing: boolean;
};

export type PortfolioSummary = {
  cashCents: number;
  investedCents: number;
  marketValueCents: number;
  totalValueCents: number;
  unrealizedPlCents: number;
  unrealizedPlPct: number | null;
  realizedPlCents: number;
  dayChangeCents: number;
  dayChangePct: number | null;
  netDepositsCents: number;
  totalReturnCents: number;
  totalReturnPct: number | null;
  holdings: HoldingView[];
  /** Symbols priced from an old cache or not priced at all. */
  priceWarnings: string[];
  asOf: string;
};

export async function getPortfolioSummary(userId: number): Promise<PortfolioSummary> {
  const db = await getDb();
  const [wallet, portfolioId] = await Promise.all([getWallet(userId), getPrimaryPortfolioId(userId)]);

  const rows = await db
    .select({
      symbol: holdings.symbol,
      quantityMicro: holdings.quantityMicro,
      costBasisCents: holdings.costBasisCents,
      name: stocks.name,
    })
    .from(holdings)
    .leftJoin(stocks, eq(stocks.symbol, holdings.symbol))
    .where(eq(holdings.portfolioId, portfolioId))
    .all();

  let quotes = new Map<string, MarketQuote>();
  try {
    quotes = await getQuotes(rows.map((r) => r.symbol), "display");
  } catch (err) {
    // Fall through: every holding is valued at cost and flagged below.
    console.warn("[portfolio] quotes unavailable", err instanceof Error ? err.message : err);
  }

  const realized =
    (
      await db
        .select({ total: sql<number>`coalesce(sum(${transactions.realizedPlCents}), 0)` })
        .from(transactions)
        .where(eq(transactions.userId, userId))
        .get()
    )?.total ?? 0;

  const priceWarnings: string[] = [];
  let investedCents = 0;
  let marketValueCents = 0;
  let dayChangeCents = 0;
  let previousValueCents = 0;

  const views: HoldingView[] = rows.map((r) => {
    const q = quotes.get(r.symbol);
    const price = q?.price ?? null;
    // Without any price we value the position at cost rather than zero.
    const mv = price !== null ? valueCents(r.quantityMicro, price) : r.costBasisCents;
    const unrealized = mv - r.costBasisCents;
    let dayChange: number | null = null;
    if (q && q.previousClose) {
      const prev = valueCents(r.quantityMicro, q.previousClose);
      dayChange = mv - prev;
      dayChangeCents += dayChange;
      previousValueCents += prev;
    }
    if (!q || q.stale) priceWarnings.push(r.symbol);
    investedCents += r.costBasisCents;
    marketValueCents += mv;

    return {
      symbol: r.symbol,
      name: r.name ?? q?.name ?? r.symbol,
      shares: microToShares(r.quantityMicro),
      averageCost: averageCost(r.costBasisCents, r.quantityMicro),
      costBasisCents: r.costBasisCents,
      price,
      previousClose: q?.previousClose ?? null,
      marketValueCents: mv,
      unrealizedPlCents: unrealized,
      unrealizedPlPct: percent(unrealized, r.costBasisCents),
      dayChangeCents: dayChange,
      dayChangePct: q?.percentChange ?? null,
      weightPct: 0,
      priceStale: Boolean(q?.stale),
      priceMissing: !q,
    };
  });

  const totalValueCents = wallet.cashCents + marketValueCents;
  for (const v of views) v.weightPct = percent(v.marketValueCents, totalValueCents) ?? 0;

  const unrealizedPlCents = marketValueCents - investedCents;
  const netDepositsCents = wallet.totalDepositedCents;
  const totalReturnCents = totalValueCents - netDepositsCents;

  return {
    cashCents: wallet.cashCents,
    investedCents,
    marketValueCents,
    totalValueCents,
    unrealizedPlCents,
    unrealizedPlPct: percent(unrealizedPlCents, investedCents),
    realizedPlCents: realized,
    dayChangeCents,
    dayChangePct: percent(dayChangeCents, previousValueCents),
    netDepositsCents,
    totalReturnCents,
    totalReturnPct: percent(totalReturnCents, netDepositsCents),
    holdings: views.sort((a, b) => b.marketValueCents - a.marketValueCents),
    priceWarnings,
    asOf: new Date().toISOString(),
  };
}

// ---------------------------------------------------------- snapshots ---

const SNAPSHOT_INTERVAL_MS = 15 * 60_000;

/**
 * Stores a point-in-time valuation used by the performance chart. Called
 * whenever the dashboard loads (throttled) and after every trade/deposit.
 */
export async function recordSnapshot(
  userId: number,
  opts: { force?: boolean; summary?: PortfolioSummary } = {},
) {
  const db = await getDb();
  if (!opts.force) {
    const last = await db
      .select({ takenAt: portfolioSnapshots.takenAt })
      .from(portfolioSnapshots)
      .where(eq(portfolioSnapshots.userId, userId))
      .orderBy(desc(portfolioSnapshots.takenAt))
      .get();
    if (last && Date.now() - last.takenAt.getTime() < SNAPSHOT_INTERVAL_MS) return;
  }
  const s = opts.summary ?? (await getPortfolioSummary(userId));
  // Don't record valuations built on missing prices; they would distort the chart.
  if (s.holdings.some((h) => h.priceMissing)) return;
  // Quotes take a while to load. If the wallet changed meanwhile (e.g. an account
  // reset), this valuation is outdated and must not be written back. One statement,
  // so no write lock is held across an await.
  await db.run(sql`
    INSERT INTO ${portfolioSnapshots}
      (user_id, taken_at, total_value_cents, cash_cents, holdings_value_cents, cost_basis_cents, net_deposits_cents)
    SELECT ${userId}, ${Date.now()}, ${s.totalValueCents}, ${s.cashCents}, ${s.marketValueCents},
      ${s.investedCents}, ${s.netDepositsCents}
    FROM ${wallets}
    WHERE ${wallets.userId} = ${userId}
      AND ${wallets.cashCents} = ${s.cashCents}
      AND ${wallets.totalDepositedCents} = ${s.netDepositsCents}
  `);
}

export type PerformancePoint = {
  t: number; // epoch ms
  valueCents: number;
  netDepositsCents: number;
  returnCents: number;
  returnPct: number | null;
};

const RANGE_MS: Record<PerformanceRange, number | null> = {
  "1W": 7 * 86_400_000,
  "1M": 31 * 86_400_000,
  "3M": 92 * 86_400_000,
  "1Y": 366 * 86_400_000,
  ALL: null,
};

const MAX_POINTS = 240;

export async function getPerformance(
  userId: number,
  range: PerformanceRange,
  current?: PortfolioSummary,
): Promise<PerformancePoint[]> {
  const db = await getDb();
  const span = RANGE_MS[range];
  const where = span
    ? and(eq(portfolioSnapshots.userId, userId), gte(portfolioSnapshots.takenAt, new Date(Date.now() - span)))
    : eq(portfolioSnapshots.userId, userId);

  const rows = await db
    .select()
    .from(portfolioSnapshots)
    .where(where)
    .orderBy(portfolioSnapshots.takenAt)
    .all();

  // Downsample by keeping the last snapshot in each time bucket.
  let sampled = rows;
  if (rows.length > MAX_POINTS) {
    const start = rows[0].takenAt.getTime();
    const bucket = (rows[rows.length - 1].takenAt.getTime() - start) / MAX_POINTS || 1;
    const byBucket = new Map<number, (typeof rows)[number]>();
    for (const r of rows) byBucket.set(Math.floor((r.takenAt.getTime() - start) / bucket), r);
    sampled = [...byBucket.values()];
  }

  const points: PerformancePoint[] = sampled.map((r) => ({
    t: r.takenAt.getTime(),
    valueCents: r.totalValueCents,
    netDepositsCents: r.netDepositsCents,
    returnCents: r.totalValueCents - r.netDepositsCents,
    returnPct: percent(r.totalValueCents - r.netDepositsCents, r.netDepositsCents),
  }));

  if (current && current.priceWarnings.length === 0) {
    points.push({
      t: Date.now(),
      valueCents: current.totalValueCents,
      netDepositsCents: current.netDepositsCents,
      returnCents: current.totalReturnCents,
      returnPct: current.totalReturnPct,
    });
  }
  return points;
}

/** Wallet balance + quick numbers for the header, no market calls. */
export async function getAccountHeader(userId: number) {
  const db = await getDb();
  const w = await db.select({ cashCents: wallets.cashCents }).from(wallets).where(eq(wallets.userId, userId)).get();
  return { cashCents: w?.cashCents ?? 0 };
}

/** The user's position in one symbol, or null. */
export async function getPosition(userId: number, symbol: string) {
  const portfolioId = await getPrimaryPortfolioId(userId);
  const db = await getDb();
  const h = await db
    .select()
    .from(holdings)
    .where(and(eq(holdings.portfolioId, portfolioId), eq(holdings.symbol, symbol)))
    .get();
  if (!h) return null;
  return {
    shares: microToShares(h.quantityMicro),
    costBasisCents: h.costBasisCents,
    averageCost: averageCost(h.costBasisCents, h.quantityMicro),
  };
}
