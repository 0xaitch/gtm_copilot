/** Step 9 — Score: deterministic 1–10 per candidate service (see lib/scoring). */
import { assessFirmFit } from "@/lib/onboarding/tailor";
import { scoreService } from "@/lib/scoring/score";
import type { Step } from "../types";

export const score: Step = {
  name: "score",
  async run(ctx, { rubrik, now, firm }) {
    const fit = firm && assessFirmFit(firm, { profile: ctx.profile!, facts: ctx.facts, sources: ctx.sources, projectDomain: ctx.project.domain });
    const input = {
      profile: ctx.profile!, facts: ctx.facts, triggers: ctx.triggers, posture: ctx.posture, rubrik, now,
      ...(firm && fit ? { firm: { profile: firm, fit } } : {}),
    };
    const scores = ctx.candidates
      .map((s) => scoreService(s, input))
      .sort((a, b) => b.final - a.final || b.raw - a.raw);
    return { scores };
  },
};
