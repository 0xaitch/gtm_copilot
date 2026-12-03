/**
 * Sends the verification code. Uses Resend when RESEND_API_KEY and MAIL_FROM are set.
 * Without them, in development only, the code is printed to the server console and returned so
 * the form can show it; in production that's an error, never a silent bypass.
 */
export type MailResult = { ok: true; devCode?: string } | { ok: false; error: string };

export async function sendCode(to: string, code: string): Promise<MailResult> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;
  if (!key || !from) {
    if (process.env.NODE_ENV === "production") return { ok: false, error: "Email sending isn't set up on this server yet (RESEND_API_KEY, MAIL_FROM)." };
    console.log(`[onboarding] verification code for ${to}: ${code} (dev only; set RESEND_API_KEY and MAIL_FROM to email it)`);
    return { ok: true, devCode: code };
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({
        from,
        to,
        subject: `Your Security GTM Copilot code: ${code}`,
        text: `Your verification code is ${code}. It expires in 10 minutes.\n\nIf you didn't ask for this, ignore this email.`,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok ? { ok: true } : { ok: false, error: `The email couldn't be sent (${res.status}). Try again.` };
  } catch {
    return { ok: false, error: "The email couldn't be sent. Try again." };
  }
}
