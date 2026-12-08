import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatPct, formatSignedCents, plClass } from "@/lib/format";

/** Signed change with arrow + sign, so gain/loss is never conveyed by color alone. */
export function Change({
  cents,
  pct,
  className,
  showIcon = true,
}: {
  cents?: number | null;
  pct?: number | null;
  className?: string;
  showIcon?: boolean;
}) {
  const v = cents ?? pct ?? 0;
  const Icon = v > 0 ? ArrowUpRight : v < 0 ? ArrowDownRight : null;
  return (
    <span className={cn("inline-flex items-center gap-0.5 tabular-nums", plClass(v), className)}>
      {showIcon && Icon && <Icon className="size-3.5" aria-hidden />}
      {cents !== undefined && cents !== null && formatSignedCents(cents)}
      {pct !== undefined && (
        <span className={cents !== undefined && cents !== null ? "ml-1 opacity-80" : ""}>
          {cents !== undefined && cents !== null ? `(${formatPct(pct)})` : formatPct(pct)}
        </span>
      )}
    </span>
  );
}
