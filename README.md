# Playground Stock Market

A virtual stock market simulator: practice buying and selling US stocks and ETFs (NYSE / NASDAQ) with
virtual money. **No real money, brokerage accounts or stock purchases are involved.**

## Quick start

```bash
npm install
cp .env.example .env.local      # optional: add TWELVE_DATA_API_KEY for real prices
npm run dev                     # http://localhost:3000
```

Locally the SQLite database is created and migrated automatically at `./data/playground.db` on first
request. In production it uses a hosted [Turso](https://turso.tech) (libSQL) database instead; see
[Deploying to Vercel](#deploying-to-vercel).

Without `TWELVE_DATA_API_KEY` the app runs on a built-in **demo market** (simulated, deterministic
prices for ~35 popular tickers) and shows a banner saying so. Get a free key at
https://twelvedata.com and set it in `.env.local` to use real market data.

| Script | Purpose |
| --- | --- |
| `npm run dev` / `build` / `start` | Next.js dev server / production build / production server |
| `npm test` | Unit tests (money math, trading engine, DB constraints) |
| `npm run typecheck`, `npm run lint` | Static checks |
| `npm run db:generate` | Generate a new SQL migration after editing `src/server/db/schema.ts` |
| `npm run db:migrate` | Apply migrations now (the app also applies them on first use) |
| `npm run db:studio` | Browse/edit the database in Drizzle Studio |

The `db:*` scripts use Turso when `TURSO_DATABASE_URL` is set in `.env.local`, otherwise the local file.

## Deploying to Vercel

Vercel functions have no persistent disk, so the app needs a hosted database there:

1. Create a free Turso database, in the region closest to your Vercel functions (Vercel's default is
   `iad1`, Washington D.C., so pick AWS us-east-1):
   `turso db create playground-stock-market`, then `turso db show --url playground-stock-market`
   and `turso db tokens create playground-stock-market`.
2. In Vercel → Project → Settings → Environment Variables, add `TURSO_DATABASE_URL`,
   `TURSO_AUTH_TOKEN` and `TWELVE_DATA_API_KEY` (plus any other values from `.env.example`).
3. Redeploy. Tables are created automatically on the first request.

Notes: login throttling and the Twelve Data credit limiter are kept in memory per server instance, so on
Vercel they're approximate (Twelve Data still rejects over-limit calls, which the app handles).

## Stack

Next.js 16 (App Router, TypeScript) · Tailwind CSS 4 + shadcn/ui (Base UI) · SQLite / Turso via libSQL +
Drizzle ORM · Zod · Recharts · dnd-kit · Twelve Data.

## Architecture

```
src/
  app/                 UI routes (pages) and API routes (src/app/api/**/route.ts)
  components/          React components (ui/ = shadcn primitives)
  lib/                 Code shared by client and server: validation schemas, dashboard widget model, formatting
  server/              Server-only code (never bundled for the browser)
    db/                Drizzle schema + connection (migrations run on startup from ./drizzle)
    auth/              Password hashing (scrypt) and DB-backed sessions
    market/            Market data: provider interface, Twelve Data + demo providers, caching service
    services/          Domain logic: accounts, wallet, trading, portfolio, dashboard
    money.ts           All monetary arithmetic (one place for rounding rules)
  proxy.ts             Optimistic redirect of signed-out users away from app pages
```

**The market API is not the trading engine.** Providers only supply prices. Orders, cash balances,
holdings, cost basis and P/L are computed and enforced by our backend.

### Data model

`users`, `sessions`, `wallets`, `portfolios`, `holdings`, `transactions`, `dashboard_configs`,
`portfolio_snapshots`, `stocks` (instrument metadata + latest quote cache), `stock_price_history`.

- Cash is stored as integer **cents**; quantities as integer **micro-shares** (1 share = 1,000,000).
- SQLite `CHECK` constraints enforce non-negative cash, positive quantities and valid transaction shapes,
  and foreign keys cascade on user deletion.

### Business rules

- **Execution:** market orders fill immediately and in full at the latest quote fetched *by the server*
  (the browser never supplies a price). Quotes used for trading must be ≤ 30 s old while the market is
  open; if a fresh price can't be obtained the order is rejected rather than filled at a stale price.
- **Market closed:** orders fill at the last close (labelled "Last close" in history). Set
  `ALLOW_TRADING_WHEN_MARKET_CLOSED=false` to block trading outside regular hours instead.
- **Cost basis:** weighted average cost. Selling removes a proportional share of the cost basis;
  realized P/L = proceeds − removed cost.
- Fractional shares to 6 decimals; minimum order value $0.01; no commissions, shorting or margin.
- Buys can't exceed available cash; sells can't exceed shares held (checked in a single SQLite transaction).
- **Starting balance:** `STARTING_BALANCE` (default $0, so new users fund their own wallet); users can add virtual money any time.

### Market data and rate limits

Quotes and daily history are cached in SQLite. Display quotes refresh after 2 minutes (30 when the market
is closed), history after 6 hours. A credit limiter keeps requests within the Twelve Data plan
(`TWELVE_DATA_CREDITS_PER_MINUTE`, 800/day). When the provider is unavailable or rate-limited, screens fall
back to the last cached price and flag it. The API key is read only on the server and sent as a request header.

### Security

- Passwords hashed with scrypt (N=2^15) and a per-user salt; constant-time comparison; failed-login throttling.
- Sessions: random 256-bit token in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` in production); only
  its SHA-256 is stored, so sessions can be revoked server-side.
- Every API route authenticates and scopes queries to the signed-in user; state-changing requests must be
  same-origin JSON.
- All inputs validated with Zod on the server (the client reuses the same schemas for instant feedback).

### Portfolio performance

A valuation snapshot is stored after every trade or deposit and at most every 15 minutes while the
dashboard is open. The performance widget charts total value or return on deposits over time.

### Dashboard

Widgets (KPIs, holdings, performance chart, allocation, recent activity, watchlist) can be added, removed,
reordered by drag-and-drop (mouse, touch or keyboard), resized and configured. Layouts are validated and
saved per user in `dashboard_configs`.
