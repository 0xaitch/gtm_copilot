import { createHash, timingSafeEqual } from "node:crypto";
import { clientIp, rateLimited, serverDb } from "@/lib/db/server";

const digest = (s: string) => createHash("sha256").update(s).digest();

/** True when the request carries the ADMIN_TOKEN (compared in constant time). */
function isAdmin(request: Request): boolean {
  const token = process.env.ADMIN_TOKEN;
  if (!token || token.length < 16) return false;
  const given = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  return timingSafeEqual(digest(given), digest(token));
}

/** Saved firm profiles, newest first. Admin only. */
export async function GET(request: Request) {
  if (rateLimited(`admin:${clientIp(request)}`, 60, 60_000)) return Response.json({ error: "Too many requests" }, { status: 429 });
  if (!isAdmin(request)) return Response.json({ error: "Not authorised" }, { status: 401 });
  const db = serverDb();
  if (!db) return Response.json({ error: "The database isn't configured" }, { status: 503 });
  const { data, error, count } = await db
    .from("firm_profiles")
    .select("id, domain, name, services, claimed_verification, verified_email, verified_level, profile, save_count, created_at, updated_at", { count: "exact" })
    .order("updated_at", { ascending: false })
    .limit(200);
  if (error) {
    console.error("admin firms failed:", error.message);
    return Response.json({ error: "Couldn't load firms" }, { status: 502 });
  }
  return Response.json({ total: count ?? data.length, firms: data }, { headers: { "cache-control": "no-store" } });
}
