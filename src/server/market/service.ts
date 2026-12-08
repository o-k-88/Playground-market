import "server-only";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { getDb } from "@/server/db/client";
import { stockPriceHistory, stocks } from "@/server/db/schema";
import { env } from "@/server/env";
import { AppError, MarketDataError, NotFoundError, RateLimitError } from "@/server/errors";
import type { HistoryRange } from "@/lib/validation";
import { DemoProvider, DEMO_POPULAR } from "./demo";
import { isUsMarketOpen } from "./market-hours";
import { TwelveDataProvider } from "./twelvedata";
import { isSupportedExchange, type Bar, type Instrument, type MarketDataProvider, type Quote } from "./types";

/*
 * The market service is the only thing the rest of the app talks to for
 * prices. It caches quotes and daily history in SQLite, respects provider
 * rate limits, and degrades to the last known price (flagged `stale`)
 * instead of failing when the provider is unavailable.
 */

export type MarketQuote = Quote & {
  instrumentType: string;
  source: MarketDataProvider["id"];
  fetchedAt: Date;
  /** True when we could not refresh and are serving an older cached value. */
  stale: boolean;
};

export type MarketStatus = { provider: MarketDataProvider["id"]; isOpen: boolean };

/** How old a cached quote may be before we try to refresh it. */
export const QUOTE_MAX_AGE = {
  /** Price used to execute a trade. */
  trade: { open: 30_000, closed: 30 * 60_000 },
  /** Prices shown on screens. */
  display: { open: 2 * 60_000, closed: 30 * 60_000 },
} as const;

const HISTORY_DAYS = 1300; // ~5 years of trading days, one request.
const HISTORY_MAX_AGE_MS = 6 * 60 * 60_000;

const globalForMarket = globalThis as unknown as {
  __marketProvider?: MarketDataProvider;
  __searchCache?: Map<string, { at: number; results: Instrument[] }>;
};

export function getProvider(): MarketDataProvider {
  if (!globalForMarket.__marketProvider) {
    const { TWELVE_DATA_API_KEY, TWELVE_DATA_CREDITS_PER_MINUTE } = env();
    globalForMarket.__marketProvider = TWELVE_DATA_API_KEY
      ? new TwelveDataProvider(TWELVE_DATA_API_KEY, TWELVE_DATA_CREDITS_PER_MINUTE)
      : new DemoProvider();
  }
  return globalForMarket.__marketProvider;
}

export function marketStatus(): MarketStatus {
  return { provider: getProvider().id, isOpen: isUsMarketOpen() };
}

export function popularSymbols() {
  return DEMO_POPULAR;
}

type StockRow = typeof stocks.$inferSelect;

function rowToQuote(row: StockRow, stale: boolean): MarketQuote | null {
  if (row.price === null || !row.quoteFetchedAt) return null;
  return {
    symbol: row.symbol,
    name: row.name,
    exchange: row.exchange,
    currency: row.currency,
    instrumentType: row.instrumentType,
    price: row.price,
    previousClose: row.previousClose,
    change: row.change,
    percentChange: row.percentChange,
    isMarketOpen: Boolean(row.isMarketOpen),
    asOf: row.quoteAsOf ?? row.quoteFetchedAt,
    fetchedAt: row.quoteFetchedAt,
    source: (row.source as MarketDataProvider["id"]) ?? getProvider().id,
    stale,
  };
}

function isFresh(row: StockRow, purpose: keyof typeof QUOTE_MAX_AGE, now: number) {
  if (row.price === null || !row.quoteFetchedAt) return false;
  // Never mix prices from a different provider (e.g. after adding an API key).
  if (row.source !== getProvider().id) return false;
  const marketOpen = isUsMarketOpen(new Date(now)) || Boolean(row.isMarketOpen);
  const maxAge = QUOTE_MAX_AGE[purpose][marketOpen ? "open" : "closed"];
  return now - row.quoteFetchedAt.getTime() <= maxAge;
}

