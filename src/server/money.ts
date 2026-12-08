/**
 * All monetary arithmetic lives here so rounding rules are applied in
 * exactly one place.
 *
 *  - cash:      integer cents
 *  - quantity:  integer micro-shares (1 share = 1_000_000 micro)
 *  - price:     floating dollars per share, as delivered by the market API
 */

export const MICRO_PER_SHARE = 1_000_000;

export function dollarsToCents(dollars: number): number {
  return Math.round(dollars * 100);
}

export function sharesToMicro(shares: number): number {
  return Math.round(shares * MICRO_PER_SHARE);
}

export function microToShares(micro: number): number {
  return micro / MICRO_PER_SHARE;
}

/** Value of `quantityMicro` shares at `price`, rounded to the nearest cent. */
export function valueCents(quantityMicro: number, price: number): number {
  // quantityMicro * price * 100 / 1e6
  return Math.round((quantityMicro * price) / 10_000);
}

/** Largest whole-micro quantity whose cost at `price` does not exceed `cents`. */
export function quantityForBudget(cents: number, price: number): number {
  let qty = Math.floor((cents * 10_000) / price);
  // Guard against float rounding pushing the cost one cent over budget.
  while (qty > 0 && valueCents(qty, price) > cents) qty -= 1;
  return qty;
}

/**
 * Proportional share of a cost basis being removed when selling part of a
 * position. Uses BigInt so very large positions cannot lose precision.
 */
export function proportionalCostCents(
  costBasisCents: number,
  sellQuantityMicro: number,
  heldQuantityMicro: number,
): number {
  if (sellQuantityMicro >= heldQuantityMicro) return costBasisCents;
  const num = BigInt(costBasisCents) * BigInt(sellQuantityMicro);
  const den = BigInt(heldQuantityMicro);
  // Round half up.
  return Number((num * 2n + den) / (2n * den));
}

/** Average cost per share in dollars. */
export function averageCost(costBasisCents: number, quantityMicro: number): number {
  if (quantityMicro <= 0) return 0;
  return (costBasisCents / 100) / microToShares(quantityMicro);
}

export function percent(part: number, whole: number): number | null {
  if (!whole) return null;
  return (part / whole) * 100;
}
