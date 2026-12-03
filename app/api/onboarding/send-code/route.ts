import { cookies } from "next/headers";
import { z } from "zod";
import { sendCode } from "@/lib/onboarding/mail";
import { issueCode } from "@/lib/onboarding/verify";

const Body = z.object({ email: z.string().trim().max(200), website: z.string().trim().min(3).max(300) });

/** Emails a 6-digit code to a work address on the firm's domain. */
export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: "Provide { email, website }" }, { status: 400 });
  let issued;
  try {
    issued = issueCode(parsed.data.email, parsed.data.website);
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Verification isn't available." }, { status: 503 });
  }
  if (!issued.ok) return Response.json({ error: issued.error }, { status: 400 });
  const mail = await sendCode(parsed.data.email.trim().toLowerCase(), issued.code);
  if (!mail.ok) return Response.json({ error: mail.error }, { status: 502 });
  (await cookies()).set("gtm_otp", issued.token, {
    httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", maxAge: 600, path: "/api/onboarding",
  });
  return Response.json({ ok: true, ...(mail.devCode ? { devCode: mail.devCode } : {}) });
}