/** Runs several writes in one round trip, atomically. */
async function batch(items: BatchItem<"sqlite">[]) {
  if (items.length === 0) return;
  const db = await getDb();
  await db.batch(items as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
}

async function saveQuotes(quotes: Quote[], source: MarketDataProvider["id"]) {
  if (quotes.length === 0) return;
  const db = await getDb();
  const now = new Date();
  await batch(
    quotes.map((q) =>
      db
        .insert(stocks)
        .values({
          symbol: q.symbol,
          name: q.name,
          exchange: q.exchange,
          instrumentType: q.instrumentType ?? "Unknown",
          currency: q.currency,
          price: q.price,
          previousClose: q.previousClose,
          change: q.change,
          percentChange: q.percentChange,
          isMarketOpen: q.isMarketOpen,
          quoteAsOf: q.asOf,
          quoteFetchedAt: now,
          source,
        })
        .onConflictDoUpdate({
          target: stocks.symbol,
          set: {
            name: q.name,
            exchange: q.exchange,
            currency: q.currency,
            price: q.price,
            previousClose: q.previousClose,
            change: q.change,
            percentChange: q.percentChange,
            isMarketOpen: q.isMarketOpen,
            quoteAsOf: q.asOf,
            quoteFetchedAt: now,
            source,
            updatedAt: now,
          },
        }),
    ),
  );
}

export type QuotesResult = {
  quotes: Map<string, MarketQuote>;
  /** Requested symbols we could not price freshly (missing, or served stale). */
  unavailable: string[];
  /** Why the refresh failed, if it did (e.g. rate limit). */
  error?: AppError;
};

/**
 * Quotes for many symbols at once, served from cache where fresh. Symbols
 * the provider does not know (and that were never cached) are omitted.
 */
export async function getQuotes(
  symbols: string[],
  purpose: keyof typeof QUOTE_MAX_AGE = "display",
): Promise<Map<string, MarketQuote>> {
  const r = await getQuotesDetailed(symbols, purpose);
  // If we could serve nothing at all and the provider failed, surface why.
  if (r.quotes.size === 0 && r.error && r.error.code !== "symbol_not_found") throw r.error;
  return r.quotes;
}

export async function getQuotesDetailed(
  symbols: string[],
  purpose: keyof typeof QUOTE_MAX_AGE = "display",
): Promise<QuotesResult> {
  const unique = [...new Set(symbols.map((s) => s.toUpperCase()))];
  const result = new Map<string, MarketQuote>();
  if (unique.length === 0) return { quotes: result, unavailable: [] };

  const db = await getDb();
  const now = Date.now();
  const rows = await db.select().from(stocks).where(inArray(stocks.symbol, unique)).all();
  const bySymbol = new Map(rows.map((r) => [r.symbol, r]));

  const toFetch = unique.filter((s) => {
    const row = bySymbol.get(s);
    return !row || !isFresh(row, purpose, now);
  });

  let fetchError: unknown;
  let skipped = false;
  if (toFetch.length > 0) {
    const provider = getProvider();
    try {
      // Batch requests in chunks the provider accepts.
      for (let i = 0; i < toFetch.length; i += 100) {
        const fetched = await provider.quotes(toFetch.slice(i, i + 100));
        await saveQuotes([...fetched.quotes.values()], provider.id);
        if (fetched.skipped.length > 0) skipped = true;
      }
    } catch (err) {
      fetchError = err;
      if (!(err instanceof AppError)) console.error("[market] quote refresh failed", err);
    }
  }

  const refreshed = await db.select().from(stocks).where(inArray(stocks.symbol, unique)).all();
  for (const row of refreshed) {
    const q = rowToQuote(row, !isFresh(row, purpose, Date.now()));
    if (q) result.set(row.symbol, q);
  }

  const unavailable = unique.filter((s) => !result.get(s) || result.get(s)!.stale);
  let error = fetchError instanceof AppError ? fetchError : undefined;
  // The provider skipped part of the batch to stay within its credit budget.
  if (!error && skipped) error = new RateLimitError();
  return { quotes: result, unavailable, error };
}

/**
 * Fills in the instrument type (stock vs ETF) for symbols first seen via a
 * quote, which doesn't carry it. Best effort: one lookup per symbol, ever.
 */
async function resolveInstrumentType(symbol: string) {
  const provider = getProvider();
  if (!provider.lookup) return;
  try {
    const inst = await provider.lookup(symbol);
    if (inst) await saveInstruments([inst]);
  } catch {
    /* rate limited or unavailable: try again next time */
  }
}

export async function getQuote(symbol: string, purpose: keyof typeof QUOTE_MAX_AGE = "display") {
  const quotes = await getQuotes([symbol], purpose);
  let q = quotes.get(symbol.toUpperCase());
  if (!q) throw new NotFoundError(`No market data found for ${symbol.toUpperCase()}.`);
  if (!isSupportedExchange(q.exchange)) {
    throw new AppError(`${q.symbol} trades on ${q.exchange}. Only NYSE and NASDAQ listings are supported.`, 422, "unsupported_exchange");
  }
  if (q.instrumentType === "Unknown") {
    await resolveInstrumentType(q.symbol);
    const row = await getInstrument(q.symbol);
    if (row) q = { ...q, instrumentType: row.instrumentType };
  }
  return q;
}

// ------------------------------------------------------------- search ---

export type SearchResult = Instrument & {
  price: number | null;
  percentChange: number | null;
};

export async function searchStocks(query: string): Promise<SearchResult[]> {
  const q = query.trim();
  if (q.length === 0) return [];
  const key = `${getProvider().id}:${q.toLowerCase()}`;
  globalForMarket.__searchCache ??= new Map();
  const cache = globalForMarket.__searchCache;

  let instruments: Instrument[];
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 10 * 60_000) {
    instruments = hit.results;
  } else {
    instruments = await getProvider().search(q);
    cache.set(key, { at: Date.now(), results: instruments });
    if (cache.size > 500) cache.delete(cache.keys().next().value!);
    await saveInstruments(instruments);
  }

  // Attach last known prices from cache (no extra API credits spent).
  const db = await getDb();
  const rows = instruments.length
    ? await db
        .select({ symbol: stocks.symbol, price: stocks.price, percentChange: stocks.percentChange })
        .from(stocks)
        .where(inArray(stocks.symbol, instruments.map((i) => i.symbol)))
        .all()
    : [];
  const prices = new Map(rows.map((r) => [r.symbol, r]));
  return instruments.map((i) => ({
    ...i,
    price: prices.get(i.symbol)?.price ?? null,
    percentChange: prices.get(i.symbol)?.percentChange ?? null,
  }));
}

