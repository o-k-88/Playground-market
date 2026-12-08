const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const usdCompact = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
});

export const formatCents = (cents: number) => usd.format(cents / 100);
export const formatCentsCompact = (cents: number) => usdCompact.format(cents / 100);

/** Signed money, e.g. "+$12.30" / "−$4.00". */
export function formatSignedCents(cents: number) {
  if (cents === 0) return usd.format(0);
  return `${cents > 0 ? "+" : "−"}${usd.format(Math.abs(cents) / 100)}`;
}

export function formatPrice(dollars: number | null | undefined) {
  if (dollars === null || dollars === undefined) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: dollars < 1 ? 4 : 2,
  }).format(dollars);
}

export function formatPct(pct: number | null | undefined, { signed = true } = {}) {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return "—";
  const s = `${Math.abs(pct).toFixed(2)}%`;
  if (!signed) return s;
  return pct > 0 ? `+${s}` : pct < 0 ? `−${s}` : s;
}

export function formatShares(shares: number) {
  return shares.toLocaleString("en-US", { maximumFractionDigits: 6 });
}

/** Tailwind text class for a signed value. Always paired with a sign, never color alone. */
export function plClass(v: number | null | undefined) {
  if (!v) return "text-muted-foreground";
  return v > 0 ? "text-gain" : "text-loss";
}

export function formatDateTime(iso: string | number | Date) {
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
