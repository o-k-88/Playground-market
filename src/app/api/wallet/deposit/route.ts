import { authedRoute, json, parseBody } from "@/server/http";
import { DepositSchema } from "@/lib/validation";
import { deposit } from "@/server/services/wallet";
import { recordSnapshot } from "@/server/services/portfolio";

export const POST = authedRoute(async (req, user) => {
  const { amount } = await parseBody(req, DepositSchema);
  const transaction = await deposit(user.id, amount);
  try {
    await recordSnapshot(user.id, { force: true });
  } catch (err) {
    console.error("[wallet] snapshot after deposit failed", err);
  }
  return json({ transaction }, { status: 201 });
});
