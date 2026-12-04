import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Fact, Profile, Source, Trigger } from "@/lib/domain/types";
import { parseRubrik } from "@/lib/rubrik/load";
import { Rubrik } from "@/lib/rubrik/schema";
import { scoreService } from "@/lib/scoring/score";
import { FirmProfile } from "./profile";
import { assessFirmFit, firmAdjustments, tailorRubrik } from "./tailor";

const base = parseRubrik(readFileSync(path.join(process.cwd(), "rubrik/presets/web3-security.yaml"), "utf8"));
const NOW = new Date("2026-11-19T00:00:00Z");

const firm = (over: Partial<FirmProfile> = {}): FirmProfile => FirmProfile.parse({
  version: 1,
  person: { name: "Jane", role: "bd", email: "jane@firm.io" },
  verification: { level: "domain" },
  company: { name: "Acme Security", website: "firm.io" },
  services: ["formal_verification", "smart_contract_audit"],
  languages: ["Solidity"], chains: ["Ethereum"],
  teamSize: "6-15", tier: "boutique",
  notableClients: ["Morpho", "Pendle"],
  capacity: "available_now", channels: ["email", "telegram"], tone: "brief",
  updatedAt: "2026-11-01",
  ...over,
});

const dex: Profile = {
  name: "ExampleSwap", segments: ["dex", "defi"], stage: "pre_mainnet", fundingUsd: 4_000_000, codeLoc: 2400,
  languages: ["solidity"], contacts: [{ role: "CTO", name: "Sam Lee", handle: "@sam", affiliation: "strong" }],
};
const facts: Fact[] = Array.from({ length: 10 }, (_, i) => ({ id: `f${i}`, key: "k", value: i, kind: "fact" as const, sourceUrl: "https://x.org", confidence: 0.9 }));
const triggers: Trigger[] = [{ type: "funding", occurredAt: "2026-11-01T00:00:00Z", factIds: ["f1"] }];
const page = (url: string, text: string, extra: Partial<Source> = {}): Source => ({ id: url, url, kind: "page", fetchedAt: "", text, ...extra });

describe("tailoring the playbook to a firm", () => {
  const r = tailorRubrik(base, firm());

  it("keeps only the firm's services, in its order, and stays a valid playbook", () => {
    expect(r.services.map((s) => s.key)).toEqual(["formal_verification", "smart_contract_audit"]);
    expect(() => Rubrik.parse(r)).not.toThrow();
    expect(r.triggers.flatMap((t) => t.services).every((s) => s === "*" || ["formal_verification", "smart_contract_audit"].includes(s))).toBe(true);
  });

  it("gives services the playbook lacks triggers and outreach in the firm's voice", () => {
    expect(r.triggers.some((t) => t.services.includes("formal_verification") || t.services.includes("*"))).toBe(true);
    const fv = r.templates.filter((t) => t.service === "formal_verification");
    expect(fv.map((t) => t.channel)).toEqual(["email", "telegram"]);                  // firm's channel order
    expect(fv[0].body).toContain("Acme Security does formal verification, trusted by Morpho and Pendle");
    expect(fv[0].body).toContain("[Project]");                                        // filled per analysis later
  });

  it("never carries the playbook owner's names, claims, outreach or prices to another firm", () => {
    const owner = { ...base, services: base.services.map((x) => x.key === "smart_contract_audit" ? { ...x, name: "Audit (via OwnerTool)" } : x),
      claims: [{ id: "c", text: "Protected $3B", appliesTo: ["*"] }],
      templates: [{ id: "OWN", service: "smart_contract_audit", channel: "telegram" as const, body: "We're [Your company], tested for Google" }],
      competitors: [{ name: "OwnerRival", strengths: "s", edge: "e" }] };
    const t = tailorRubrik(owner, firm());
    const text = JSON.stringify({ s: t.services, c: t.claims, t: t.templates, k: t.competitors, p: t.pricing, n: t.name });
    for (const leak of ["OwnerTool", "Protected $3B", "Google", "OwnerRival", "[Your company]"]) expect(text).not.toContain(leak);
    expect(t.services.find((x) => x.key === "smart_contract_audit")?.name).toBe("Smart contract audit");
    expect(t.pricing.fixedTiers).toEqual([]);
    expect(t.pricing.effortFormula).toBeUndefined();
    expect(t.name).toBe("Acme Security");
  });

  it("applies the firm's minimum deal size", () => {
    const t = tailorRubrik(base, firm({ deal: { minUsd: 8000 } }));
    expect(t.pricing.minimums.smart_contract_audit).toBeGreaterThanOrEqual(8000);
  });
});

