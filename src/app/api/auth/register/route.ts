import { publicRoute, json, parseBody } from "@/server/http";
import { RegisterSchema } from "@/lib/validation";
import { registerUser } from "@/server/services/accounts";
import { createSession } from "@/server/auth/session";

export const POST = publicRoute(async (req) => {
  const input = await parseBody(req, RegisterSchema);
  const user = await registerUser(input);
  await createSession(user.id);
  return json({ user }, { status: 201 });
});
