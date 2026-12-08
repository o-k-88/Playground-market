import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import { requirePageUser } from "@/server/auth/page-guard";
import { getQuote } from "@/server/market/service";
import { getPosition } from "@/server/services/portfolio";
import { getWallet } from "@/server/services/wallet";
import { AppError } from "@/server/errors";
import { SymbolSchema } from "@/lib/validation";
import { env } from "@/server/env";
import { StockView } from "@/components/market/stock-view";

// Signed-in, per-request page (session + live portfolio data): navigations to it
// are allowed to wait for the server rather than render from a static shell.
export const instant = false;

export async function generateMetadata({ params }: PageProps<"/stocks/[symbol]">) {
  const { symbol } = await params;
  return { title: decodeURIComponent(symbol).toUpperCase() };
}

export default async function StockPage({ params }: PageProps<"/stocks/[symbol]">) {
  const parsed = SymbolSchema.safeParse(decodeURIComponent((await params).symbol));
  if (!parsed.success) notFound();
  const symbol = parsed.data;
  const user = await requirePageUser();

  let quote;
  try {
    quote = await getQuote(symbol, "display");
  } catch (err) {
    const message = err instanceof AppError ? err.message : "Market data is temporarily unavailable.";
    return (
      <div className="mx-auto max-w-lg space-y-4 py-12 text-center">
        <AlertTriangle className="mx-auto size-8 text-muted-foreground" />
        <h1 className="text-xl font-semibold">{symbol}</h1>
        <p className="text-sm text-muted-foreground">{message}</p>
        <Link href="/markets" className="inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline">
          <ArrowLeft className="size-4" /> Back to markets
        </Link>
      </div>
    );
  }

  return (
    <StockView
      quote={{ ...quote, asOf: quote.asOf.toISOString(), fetchedAt: quote.fetchedAt.toISOString() }}
      position={await getPosition(user.id, symbol)}
      cashCents={(await getWallet(user.id)).cashCents}
      tradingWhenClosed={env().ALLOW_TRADING_WHEN_MARKET_CLOSED}
    />
  );
}
