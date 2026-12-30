import { requirePageUser } from "@/server/auth/page-guard";
import { getWallet } from "@/server/services/wallet";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DepositForm } from "@/components/wallet/deposit-form";
import { ResetAccount } from "@/components/wallet/reset-account";
import { TransactionsTable } from "@/components/wallet/transactions-table";
import { formatCents } from "@/lib/format";

export const metadata = { title: "Wallet" };

// Signed-in, per-request page (session + live portfolio data): navigations to it
// are allowed to wait for the server rather than render from a static shell.
export const instant = false;

export default async function WalletPage() {
  const user = await requirePageUser();
  const wallet = await getWallet(user.id);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Virtual wallet</h1>
        <p className="text-sm text-muted-foreground">
          Practice money only. Adding funds is free and involves no payment of any kind.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>Available cash</CardDescription>
            <CardTitle className="text-3xl tabular-nums">{formatCents(wallet.cashCents)}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Total virtual money added: {formatCents(wallet.totalDepositedCents)}
            </p>
            <ResetAccount />
          </CardContent>
        </Card>
        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle>Add virtual money</CardTitle>
            <CardDescription>Top up your balance to keep practicing. Up to $10,000,000 per deposit.</CardDescription>
          </CardHeader>
          <CardContent>
            <DepositForm />
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Wallet activity</CardTitle>
          <CardDescription>Deposits, purchases and sales, newest first.</CardDescription>
        </CardHeader>
        <CardContent>
          {/* Remounts after a deposit or reset; a reset can leave cash unchanged at $0. */}
          <TransactionsTable key={wallet.updatedAt.getTime()} pageSize={10} />
        </CardContent>
      </Card>
    </div>
  );
}
