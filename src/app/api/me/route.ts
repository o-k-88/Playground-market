import { authedRoute, json } from "@/server/http";
import { getWallet } from "@/server/services/wallet";
import { marketStatus } from "@/server/market/service";

export const GET = authedRoute(async (_req, user) => {
  const wallet = await getWallet(user.id);
  return json({ user, cashCents: wallet.cashCents, market: marketStatus() });
});
