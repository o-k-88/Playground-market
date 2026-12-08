"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Change } from "@/components/app/change";
import { api, ApiClientError } from "@/lib/api";
import { formatPrice } from "@/lib/format";

type SearchResult = {
  symbol: string;
  name: string;
  exchange: string;
  instrumentType: string;
  price: number | null;
  percentChange: number | null;
};
type QuoteLite = { symbol: string; name: string; price: number; change: number | null; percentChange: number | null; stale: boolean };

export function MarketsView() {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [popular, setPopular] = useState<QuoteLite[] | null>(null);
  const [popularMsg, setPopularMsg] = useState<string | null>(null);
  const term = q.trim();

  useEffect(() => {
    api<{ quotes: QuoteLite[]; message?: string }>("/api/market")
      .then((r) => {
        setPopular(r.quotes);
        setPopularMsg(r.message ?? null);
      })
      .catch((e) => setPopularMsg(e instanceof Error ? e.message : "Market data unavailable."));
  }, []);

  useEffect(() => {
    const term = q.trim();
    if (!term) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        const r = await api<{ results: SearchResult[] }>(`/api/stocks/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal });
        setResults(r.results);
        setSearchError(null);
      } catch (e) {
        if (ctrl.signal.aborted) return;
        setSearchError(e instanceof ApiClientError ? e.message : "Search failed.");
      } finally {
        if (!ctrl.signal.aborted) setSearching(false);
      }
    }, 350);
    return () => {
      ctrl.abort();
      clearTimeout(t);
    };
  }, [q]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Markets</h1>
        <p className="text-sm text-muted-foreground">Search US stocks and ETFs listed on NYSE and NASDAQ.</p>
      </div>

      <div className="space-y-3">
        <div className="relative max-w-xl">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by company or ticker, e.g. Apple or AAPL"
            className="h-10 pl-9"
            aria-label="Search stocks"
            autoFocus
          />
          {term && searching && <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
        </div>
        {term && searchError && <p className="text-sm text-destructive">{searchError}</p>}
        {term && results && (
          <Card className="max-w-3xl py-0">
            {results.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">No NYSE or NASDAQ stocks or ETFs match “{q}”.</p>
            ) : (
              <ul className="divide-y">
                {results.map((r) => (
                  <li key={`${r.symbol}-${r.exchange}`}>
                    <Link href={`/stocks/${encodeURIComponent(r.symbol)}`} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/60">
                      <span className="w-16 font-mono text-sm font-semibold">{r.symbol}</span>
                      <span className="min-w-0 flex-1 truncate text-sm">{r.name}</span>
                      <Badge variant="outline" className="hidden sm:inline-flex">{r.instrumentType === "ETF" ? "ETF" : "Stock"}</Badge>
                      <span className="hidden w-20 text-xs text-muted-foreground sm:block">{r.exchange}</span>
                      <span className="w-24 text-right text-sm tabular-nums">
                        {r.price !== null ? formatPrice(r.price) : <span className="text-muted-foreground">View</span>}
                      </span>
                      <span className="hidden w-20 text-right text-sm md:block">
                        {r.percentChange !== null && <Change pct={r.percentChange} showIcon={false} />}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>

      <section className="space-y-3">
        <div>
          <h2 className="font-medium">Popular</h2>
          <p className="text-xs text-muted-foreground">Daily change is measured against the previous close.</p>
        </div>
        {popularMsg && <p className="text-sm text-muted-foreground">{popularMsg}</p>}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {popular === null
            ? Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)
            : popular.map((p) => (
                <Link key={p.symbol} href={`/stocks/${p.symbol}`}>
                  <Card size="sm" className="transition-colors hover:bg-muted/40">
                    <CardHeader>
                      <CardTitle className="font-mono">{p.symbol}</CardTitle>
                      <CardDescription className="truncate">{p.name}</CardDescription>
                    </CardHeader>
                    <CardContent className="flex items-baseline justify-between">
                      <span className="text-lg font-semibold tabular-nums">{formatPrice(p.price)}</span>
                      <Change pct={p.percentChange} className="text-sm" />
                    </CardContent>
                  </Card>
                </Link>
              ))}
        </div>
      </section>
    </div>
  );
}
