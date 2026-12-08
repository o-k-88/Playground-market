/**
 * Errors that are safe to show to the user. Anything else is logged and
 * reported as a generic 500 so internal details never leak.
 *
 * `instanceof` is made robust to module reloading: in development, objects
 * cached on globalThis (e.g. the market data provider) can outlive a hot
 * reload and throw errors built from an older copy of these classes. Each
 * instance therefore carries a list of the error kinds it belongs to, and
 * `instanceof` checks that list as well as the prototype chain.
 */
const KINDS = Symbol.for("playground-stock-market.error-kinds");

type Branded = { [KINDS]?: string[] };

export class AppError extends Error {
  static readonly kind: string = "AppError";
  declare [KINDS]: string[];

  constructor(
    message: string,
    public readonly status: number = 400,
    public readonly code: string = "bad_request",
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.kind;
    const kinds: string[] = [];
    for (let c = new.target as unknown as { kind?: string } | null; c && c.kind; c = Object.getPrototypeOf(c)) {
      if (!kinds.includes(c.kind)) kinds.push(c.kind);
    }
    this[KINDS] = kinds;
  }

  static [Symbol.hasInstance](value: unknown): boolean {
    if (Function.prototype[Symbol.hasInstance].call(this, value)) return true;
    const kinds = (value as Branded | null)?.[KINDS];
    return Array.isArray(kinds) && kinds.includes(this.kind);
  }
}

export class UnauthorizedError extends AppError {
  static readonly kind: string = "UnauthorizedError";
  constructor(message = "You need to sign in.") {
    super(message, 401, "unauthorized");
  }
}

export class NotFoundError extends AppError {
  static readonly kind: string = "NotFoundError";
  constructor(message = "Not found.") {
    super(message, 404, "not_found");
  }
}

export class MarketDataError extends AppError {
  static readonly kind: string = "MarketDataError";
  constructor(message: string, code = "market_data_unavailable") {
    super(message, 503, code);
  }
}

export class RateLimitError extends MarketDataError {
  static readonly kind: string = "RateLimitError";
  constructor(message = "Market data rate limit reached. Please try again in a minute.") {
    super(message, "rate_limited");
  }
}
