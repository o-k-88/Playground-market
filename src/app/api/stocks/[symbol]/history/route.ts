import { z } from "zod";
import { authedRoute, json } from "@/server/http";
import { getHistory, getQuote } from "@/server/market/service";
import { HISTORY_RANGES, SymbolSchema } from "@/lib/validation";

const Query = z.object({ range: z.enum(HISTORY_RANGES).default("6M") });

export const GET = authedRoute<{ symbol: string }>(async (req, _user, ctx) => {
  const symbol = SymbolSchema.parse((await ctx.params).symbol);
  const { range } = Query.parse({ range: req.nextUrl.searchParams.get("range") ?? undefined });
  // Ensures the symbol exists and is supported before spending a history call.
  await getQuote(symbol, "display");
  return json(await getHistory(symbol, range));
});
