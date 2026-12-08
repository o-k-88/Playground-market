"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RangeToggle } from "@/components/app/range-toggle";
import { api, ApiClientError } from "@/lib/api";
import { formatCents, formatPrice, formatShares } from "@/lib/format";
import { TradeSchema } from "@/lib/validation";
import { cn } from "@/lib/utils";
import type { QuoteDTO } from "./stock-view";

type Side = "BUY" | "SELL";
type Mode = "Shares" | "Dollars";

type TradeResponse = {
  transaction: { quantityMicro: number; price: number; amountCents: number; realizedPlCents: number | null };
};

export function TradePanel({
  quote,
  ownedShares,
  cashCents,
  tradingWhenClosed,
}: {
  quote: QuoteDTO;
  ownedShares: number;
  cashCents: number;
  tradingWhenClosed: boolean;
}) {
  const router = useRouter();
  const [side, setSide] = useState<Side>("BUY");
  const [mode, setMode] = useState<Mode>("Shares");
  const [value, setValue] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const n = Number(value);
  const valid = value.trim() !== "" && Number.isFinite(n) && n > 0;
  // Client-side estimate only; the server sets the actual execution price.
  const estShares = valid ? (mode === "Shares" ? n : n / quote.price) : 0;
  const estCents = valid ? (mode === "Shares" ? Math.round(n * quote.price * 100) : Math.round(n * 100)) : 0;
  const overCash = side === "BUY" && estCents > cashCents;
  const overShares = side === "SELL" && estShares > ownedShares + 1e-9;
  const closedBlocked = !quote.isMarketOpen && !tradingWhenClosed;

  async function submit(sellAll = false) {
    setError(null);
    const body = sellAll
      ? { symbol: quote.symbol, side: "SELL", mode: "all" }
      : mode === "Shares"
        ? { symbol: quote.symbol, side, mode: "shares", shares: n }
        : { symbol: quote.symbol, side, mode: "amount", amount: n };
    const parsed = TradeSchema.safeParse(body);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid order.");
      return;
    }
    setPending(true);
    try {
      const { transaction: t } = await api<TradeResponse>("/api/trades", { method: "POST", body: parsed.data });
      const shares = formatShares(t.quantityMicro / 1_000_000);
      const verb = parsed.data.side === "BUY" ? "Bought" : "Sold";
      toast.success(`${verb} ${shares} ${quote.symbol} at ${formatPrice(t.price)}`, {
        description:
          parsed.data.side === "BUY"
            ? `Total cost ${formatCents(t.amountCents)}`
            : `Proceeds ${formatCents(t.amountCents)}${t.realizedPlCents !== null ? ` · realized P/L ${formatCents(t.realizedPlCents)}` : ""}`,
      });
      setValue("");
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : "Order failed. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Card className="h-fit lg:sticky lg:top-20">
      <CardHeader>
        <CardTitle>Trade {quote.symbol}</CardTitle>
        <CardDescription>Simulated market order with virtual money.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
          {(["BUY", "SELL"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setSide(s);
                setError(null);
              }}
              aria-pressed={side === s}
              className={cn(
                "rounded-md py-1.5 text-sm font-medium transition-colors",
                side === s ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {s === "BUY" ? "Buy" : "Sell"}
            </button>
          ))}
        </div>

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="trade-value">{mode === "Shares" ? "Number of shares" : "Amount in dollars"}</Label>
              <RangeToggle options={["Shares", "Dollars"] as const} value={mode} onChange={(m) => { setMode(m); setValue(""); }} />
            </div>
            <Input
              id="trade-value"
              inputMode="decimal"
              placeholder={mode === "Shares" ? "e.g. 2.5" : "e.g. 500"}
              value={value}
              onChange={(e) => setValue(e.target.value.replace(/[^0-9.]/g, ""))}
              className="h-10 text-base tabular-nums"
              aria-invalid={overCash || overShares}
            />
            <p className="text-xs text-muted-foreground">Fractional shares are supported (up to 6 decimals).</p>
          </div>

          <dl className="space-y-1.5 rounded-lg border p-3 text-sm">
            <Row label="Market price" value={formatPrice(quote.price)} />
            <Row label={mode === "Shares" ? `Estimated ${side === "BUY" ? "cost" : "proceeds"}` : "Estimated shares"}
              value={mode === "Shares" ? formatCents(estCents) : formatShares(Math.floor(estShares * 1e6) / 1e6)} />
            <Row
              label={side === "BUY" ? "Available cash" : "Shares owned"}
              value={side === "BUY" ? formatCents(cashCents) : formatShares(ownedShares)}
              warn={overCash || overShares}
            />
          </dl>

          {!quote.isMarketOpen && (
            <p className="text-xs text-muted-foreground">
              {closedBlocked
                ? "The market is closed. Trading resumes during regular hours (9:30 to 16:00 ET)."
                : "The market is closed. Orders fill immediately at the last close price."}
            </p>
          )}
          {overCash && <p className="text-xs text-destructive">This order costs more than your available cash.</p>}
          {overShares && <p className="text-xs text-destructive">You can’t sell more shares than you own.</p>}
          {error && (
            <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}

          <Button type="submit" size="lg" className="w-full" disabled={pending || !valid || overCash || overShares || closedBlocked || (side === "SELL" && ownedShares <= 0)}>
            {pending && <Loader2 className="animate-spin" />}
            {side === "BUY" ? "Buy" : "Sell"} {quote.symbol}
          </Button>
          {side === "SELL" && ownedShares > 0 && (
            <Button type="button" variant="outline" className="w-full" disabled={pending || closedBlocked} onClick={() => submit(true)}>
              Sell all {formatShares(ownedShares)} shares
            </Button>
          )}
          {side === "SELL" && ownedShares <= 0 && (
            <p className="text-center text-xs text-muted-foreground">You don’t own any {quote.symbol} yet.</p>
          )}
          <p className="text-center text-xs text-muted-foreground">
            The final price is set by the server when the order executes and may differ slightly from the estimate.
          </p>
        </form>
      </CardContent>
    </Card>
  );
}

function Row({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn("font-medium tabular-nums", warn && "text-destructive")}>{value}</dd>
    </div>
  );
}
