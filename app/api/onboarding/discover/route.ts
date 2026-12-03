import { z } from "zod";
import { isLocalTarget } from "@/lib/connectors/web";
import { discoverFirm } from "@/lib/onboarding/discover";

export const maxDuration = 60;

const Body = z.object({
  website: z.string().trim().min(3).max(300),
  github: z.string().trim().max(300).optional(),
  reports: z.string().trim().max(300).optional(),
  teamPage: z.string().trim().max(300).optional(),
});

/** Reads the firm's public footprint and proposes a profile to confirm. */
export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: "Provide { website }" }, { status: 400 });
  const urls = Object.values(parsed.data).filter(Boolean) as string[];
  if (urls.some(isLocalTarget)) return Response.json({ error: "Those addresses point at a private network." }, { status: 400 });
  try {
    return Response.json(await discoverFirm(parsed.data));
  } catch (err) {
    console.error("[onboarding/discover] failed:", err);
    return Response.json({ error: "We couldn't read those sources. Try again, or fill the profile in by hand." }, { status: 500 });
  }
}
