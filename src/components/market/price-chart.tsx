"use client";

import { useEffect, useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader, CardTitle, CardAction } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { RangeToggle } from "@/components/app/range-toggle";
import { api } from "@/lib/api";
import { formatPct, formatPrice } from "@/lib/format";
import { HISTORY_RANGES, type HistoryRange } from "@/lib/validation";

type Bar = { date: string; close: number };

export function PriceChart({ symbol }: { symbol: string }) {
  const [range, setRange] = useState<HistoryRange>("6M");
  const [data, setData] = useState<{ key: string; bars: Bar[]; message: string | null } | null>(null);
  const key = `${symbol}:${range}`;
  // Show a skeleton while the requested range is loading.
  const bars = data?.key === key ? data.bars : null;
  const message = data?.key === key ? data.message : null;

  useEffect(() => {
    let cancelled = false;
    api<{ bars: Bar[]; message?: string }>(`/api/stocks/${encodeURIComponent(symbol)}/history?range=${range}`)
      .then((r) => !cancelled && setData({ key: `${symbol}:${range}`, bars: r.bars, message: r.message ?? null }))
      .catch((e) => {
        if (cancelled) return;
        setData({
          key: `${symbol}:${range}`,
          bars: [],
          message: e instanceof Error ? e.message : "Historical data unavailable.",
        });
      });
    return () => {
      cancelled = true;
    };
  }, [symbol, range]);

  const first = bars?.[0]?.close;
  const last = bars?.[bars.length - 1]?.close;
  const rangeChange = first && last ? ((last - first) / first) * 100 : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          Price history
          {rangeChange !== null && (
            <span className="ml-2 text-sm font-normal text-muted-foreground">{formatPct(rangeChange)} over {range}</span>
          )}
        </CardTitle>
        <CardAction>
          <RangeToggle options={HISTORY_RANGES} value={range} onChange={setRange} />
        </CardAction>
      </CardHeader>
      <CardContent>
        {bars === null ? (
          <Skeleton className="h-72 w-full" />
        ) : bars.length < 2 ? (
          <p className="flex h-72 items-center justify-center text-sm text-muted-foreground">
            {message ?? "Not enough historical data to draw a chart."}
          </p>
        ) : (
          <>
            <div className="h-72" role="img" aria-label={`${symbol} daily closing price, ${range}`}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={bars} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <defs>
                    <linearGradient id="priceFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--series-1)" stopOpacity={0.18} />
                      <stop offset="100%" stopColor="var(--series-1)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
                  <XAxis
                    dataKey="date"
                    tickLine={false}
                    axisLine={false}
                    minTickGap={48}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    tickFormatter={(d: string) =>
                      new Date(d + "T00:00:00").toLocaleDateString("en-US", range === "5Y" || range === "1Y" ? { month: "short", year: "2-digit" } : { month: "short", day: "numeric" })
                    }
                  />
                  <YAxis
                    domain={["auto", "auto"]}
                    tickLine={false}
                    axisLine={false}
                    width={64}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    tickFormatter={(v: number) => formatPrice(v)}
                  />
                  <Tooltip
                    cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const b = payload[0].payload as Bar;
                      return (
                        <div className="rounded-md border bg-popover px-2.5 py-1.5 text-xs shadow-sm">
                          <div className="text-muted-foreground">
                            {new Date(b.date + "T00:00:00").toLocaleDateString("en-US", { dateStyle: "medium" })}
                          </div>
                          <div className="font-medium tabular-nums">Close {formatPrice(b.close)}</div>
                        </div>
                      );
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="close"
                    stroke="var(--series-1)"
                    strokeWidth={2}
                    fill="url(#priceFill)"
                    dot={false}
                    activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }}
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            {message && <p className="mt-2 text-xs text-muted-foreground">{message}</p>}
          </>
        )}
      </CardContent>
    </Card>
  );
}
