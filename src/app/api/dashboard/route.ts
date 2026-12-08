import { z } from "zod";
import { authedRoute, json, parseBody } from "@/server/http";
import { defaultLayout, LayoutSchema } from "@/lib/dashboard";
import { getLayout, saveLayout } from "@/server/services/dashboard";

export const GET = authedRoute(async (_req, user) => json({ layout: await getLayout(user.id) }));

export const PUT = authedRoute(async (req, user) => {
  const { layout } = await parseBody(req, z.object({ layout: LayoutSchema }));
  await saveLayout(user.id, layout);
  return json({ layout });
});

/** Reset to the default layout. */
export const DELETE = authedRoute(async (_req, user) => {
  const layout = defaultLayout();
  await saveLayout(user.id, layout);
  return json({ layout });
});
