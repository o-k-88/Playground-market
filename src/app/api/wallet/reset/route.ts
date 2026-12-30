import { authedRoute, json } from "@/server/http";
import { resetAccount } from "@/server/services/wallet";

export const POST = authedRoute(async (_req, user) => {
  await resetAccount(user.id);
  return json({ ok: true });
});
