import { Card, CardContent } from "@/components/ui/card";
import { TransactionsTable } from "@/components/wallet/transactions-table";

export const metadata = { title: "Transactions" };

export default function TransactionsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Transactions</h1>
        <p className="text-sm text-muted-foreground">A complete history of your virtual deposits, purchases and sales.</p>
      </div>
      <Card>
        <CardContent>
          <TransactionsTable />
        </CardContent>
      </Card>
    </div>
  );
}
