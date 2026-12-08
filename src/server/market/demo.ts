import "server-only";
import { CLOSE_MINUTE, isUsMarketOpen, nyClock, OPEN_MINUTE } from "./market-hours";
import type { Bar, Instrument, MarketDataProvider, Quote } from "./types";

/**
 * Offline demo market, used only when no TWELVE_DATA_API_KEY is configured
 * so the app is usable out of the box. Prices are *simulated*: a
 * deterministic random walk per symbol, so every user sees the same numbers
 * and history is stable between restarts. The UI labels this mode clearly.
 */

const CATALOG: (Instrument & { base: number; vol: number })[] = [
  ["AAPL", "Apple Inc.", "NASDAQ", "Common Stock", 230, 0.016],
  ["MSFT", "Microsoft Corporation", "NASDAQ", "Common Stock", 430, 0.015],
  ["NVDA", "NVIDIA Corporation", "NASDAQ", "Common Stock", 140, 0.03],
  ["AMZN", "Amazon.com, Inc.", "NASDAQ", "Common Stock", 200, 0.02],
  ["GOOGL", "Alphabet Inc. Class A", "NASDAQ", "Common Stock", 175, 0.018],
  ["META", "Meta Platforms, Inc.", "NASDAQ", "Common Stock", 580, 0.022],
  ["TSLA", "Tesla, Inc.", "NASDAQ", "Common Stock", 250, 0.035],
  ["NFLX", "Netflix, Inc.", "NASDAQ", "Common Stock", 700, 0.022],
  ["AMD", "Advanced Micro Devices, Inc.", "NASDAQ", "Common Stock", 150, 0.03],
  ["INTC", "Intel Corporation", "NASDAQ", "Common Stock", 22, 0.025],
  ["COST", "Costco Wholesale Corporation", "NASDAQ", "Common Stock", 900, 0.012],
  ["PEP", "PepsiCo, Inc.", "NASDAQ", "Common Stock", 160, 0.01],
  ["ADBE", "Adobe Inc.", "NASDAQ", "Common Stock", 500, 0.02],
  ["JPM", "JPMorgan Chase & Co.", "NYSE", "Common Stock", 220, 0.014],
  ["V", "Visa Inc.", "NYSE", "Common Stock", 280, 0.012],
  ["MA", "Mastercard Incorporated", "NYSE", "Common Stock", 500, 0.012],
  ["JNJ", "Johnson & Johnson", "NYSE", "Common Stock", 155, 0.009],
  ["WMT", "Walmart Inc.", "NYSE", "Common Stock", 80, 0.011],
  ["PG", "The Procter & Gamble Company", "NYSE", "Common Stock", 165, 0.009],
  ["KO", "The Coca-Cola Company", "NYSE", "Common Stock", 68, 0.008],
  ["DIS", "The Walt Disney Company", "NYSE", "Common Stock", 95, 0.017],
  ["BAC", "Bank of America Corporation", "NYSE", "Common Stock", 42, 0.016],
  ["XOM", "Exxon Mobil Corporation", "NYSE", "Common Stock", 115, 0.014],
  ["NKE", "NIKE, Inc.", "NYSE", "Common Stock", 78, 0.018],
  ["BA", "The Boeing Company", "NYSE", "Common Stock", 160, 0.022],
  ["IBM", "International Business Machines Corporation", "NYSE", "Common Stock", 210, 0.012],
  ["SPY", "SPDR S&P 500 ETF Trust", "NYSE", "ETF", 570, 0.009],
  ["VOO", "Vanguard S&P 500 ETF", "NYSE", "ETF", 525, 0.009],
  ["VTI", "Vanguard Total Stock Market ETF", "NYSE", "ETF", 285, 0.009],
  ["QQQ", "Invesco QQQ Trust", "NASDAQ", "ETF", 490, 0.012],
  ["DIA", "SPDR Dow Jones Industrial Average ETF", "NYSE", "ETF", 420, 0.008],
  ["IWM", "iShares Russell 2000 ETF", "NYSE", "ETF", 220, 0.013],
  ["VEA", "Vanguard FTSE Developed Markets ETF", "NYSE", "ETF", 50, 0.009],
  ["BND", "Vanguard Total Bond Market ETF", "NASDAQ", "ETF", 73, 0.003],
  ["GLD", "SPDR Gold Shares", "NYSE", "ETF", 240, 0.009],
  ["ARKK", "ARK Innovation ETF", "NYSE", "ETF", 50, 0.028],
].map(([symbol, name, exchange, instrumentType, base, vol]) => ({
  symbol: symbol as string,
  name: name as string,
  exchange: exchange as string,
  instrumentType: instrumentType as string,
  currency: "USD",
  base: base as number,
  vol: vol as number,
}));

const BY_SYMBOL = new Map(CATALOG.map((c) => [c.symbol, c]));

// ------------------------------------------------------ deterministic RNG

