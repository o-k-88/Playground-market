import "server-only";
import { MarketDataError, RateLimitError } from "@/server/errors";
import { CreditLimiter } from "./rate-limiter";
import {
  isSupportedInstrument,
  type Bar,
  type Instrument,
  type MarketDataProvider,
  type Quote,
} from "./types";

/**
 * Twelve Data adapter (https://twelvedata.com/docs).
 * The API key is sent in a request header from the server only; it is never
 * bundled into client code or returned in a response.
 */
const BASE_URL = "https://api.twelvedata.com";

type TdError = { status: "error"; code: number; message: string };
type TdQuote = {
  symbol: string;
  name: string;
  exchange: string;
  currency: string;
  datetime: string;
  timestamp: number;
  /** Unix time of the latest quote; `timestamp` is only the start of the daily bar. */
  last_quote_at?: number;
  close: string;
  previous_close?: string;
  change?: string;
  percent_change?: string;
  is_market_open?: boolean;
};
type TdSearchItem = {
  symbol: string;
  instrument_name: string;
  exchange: string;
  instrument_type: string;
  country: string;
  currency: string;
};
type TdSeries = {
  status: "ok";
  values: { datetime: string; open: string; high: string; low: string; close: string; volume?: string }[];
};

const num = (v: string | undefined | null) => {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

function isError(x: unknown): x is TdError {
  return typeof x === "object" && x !== null && (x as TdError).status === "error";
}

function toQuote(q: TdQuote): Quote | null {
  const price = num(q.close);
  if (price === null || price <= 0) return null;
  return {
    symbol: q.symbol.toUpperCase(),
    name: q.name,
    exchange: q.exchange,
    currency: q.currency ?? "USD",
    price,
    previousClose: num(q.previous_close),
    change: num(q.change),
    percentChange: num(q.percent_change),
    isMarketOpen: Boolean(q.is_market_open),
    asOf: q.last_quote_at
      ? new Date(q.last_quote_at * 1000)
      : q.timestamp
        ? new Date(q.timestamp * 1000)
        : new Date(),
  };
}

export class TwelveDataProvider implements MarketDataProvider {
  readonly id = "twelvedata" as const;
  private limiter: CreditLimiter;

  constructor(
    private readonly apiKey: string,
    creditsPerMinute: number,
    creditsPerDay = 800,
  ) {
    this.limiter = new CreditLimiter(creditsPerMinute, creditsPerDay);
  }

  private async get<T>(path: string, params: Record<string, string>, credits: number): Promise<T> {
    if (!this.limiter.tryTake(credits)) throw new RateLimitError();

    const url = new URL(path, BASE_URL);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

    let res: Response;
    try {
      res = await fetch(url, {
        headers: { Authorization: `apikey ${this.apiKey}` },
        signal: AbortSignal.timeout(10_000),
        cache: "no-store",
      });
    } catch {
      throw new MarketDataError("Could not reach the market data provider.");
    }
    if (res.status === 429) {
      this.limiter.exhaustMinute();
      throw new RateLimitError();
    }
    const body = (await res.json().catch(() => null)) as T | TdError | null;
    if (body === null) throw new MarketDataError("Market data provider returned an invalid response.");
    if (isError(body)) {
      if (body.code === 429) {
        this.limiter.exhaustMinute();
        throw new RateLimitError();
      }
      if (body.code === 401 || body.code === 403) {
        console.error("[twelvedata] auth/plan error:", body.message);
        throw new MarketDataError("Market data provider rejected the request (check the API key or plan).");
      }
      // 400/404 usually mean an unknown or unsupported symbol.
      throw new MarketDataError(body.message || "Market data unavailable.", "symbol_not_found");
    }
    return body as T;
  }

  private async usSearch(query: string): Promise<Instrument[]> {
    const body = await this.get<{ data: TdSearchItem[] }>(
      "/symbol_search",
      { symbol: query, outputsize: "30" },
      1,
    );
    return (body.data ?? [])
      .filter((i) => i.country === "United States")
      .map((i) => ({
        symbol: i.symbol.toUpperCase(),
        name: i.instrument_name,
        exchange: i.exchange,
        instrumentType: i.instrument_type,
        currency: i.currency || "USD",
      }));
  }

  async search(query: string): Promise<Instrument[]> {
    return (await this.usSearch(query)).filter(isSupportedInstrument);
  }

  async lookup(symbol: string): Promise<Instrument | null> {
    const matches = (await this.usSearch(symbol)).filter((i) => i.symbol === symbol.toUpperCase());
    // Prefer the primary NYSE/NASDAQ listing when a symbol appears on several venues.
    return matches.find((i) => /^(NYSE|NASDAQ)/i.test(i.exchange)) ?? matches[0] ?? null;
  }

  async quotes(symbols: string[]): Promise<{ quotes: Map<string, Quote>; skipped: string[] }> {
    const out = new Map<string, Quote>();
    if (symbols.length === 0) return { quotes: out, skipped: [] };
    // Twelve Data charges one credit per symbol. If the budget can't cover the
    // whole batch, fetch what it can; the caller serves the rest from cache.
    const affordable = Math.min(symbols.length, this.limiter.available());
    if (affordable === 0) throw new RateLimitError();
    const skipped = symbols.slice(affordable);
    symbols = symbols.slice(0, affordable);
    const body = await this.get<TdQuote | Record<string, TdQuote | TdError>>(
      "/quote",
      { symbol: symbols.join(",") },
      symbols.length,
    );
    if (symbols.length === 1) {
      const q = toQuote(body as TdQuote);
      if (q) out.set(symbols[0], q);
      return { quotes: out, skipped };
    }
    for (const [sym, item] of Object.entries(body as Record<string, TdQuote | TdError>)) {
      if (isError(item)) continue;
      const q = toQuote(item);
      if (q) out.set(sym.toUpperCase(), q);
    }
    return { quotes: out, skipped };
  }

  async dailyHistory(symbol: string, days: number): Promise<Bar[]> {
    const body = await this.get<TdSeries>(
      "/time_series",
      { symbol, interval: "1day", outputsize: String(Math.min(days, 5000)), order: "asc" },
      1,
    );
    return (body.values ?? [])
      .map((v) => ({
        date: v.datetime.slice(0, 10),
        open: num(v.open) ?? 0,
        high: num(v.high) ?? 0,
        low: num(v.low) ?? 0,
        close: num(v.close) ?? 0,
        volume: num(v.volume ?? null),
      }))
      .filter((b) => b.close > 0);
  }
}
