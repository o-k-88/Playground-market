/**
 * Errors that are safe to show to the user. Anything else is logged and
 * reported as a generic 500 so internal details never leak.
 */
export class AppError extends Error {
  constructor(
    message: string,
    public readonly status: number = 400,
    public readonly code: string = "bad_request",
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "You need to sign in.") {
    super(message, 401, "unauthorized");
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Not found.") {
    super(message, 404, "not_found");
  }
}

export class MarketDataError extends AppError {
  constructor(message: string, code = "market_data_unavailable") {
    super(message, 503, code);
  }
}

export class RateLimitError extends MarketDataError {
  constructor(message = "Market data rate limit reached. Please try again in a minute.") {
    super(message, "rate_limited");
  }
}