async function saveInstruments(instruments: Instrument[]) {
  if (instruments.length === 0) return;
  const db = await getDb();
  await batch(
    instruments.map((i) =>
      db
        .insert(stocks)
        .values({
          symbol: i.symbol,
          name: i.name,
          exchange: i.exchange,
          instrumentType: i.instrumentType,
          currency: i.currency,
        })
        .onConflictDoUpdate({
          target: stocks.symbol,
          set: { name: i.name, exchange: i.exchange, instrumentType: i.instrumentType },
        }),
    ),
  );
}

// ------------------------------------------------------------ history ---

const RANGE_DAYS: Record<HistoryRange, number> = {
  "1M": 31,
  "3M": 92,
  "6M": 183,
  "1Y": 366,
  "5Y": 5 * 366,
};

export type HistoryResult = { bars: Bar[]; stale: boolean; message?: string };

export async function getHistory(symbol: string, range: HistoryRange): Promise<HistoryResult> {
  const sym = symbol.toUpperCase();
  const db = await getDb();
  const row = await db.select().from(stocks).where(eq(stocks.symbol, sym)).get();
  if (!row) throw new NotFoundError(`Unknown symbol ${sym}.`);

  let stale = false;
  let message: string | undefined;
  const provider = getProvider();
  const needsRefresh =
    !row.historyFetchedAt ||
    row.source !== provider.id ||
    Date.now() - row.historyFetchedAt.getTime() > HISTORY_MAX_AGE_MS;

  if (needsRefresh) {
    try {
      const bars = await provider.dailyHistory(sym, HISTORY_DAYS);
      // Replace the cached series atomically, in one round trip.
      const writes: BatchItem<"sqlite">[] = [
        db.delete(stockPriceHistory).where(eq(stockPriceHistory.symbol, sym)),
      ];
      for (let i = 0; i < bars.length; i += 200) {
        writes.push(
          db.insert(stockPriceHistory).values(bars.slice(i, i + 200).map((b) => ({ symbol: sym, ...b }))),
        );
      }
      writes.push(db.update(stocks).set({ historyFetchedAt: new Date() }).where(eq(stocks.symbol, sym)));
      await batch(writes);
    } catch (err) {
      stale = true;
      message =
        err instanceof MarketDataError
          ? err.message
          : "Historical prices are temporarily unavailable.";
      if (!(err instanceof AppError)) console.error("[market] history refresh failed", err);
    }
  }

  const from = new Date(Date.now() - RANGE_DAYS[range] * 86_400_000).toISOString().slice(0, 10);
  const bars = await db
    .select({
      date: stockPriceHistory.date,
      open: stockPriceHistory.open,
      high: stockPriceHistory.high,
      low: stockPriceHistory.low,
      close: stockPriceHistory.close,
      volume: stockPriceHistory.volume,
    })
    .from(stockPriceHistory)
    .where(and(eq(stockPriceHistory.symbol, sym), gte(stockPriceHistory.date, from)))
    .orderBy(sql`${stockPriceHistory.date} asc`)
    .all();

  if (bars.length === 0 && !message) message = "No historical data is available for this symbol.";
  return { bars, stale, message };
}

/** Instrument metadata if we have seen this symbol before. */
export async function getInstrument(symbol: string) {
  const db = await getDb();
  return (await db.select().from(stocks).where(eq(stocks.symbol, symbol.toUpperCase())).get()) ?? null;
}
