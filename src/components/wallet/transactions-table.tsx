"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { RangeToggle } from "@/components/app/range-toggle";
import { Change } from "@/components/app/change";
import { api } from "@/lib/api";
import { formatCents, formatDateTime, formatPrice, formatShares } from "@/lib/format";

export type TxDTO = {
  id: number;
  type: "DEPOSIT" | "BUY" | "SELL";
  symbol: string | null;
  quantityMicro: number | null;
  price: number | null;
  amountCents: number;
  realizedPlCents: number | null;
  cashAfterCents: number;
  priceSource: string | null;
  note: string | null;
  createdAt: string;
};

const FILTERS = ["All", "Deposits", "Buys", "Sells"] as const;
const FILTER_TYPE = { All: "", Deposits: "DEPOSIT", Buys: "BUY", Sells: "SELL" } as const;
const TYPE_LABEL = { DEPOSIT: "Deposit", BUY: "Buy", SELL: "Sell" } as const;
const SOURCE_LABEL: Record<string, string> = { live: "Live price", last_close: "Last close", demo: "Demo price" };

export function TransactionsTable({ pageSize = 25, showFilters = true }: { pageSize?: number; showFilters?: boolean }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const [items, setItems] = useState<TxDTO[] | null>(null);
  const [loadedFilter, setLoadedFilter] = useState<string | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (before?: number) => {
      const qs = new URLSearchParams({ limit: String(pageSize) });
      if (FILTER_TYPE[filter]) qs.set("type", FILTER_TYPE[filter]);
      if (before) qs.set("before", String(before));
      return api<{ items: TxDTO[]; nextBefore: number | null }>(`/api/transactions?${qs}`);
    },
    [filter, pageSize],
  );

  useEffect(() => {
    let cancelled = false;
    load()
      .then((r) => {
        if (cancelled) return;
        setItems(r.items);
        setNext(r.nextBefore);
        setLoadedFilter(filter);
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "Failed to load."));
    return () => {
      cancelled = true;
    };
  }, [load, filter]);

  async function loadMore() {
    if (!next) return;
    setLoadingMore(true);
    try {
      const r = await load(next);
      setItems((prev) => [...(prev ?? []), ...r.items]);
      setNext(r.nextBefore);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="space-y-3">
      {showFilters && <RangeToggle options={FILTERS} value={filter} onChange={setFilter} />}
      {error && <p className="text-sm text-destructive">{error}</p>}
      {items === null || loadedFilter !== filter ? (
        <Skeleton className="h-40 w-full" />
      ) : items.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">No transactions yet.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Details</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead className="hidden text-right md:table-cell">Realized P/L</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Cash after</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((t) => (
              <TableRow key={t.id}>
                <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(t.createdAt)}</TableCell>
                <TableCell>
                  <Badge variant={t.type === "DEPOSIT" ? "secondary" : "outline"}>{TYPE_LABEL[t.type]}</Badge>
                </TableCell>
                <TableCell>
                  {t.type === "DEPOSIT" ? (
                    <span className="text-muted-foreground">{t.note ?? "Virtual deposit"}</span>
                  ) : (
                    <span>
                      {formatShares((t.quantityMicro ?? 0) / 1_000_000)}{" "}
                      <Link href={`/stocks/${t.symbol}`} className="font-mono font-medium hover:underline">{t.symbol}</Link>{" "}
                      @ {formatPrice(t.price)}
                      {t.priceSource && (
                        <span className="ml-2 text-xs text-muted-foreground">{SOURCE_LABEL[t.priceSource] ?? t.priceSource}</span>
                      )}
                    </span>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {t.type === "BUY" ? "−" : "+"}
                  {formatCents(t.amountCents)}
                </TableCell>
                <TableCell className="hidden text-right md:table-cell">
                  {t.realizedPlCents !== null ? <Change cents={t.realizedPlCents} showIcon={false} /> : <span className="text-muted-foreground">—</span>}
                </TableCell>
                <TableCell className="hidden text-right tabular-nums text-muted-foreground sm:table-cell">
                  {formatCents(t.cashAfterCents)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {next && (
        <div className="flex justify-center">
          <Button variant="outline" size="sm" onClick={loadMore} disabled={loadingMore}>
            {loadingMore && <Loader2 className="animate-spin" />}
            Load more
          </Button>
        </div>
      )}
    </div>
  );
}
