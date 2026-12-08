import { z } from "zod";
import { PERFORMANCE_RANGES } from "@/lib/validation";

/**
 * Dashboard widget model, shared by the client editor and the server, which
 * validates every layout before saving it.
 */

export const WIDGET_SIZES = ["sm", "md", "lg", "full"] as const;
export type WidgetSize = (typeof WIDGET_SIZES)[number];

const symbol = z.string().regex(/^[A-Z][A-Z0-9.\-]{0,9}$/);

const base = {
  id: z.string().min(1).max(40),
  size: z.enum(WIDGET_SIZES),
  title: z.string().trim().max(40).optional(),
};

export const WidgetSchema = z.discriminatedUnion("type", [
  z.object({ ...base, type: z.literal("total-value") }),
  z.object({ ...base, type: z.literal("cash") }),
  z.object({ ...base, type: z.literal("invested") }),
  z.object({ ...base, type: z.literal("market-value") }),
  z.object({ ...base, type: z.literal("unrealized-pl") }),
  z.object({ ...base, type: z.literal("realized-pl") }),
  z.object({ ...base, type: z.literal("day-change") }),
  z.object({
    ...base,
    type: z.literal("holdings"),
    settings: z.object({
      sortBy: z.enum(["value", "symbol", "dayChange", "unrealizedPl"]).default("value"),
    }),
  }),
  z.object({
    ...base,
    type: z.literal("performance"),
    settings: z.object({
      range: z.enum(PERFORMANCE_RANGES).default("1M"),
      metric: z.enum(["value", "return"]).default("value"),
    }),
  }),
  z.object({ ...base, type: z.literal("allocation") }),
  z.object({
    ...base,
    type: z.literal("recent-transactions"),
    settings: z.object({ count: z.number().int().min(3).max(25).default(6) }),
  }),
  z.object({
    ...base,
    type: z.literal("watchlist"),
    settings: z.object({ symbols: z.array(symbol).max(20).default([]) }),
  }),
]);

export type Widget = z.infer<typeof WidgetSchema>;
export type WidgetType = Widget["type"];

export const LayoutSchema = z
  .array(WidgetSchema)
  .max(30, "A dashboard can hold at most 30 widgets")
  .refine((ws) => new Set(ws.map((w) => w.id)).size === ws.length, "Widget ids must be unique");
export type Layout = z.infer<typeof LayoutSchema>;

export const WIDGET_CATALOG: Record<
  WidgetType,
  { label: string; description: string; defaultSize: WidgetSize }
> = {
  "total-value": { label: "Total portfolio value", description: "Cash plus market value of holdings, with overall return.", defaultSize: "sm" },
  cash: { label: "Available cash", description: "Virtual cash you can invest.", defaultSize: "sm" },
  invested: { label: "Total invested", description: "Cost basis of the shares you currently hold.", defaultSize: "sm" },
  "market-value": { label: "Market value", description: "Current value of your holdings.", defaultSize: "sm" },
  "unrealized-pl": { label: "Unrealized P/L", description: "Paper gains or losses on open positions.", defaultSize: "sm" },
  "realized-pl": { label: "Realized P/L", description: "Gains or losses locked in by selling.", defaultSize: "sm" },
  "day-change": { label: "Today's change", description: "How much your holdings moved today.", defaultSize: "sm" },
  holdings: { label: "Holdings", description: "Every position with price, daily change and P/L.", defaultSize: "full" },
  performance: { label: "Performance chart", description: "Portfolio value or return over time.", defaultSize: "lg" },
  allocation: { label: "Allocation", description: "How your portfolio is split across positions and cash.", defaultSize: "md" },
  "recent-transactions": { label: "Recent activity", description: "Your latest deposits, buys and sells.", defaultSize: "md" },
  watchlist: { label: "Watchlist", description: "Track prices of stocks you don't own yet.", defaultSize: "md" },
};

export function newWidget(type: WidgetType, id: string): Widget {
  const size = WIDGET_CATALOG[type].defaultSize;
  switch (type) {
    case "holdings":
      return { id, type, size, settings: { sortBy: "value" } };
    case "performance":
      return { id, type, size, settings: { range: "1M", metric: "value" } };
    case "recent-transactions":
      return { id, type, size, settings: { count: 6 } };
    case "watchlist":
      return { id, type, size, settings: { symbols: ["SPY", "QQQ", "AAPL", "MSFT", "NVDA"] } };
    default:
      return { id, type, size } as Widget;
  }
}

export function defaultLayout(): Layout {
  const types: WidgetType[] = [
    "total-value",
    "cash",
    "unrealized-pl",
    "realized-pl",
    "performance",
    "allocation",
    "holdings",
    "recent-transactions",
    "watchlist",
  ];
  const layout = types.map((t, i) => newWidget(t, `w${i + 1}`));
  // The default chart sits next to the allocation donut.
  return layout.map((w) => (w.type === "allocation" ? { ...w, size: "sm" as const } : w))
    .map((w) => (w.type === "performance" ? { ...w, size: "lg" as const } : w));
}
