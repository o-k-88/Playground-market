/**
 * Turns an untrusted `next=` value into a same-origin path, or `fallback`.
 *
 * Prefix checks alone are not enough: URL parsing treats `\` as `/` and drops
 * tabs and newlines, so `/\evil.com` or `/\t/evil.com` resolve to another
 * host. Parsing against our origin and comparing origins catches every form.
 * Never throws: a malformed `next` or `origin` returns `fallback`.
 */
export function safeNextPath(next: string | null | undefined, origin: string, fallback = "/dashboard"): string {
  if (!next || !next.startsWith("/")) return fallback;
  try {
    const self = new URL(origin).origin;
    const url = new URL(next, self);
    if (url.origin !== self) return fallback;
    // Parsing collapses dot segments, so `/.//evil.com` comes out as the
    // protocol-relative `//evil.com`. Check the string we actually return:
    // the `//` prefix check and the re-parse below are the real protection.
    const path = `${url.pathname}${url.search}${url.hash}`;
    // Defence in depth only: for http(s) URLs the parser already turns every
    // `\` in the path into `/`, so this branch can't match today.
    if (path.startsWith("//") || path.startsWith("/\\")) return fallback;
    if (new URL(path, self).origin !== self) return fallback;
    return path;
  } catch {
    return fallback;
  }
}
