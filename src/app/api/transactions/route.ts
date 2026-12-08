import { z } from "zod";
import { authedRoute, json } from "@/server/http";
import { listTransactions } from "@/server/services/wallet";
import { TRANSACTION_TYPES } from "@/server/db/schema";
import { SymbolSchema } from "@/lib/validation";

const Query = z.object({
  type: z.enum(TRANSACTION_TYPES).optional(),
  symbol: SymbolSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
  before: z.coerce.number().int().positive().optional(),
});

export const GET = authedRoute(async (req, user) => {
  const params = Object.fromEntries(
    [...req.nextUrl.searchParams.entries()].filter(([, v]) => v !== ""),
  );
  const filter = Query.parse(params);
  return json(await listTransactions(user.id, filter));
});
