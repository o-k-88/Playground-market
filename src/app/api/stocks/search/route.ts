import { z } from "zod";
import { authedRoute, json } from "@/server/http";
import { searchStocks } from "@/server/market/service";

const Query = z.object({ q: z.string().trim().min(1, "Enter a search term").max(50) });

export const GET = authedRoute(async (req) => {
  const { q } = Query.parse({ q: req.nextUrl.searchParams.get("q") ?? "" });
  return json({ results: await searchStocks(q) });
});
