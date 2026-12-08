import { authedRoute, json, parseBody } from "@/server/http";
import { TradeSchema } from "@/lib/validation";
import { placeTrade } from "@/server/services/trading";

/** Places a simulated market order. The price is always looked up server-side. */
export const POST = authedRoute(async (req, user) => {
  const order = await parseBody(req, TradeSchema);
  const { transaction, quote } = await placeTrade(user.id, order);
  return json({ transaction, quote }, { status: 201 });
});
