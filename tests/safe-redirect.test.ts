import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/safe-redirect";

const ORIGIN = "http://localhost:3000";

describe("safeNextPath", () => {
  it("keeps same-origin paths with query and hash", () => {
    expect(safeNextPath("/stocks/AAPL?range=1M#chart", ORIGIN)).toBe("/stocks/AAPL?range=1M#chart");
  });

  it("falls back when next is missing", () => {
    expect(safeNextPath(null, ORIGIN)).toBe("/dashboard");
    expect(safeNextPath("", ORIGIN)).toBe("/dashboard");
  });

  it.each([
    "https://evil.com",
    "//evil.com",
    "/\\evil.com",
    "/\\/evil.com",
    "/\t/evil.com",
    "/\n/evil.com",
    "javascript:alert(1)",
    "evil.com",
  ])("rejects off-site target %j", (next) => {
    expect(safeNextPath(next, ORIGIN)).toBe("/dashboard");
  });
});