describe("how a project fits the firm", () => {
  const ctx = (p: Profile, sources: Source[] = [], extra: Fact[] = []) => ({ profile: p, facts: [...facts, ...extra], sources, projectDomain: "exampleswap.xyz" });

  it("caps projects outside the firm's ideal clients", () => {
    const fit = assessFirmFit(firm({ icp: { segments: ["l2"], stages: [] } }), ctx(dex));
    expect(fit.notes[0]).toMatchObject({ effect: "cap", cap: 5 });
  });

  it("checks exclusions against the project's own site, not news about it", () => {
    const f = firm({ exclusions: ["Gambling / casinos"] });
    expect(assessFirmFit(f, ctx(dex, [page("https://exampleswap.xyz/", "Play our on-chain casino")])).notes[0].text).toMatch(/casino/);
    expect(assessFirmFit(f, ctx(dex, [page("https://news.site/a", "casino hack")]))).toMatchObject({ notes: [] });
  });

  it("flags anonymous teams only when nobody named was found", () => {
    const f = firm({ exclusions: ["Anonymous teams"] });
    expect(assessFirmFit(f, ctx(dex)).notes).toHaveLength(0);
    expect(assessFirmFit(f, ctx({ ...dex, contacts: [] })).notes[0].effect).toBe("cap");
  });

  it("caps code it can't audit, but counts EVM chains as Ethereum", () => {
    const svc = tailorRubrik(base, firm()).services[1];
    const move = firmAdjustments(svc, firm(), { notes: [], languages: ["move"], chains: [] });
    expect(move.notes.find((n) => n.effect === "cap")?.text).toMatch(/move/);
    const arb = firmAdjustments(svc, firm(), { notes: [], languages: ["solidity"], chains: ["Arbitrum", "Base"] });
    expect(arb.notes.some((n) => n.effect === "cap")).toBe(false);
    const sol = firmAdjustments(svc, firm(), { notes: [], languages: [], chains: ["Solana"] });
    expect(sol.notes.find((n) => n.effect === "cap")?.text).toMatch(/Solana/);
  });

  it("caps deals below the firm's minimum", () => {
    const svc = tailorRubrik(base, firm()).services[1];
    const a = firmAdjustments(svc, firm({ deal: { minUsd: 10_000 } }), { notes: [], languages: [], chains: [] }, 900);
    expect(a.notes.find((n) => n.effect === "cap")?.text).toMatch(/\$900.*\$10,000/);
  });
});

describe("scoring with a firm", () => {
  it("explains every adjustment and caps by the tightest limit", () => {
    const f = firm({ capacity: "booked_out" });
    const rubrik = tailorRubrik(base, f);
    const svc = rubrik.services.find((s) => s.key === "smart_contract_audit")!;
    const input = { profile: dex, facts, triggers, posture: [], rubrik, now: NOW };
    const plain = scoreService(svc, input);
    const tailored = scoreService(svc, { ...input, firm: { profile: f, fit: assessFirmFit(f, { profile: dex, facts, sources: [] }) } });
    expect(plain.fit).toBeUndefined();
    expect(tailored.fit?.some((n) => /booked out/.test(n.text))).toBe(true);
    expect(tailored.final).toBeLessThanOrEqual(6);
    if (plain.final > 6) expect(tailored.capApplied).toBe("firm_fit");
  });

  it("lifts the firm's lead service", () => {
    const f = firm();
    const rubrik = tailorRubrik(base, f);
    const lead = rubrik.services[0];
    const fit = assessFirmFit(f, { profile: dex, facts, sources: [] });
    const s = scoreService(lead, { profile: dex, facts, triggers, posture: [], rubrik, now: NOW, firm: { profile: f, fit } });
    expect(s.fit?.some((n) => n.effect === "boost")).toBe(true);
  });
});