function fnv1a(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function gaussian(seed: string) {
  // Two uniforms from independent hashes, Box–Muller.
  const u1 = (fnv1a(seed + "a") + 1) / 4294967297;
  const u2 = (fnv1a(seed + "b") + 1) / 4294967297;
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

const DAY_MS = 86_400_000;
const dayNumber = (isoDate: string) => Math.floor(Date.parse(isoDate + "T00:00:00Z") / DAY_MS);
const isoFromDay = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);
const isWeekday = (n: number) => {
  const wd = new Date(n * DAY_MS).getUTCDay();
  return wd >= 1 && wd <= 5;
};

/** Anchor: the walk starts at `base` on this day and evolves forward. */
const ANCHOR_DAY = dayNumber("2020-01-01");
const REFERENCE_DAY = dayNumber("2026-01-02");
const DRIFT = 0.0003; // ~7.5%/yr

function dailyReturn(symbol: string, day: number, vol: number) {
  return DRIFT + vol * gaussian(`${symbol}:${day}`);
}

/** Closing prices for every trading day from ANCHOR_DAY through `untilDay`. */
const closeCache = new Map<string, { until: number; closes: Map<number, number> }>();

function closes(symbol: string, untilDay: number) {
  const meta = BY_SYMBOL.get(symbol)!;
  const hit = closeCache.get(symbol);
  if (hit && hit.until >= untilDay) return hit.closes;
  const raw = new Map<number, number>();
  let logP = 0;
  let refLog = 0;
  for (let d = ANCHOR_DAY; d <= Math.max(untilDay, REFERENCE_DAY); d++) {
    if (!isWeekday(d)) continue;
    logP += dailyReturn(symbol, d, meta.vol);
    if (d <= untilDay) raw.set(d, logP);
    if (d <= REFERENCE_DAY) refLog = logP;
  }
  // Scale so the simulated close on REFERENCE_DAY equals `base`; keeps
  // prices in a realistic range regardless of how the walk wandered.
  const out = new Map<number, number>();
  for (const [d, l] of raw) out.set(d, meta.base * Math.exp(l - refLog));
  closeCache.set(symbol, { until: untilDay, closes: out });
  return out;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function lastTradingDayOnOrBefore(day: number) {
  let d = day;
  while (!isWeekday(d)) d--;
  return d;
}

export class DemoProvider implements MarketDataProvider {
  readonly id = "demo" as const;

  async search(query: string): Promise<Instrument[]> {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return CATALOG.filter(
      (c) => c.symbol.toLowerCase().startsWith(q) || c.name.toLowerCase().includes(q),
    )
      .sort((a, b) => Number(b.symbol.toLowerCase() === q) - Number(a.symbol.toLowerCase() === q))
      .slice(0, 20)
      .map(({ symbol, name, exchange, instrumentType, currency }) => ({
        symbol,
        name,
        exchange,
        instrumentType,
        currency,
      }));
  }

  async quotes(symbols: string[]): Promise<{ quotes: Map<string, Quote>; skipped: string[] }> {
    const now = new Date();
    const clock = nyClock(now);
    const today = dayNumber(clock.date);
    const open = isUsMarketOpen(now);
    const out = new Map<string, Quote>();

    for (const symbol of symbols) {
      const meta = BY_SYMBOL.get(symbol);
      if (!meta) continue;
      const series = closes(symbol, today);
      // Today's session counts only once the bell has rung.
      const sessionStarted = isWeekday(today) && clock.minutes >= OPEN_MINUTE;
      const lastDay = sessionStarted ? today : lastTradingDayOnOrBefore(today - 1);
      const prevDay = lastTradingDayOnOrBefore(lastDay - 1);
      const prevClose = series.get(prevDay)!;
      let price = series.get(lastDay)!;

      if (open && lastDay === today) {
        // Interpolate toward today's close, with a little minute-level noise.
        const progress = (clock.minutes - OPEN_MINUTE) / (CLOSE_MINUTE - OPEN_MINUTE);
        const logMove = Math.log(price / prevClose) * progress;
        const noise = meta.vol * 0.15 * gaussian(`${symbol}:${today}:${clock.minutes}`);
        price = prevClose * Math.exp(logMove + noise);
      }

      price = round2(price);
      const change = round2(price - prevClose);
      out.set(symbol, {
        symbol,
        name: meta.name,
        exchange: meta.exchange,
        instrumentType: meta.instrumentType,
        currency: "USD",
        price,
        previousClose: round2(prevClose),
        change,
        percentChange: Math.round((change / prevClose) * 100 * 1000) / 1000,
        isMarketOpen: open,
        asOf: now,
      });
    }
    return { quotes: out, skipped: [] };
  }

  async dailyHistory(symbol: string, days: number): Promise<Bar[]> {
    if (!BY_SYMBOL.has(symbol)) return [];
    const clock = nyClock();
    const today = dayNumber(clock.date);
    const series = closes(symbol, today);
    const meta = BY_SYMBOL.get(symbol)!;
    const sessionDone = clock.minutes >= CLOSE_MINUTE;

    const bars: Bar[] = [];
    let prev: number | undefined;
    for (const [d, close] of series) {
      if (d === today && !sessionDone) continue;
      const open = prev ?? close;
      const wiggle = Math.abs(gaussian(`${symbol}:${d}:hl`)) * meta.vol * 0.5;
      bars.push({
        date: isoFromDay(d),
        open: round2(open),
        high: round2(Math.max(open, close) * (1 + wiggle)),
        low: round2(Math.min(open, close) * (1 - wiggle)),
        close: round2(close),
        volume: Math.round(1_000_000 * (5 + Math.abs(gaussian(`${symbol}:${d}:v`)) * 10)),
      });
      prev = close;
    }
    return bars.slice(-days);
  }
}

export const DEMO_POPULAR = ["SPY", "QQQ", "AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "TSLA"];
