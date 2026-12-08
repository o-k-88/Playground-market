export type Instrument = {
  symbol: string;
  name: string;
  exchange: string;
  instrumentType: string;
  currency: string;
};

export type Quote = {
  symbol: string;
  name: string;
  exchange: string;
  currency: string;
  /** Latest trade price while the market is open, otherwise the last close. */
  price: number;
  previousClose: number | null;
  change: number | null;
  percentChange: number | null;
  isMarketOpen: boolean;
  /** Instrument type when the provider includes it (e.g. "ETF"). */
  instrumentType?: string;
  /** Timestamp of the price according to the provider. */
  asOf: Date;
};

export type Bar = {
  date: string; // YYYY-MM-DD
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
};

/**
 * A source of market prices. Providers only *read* market data; order
 * execution, balances and P/L are handled entirely by our own backend.
 */
export interface MarketDataProvider {
  readonly id: "twelvedata" | "demo";
  search(query: string): Promise<Instrument[]>;
  /**
   * Quotes for the given symbols. Unknown symbols are simply absent;
   * `skipped` lists symbols not requested at all to stay within rate limits.
   */
  quotes(symbols: string[]): Promise<{ quotes: Map<string, Quote>; skipped: string[] }>;
  /** Exact metadata for one symbol (e.g. its instrument type), if the provider can tell. */
  lookup?(symbol: string): Promise<Instrument | null>;
  /** Daily bars, oldest first, up to `days` trading days. */
  dailyHistory(symbol: string, days: number): Promise<Bar[]>;
}

const US_EXCHANGES = /^(NYSE|NASDAQ)/i;
const SUPPORTED_TYPES = new Set(["Common Stock", "ETF"]);

export function isSupportedExchange(exchange: string) {
  return US_EXCHANGES.test(exchange);
}

export function isSupportedInstrument(i: Pick<Instrument, "exchange" | "instrumentType">) {
  return isSupportedExchange(i.exchange) && SUPPORTED_TYPES.has(i.instrumentType);
}
