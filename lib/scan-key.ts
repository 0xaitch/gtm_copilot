import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Who is calling /api/analyze. A request carrying the right `x-scan-key` header is a trusted caller
 * (the Audit Radar tracker). Everyone else is public and is served exactly as before: the key adds
 * no limit for visitors. A wrong key is refused, so a misconfigured tracker finds out at once instead
 * of quietly being treated as a visitor.
 *
 * With SCAN_KEY unset, the header is ignored and every caller is public.
 */
export type Caller = "trusted" | "public" | "invalid";

export function callerOf(request: Request, secret = process.env.SCAN_KEY): Caller {
  const sent = request.headers.get("x-scan-key");
  if (!sent || !secret) return "public";
  return same(sent, secret) ? "trusted" : "invalid";
}

/** Constant-time comparison; hashing first makes the lengths equal. */
function same(a: string, b: string): boolean {
  const h = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(h(a), h(b));
}
