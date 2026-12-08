import { describe, expect, it } from "vitest";
import { AppError, MarketDataError, NotFoundError, RateLimitError } from "@/server/errors";

describe("error classes", () => {
  it("supports normal instanceof checks", () => {
    const e = new RateLimitError();
    expect(e).toBeInstanceOf(RateLimitError);
    expect(e).toBeInstanceOf(MarketDataError);
    expect(e).toBeInstanceOf(AppError);
    expect(e).toBeInstanceOf(Error);
    expect(e).not.toBeInstanceOf(NotFoundError);
    expect(e.status).toBe(503);
    expect(e.code).toBe("rate_limited");
    expect(e.name).toBe("RateLimitError");
  });

  it("recognises errors created by a stale copy of the classes (dev hot reload)", () => {
    // An error from an older module instance: different prototype, same brand.
    const foreign = Object.assign(new Error("old copy"), {
      status: 503,
      code: "rate_limited",
      [Symbol.for("playground-stock-market.error-kinds")]: ["RateLimitError", "MarketDataError", "AppError"],
    });
    expect(foreign instanceof AppError).toBe(true);
    expect(foreign instanceof MarketDataError).toBe(true);
    expect(foreign instanceof RateLimitError).toBe(true);
    expect(foreign instanceof NotFoundError).toBe(false);
  });

  it("does not treat ordinary errors as AppErrors", () => {
    expect(new Error("boom") instanceof AppError).toBe(false);
    expect((null as unknown) instanceof AppError).toBe(false);
    expect(("x" as unknown) instanceof AppError).toBe(false);
  });
});
