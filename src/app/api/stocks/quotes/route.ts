import { z } from "zod";
import { authedRoute, json } from "@/server/http";
import { getQuotes } from "@/server/market/service";
import { SymbolSchema } from "@/lib/validation";

const Query = z.object({ symbols: z.array(SymbolSchema).min(1).max(30) });

/** Batch quotes, e.g. /api/stocks/quotes?symbols=AAPL,MSFT */
export const GET = authedRoute(async (req) => {
  const raw = (req.nextUrl.searchParams.get("symbols") ?? "").split(",").filter(Boolean);
  const { symbols } = Query.parse({ symbols: raw });
  const quotes = await getQuotes(symbols, "display");
  return json({ quotes: symbols.map((s) => quotes.get(s) ?? { symbol: s, missing: true }) });
});
