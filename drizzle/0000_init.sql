CREATE TABLE `dashboard_configs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`layout_json` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `dashboard_configs_user_unique` ON `dashboard_configs` (`user_id`);--> statement-breakpoint
CREATE TABLE `holdings` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`portfolio_id` integer NOT NULL,
	`symbol` text NOT NULL,
	`quantity_micro` integer NOT NULL,
	`cost_basis_cents` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`portfolio_id`) REFERENCES `portfolios`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "holdings_quantity_positive" CHECK("holdings"."quantity_micro" > 0),
	CONSTRAINT "holdings_cost_non_negative" CHECK("holdings"."cost_basis_cents" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `holdings_portfolio_symbol_unique` ON `holdings` (`portfolio_id`,`symbol`);--> statement-breakpoint
CREATE TABLE `portfolio_snapshots` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`taken_at` integer NOT NULL,
	`total_value_cents` integer NOT NULL,
	`cash_cents` integer NOT NULL,
	`holdings_value_cents` integer NOT NULL,
	`cost_basis_cents` integer NOT NULL,
	`net_deposits_cents` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `portfolio_snapshots_user_time_idx` ON `portfolio_snapshots` (`user_id`,`taken_at`);--> statement-breakpoint
CREATE TABLE `portfolios` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`name` text DEFAULT 'Main' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `portfolios_user_name_unique` ON `portfolios` (`user_id`,`name`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sessions_user_idx` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE TABLE `stock_price_history` (
	`symbol` text NOT NULL,
	`date` text NOT NULL,
	`open` real NOT NULL,
	`high` real NOT NULL,
	`low` real NOT NULL,
	`close` real NOT NULL,
	`volume` integer,
	PRIMARY KEY(`symbol`, `date`),
	FOREIGN KEY (`symbol`) REFERENCES `stocks`(`symbol`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `stocks` (
	`symbol` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`exchange` text NOT NULL,
	`instrument_type` text NOT NULL,
	`currency` text DEFAULT 'USD' NOT NULL,
	`price` real,
	`previous_close` real,
	`change` real,
	`percent_change` real,
	`is_market_open` integer,
	`quote_as_of` integer,
	`quote_fetched_at` integer,
	`history_fetched_at` integer,
	`source` text,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `transactions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`portfolio_id` integer,
	`type` text NOT NULL,
	`symbol` text,
	`quantity_micro` integer,
	`price` real,
	`amount_cents` integer NOT NULL,
	`realized_pl_cents` integer,
	`cash_after_cents` integer NOT NULL,
	`price_source` text,
	`note` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`portfolio_id`) REFERENCES `portfolios`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "transactions_type_valid" CHECK("transactions"."type" IN ('DEPOSIT', 'BUY', 'SELL')),
	CONSTRAINT "transactions_amount_positive" CHECK("transactions"."amount_cents" > 0),
	CONSTRAINT "transactions_cash_after_non_negative" CHECK("transactions"."cash_after_cents" >= 0),
	CONSTRAINT "transactions_shape" CHECK(("transactions"."type" = 'DEPOSIT' AND "transactions"."symbol" IS NULL AND "transactions"."quantity_micro" IS NULL)
        OR ("transactions"."type" IN ('BUY', 'SELL') AND "transactions"."symbol" IS NOT NULL
            AND "transactions"."quantity_micro" > 0 AND "transactions"."price" > 0 AND "transactions"."portfolio_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX `transactions_user_created_idx` ON `transactions` (`user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `transactions_user_symbol_idx` ON `transactions` (`user_id`,`symbol`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`password_hash` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);--> statement-breakpoint
CREATE TABLE `wallets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`cash_cents` integer DEFAULT 0 NOT NULL,
	`total_deposited_cents` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "wallets_cash_non_negative" CHECK("wallets"."cash_cents" >= 0),
	CONSTRAINT "wallets_deposits_non_negative" CHECK("wallets"."total_deposited_cents" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `wallets_user_unique` ON `wallets` (`user_id`);