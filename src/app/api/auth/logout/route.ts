import { publicRoute, json } from "@/server/http";
import { destroySession } from "@/server/auth/session";

export const POST = publicRoute(async () => {
  await destroySession();
  return json({ ok: true });
});
