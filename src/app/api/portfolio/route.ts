import { authedRoute, json } from "@/server/http";
import { getPortfolioSummary, recordSnapshot } from "@/server/services/portfolio";

export const GET = authedRoute(async (_req, user) => {
  const summary = await getPortfolioSummary(user.id);
  await recordSnapshot(user.id, { summary });
  return json({ summary });
});
