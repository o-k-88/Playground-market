import { authedRoute, json } from "@/server/http";
import { getQuotesDetailed, marketStatus, popularSymbols } from "@/server/market/service";

/** Market status plus quotes for a short list of popular symbols. */
export const GET = authedRoute(async () => {
  const symbols = popularSymbols();
  const { quotes, unavailable, error } = await getQuotesDetailed(symbols, "display");
  let message: string | undefined;
  if (unavailable.length > 0) {
    message =
      error?.code === "rate_limited"
        ? `Some prices (${unavailable.join(", ")}) are briefly unavailable because of the market data rate limit. Refresh in a minute.`
        : `Prices for ${unavailable.join(", ")} are temporarily unavailable.`;
  }
  return json({
    status: marketStatus(),
    quotes: symbols.map((s) => quotes.get(s)).filter(Boolean),
    message,
  });
});
