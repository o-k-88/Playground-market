/**
 * Turns an untrusted `next=` value into a same-origin path, or `fallback`.
 *
 * Prefix checks alone are not enough: URL parsing treats `\` as `/` and drops
 * tabs and newlines, so `/\evil.com` or `/\t/evil.com` resolve to another
 * host. Parsing against our origin and comparing origins catches every form.
 */
export function safeNextPath(next: string | null | undefined, origin: string, fallback = "/dashboard"): string {
  if (!next || !next.startsWith("/")) return fallback;
  let url: URL;
  try {
    url = new URL(next, origin);
  } catch {
    return fallback;
  }
  if (url.origin !== new URL(origin).origin) return fallback;
  return `${url.pathname}${url.search}${url.hash}`;
}
