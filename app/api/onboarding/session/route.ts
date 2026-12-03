import { cookies } from "next/headers";
import { unseal, type FirmSession } from "@/lib/onboarding/verify";

/** Who's verified in this browser (from the signed cookie), or null. DELETE signs out. */
export async function GET() {
  try {
    return Response.json({ session: unseal<FirmSession>((await cookies()).get("gtm_firm")?.value) });
  } catch {
    return Response.json({ session: null });
  }
}

export async function DELETE() {
  (await cookies()).delete("gtm_firm");
  return Response.json({ ok: true });
}
