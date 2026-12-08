import { authedRoute, json } from "@/server/http";
import { getQuote } from "@/server/market/service";
import { SymbolSchema } from "@/lib/validation";

export const GET = authedRoute<{ symbol: string }>(async (_req, _user, ctx) => {
  const symbol = SymbolSchema.parse((await ctx.params).symbol);
  return json({ quote: await getQuote(symbol, "display") });
});
