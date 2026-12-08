import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

/*
 * Money is stored as INTEGER cents and share quantities as INTEGER
 * micro-shares (1 share = 1_000_000). This keeps balances exact and lets
 * SQLite enforce non-negative constraints. Prices from the market API are
 * REAL dollars; they are only ever multiplied into cents in one place
 * (src/server/money.ts).
 */

const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date());

const updatedAt = () =>
  integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdateFn(() => new Date());

// ---------------------------------------------------------------- users ---

export const users = sqliteTable(
  "users",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    email: text("email").notNull(),
    name: text("name").notNull(),
    passwordHash: text("password_hash").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("users_email_unique").on(t.email)],
);

export const sessions = sqliteTable(
  "sessions",
  {
    /** SHA-256 of the session token; the raw token only lives in the cookie. */
    id: text("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

// --------------------------------------------------------------- wallet ---

export const wallets = sqliteTable(
  "wallets",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    cashCents: integer("cash_cents").notNull().default(0),
    /** Sum of all virtual deposits, used as the baseline for overall return. */
    totalDepositedCents: integer("total_deposited_cents").notNull().default(0),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("wallets_user_unique").on(t.userId),
    check("wallets_cash_non_negative", sql`${t.cashCents} >= 0`),
    check("wallets_deposits_non_negative", sql`${t.totalDepositedCents} >= 0`),
  ],
);

// ------------------------------------------------------------ portfolio ---

export const portfolios = sqliteTable(
  "portfolios",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull().default("Main"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("portfolios_user_name_unique").on(t.userId, t.name)],
);

export const holdings = sqliteTable(
  "holdings",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    portfolioId: integer("portfolio_id")
      .notNull()
      .references(() => portfolios.id, { onDelete: "cascade" }),
    symbol: text("symbol").notNull(),
    quantityMicro: integer("quantity_micro").notNull(),
    /** Total cost of the shares still held. Average cost = cost / quantity. */
    costBasisCents: integer("cost_basis_cents").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("holdings_portfolio_symbol_unique").on(t.portfolioId, t.symbol),
    check("holdings_quantity_positive", sql`${t.quantityMicro} > 0`),
    check("holdings_cost_non_negative", sql`${t.costBasisCents} >= 0`),
  ],
);

export const TRANSACTION_TYPES = ["DEPOSIT", "BUY", "SELL"] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const PRICE_SOURCES = ["live", "last_close", "demo"] as const;
export type PriceSource = (typeof PRICE_SOURCES)[number];

export const transactions = sqliteTable(
  "transactions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    portfolioId: integer("portfolio_id").references(() => portfolios.id, {
      onDelete: "set null",
    }),
    type: text("type", { enum: TRANSACTION_TYPES }).notNull(),
    symbol: text("symbol"),
    quantityMicro: integer("quantity_micro"),
    /** Execution price per share, in dollars. */
    price: real("price"),
    /** Gross cash moved, always positive. Direction is implied by `type`. */
    amountCents: integer("amount_cents").notNull(),
    /** Realized P/L for SELL transactions. */
    realizedPlCents: integer("realized_pl_cents"),
    cashAfterCents: integer("cash_after_cents").notNull(),
    priceSource: text("price_source", { enum: PRICE_SOURCES }),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [
    index("transactions_user_created_idx").on(t.userId, t.createdAt),
    index("transactions_user_symbol_idx").on(t.userId, t.symbol),
    check("transactions_type_valid", sql`${t.type} IN ('DEPOSIT', 'BUY', 'SELL')`),
    check("transactions_amount_positive", sql`${t.amountCents} > 0`),
    check("transactions_cash_after_non_negative", sql`${t.cashAfterCents} >= 0`),
    check(
      "transactions_shape",
      sql`(${t.type} = 'DEPOSIT' AND ${t.symbol} IS NULL AND ${t.quantityMicro} IS NULL)
        OR (${t.type} IN ('BUY', 'SELL') AND ${t.symbol} IS NOT NULL
            AND ${t.quantityMicro} > 0 AND ${t.price} > 0 AND ${t.portfolioId} IS NOT NULL)`,
    ),
  ],
);

// ------------------------------------------------------------ dashboard ---

export const dashboardConfigs = sqliteTable(
  "dashboard_configs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** JSON array of widgets, validated with Zod before it is written. */
    layoutJson: text("layout_json").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("dashboard_configs_user_unique").on(t.userId)],
);

export const portfolioSnapshots = sqliteTable(
  "portfolio_snapshots",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    takenAt: integer("taken_at", { mode: "timestamp_ms" }).notNull(),
    totalValueCents: integer("total_value_cents").notNull(),
    cashCents: integer("cash_cents").notNull(),
    holdingsValueCents: integer("holdings_value_cents").notNull(),
    costBasisCents: integer("cost_basis_cents").notNull(),
    netDepositsCents: integer("net_deposits_cents").notNull(),
  },
  (t) => [index("portfolio_snapshots_user_time_idx").on(t.userId, t.takenAt)],
);

// --------------------------------------------------------- market data ---

/** Instrument metadata plus the most recent quote we fetched (a cache). */
export const stocks = sqliteTable("stocks", {
  symbol: text("symbol").primaryKey(),
  name: text("name").notNull(),
  exchange: text("exchange").notNull(),
  instrumentType: text("instrument_type").notNull(),
  currency: text("currency").notNull().default("USD"),
  price: real("price"),
  previousClose: real("previous_close"),
  change: real("change"),
  percentChange: real("percent_change"),
  isMarketOpen: integer("is_market_open", { mode: "boolean" }),
  quoteAsOf: integer("quote_as_of", { mode: "timestamp_ms" }),
  quoteFetchedAt: integer("quote_fetched_at", { mode: "timestamp_ms" }),
  historyFetchedAt: integer("history_fetched_at", { mode: "timestamp_ms" }),
  source: text("source"),
  updatedAt: updatedAt(),
});

export const stockPriceHistory = sqliteTable(
  "stock_price_history",
  {
    symbol: text("symbol")
      .notNull()
      .references(() => stocks.symbol, { onDelete: "cascade" }),
    /** Trading day, YYYY-MM-DD (exchange local date). */
    date: text("date").notNull(),
    open: real("open").notNull(),
    high: real("high").notNull(),
    low: real("low").notNull(),
    close: real("close").notNull(),
    volume: integer("volume"),
  },
  (t) => [primaryKey({ columns: [t.symbol, t.date] })],
);

export type User = typeof users.$inferSelect;
export type Holding = typeof holdings.$inferSelect;
export type Transaction = typeof transactions.$inferSelect;
export type Stock = typeof stocks.$inferSelect;
