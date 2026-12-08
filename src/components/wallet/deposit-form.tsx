"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, ApiClientError } from "@/lib/api";
import { formatCents } from "@/lib/format";
import { DepositSchema } from "@/lib/validation";

const PRESETS = [1_000, 10_000, 50_000, 100_000];

export function DepositForm() {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(amount: number) {
    setError(null);
    const parsed = DepositSchema.safeParse({ amount });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid amount.");
      return;
    }
    setPending(true);
    try {
      const { transaction } = await api<{ transaction: { amountCents: number; cashAfterCents: number } }>(
        "/api/wallet/deposit",
        { method: "POST", body: parsed.data },
      );
      toast.success(`Added ${formatCents(transaction.amountCents)} of virtual money`, {
        description: `New balance ${formatCents(transaction.cashAfterCents)}`,
      });
      setValue("");
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : "Deposit failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-3">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit(Number(value));
        }}
      >
        <div className="relative max-w-xs flex-1">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">$</span>
          <Input
            inputMode="decimal"
            aria-label="Amount"
            placeholder="Amount"
            className="h-9 pl-6 tabular-nums"
            value={value}
            onChange={(e) => setValue(e.target.value.replace(/[^0-9.]/g, ""))}
          />
        </div>
        <Button type="submit" size="lg" disabled={pending || !value}>
          {pending && <Loader2 className="animate-spin" />}
          Add funds
        </Button>
      </form>
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <Button key={p} variant="outline" size="sm" disabled={pending} onClick={() => submit(p)}>
            +{formatCents(p * 100).replace(".00", "")}
          </Button>
        ))}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
