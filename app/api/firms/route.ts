import { cookies } from "next/headers";
import { z } from "zod";
import { clientIp, rateLimited, serverDb } from "@/lib/db/server";
import { FirmProfile, emailMatchesSite, siteDomain } from "@/lib/onboarding/profile";
import { unseal, type FirmSession } from "@/lib/onboarding/verify";

const Body = z.object({
  clientId: z.string().regex(/^[A-Za-z0-9-]{16,64}$/),
  profile: z.unknown(),
});

/**
 * Saves the firm profile a browser just stored locally. One row per browser (clientId). Whether
 * the firm is verified comes only from the signed session cookie, never from the profile itself.
 */
export async function POST(request: Request) {
  const db = serverDb();
  if (!db) return Response.json({ ok: false, stored: false });
  if (rateLimited(`firms:${clientIp(request)}`, 30, 3_600_000)) return Response.json({ error: "Too many saves. Try again later." }, { status: 429 });

  const text = await request.text();
  if (text.length > 50_000) return Response.json({ error: "Profile too large" }, { status: 413 });
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return Response.json({ error: "Invalid JSON" }, { status: 400 }); }
  const body = Body.safeParse(raw);
  if (!body.success) return Response.json({ error: "Provide { clientId, profile }" }, { status: 400 });
  const p = FirmProfile.safeParse(body.data.profile);
  if (!p.success) return Response.json({ error: "Invalid firm profile" }, { status: 400 });
  const profile = p.data;

  let session: FirmSession | null = null;
  try { session = unseal<FirmSession>((await cookies()).get("gtm_firm")?.value); } catch { session = null; }
  const proven = session && emailMatchesSite(session.email, profile.company.website) ? session : null;

  const { error } = await db.rpc("save_firm_profile", {
    p_client_id: body.data.clientId,
    p_domain: siteDomain(profile.company.website) ?? null,
    p_name: profile.company.name.slice(0, 200),
    p_services: profile.services,
    p_claimed: profile.verification.level,
    p_email: proven?.email ?? null,
    p_level: proven?.level ?? null,
    p_profile: profile,
  });
  if (error) {
    console.error("save_firm_profile failed:", error.message);
    return Response.json({ error: "Couldn't save the profile" }, { status: 502 });
  }
  return Response.json({ ok: true, stored: true, verified: proven?.level ?? null });
}
