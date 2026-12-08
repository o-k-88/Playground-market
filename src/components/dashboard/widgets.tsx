"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Cell,
  Line,
  LineChart,
  CartesianGrid,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Change } from "@/components/app/change";
import { api } from "@/lib/api";
import type { Widget } from "@/lib/dashboard";
import {
  formatCents,
  formatCentsCompact,
  formatDateTime,
  formatPct,
  formatPrice,
  formatShares,
  formatSignedCents,
} from "@/lib/format";
import { cn } from "@/lib/utils";
import type { TxDTO } from "@/components/wallet/transactions-table";
import type { HoldingView, PortfolioSummary } from "./types";

type Props = { widget: Widget; summary: PortfolioSummary; onNavigate: (href: string) => void };

export function WidgetBody({ widget, summary }: Props) {
  const s = summary;
  switch (widget.type) {
    case "total-value":
      return (
        <Kpi value={formatCents(s.totalValueCents)}>
          <Change cents={s.totalReturnCents} pct={s.totalReturnPct} /> all time
        </Kpi>
      );
    case "cash":
      return (
        <Kpi value={formatCents(s.cashCents)}>
          {formatPct(s.totalValueCents ? (s.cashCents / s.totalValueCents) * 100 : null, { signed: false })} of portfolio ·{" "}
          <Link href="/wallet" className="underline-offset-4 hover:underline">Add funds</Link>
        </Kpi>
      );
    case "invested":
      return <Kpi value={formatCents(s.investedCents)}>Cost basis of {s.holdings.length} {s.holdings.length === 1 ? "position" : "positions"}</Kpi>;
    case "market-value":
      return <Kpi value={formatCents(s.marketValueCents)}>Current value of your holdings</Kpi>;
    case "unrealized-pl":
      return (
        <Kpi value={<Change cents={s.unrealizedPlCents} showIcon={false} />}>
          {formatPct(s.unrealizedPlPct)} on {formatCents(s.investedCents)} invested
        </Kpi>
      );
    case "realized-pl":
      return <Kpi value={<Change cents={s.realizedPlCents} showIcon={false} />}>From completed sales</Kpi>;
    case "day-change":
      return (
        <Kpi value={<Change cents={s.dayChangeCents} showIcon={false} />}>
          {formatPct(s.dayChangePct)} vs. previous close
        </Kpi>
      );
    case "holdings":
      return <HoldingsTable holdings={s.holdings} sortBy={widget.settings.sortBy} />;
    case "performance":
      return <PerformanceChart range={widget.settings.range} metric={widget.settings.metric} asOf={s.asOf} />;
    case "allocation":
      return <Allocation summary={s} />;
    case "recent-transactions":
      return <RecentTransactions count={widget.settings.count} asOf={s.asOf} />;
    case "watchlist":
      return <Watchlist symbols={widget.settings.symbols} />;
  }
}

