import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/safe-redirect";

const ORIGIN = "http://localhost:3000";

describe("safeNextPath", () => {
  it("keeps same-origin paths with query and hash", () => {
    expect(safeNextPath("/stocks/AAPL?range=1M#chart", ORIGIN)).toBe("/stocks/AAPL?range=1M#chart");
  });

  it("normalizes harmless dot segments to a local path", () => {
    expect(safeNextPath("/stocks/../wallet", ORIGIN)).toBe("/wallet");
  });

  it("keeps encoded slashes and backslashes encoded, on our origin", () => {
    expect(safeNextPath("/%2F%2Fevil.com", ORIGIN)).toBe("/%2F%2Fevil.com");
    expect(safeNextPath("/%5Cevil.com", ORIGIN)).toBe("/%5Cevil.com");
  });

  it("uses a custom fallback", () => {
    expect(safeNextPath("//evil.com", ORIGIN, "/markets")).toBe("/markets");
  });

  it("falls back instead of throwing on a malformed origin", () => {
    expect(safeNextPath("/wallet", "not a url")).toBe("/dashboard");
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
    // Dot segments collapse to a protocol-relative `//evil.com`.
    "/.//evil.com",
    "/..//evil.com",
    "/%2e//evil.com",
    "/%2E%2E//evil.com",
    "/a/..//evil.com",
    "/./\\evil.com",
    "/.//\\evil.com",
    "javascript:alert(1)",
    "evil.com",
  ])("rejects off-site target %j", (next) => {
    expect(safeNextPath(next, ORIGIN)).toBe("/dashboard");
  });
});
