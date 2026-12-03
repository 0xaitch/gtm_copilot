import { cookies } from "next/headers";
import { z } from "zod";
import { emailMatchesSite } from "@/lib/onboarding/profile";
import { checkCode, checkIdentity, seal, SESSION_TTL_S, type FirmSession } from "@/lib/onboarding/verify";

export const maxDuration = 30;

const Body = z.object({
  code: z.string().trim().min(4).max(12),
  website: z.string().trim().min(3).max(300),
  name: z.string().trim().min(1).max(80),
  handle: z.string().trim().max(200).default(""),
  teamPage: z.string().trim().max(300).optional(),
  github: z.string().trim().max(300).optional(),
});

/** Checks the emailed code, then looks for the person on the team page and in the GitHub org. */
export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: "Provide { code, website, name }" }, { status: 400 });
  const jar = await cookies();
  let result;
  try {
    result = checkCode(jar.get("gtm_otp")?.value, parsed.data.code);
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Verification isn't available." }, { status: 503 });
  }
  if (!result.ok) return Response.json({ error: result.error }, { status: 400 });
  if (!emailMatchesSite(result.email, parsed.data.website)) {
    return Response.json({ error: "The website changed since the code was sent. Send a new code." }, { status: 400 });
  }
  jar.delete({ name: "gtm_otp", path: "/api/onboarding" });

  const teamPage = parsed.data.teamPage && /^https?:\/\//i.test(parsed.data.teamPage) ? parsed.data.teamPage : undefined;
  const identity = await checkIdentity({ name: parsed.data.name, handle: parsed.data.handle, teamPage, github: parsed.data.github });
  const session: FirmSession = {
    email: result.email,
    domain: result.domain,
    level: identity.checks.length ? "verified" : "domain",
    checks: [`Code confirmed at ${result.email}`, ...identity.checks],
    at: new Date().toISOString(),
  };
  jar.set("gtm_firm", seal(session), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: SESSION_TTL_S, path: "/",
  });
  return Response.json({ ...session, misses: identity.misses });
}