function Kpi({ value, children }: { value: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <div className="text-2xl font-semibold tracking-tight tabular-nums">{value}</div>
      {children && <div className="text-xs text-muted-foreground">{children}</div>}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full min-h-24 items-center justify-center text-center text-sm text-muted-foreground">{children}</div>;
}

// ------------------------------------------------------------ holdings ---

function HoldingsTable({ holdings, sortBy }: { holdings: HoldingView[]; sortBy: "value" | "symbol" | "dayChange" | "unrealizedPl" }) {
  if (holdings.length === 0) {
    return (
      <Empty>
        <span>
          You don’t own any stocks yet. <Link href="/markets" className="font-medium text-foreground underline-offset-4 hover:underline">Browse the market</Link> to make your first trade.
        </span>
      </Empty>
    );
  }
  const sorted = [...holdings].sort((a, b) => {
    switch (sortBy) {
      case "symbol":
        return a.symbol.localeCompare(b.symbol);
      case "dayChange":
        return (b.dayChangePct ?? -Infinity) - (a.dayChangePct ?? -Infinity);
      case "unrealizedPl":
        return b.unrealizedPlCents - a.unrealizedPlCents;
      default:
        return b.marketValueCents - a.marketValueCents;
    }
  });
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Symbol</TableHead>
          <TableHead className="text-right">Shares</TableHead>
          <TableHead className="hidden text-right md:table-cell">Avg cost</TableHead>
          <TableHead className="text-right">Price</TableHead>
          <TableHead className="hidden text-right sm:table-cell">Today</TableHead>
          <TableHead className="text-right">Value</TableHead>
          <TableHead className="hidden text-right lg:table-cell">Unrealized P/L</TableHead>
          <TableHead className="hidden text-right xl:table-cell">Weight</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {sorted.map((h) => (
          <TableRow key={h.symbol}>
            <TableCell>
              <Link href={`/stocks/${h.symbol}`} className="group block">
                <span className="font-mono font-medium group-hover:underline">{h.symbol}</span>
                <span className="block max-w-40 truncate text-xs text-muted-foreground">{h.name}</span>
              </Link>
            </TableCell>
            <TableCell className="text-right tabular-nums">{formatShares(h.shares)}</TableCell>
            <TableCell className="hidden text-right tabular-nums md:table-cell">{formatPrice(h.averageCost)}</TableCell>
            <TableCell className="text-right tabular-nums">
              {h.priceMissing ? <span className="text-muted-foreground" title="No price available">—</span> : formatPrice(h.price)}
              {h.priceStale && <span className="ml-1 text-xs text-muted-foreground" title="Cached price">*</span>}
            </TableCell>
            <TableCell className="hidden text-right sm:table-cell">
              <Change pct={h.dayChangePct} showIcon={false} />
            </TableCell>
            <TableCell className="text-right tabular-nums">{formatCents(h.marketValueCents)}</TableCell>
            <TableCell className="hidden text-right lg:table-cell">
              <Change cents={h.unrealizedPlCents} pct={h.unrealizedPlPct} showIcon={false} />
            </TableCell>
            <TableCell className="hidden text-right tabular-nums text-muted-foreground xl:table-cell">
              {formatPct(h.weightPct, { signed: false })}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

// --------------------------------------------------------- performance ---

type Point = { t: number; valueCents: number; netDepositsCents: number; returnCents: number; returnPct: number | null };

function PerformanceChart({ range, metric, asOf }: { range: string; metric: "value" | "return"; asOf: string }) {
  const [points, setPoints] = useState<Point[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<{ points: Point[] }>(`/api/portfolio/performance?range=${range}`)
      .then((r) => !cancelled && setPoints(r.points))
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "Failed to load."));
    return () => {
      cancelled = true;
    };
    // Refetch when the summary refreshes so the "now" point stays current.
  }, [range, asOf]);

  if (error) return <Empty>{error}</Empty>;
  if (!points) return <Skeleton className="h-56 w-full" />;
  if (points.length < 2) {
    return <Empty>Not enough history yet. Your portfolio value is recorded as you use the app; check back after a few trades.</Empty>;
  }

  const data = points.map((p) => ({
    t: p.t,
    y: metric === "value" ? p.valueCents / 100 : (p.returnPct ?? 0),
    p,
  }));
  const first = points[0];
  const last = points[points.length - 1];
  const spanMs = last.t - first.t;
  const fmtTick = (t: number) =>
    new Date(t).toLocaleString("en-US", spanMs < 2 * 86_400_000 ? { hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric" });

  return (
    <div className="space-y-2">
      <div className="text-xs text-muted-foreground">
        {metric === "value" ? "Total portfolio value" : "Return on deposits"} · gain over {range === "ALL" ? "all time" : range}:{" "}
        <Change cents={last.returnCents - first.returnCents} showIcon={false} /> (excludes deposits)
      </div>
      <div className="h-56" role="img" aria-label={`Portfolio ${metric === "value" ? "value" : "return"} over ${range}`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis
              dataKey="t"
              type="number"
              scale="time"
              domain={["dataMin", "dataMax"]}
              tickLine={false}
              axisLine={false}
              minTickGap={40}
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              tickFormatter={fmtTick}
            />
            <YAxis
              domain={["auto", "auto"]}
              tickLine={false}
              axisLine={false}
              width={metric === "value" ? 60 : 48}
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              tickFormatter={(v: number) => (metric === "value" ? formatCentsCompact(v * 100) : `${v.toFixed(1)}%`)}
            />
            {metric === "return" && <ReferenceLine y={0} stroke="var(--muted-foreground)" strokeDasharray="3 3" />}
            <Tooltip
              cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const p = (payload[0].payload as { p: Point }).p;
                return (
                  <div className="rounded-md border bg-popover px-2.5 py-1.5 text-xs shadow-sm">
                    <div className="text-muted-foreground">{formatDateTime(p.t)}</div>
                    <div className="font-medium tabular-nums">Value {formatCents(p.valueCents)}</div>
                    <div className="tabular-nums">
                      Return {formatSignedCents(p.returnCents)} ({formatPct(p.returnPct)})
                    </div>
                  </div>
                );
              }}
            />
            <Line
              type="monotone"
              dataKey="y"
              stroke="var(--series-1)"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// ---------------------------------------------------------- allocation ---

const SERIES = Array.from({ length: 7 }, (_, i) => `var(--series-${i + 1})`);

function Allocation({ summary }: { summary: PortfolioSummary }) {
  if (summary.totalValueCents <= 0) return <Empty>Nothing to show yet.</Empty>;
  // Fixed-order hues for the largest positions; the rest fold into "Other".
  const top = summary.holdings.slice(0, 6);
  const rest = summary.holdings.slice(6);
  const slices = [
    ...top.map((h, i) => ({ name: h.symbol, cents: h.marketValueCents, color: SERIES[i] })),
    ...(rest.length
      ? [{ name: `Other (${rest.length})`, cents: rest.reduce((a, h) => a + h.marketValueCents, 0), color: SERIES[6] }]
      : []),
    { name: "Cash", cents: summary.cashCents, color: "var(--series-neutral)" },
  ].filter((s) => s.cents > 0);
  const total = slices.reduce((a, s) => a + s.cents, 0);

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row lg:flex-col xl:flex-row">
      <div className="h-36 w-36 shrink-0" role="img" aria-label="Portfolio allocation">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices}
              dataKey="cents"
              nameKey="name"
              innerRadius="62%"
              outerRadius="100%"
              stroke="var(--card)"
              strokeWidth={2}
              isAnimationActive={false}
            >
              {slices.map((s) => (
                <Cell key={s.name} fill={s.color} />
              ))}
            </Pie>
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const s = payload[0].payload as (typeof slices)[number];
                return (
                  <div className="rounded-md border bg-popover px-2.5 py-1.5 text-xs shadow-sm">
                    <div className="font-medium">{s.name}</div>
                    <div className="tabular-nums">
                      {formatCents(s.cents)} · {formatPct((s.cents / total) * 100, { signed: false })}
                    </div>
                  </div>
                );
              }}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="w-full min-w-0 space-y-1 text-xs">
        {slices.map((s) => (
          <li key={s.name} className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-sm" style={{ background: s.color }} aria-hidden />
            <span className="min-w-0 flex-1 truncate">{s.name}</span>
            <span className="tabular-nums text-muted-foreground">{formatPct((s.cents / total) * 100, { signed: false })}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// -------------------------------------------------- recent transactions ---

function RecentTransactions({ count, asOf }: { count: number; asOf: string }) {
  const [items, setItems] = useState<TxDTO[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    api<{ items: TxDTO[] }>(`/api/transactions?limit=${count}`)
      .then((r) => !cancelled && setItems(r.items))
      .catch(() => !cancelled && setItems([]));
    return () => {
      cancelled = true;
    };
  }, [count, asOf]);

  if (!items) return <Skeleton className="h-40 w-full" />;
  if (items.length === 0) return <Empty>No activity yet.</Empty>;
  return (
    <div className="space-y-2">
      <ul className="divide-y text-sm">
        {items.map((t) => (
          <li key={t.id} className="flex items-center justify-between gap-3 py-1.5">
            <div className="min-w-0">
              <div className="truncate">
                {t.type === "DEPOSIT" ? (
                  "Virtual deposit"
                ) : (
                  <>
                    {t.type === "BUY" ? "Bought" : "Sold"} {formatShares((t.quantityMicro ?? 0) / 1e6)}{" "}
                    <span className="font-mono font-medium">{t.symbol}</span>
                  </>
                )}
              </div>
              <div className="text-xs text-muted-foreground">{formatDateTime(t.createdAt)}</div>
            </div>
            <span className={cn("shrink-0 tabular-nums", t.type === "BUY" ? "" : "text-foreground")}>
              {t.type === "BUY" ? "−" : "+"}
              {formatCents(t.amountCents)}
            </span>
          </li>
        ))}
      </ul>
      <Link href="/transactions" className="text-xs text-muted-foreground underline-offset-4 hover:underline">
        View all transactions
      </Link>
    </div>
  );
}

// ------------------------------------------------------------ watchlist ---

type WatchQuote = { symbol: string; name?: string; price?: number; percentChange?: number | null; missing?: boolean };

function Watchlist({ symbols }: { symbols: string[] }) {
  const [quotes, setQuotes] = useState<WatchQuote[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = symbols.join(",");

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const load = () =>
      api<{ quotes: WatchQuote[] }>(`/api/stocks/quotes?symbols=${encodeURIComponent(key)}`)
        .then((r) => {
          if (cancelled) return;
          setQuotes(r.quotes);
          setError(null);
        })
        .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "Failed to load."));
    load();
    const id = setInterval(load, 120_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [key]);

  if (!key) return <Empty>Add symbols in this widget’s settings.</Empty>;
  if (error && !quotes) return <Empty>{error}</Empty>;
  if (!quotes) return <Skeleton className="h-40 w-full" />;
  return (
    <ul className="divide-y text-sm">
      {quotes.map((q) => (
        <li key={q.symbol}>
          <Link href={`/stocks/${q.symbol}`} className="flex items-center gap-3 py-1.5 hover:bg-muted/50">
            <span className="w-14 font-mono font-medium">{q.symbol}</span>
            <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{q.name ?? (q.missing ? "Unavailable" : "")}</span>
            <span className="tabular-nums">{q.price !== undefined ? formatPrice(q.price) : "—"}</span>
            <span className="w-16 text-right">{q.percentChange !== undefined && <Change pct={q.percentChange} showIcon={false} />}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
