import { publicRoute, json, parseBody } from "@/server/http";
import { LoginSchema } from "@/lib/validation";
import { authenticate } from "@/server/services/accounts";
import { createSession } from "@/server/auth/session";

export const POST = publicRoute(async (req) => {
  const input = await parseBody(req, LoginSchema);
  const user = await authenticate(input);
  await createSession(user.id);
  return json({ user });
});
