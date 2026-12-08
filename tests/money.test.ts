import { describe, expect, it } from "vitest";
import {
  averageCost,
  proportionalCostCents,
  quantityForBudget,
  sharesToMicro,
  valueCents,
} from "@/server/money";

describe("money", () => {
  it("values fractional shares to the cent", () => {
    expect(valueCents(sharesToMicro(1.5), 100.0)).toBe(15000);
    expect(valueCents(sharesToMicro(0.333333), 187.42)).toBe(6247); // 62.4733 -> 62.47
  });

  it("never exceeds the budget when buying by amount", () => {
    for (const price of [0.37, 1, 3.33, 187.42, 999.99, 4321.5]) {
      for (const cents of [1, 99, 1000, 12345, 1_000_000]) {
        const qty = quantityForBudget(cents, price);
        expect(valueCents(qty, price)).toBeLessThanOrEqual(cents);
      }
    }
  });

  it("removes cost basis proportionally and fully on a full sale", () => {
    expect(proportionalCostCents(30000, 1_000_000, 3_000_000)).toBe(10000);
    expect(proportionalCostCents(10001, 1_000_000, 3_000_000)).toBe(3334);
    expect(proportionalCostCents(12345, 5, 5)).toBe(12345);
  });

  it("computes weighted average cost", () => {
    // 2 sh @ $100 + 1 sh @ $130 = $330 / 3 = $110
    expect(averageCost(33000, 3_000_000)).toBeCloseTo(110);
  });
});
