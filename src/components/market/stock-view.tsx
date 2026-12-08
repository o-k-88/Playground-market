"use client";

import Link from "next/link";
import { ArrowLeft, Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Change } from "@/components/app/change";
import { MarketBadge } from "@/components/app/market-badge";
import { formatCents, formatDateTime, formatPrice, formatShares } from "@/lib/format";
import { PriceChart } from "./price-chart";
import { TradePanel } from "./trade-panel";

export type QuoteDTO = {
  symbol: string;
  name: string;
  exchange: string;
  instrumentType: string;
  price: number;
  previousClose: number | null;
  change: number | null;
  percentChange: number | null;
  isMarketOpen: boolean;
  asOf: string;
  fetchedAt: string;
  stale: boolean;
  source: string;
};

export type PositionDTO = { shares: number; costBasisCents: number; averageCost: number } | null;

export function StockView({
  quote,
  position,
  cashCents,
  tradingWhenClosed,
}: {
  quote: QuoteDTO;
  position: PositionDTO;
  cashCents: number;
  tradingWhenClosed: boolean;
}) {
  const marketValueCents = position ? Math.round(position.shares * quote.price * 100) : 0;
  const unrealized = position ? marketValueCents - position.costBasisCents : 0;

  return (
    <div className="space-y-6">
      <Link href="/markets" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Markets
      </Link>

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{quote.name}</h1>
            {quote.instrumentType === "ETF" && <Badge variant="outline">ETF</Badge>}
            {quote.instrumentType === "Common Stock" && <Badge variant="outline">Stock</Badge>}
          </div>
          <p className="text-sm text-muted-foreground">
            <span className="font-mono font-medium text-foreground">{quote.symbol}</span> · {quote.exchange} · USD
          </p>
        </div>
        <div className="text-right">
          <div className="text-3xl font-semibold tabular-nums">{formatPrice(quote.price)}</div>
          <div className="flex items-center justify-end gap-2 text-sm">
            {quote.change !== null && (
              <Change cents={Math.round(quote.change * 100)} pct={quote.percentChange} />
            )}
            <span className="text-muted-foreground">today</span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <MarketBadge isOpen={quote.isMarketOpen} />
        <span className="inline-flex items-center gap-1">
          <Clock className="size-3.5" />
          {quote.isMarketOpen ? "Price as of " : "Last close as of "}
          {formatDateTime(quote.asOf)}
        </span>
        {quote.previousClose !== null && <span>Previous close {formatPrice(quote.previousClose)}</span>}
        {quote.stale && <span className="text-destructive">Showing a cached price; live data is temporarily unavailable.</span>}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <PriceChart symbol={quote.symbol} />
          {position && (
            <Card>
              <CardHeader>
                <CardTitle>Your position</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <Stat label="Shares" value={formatShares(position.shares)} />
                <Stat label="Average cost" value={formatPrice(position.averageCost)} />
                <Stat label="Market value" value={formatCents(marketValueCents)} />
                <Stat
                  label="Unrealized P/L"
                  value={<Change cents={unrealized} pct={position.costBasisCents ? (unrealized / position.costBasisCents) * 100 : null} />}
                />
              </CardContent>
            </Card>
          )}
        </div>
        <TradePanel
          quote={quote}
          ownedShares={position?.shares ?? 0}
          cashCents={cashCents}
          tradingWhenClosed={tradingWhenClosed}
        />
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-0.5 font-medium tabular-nums">{value}</div>
    </div>
  );
}
