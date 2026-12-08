import { z } from "zod";
import { authedRoute, json } from "@/server/http";
import { getPerformance, getPortfolioSummary } from "@/server/services/portfolio";
import { PERFORMANCE_RANGES } from "@/lib/validation";

const Query = z.object({ range: z.enum(PERFORMANCE_RANGES).default("1M") });

export const GET = authedRoute(async (req, user) => {
  const { range } = Query.parse({ range: req.nextUrl.searchParams.get("range") ?? undefined });
  const summary = await getPortfolioSummary(user.id);
  return json({ points: await getPerformance(user.id, range, summary) });
});