describe("coverage for specialist services", () => {
  it("doesn't treat an ordinary audit as formal verification", async () => {
    const { posture } = await import("@/lib/pipeline/steps/posture");
    const { emptyContext } = await import("@/lib/pipeline/types");
    const rubrik = tailorRubrik(base, firm());
    const audit = (quote: string): Fact => ({ id: quote, key: "audit_report", value: quote, kind: "fact", quote, sourceUrl: "https://a.io", observedAt: "2026-10-01", confidence: 0.9 });
    const run = async (f: Fact[]) => (await posture.run({ ...emptyContext("x"), facts: f, sources: [] }, { rubrik, now: NOW } as never)).posture!;
    const general = await run([audit("Audit by Firm X")]);
    expect(general.find((p) => p.service === "formal_verification")?.status).toBe("partial");
    expect(general.find((p) => p.service === "smart_contract_audit")?.status).toBe("covered");
    const fv = await run([audit("Certora formal verification report")]);
    expect(fv.find((p) => p.service === "formal_verification")?.status).toBe("covered");
  });
});

describe("project view (no firm)", () => {
  it("checks every service, ranked on need and gap, with nothing from the playbook owner", async () => {
    const { catalogueRubrik } = await import("./tailor");
    const { FIRM_SERVICES } = await import("./profile");
    const r = Rubrik.parse(catalogueRubrik(base));
    expect(r.services.map((s) => s.key)).toEqual(FIRM_SERVICES.map((s) => s.key));
    expect(r.templates).toEqual([]);
    expect(r.claims).toEqual([]);
    expect(r.pricing.fixedTiers).toEqual([]);
    expect(r.scoring.weights).toMatchObject({ pay: 0, reach: 0 });
    // every service can be triggered by something
    for (const s of r.services) expect(r.triggers.some((t) => t.services.includes("*") || t.services.includes(s.key)), s.key).toBe(true);
  });
});

describe("front-page firm setup", () => {
  it("builds a usable profile from the website alone", async () => {
    const { quickProfile } = await import("./profile");
    const p = quickProfile({ name: "Acme", services: [{ key: "pentest", evidence: "" }], languages: ["Solidity"], chains: ["Ethereum"], people: [], notes: [], teamSize: "16-50" }, "acme.io", ["pentest", "soc2"]);
    expect(p).toMatchObject({ company: { name: "Acme", website: "acme.io" }, services: ["pentest", "soc2"], tier: "mid", capacity: "available_now", tone: "technical" });
    expect(p.person).toBeUndefined();
    expect(p.verification.level).toBe("unverified");
    expect(() => tailorRubrik(base, p)).not.toThrow();
  });
});

describe("bug bounty coverage", () => {
  it("counts a public bounty as covering the bug bounty service", async () => {
    const { posture } = await import("@/lib/pipeline/steps/posture");
    const { emptyContext } = await import("@/lib/pipeline/types");
    const { catalogueRubrik } = await import("./tailor");
    const rubrik = catalogueRubrik(base);
    const bounty: Fact = { id: "b", key: "bug_bounty", value: "Immunefi", kind: "fact", sourceUrl: "https://immunefi.com/x", confidence: 0.9 };
    const out = (await posture.run({ ...emptyContext("x"), facts: [bounty], sources: [] }, { rubrik, now: NOW } as never)).posture!;
    expect(out.find((p) => p.service === "bug_bounty")?.status).toBe("covered");
    expect(out.find((p) => p.service === "pentest")?.status).toBe("partial"); // a bounty is only partial pentest coverage
  });
});
