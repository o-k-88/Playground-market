import { z } from "zod";

/** Shared by client forms (for instant feedback) and API routes (authoritative). */

const decimals = (max: number) => (n: number) => {
  const [, frac = ""] = n.toString().split(".");
  // Scientific notation (e.g. 1e-7) means too many decimals.
  return !/e-/i.test(n.toString()) && frac.length <= max;
};

export const RegisterSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(60, "Name is too long"),
  email: z.email("Enter a valid email").trim().toLowerCase().max(254),
  password: z
    .string()
    .min(8, "Use at least 8 characters")
    .max(128, "Use at most 128 characters"),
});

export const LoginSchema = z.object({
  email: z.email("Enter a valid email").trim().toLowerCase(),
  password: z.string().min(1, "Password is required").max(128),
});

export const MAX_DEPOSIT = 10_000_000;

export const DepositSchema = z.object({
  amount: z
    .number({ error: "Enter an amount" })
    .positive("Amount must be greater than zero")
    .max(MAX_DEPOSIT, `You can add at most $${MAX_DEPOSIT.toLocaleString()} at a time`)
    .refine(decimals(2), "Use at most 2 decimal places"),
});

export const SymbolSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z][A-Z0-9.\-]{0,9}$/, "Invalid ticker symbol");

export const MAX_SHARES_PER_ORDER = 1_000_000;

export const TradeSchema = z.discriminatedUnion("mode", [
  z.object({
    symbol: SymbolSchema,
    side: z.enum(["BUY", "SELL"]),
    mode: z.literal("shares"),
    shares: z
      .number({ error: "Enter a quantity" })
      .positive("Quantity must be greater than zero")
      .max(MAX_SHARES_PER_ORDER)
      .refine(decimals(6), "Use at most 6 decimal places"),
  }),
  z.object({
    symbol: SymbolSchema,
    side: z.enum(["BUY", "SELL"]),
    mode: z.literal("amount"),
    amount: z
      .number({ error: "Enter an amount" })
      .positive("Amount must be greater than zero")
      .max(1_000_000_000)
      .refine(decimals(2), "Use at most 2 decimal places"),
  }),
  z.object({
    symbol: SymbolSchema,
    side: z.literal("SELL"),
    mode: z.literal("all"),
  }),
]);
export type TradeInput = z.infer<typeof TradeSchema>;

export const HISTORY_RANGES = ["1M", "3M", "6M", "1Y", "5Y"] as const;
export type HistoryRange = (typeof HISTORY_RANGES)[number];

export const PERFORMANCE_RANGES = ["1W", "1M", "3M", "1Y", "ALL"] as const;
export type PerformanceRange = (typeof PERFORMANCE_RANGES)[number];
