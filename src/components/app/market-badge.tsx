import { cn } from "@/lib/utils";

export function MarketBadge({ isOpen, className }: { isOpen: boolean; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs",
        className,
      )}
      title={isOpen ? "US market is in its regular session" : "Prices shown are the last close"}
    >
      <span className={cn("size-1.5 rounded-full", isOpen ? "bg-gain" : "bg-muted-foreground")} />
      {isOpen ? "Market open" : "Market closed"}
    </span>
  );
}
