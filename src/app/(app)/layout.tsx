import { Suspense } from "react";
import { Info } from "lucide-react";
import { requirePageUser } from "@/server/auth/page-guard";
import { getAccountHeader } from "@/server/services/portfolio";
import { marketStatus } from "@/server/market/service";
import { AppHeader, AppHeaderSkeleton } from "@/components/app/app-header";

/*
 * The layout itself is a static shell; everything that depends on the
 * session streams in behind <Suspense> (required with Cache Components).
 */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex flex-1 flex-col">
      <Suspense fallback={<AppHeaderSkeleton />}>
        <SessionHeader />
      </Suspense>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>
      <footer className="mx-auto w-full max-w-7xl px-4 pb-6 text-xs text-muted-foreground sm:px-6">
        Virtual trading simulator. Prices may be delayed and are for practice only.
      </footer>
    </div>
  );
}

async function SessionHeader() {
  const user = await requirePageUser();
  const { cashCents } = await getAccountHeader(user.id);
  const market = marketStatus();
  return (
    <>
      <AppHeader user={user} cashCents={cashCents} market={market} />
      {market.provider === "demo" && (
        <div className="border-b bg-muted/60">
          <p className="mx-auto flex max-w-7xl items-center gap-2 px-4 py-2 text-xs text-muted-foreground sm:px-6">
            <Info className="size-3.5 shrink-0" />
            Demo market data: prices are simulated because no market data API key is configured.
            Set TWELVE_DATA_API_KEY on the server to use real prices.
          </p>
        </div>
      )}
    </>
  );
}
