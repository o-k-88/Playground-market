# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

This project runs Next.js 16.5 with React 19.3, Zod 4 and Tailwind 4. Check `node_modules/next/dist/docs/` before relying on Next.js APIs you remember from older versions. Some differences already used here: middleware lives in `src/proxy.ts` (an exported `proxy` function, not `middleware.ts`), route `params` are Promises, and pages set `export const instant = false`.

## Library docs: always use Context7

Before writing or changing code that uses a third-party library or framework API, look up its current docs with the Context7 MCP tools. Resolve the library ID first, then query the docs for the specific API. Do this every time; don't rely on memory, because this project's dependencies (Next.js 16, React 19, Zod 4, Drizzle, Tailwind 4, Base UI, Recharts, dnd-kit, libSQL) are newer than the training data. For Next.js, also check the bundled guides in `node_modules/next/dist/docs/`. Context7 doesn't replace them. If Context7 is unavailable (not authenticated, or a library isn't indexed), say so and fall back to the docs in `node_modules`.

## Never push without the developer's approval

Do not run `git push` in any form (including `--force`, new branches, and tags), and don't trigger a push any other way (for example `gh pr create`, which pushes the branch), unless the developer has explicitly approved that specific push in this conversation. Before asking, list the branch, the remote and the commits to be pushed (`git log origin/<branch>..HEAD --oneline`). Approval covers only the push it was given for. It doesn't carry over to later pushes, and a subagent can't give it. Subagents must never push. Committing locally is fine when asked.

## Code review: always run the `code-reviewer` subagent

After every change that writes or updates code, and before reporting the work as done, run the `code-reviewer` subagent (`.claude/agents/code-reviewer.md`) on the changes. It reviews correctness and security. This applies to every code change, however small. The reviewer only reports and never edits code, so the main agent fixes its Critical and Warning findings or explains to the user why one doesn't apply. Then tell the user what the review found.

## Commands

```bash
npm run dev            # dev server at http://localhost:3000
npm run build          # production build
npm test               # vitest run (all tests in tests/)
npx vitest run tests/trading.test.ts      # one test file
npx vitest run -t "weighted average"      # tests whose name matches
npm run typecheck      # tsc --noEmit
npm run lint           # eslint
npm run db:generate    # new SQL migration in drizzle/ after editing src/server/db/schema.ts
npm run db:migrate     # apply migrations now (the app also applies them on first DB use)
npm run db:studio      # Drizzle Studio
```

`db:*` scripts target Turso when `TURSO_DATABASE_URL` is set in `.env.local`, otherwise the local file `./data/playground.db`. Tests use an in-memory SQLite DB (`DATABASE_PATH=":memory:"`) with `STARTING_BALANCE=10000`, both set in `vitest.config.mts`, and `server-only` is aliased to a stub so server modules can be imported in tests.

## Architecture

A virtual-money stock trading simulator. The market data provider supplies prices only. Orders, cash, holdings, cost basis and P/L are all computed and enforced on our backend.

- **`src/server/`** holds server code. Modules that touch the DB, secrets or the market provider import `"server-only"`. Pure helpers (`money.ts`, `errors.ts`, `db/schema.ts`, `market/types.ts`, `market/market-hours.ts`, `market/rate-limiter.ts`) don't. `schema.ts` must not import it, because `drizzle.config.ts` loads it outside Next.
  - `db/client.ts`: `getDb()` returns one cached libSQL/Drizzle client per process (stored on `globalThis`). It connects to Turso if `TURSO_DATABASE_URL` is set, otherwise to a local SQLite file, and **runs migrations from `./drizzle` on first connect**. On Vercel there is no persistent disk, so Turso is required there.
  - `services/`: domain logic (accounts, wallet, trading, portfolio, dashboard). Pages and API routes both call these.
  - `market/service.ts`: the only module the rest of the app should use to get prices. It wraps a `MarketDataProvider`, either `TwelveDataProvider` (when `TWELVE_DATA_API_KEY` is set) or the deterministic `DemoProvider`. Quotes and history are cached in the `stocks` and `stock_price_history` tables. If the provider fails, it serves the last cached value marked `stale`. `QUOTE_MAX_AGE` sets how fresh a quote must be for a trade versus for display. `rate-limiter.ts` keeps calls within the Twelve Data credit budget (in-memory, per instance).
  - `http.ts`: API routes are wrapped in `authedRoute(...)` or `publicRoute(...)`. These wrappers enforce same-origin and a JSON content type on non-GET requests, check the session (`authedRoute`), and turn `ZodError` and `AppError` (`errors.ts`) into the `{ error: { code, message, fields? } }` shape. Use `parseBody(req, schema)` for request bodies and `json()` for responses (it adds `no-store`).
  - `env.ts`: all config, parsed once with Zod. Read config through `env()`, not `process.env`. Add new variables to the schema there (`VERCEL` is one). The one exception is `drizzle.config.ts`, which reads `process.env` because it runs outside Next.
  - `money.ts`: all monetary arithmetic. **Cash is integer cents. Quantities are integer micro-shares (1 share = 1,000,000).** Never do float money math outside this module.
- **`src/lib/`** holds code shared by client and server. `validation.ts` has the Zod schemas used both server-side and in forms. `api.ts` is the typed browser fetch wrapper; on a 401 it reloads the page to `/login`. `safe-redirect.ts` (`safeNextPath`) validates `next=` redirect targets; use it for any user-supplied redirect, because prefix checks like `startsWith("/")` miss `/\evil.com`.
- **`src/app/`**: `(app)/` contains protected pages. The layout is a static shell. Its session check runs only inside `SessionHeader`, behind `<Suspense>`, so it does **not** guard the pages. Any page that reads user data on the server must call `requirePageUser()` (`server/auth/page-guard.ts`) itself, then call services directly (dashboard, stocks, wallet). Other pages (markets, transactions) render client components that load data only through `authedRoute` APIs. `(auth)/` contains login and register. `api/**/route.ts` contains the JSON API used by client components. `src/proxy.ts` only redirects users who have no session cookie. The real session check (a DB lookup of the SHA-256 of the `psm_session` token) happens in the page guard and in `authedRoute`.
- **`src/components/`**: `ui/` holds shadcn primitives built on Base UI (`@base-ui/react`, not Radix). Feature components are in `app/`, `dashboard/`, `market/` and `wallet/`.

### Invariants to keep

- Trades fill at a price the server fetched, never one sent by the client. `executeOrder(db, userId, portfolioId, order, exec)` in `services/trading.ts` applies the order atomically inside `db.transaction` (libSQL uses `BEGIN IMMEDIATE`). It takes the price as an argument so tests can pass a fixed one. `placeTrade` fetches the quote and then calls it.
- Cost basis is a weighted average. A sale removes a proportional part of the cost basis, and realized P/L = proceeds − removed cost.
- SQLite `CHECK` constraints in the schema enforce non-negative cash, positive quantities and valid transaction shapes. After changing `schema.ts`, run `db:generate` and commit the new migration in `drizzle/`.
- A portfolio snapshot (`recordSnapshot`) is recorded after every trade and deposit, and periodically while the dashboard is open.
- Every query must be scoped to the signed-in user's id.
